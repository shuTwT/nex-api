package gateway_test

import (
	"errors"
	"log/slog"
	"testing"
	"time"

	"github.com/shuTwT/nex-api/internal/infra/config"
	"github.com/shuTwT/nex-api/internal/infra/database"
	"github.com/shuTwT/nex-api/internal/infra/database/redistest"
	"github.com/shuTwT/nex-api/internal/service/accounts"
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
