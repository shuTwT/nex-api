package gateway_test

import (
	"errors"
	"fmt"
	"log/slog"
	"testing"
	"time"

	"github.com/shuTwT/nex-api/ent/creditledger"
	"github.com/shuTwT/nex-api/internal/infra/config"
	"github.com/shuTwT/nex-api/internal/infra/database"
	"github.com/shuTwT/nex-api/internal/infra/database/redistest"
	"github.com/shuTwT/nex-api/internal/service/accounts"
	"github.com/shuTwT/nex-api/internal/service/credits"
	"github.com/shuTwT/nex-api/internal/service/dashboard"
	"github.com/shuTwT/nex-api/internal/service/gateway"
	"github.com/shuTwT/nex-api/internal/service/marketplace"
	"github.com/shuTwT/nex-api/internal/service/stats"
)

func TestGatewayAccountingAfterRestart(t *testing.T) {
	ctx := t.Context()
	cfg := config.Database{URL: t.TempDir() + "/billing.db"}
	db, err := database.Open(ctx, cfg, slog.Default())
	if err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{"alice", "bob"} {
		db.User.Create().SetID(name).SetUsername(name).SetEmail(name + "@example.com").SetPassword("test").SetCredits(100).SaveX(ctx)
	}
	cat := db.ApiCategory.Create().SetName("Tools").SetDescription("").SaveX(ctx)
	item := db.Api.Create().SetName("Weather").SetAlias("weather").SetCategory(cat).SetMethod("GET").SetDescription("").SetEndpoint("/weather").SetIsActive(true).SetCallCount(1000).SaveX(ctx)
	ledger := gateway.NewEntAccountant(db)
	reserve := func(user string) gateway.CreditReservation {
		t.Helper()
		r, e := ledger.Reserve(ctx, gateway.CreditRequest{UserID: user, APIID: item.ID, TokenID: user + "-key", Credits: 7})
		if e != nil {
			t.Fatal(e)
		}
		return r
	}
	for _, user := range []string{"alice", "alice", "bob"} {
		if err := ledger.Finalize(ctx, reserve(user)); err != nil {
			t.Fatal(err)
		}
	}
	if err := ledger.Refund(ctx, reserve("alice")); err != nil {
		t.Fatal(err)
	}
	stale := reserve("alice")
	db.ApiUsage.UpdateOneID(stale.ID).SetCreatedAt(time.Now().Add(-10 * time.Minute)).ExecX(ctx)
	fresh := reserve("alice")
	if err := db.Close(); err != nil {
		t.Fatal(err)
	}
	db, err = database.Open(ctx, cfg, slog.Default())
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	ledger = gateway.NewEntAccountant(db)
	for _, want := range []int{1, 0} {
		n, err := ledger.RecoverExpired(ctx, time.Now())
		if err != nil || n != want {
			t.Fatalf("recovered %d, want %d: %v", n, want, err)
		}
	}
	entries := db.CreditLedger.Query().Where(creditledger.UserId("alice")).AllX(ctx)
	sums := map[string]int{}
	for _, entry := range entries {
		sums[entry.Kind] += entry.Credits
	}
	if len(entries) != 7 || sums[credits.Debit] != -28 || sums[credits.Returned] != 14 || sums[credits.Reserved] != -7 {
		t.Fatalf("unexpected recovery ledger: %v", sums)
	}
	if err := ledger.Finalize(ctx, stale); !errors.Is(err, gateway.ErrReservationState) {
		t.Fatalf("finalized refunded row: %v", err)
	}
	if got := db.User.GetX(ctx, "alice").Credits; got != 79 {
		t.Fatalf("balance = %d, want 79", got)
	}
	if db.ApiUsage.GetX(ctx, fresh.ID).Status != "reserved" || db.ApiUsage.GetX(ctx, stale.ID).Status != "failed" {
		t.Fatal("unexpected reservation states")
	}
	if err := stats.ReconcileCalls(ctx, db); err != nil {
		t.Fatal(err)
	}
	if got := db.Api.GetX(ctx, item.ID).CallCount; got != 1003 {
		t.Fatalf("historical total regressed to %d", got)
	}
	store, err := stats.NewStore(redistest.Unreachable(t))
	if err != nil {
		t.Fatal(err)
	}
	d, err := dashboard.NewService(db, store)
	if err != nil {
		t.Fatal(err)
	}
	profiles, err := accounts.NewProfileService(db)
	if err != nil {
		t.Fatal(err)
	}
	profile, err := profiles.Get(ctx, "alice")
	if err != nil || profile.TotalRequests != 2 || profile.TotalCreditsSpent != 14 {
		t.Fatalf("profile totals %d / %d: %v", profile.TotalRequests, profile.TotalCreditsSpent, err)
	}
	summary, err := d.DashboardStats(ctx, "alice")
	if err != nil || summary["apiCalls"] != 2 || summary["monthlyCreditsUsed"] != 14 || summary["activeApis"] != 1 {
		t.Fatalf("dashboard %v: %v", summary, err)
	}
	usage, err := d.Usage(ctx, "alice")
	if err != nil || usage.TotalUsage != 2 || usage.TotalCreditsSpent != 14 || usage.AccountBalance != 79 || usage.Last30DaysCredits != 14 {
		t.Fatalf("usage %v: %v", usage, err)
	}
	if len(usage.Tokens.Last7Days) != 1 || usage.Tokens.Last7Days[0].ID != "alice-key" || usage.Tokens.Last7Days[0].Credits != 14 {
		t.Fatalf("settled key usage: %+v", usage.Tokens)
	}
	top, err := d.TopAPIs(ctx, "alice")
	if err != nil || len(top) != 1 || top[0].Calls != 2 || top[0].Name != "Weather" {
		t.Fatalf("top APIs %v: %v", top, err)
	}
	for perUser, want := range map[bool]int64{true: 2, false: 1003} {
		row, err := d.APIStats(ctx, "alice", item.Alias, perUser)
		if err != nil || row["requestCount"] != want {
			t.Fatalf("API stats %v: %v", row, err)
		}
	}
	global, err := d.GlobalStats(ctx, "global")
	if err != nil || global.(map[string]int64)["totalRequests"] != 1003 {
		t.Fatalf("global stats %v: %v", global, err)
	}
	missing, err := d.APIStats(ctx, "alice", "missing", false)
	if err != nil || missing["requestCount"] != int64(0) {
		t.Fatalf("missing API %v: %v", missing, err)
	}
	market, err := marketplace.NewService(db, store)
	if err != nil {
		t.Fatal(err)
	}
	view, err := market.GetAPI(ctx, item.ID)
	if err != nil || view.TotalCallCount != 1003 || view.UserCount != 2 {
		t.Fatalf("marketplace %+v: %v", view, err)
	}
	db.Api.UpdateOneID(item.ID).SetCallCount(1).ExecX(ctx)
	if err := stats.ReconcileCalls(ctx, db); err != nil {
		t.Fatal(err)
	}
	if got := db.Api.GetX(ctx, item.ID).CallCount; got != 3 {
		t.Fatalf("repaired total %d, want 3", got)
	}
}

