package dashboard

import (
	"context"
	"path/filepath"
	"testing"
	"time"

	"entgo.io/ent/dialect"
	_ "github.com/mattn/go-sqlite3"
	"github.com/shuTwT/nex-api/ent"
)

func TestMonthlyCreditsUsedReturnsZeroWhenNoUsageExists(t *testing.T) {
	ctx := context.Background()
	client, err := ent.Open(dialect.SQLite, "file:"+filepath.Join(t.TempDir(), "dashboard.db")+"?_fk=1")
	if err != nil {
		t.Fatalf("open database: %v", err)
	}
	t.Cleanup(func() { _ = client.Close() })
	if err := client.Schema.Create(ctx); err != nil {
		t.Fatalf("create schema: %v", err)
	}
	credits, err := monthlyCreditsUsed(ctx, client, "new-user", time.Now())
	if err != nil {
		t.Fatalf("sum monthly credits: %v", err)
	}
	if credits != 0 {
		t.Fatalf("monthly credits = %d, want 0", credits)
	}
}

func TestUsageCreditsAndCalendarBoundaries(t *testing.T) {
	ctx := t.Context()
	db, err := ent.Open(dialect.SQLite, "file:"+filepath.Join(t.TempDir(), "usage.db")+"?_fk=1")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	if err := db.Schema.Create(ctx); err != nil {
		t.Fatal(err)
	}
	u := db.User.Create().SetUsername("alice").SetEmail("alice@example.com").SetPassword("test").SetCredits(42).SaveX(ctx)
	cat := db.ApiCategory.Create().SetName("Tools").SetDescription("").SaveX(ctx)
	item := db.Api.Create().SetName("Test").SetAlias("test").SetCategory(cat).SetMethod("GET").SetDescription("").SetEndpoint("/test").SetPricing(50).SaveX(ctx)
	now := time.Date(2026, 12, 23, 12, 0, 0, 0, time.Local)
	s := Service{db: db}
	empty, err := s.usageAt(ctx, u.ID, now)
	if err != nil || empty.TotalCreditsSpent != 0 {
		t.Fatalf("empty %v %v", empty, err)
	}
	for _, row := range []struct {
		days, price int
		status      string
	}{{0, 3, "success"}, {0, 0, "success"}, {0, 7, "failed"}, {0, 7, "reserved"}, {6, 4, "success"}, {7, 5, "success"}, {29, 6, "success"}, {30, 8, "success"}} {
		db.ApiUsage.Create().SetUserId(u.ID).SetApiId(item.ID).SetStatus(row.status).SetCredits(row.price).SetCreatedAt(now.AddDate(0, 0, -row.days)).SaveX(ctx)
	}
	got, err := s.usageAt(ctx, u.ID, now)
	if err != nil || got.TotalUsage != 6 || got.TotalCreditsSpent != 26 || got.TodayCredits != 3 || got.Last7DaysCredits != 7 || got.Last30DaysCredits != 18 || got.TodayHourlyCredits[12] != 3 || got.DailyCredits[0] != 6 {
		t.Fatalf("usage %v %v", got, err)
	}
}

func TestUsageRankingsAndSubscription(t *testing.T) {
	ctx := t.Context()
	db, err := ent.Open(dialect.SQLite, "file:"+filepath.Join(t.TempDir(), "rankings.db")+"?_fk=1")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	if err := db.Schema.Create(ctx); err != nil {
		t.Fatal(err)
	}
	now := time.Date(2026, 12, 23, 12, 0, 0, 0, time.Local)
	for _, id := range []string{"alice", "bob"} {
		db.User.Create().SetID(id).SetUsername(id).SetEmail(id + "@example.com").SetPassword("test").SaveX(ctx)
	}
	cat := db.ApiCategory.Create().SetName("Utilities").SetDescription("").SaveX(ctx)
	for _, id := range []string{"weather", "map"} {
		db.Api.Create().SetID(id).SetName(id).SetAlias(id).SetCategory(cat).SetMethod("GET").SetDescription("").SetEndpoint("/" + id).SetPricing(999).SaveX(ctx)
	}
	for _, id := range []string{"app", "worker"} {
		db.ApiToken.Create().SetID(id).SetUserId("alice").SetName(id + " key").SetToken("test-" + id).SetPermissions("read").SaveX(ctx)
	}
	db.Subscription.Create().SetUserId("alice").SetPlanName("Pro").SetCredits(100).SetRemainingCredits(19).SetPrice(10).SetStartDate(now.AddDate(0, 0, -40).UTC()).SetEndDate(now.AddDate(0, 0, 1)).SetIsActive(true).SaveX(ctx)
	for _, r := range []struct {
		owner, api, key, status string
		days, credits           int
	}{
		{"alice", "weather", "app", "success", 0, 10}, {"alice", "map", "worker", "success", 6, 8}, {"alice", "map", "app", "success", 6, 1},
		{"alice", "map", "worker", "success", 7, 30}, {"alice", "map", "", "success", 29, 9}, {"alice", "weather", "deleted", "success", 10, 3},
		{"alice", "weather", "worker", "success", 30, 20}, {"alice", "weather", "worker", "success", 41, 1000},
		{"alice", "map", "worker", "reserved", 0, 100}, {"alice", "map", "worker", "failed", 0, 100}, {"alice", "map", "worker", "success", 0, 0}, {"bob", "weather", "", "success", 0, 500},
	} {
		b := db.ApiUsage.Create().SetUserId(r.owner).SetApiId(r.api).SetStatus(r.status).SetCredits(r.credits).SetCreatedAt(now.AddDate(0, 0, -r.days))
		if r.key != "" {
			b.SetTokenId(r.key)
		}
		b.SaveX(ctx)
	}
	s := Service{db: db}
	got, err := s.usageAt(ctx, "alice", now)
	if err != nil {
		t.Fatal(err)
	}
	if len(got.Subscriptions) != 1 || got.Subscriptions[0].Spent != 81 || got.Subscriptions[0].Credits != 100 || got.Last7DaysCredits != 19 || got.Last30DaysCredits != 61 {
		t.Fatalf("summary: %+v", got)
	}
	a, b := got.APIs.Last7Days, got.APIs.Last30Days
	if len(a) != 2 || a[0].Name != "weather" || a[0].Credits != 10 || a[1].Calls != 2 || len(b) != 2 || b[0].Name != "map" || b[0].Credits != 48 {
		t.Fatalf("APIs: %+v", got.APIs)
	}
	a, b = got.Tokens.Last7Days, got.Tokens.Last30Days
	if len(a) != 2 || a[0].Name != "app key" || a[0].Credits != 11 || len(b) != 4 || b[0].Name != "worker key" || b[0].Credits != 38 || b[2].Name != "未记录密钥" || b[3].Name != "已删除密钥" {
		t.Fatalf("tokens: %+v", got.Tokens)
	}
	expired, err := s.usageAt(ctx, "alice", now.AddDate(0, 0, 2))
	if err != nil || len(expired.Subscriptions) != 0 {
		t.Fatalf("expired %v %v", expired.Subscriptions, err)
	}
}

