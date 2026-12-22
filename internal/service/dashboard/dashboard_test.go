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