func TestSubscriptionAllocationAndRecovery(t *testing.T) {
	ctx := t.Context()
	db, err := database.Open(ctx, config.Database{URL: t.TempDir() + "/balances.db"}, slog.Default())
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	u := db.User.Create().SetUsername("member").SetEmail("member@example.com").SetPassword("test").SetCredits(9).SaveX(ctx)
	cat := db.ApiCategory.Create().SetName("Tools").SetDescription("").SaveX(ctx)
	api := db.Api.Create().SetName("Weather").SetAlias("weather").SetCategory(cat).SetMethod("GET").SetDescription("").SetEndpoint("/weather").SaveX(ctx)
	now := time.Now().UTC()
	grant := func(name string, start, end time.Time, amount, qps int) string {
		return db.Subscription.Create().SetUserId(u.ID).SetPlanName(name).SetPrice(10).SetCredits(amount).SetRemainingCredits(amount).SetQpsLimit(qps).SetStartDate(start).SetEndDate(end).SaveX(ctx).ID
	}
	later := grant("annual", now.Add(-24*time.Hour), now.AddDate(1, 0, 0), 7, 5)
	first := grant("monthly", now.Add(-time.Hour), now.Add(time.Hour), 3, 20)
	grant("expired", now.Add(-time.Hour), now, 1000, 1000)
	grant("future", now.Add(time.Hour), now.AddDate(0, 1, 0), 1000, 1000)
	ledger := gateway.NewEntAccountant(db)
	reserve := func(amount int) (gateway.CreditReservation, error) {
		return ledger.Reserve(ctx, gateway.CreditRequest{UserID: u.ID, APIID: api.ID, Credits: amount})
	}
	check := func(early, late, general int) {
		t.Helper()
		a, b, w := db.Subscription.GetX(ctx, first).RemainingCredits, db.Subscription.GetX(ctx, later).RemainingCredits, db.User.GetX(ctx, u.ID).Credits
		if a != early || b != late || w != general {
			t.Fatalf("balances = %d/%d/%d, want %d/%d/%d", a, b, w, early, late, general)
		}
	}
	if _, err := reserve(20); !errors.Is(err, gateway.ErrInsufficientCredits) {
		t.Fatalf("insufficient: %v", err)
	}
	check(3, 7, 9)
	if db.CreditLedger.Query().ExistX(ctx) || db.ApiUsage.Query().ExistX(ctx) || db.CreditAllocation.Query().ExistX(ctx) {
		t.Fatal("partial reservation committed")
	}
	r, err := reserve(5)
	if err != nil {
		t.Fatal(err)
	}
	check(0, 5, 9)
	if err := ledger.Finalize(ctx, r); err != nil {
		t.Fatal(err)
	}
	b, err := credits.Summary(ctx, db, u.ID, now)
	if err != nil || b.AccountBalance != 14 || b.QPSLimit != 20 || len(b.Subscriptions) != 2 || b.Subscriptions[0].ID != first || b.Subscriptions[1].Spent != 2 {
		t.Fatalf("summary %+v: %v", b, err)
	}
	r, err = reserve(8)
	if err != nil {
		t.Fatal(err)
	}
	check(0, 0, 6)
	db.ApiUsage.UpdateOneID(r.ID).SetCreatedAt(now.Add(-10 * time.Minute)).ExecX(ctx)
	if n, err := ledger.RecoverExpired(ctx, now); err != nil || n != 1 {
		t.Fatalf("recovery %d %v", n, err)
	}
	check(0, 5, 9)
	entries := db.CreditLedger.Query().Where(creditledger.Reference(r.ID)).AllX(ctx)
	sums := map[string]int{}
	for _, entry := range entries {
		sums[entry.Source] += entry.Credits
	}
	if len(entries) != 4 || len(sums) != 2 || sums["annual"] != 0 || sums["通用积分"] != 0 {
		t.Fatal(entries)
	}
	if err := ledger.Refund(ctx, r); !errors.Is(err, gateway.ErrReservationState) {
		t.Fatal("duplicate refund accepted")
	}
	r, err = reserve(7)
	if err != nil {
		t.Fatal(err)
	}
	db.Subscription.UpdateOneID(later).SetEndDate(now).ExecX(ctx)
	if err := ledger.Refund(ctx, r); err != nil {
		t.Fatal(err)
	}
	check(0, 5, 9)
	late := db.CreditLedger.Query().Where(creditledger.Reference(r.ID), creditledger.Kind(credits.Expiry)).OnlyX(ctx)
	if late.Credits != -5 || late.SubscriptionId != later {
		t.Fatal(late)
	}
	b, err = credits.Summary(ctx, db, u.ID, now)
	if err != nil || b.AccountBalance != 9 {
		t.Fatalf("expired refund became spendable: %+v %v", b, err)
	}
	missing := db.ApiUsage.Create().SetUserId(u.ID).SetApiId(api.ID).SetStatus("reserved").SetCredits(2).SaveX(ctx)
	if err := ledger.Refund(ctx, gateway.CreditReservation{ID: missing.ID}); err == nil || db.ApiUsage.GetX(ctx, missing.ID).Status != "reserved" {
		t.Fatal("refund without matching allocations was not rolled back")
	}
	check(0, 5, 9)
	grant("concurrent", now.Add(-time.Hour), now.Add(time.Hour), 5, 1)
	results := make(chan error, 12)
	for range 12 {
		go func() { _, err := reserve(2); results <- err }()
	}
	successes := 0
	for range 12 {
		if e := <-results; e == nil {
			successes++
		} else if !errors.Is(e, gateway.ErrInsufficientCredits) {
			t.Fatal(e)
		}
	}
	if successes != 7 {
		t.Fatalf("concurrent successful reservations: %d", successes)
	}
}