func TestOverviewScopes(t *testing.T) {
	ctx := t.Context()
	db, err := ent.Open(dialect.SQLite, "file:"+filepath.Join(t.TempDir(), "overview.db")+"?_fk=1")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	if err := db.Schema.Create(ctx); err != nil {
		t.Fatal(err)
	}
	now := time.Date(2026, 12, 1, 1, 0, 0, 0, time.FixedZone("SGT", 8*3600))
	yesterday := now.AddDate(0, 0, -1)
	for _, id := range []string{"a", "b"} {
		db.User.Create().SetID(id).SetUsername("user-" + id).SetEmail(id + "@example.com").SetPassword("test").SetCreatedAt(now.UTC()).SaveX(ctx)
	}
	cat := db.ApiCategory.Create().SetName("Tools").SetDescription("").SaveX(ctx)
	item := db.Api.Create().SetName("Test").SetAlias("test").SetCategory(cat).SetMethod("GET").SetDescription("").SetEndpoint("/test").SetPricing(50).SaveX(ctx)
	for _, r := range []struct {
		id, status string
		credits    int
		when       time.Time
	}{{"a", "success", 8, yesterday}, {"a", "reserved", 20, now}, {"a", "success", 2, now.UTC()}, {"b", "success", 12, now}, {"b", "failed", 8, now}} {
		db.ApiUsage.Create().SetUserId(r.id).SetApiId(item.ID).SetStatus(r.status).SetCredits(r.credits).SetCreatedAt(r.when).SaveX(ctx)
	}
	db.Subscription.Create().SetUserId("a").SetPlanName("Pro").SetCredits(100).SetRemainingCredits(90).SetPrice(10).SetStartDate(yesterday).SetEndDate(now.Add(time.Hour)).SetIsActive(true).SaveX(ctx)
	db.Ticket.Create().SetUserId("b").SetCategory("api").SetSubject("test").SetStatus("pending").SaveX(ctx)
	for _, id := range []string{"paid", "mock", "old", "pending", "expired"} {
		b := db.Payment.Create().SetUserId("b").SetOutTradeNo(id).SetMethod("alipay").SetAmount(12.34)
		switch id {
		case "paid":
			b.SetStatus("paid").SetPaidAt(now.UTC())
		case "mock":
			b.SetStatus("paid").SetMethod("mock").SetPaidAt(now)
		case "old":
			b.SetStatus("paid").SetPaidAt(yesterday)
		case "expired":
			b.SetExpiredAt(yesterday)
		case "pending":
			b.SetExpiredAt(now.Add(time.Hour))
		}
		b.SaveX(ctx)
	}
	s := Service{db: db}
	me, err := s.overviewAt(ctx, "a", false, now)
	if err != nil {
		t.Fatal(err)
	}
	if me.Platform != nil || me.Personal.MonthCredits != 2 || len(me.Personal.Subscriptions) != 1 || me.Personal.Subscriptions[0].Spent != 10 || me.Days[6].Calls != 1 || len(me.Recent) != 3 || me.APIs[0].Value != 2 {
		t.Fatalf("personal %+v %+v", me, me.Personal)
	}
	all, err := s.overviewAt(ctx, "a", true, now)
	if err != nil {
		t.Fatal(err)
	}
	p := all.Platform
	d := all.Days[6]
	if all.Personal != nil || p.ActiveUsers != 2 || p.NewUsers != 2 || p.Users != 2 || p.PendingOrders != 1 || p.PendingTickets != 1 || p.MonthRevenueCents != 1234 || d.RevenueCents != 1234 || all.Days[5].RevenueCents != 1234 || d.Success != 2 || d.Calls != 3 || d.Credits != 14 || all.APIs[0].Name != "Test" || p.TopUsers[0].Name != "user-b" || len(all.Recent) != 1 || all.Recent[0].Status != "failed" {
		t.Fatalf("platform %+v %+v", all, p)
	}
}