func TestRecoveryIsolatesBrokenReservations(t *testing.T) {
	ctx := t.Context()
	db, err := database.Open(ctx, config.Database{URL: t.TempDir() + "/billing.db"}, slog.Default())
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	u := db.User.Create().SetUsername("alice").SetEmail("a@example.org").SetPassword("unused").SetCredits(100).SaveX(ctx)
	cat := db.ApiCategory.Create().SetName("Tools").SetDescription("").SaveX(ctx)
	a := db.Api.Create().SetName("Test").SetAlias("test").SetCategory(cat).SetMethod("GET").SetDescription("").SetEndpoint("/test").SaveX(ctx)
	bad := db.ApiUsage.Create().SetID("000").SetUserId(u.ID).SetApiId(a.ID).SetStatus("reserved").SetCredits(5).SaveX(ctx)
	// Place the valid refund on the next page, behind the malformed row.
	for i := range 99 {
		db.ApiUsage.Create().SetID(fmt.Sprintf("00x%03d", i)).SetUserId(u.ID).SetApiId(a.ID).SetStatus("reserved").SetCredits(0).SetCreatedAt(time.Now().Add(time.Hour)).SaveX(ctx)
	}
	s := gateway.NewEntAccountant(db)
	r, err := s.Reserve(ctx, gateway.CreditRequest{UserID: u.ID, APIID: a.ID, Credits: 8})
	if err != nil {
		t.Fatal(err)
	}
	for _, want := range []int{1, 0} {
		n, e := s.RecoverExpired(ctx, time.Now().Add(time.Hour))
		if n != want || e == nil || db.ApiUsage.GetX(ctx, bad.ID).Status != "reserved" || db.ApiUsage.GetX(ctx, r.ID).Status != "failed" || db.User.GetX(ctx, u.ID).Credits != 100 {
			t.Fatal(n, e, db.User.GetX(ctx, u.ID).Credits)
		}
	}
}
