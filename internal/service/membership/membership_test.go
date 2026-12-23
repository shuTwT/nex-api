package membership

import (
	"context"

	"path/filepath"
	"sync"
	"testing"
	"time"

	"entgo.io/ent/dialect"
	_ "github.com/mattn/go-sqlite3"
	"github.com/shuTwT/nex-api/ent"
	"github.com/shuTwT/nex-api/ent/subscription"
)

type fixedClock struct{ now time.Time }

func (c fixedClock) Now() time.Time { return c.now }

func TestRedemptionService_redeem_concurrentlyClaimsCodeOnce(t *testing.T) {
	client, now := newMembershipClient(t)
	seedMembershipUser(t, client, "user-1", 100)
	if _, err := client.RedemptionCode.Create().SetID("code-1").SetCode("ONCEONLY").SetType("quota").SetCredits(50).SetCreatedBy("admin").SetCreatedAt(now).SetUpdatedAt(now).Save(context.Background()); err != nil {
		t.Fatal(err)
	}
	service, err := NewRedemptionService(client, fixedClock{now})
	if err != nil {
		t.Fatal(err)
	}
	const attempts = 12
	results := make(chan error, attempts)
	var wg sync.WaitGroup
	for range attempts {
		wg.Add(1)
		go func() {
			defer wg.Done()
			_, err := service.Redeem(context.Background(), "user-1", "onceonly")
			results <- err
		}()
	}
	wg.Wait()
	close(results)
	successes := 0
	for err := range results {
		if err == nil {
			successes++
		}
	}
	if successes != 1 {
		t.Fatalf("successful redemptions = %d", successes)
	}
	user, err := client.User.Get(context.Background(), "user-1")
	if err != nil {
		t.Fatal(err)
	}
	entry := client.CreditLedger.Query().OnlyX(t.Context())
	if entry.Kind != "redemption" || entry.Reference != "code-1" || entry.Credits != 50 {
		t.Fatal(entry)
	}
	if user.Credits != 150 {
		t.Fatalf("credits = %d", user.Credits)
	}
	code, err := client.RedemptionCode.Get(context.Background(), "code-1")
	if err != nil {
		t.Fatal(err)
	}
	if !code.IsUsed || code.UsedBy != "user-1" {
		t.Fatalf("code usage = %+v", code)
	}
	audits, err := client.AuditLog.Query().Count(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if audits != 1 {
		t.Fatalf("audit events = %d", audits)
	}
}

func TestRedemptionService_subscriptionRedeemGrantsPlanCredits(t *testing.T) {
	client, now := newMembershipClient(t)
	seedMembershipUser(t, client, "user-1", 100)
	seedPlan(t, client, "plan-1", "Starter", 25, 1, "month")
	if _, err := client.RedemptionCode.Create().SetID("code-1").SetCode("SUBONLY").SetType("subscription").SetPlanId("plan-1").SetPlanName("Starter").SetCreatedBy("admin").SetCreatedAt(now).SetUpdatedAt(now).Save(context.Background()); err != nil {
		t.Fatal(err)
	}
	service, err := NewRedemptionService(client, fixedClock{now})
	if err != nil {
		t.Fatal(err)
	}
	result, err := service.Redeem(context.Background(), "user-1", "subonly")
	if err != nil {
		t.Fatal(err)
	}
	if result.Type != "subscription" {
		t.Fatalf("result type = %q", result.Type)
	}
	user, err := client.User.Get(context.Background(), "user-1")
	if err != nil {
		t.Fatal(err)
	}
	sub := client.Subscription.Query().OnlyX(t.Context())
	entry := client.CreditLedger.GetX(t.Context(), "grant:"+sub.ID)
	if entry.Credits != 25 || entry.SubscriptionId != sub.ID || entry.Source != "Starter" {
		t.Fatal(entry)
	}
	if user.Credits != 100 || sub.RemainingCredits != 25 {
		t.Fatalf("credits = %d", user.Credits)
	}
	active, err := client.Subscription.Query().Where(subscription.UserId("user-1"), subscription.IsActive(true)).Count(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if active != 1 {
		t.Fatalf("active subscriptions = %d", active)
	}
}

func newMembershipClient(t *testing.T) (*ent.Client, time.Time) {
	t.Helper()
	path := filepath.Join(t.TempDir(), "membership.db")
	client, err := ent.Open(dialect.SQLite, path+"?_busy_timeout=5000&_fk=1")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = client.Close() })
	if err := client.Schema.Create(t.Context()); err != nil {
		t.Fatal(err)
	}
	return client, time.Date(2026, 7, 31, 12, 0, 0, 0, time.UTC)
}
func seedMembershipUser(t *testing.T, client *ent.Client, id string, credits int) {
	t.Helper()
	now := time.Date(2026, 7, 31, 12, 0, 0, 0, time.UTC)
	if _, err := client.User.Create().SetID(id).SetName(id).SetEmail(id + "@example.com").SetUsername(id).SetPassword("redacted").SetRole("user").SetCredits(credits).SetCreatedAt(now).SetUpdatedAt(now).Save(context.Background()); err != nil {
		t.Fatal(err)
	}
}
func seedPlan(t *testing.T, client *ent.Client, id, title string, credits, duration int, unit string) {
	t.Helper()
	now := time.Date(2026, 7, 31, 12, 0, 0, 0, time.UTC)
	if _, err := client.SubscriptionPlan.Create().SetID(id).SetTitle(title).SetPrice(10).SetTotalCredits(credits).SetSortOrder(0).SetValidityDuration(duration).SetValidityUnit(unit).SetCreditResetCycle("month").SetIsActive(true).SetCreatedAt(now).SetUpdatedAt(now).Save(context.Background()); err != nil {
		t.Fatal(err)
	}
}

func TestRedeemFrozenPlan(t *testing.T) {
	ctx := t.Context()
	db, now := newMembershipClient(t)
	seedMembershipUser(t, db, "u", 100)
	seedPlan(t, db, "p", "Starter", 25, 1, "month")
	db.SubscriptionPlan.UpdateOneID("p").SetQpsLimit(8).ExecX(ctx)
	svc, _ := NewRedemptionService(db, fixedClock{now})
	if _, err := svc.CreateBatch(ctx, "u", RedemptionCreateInput{Type: "subscription", Count: 2, PlanID: "p"}); err != nil {
		t.Fatal(err)
	}
	codes := db.RedemptionCode.Query().AllX(ctx)
	db.SubscriptionPlan.UpdateOneID("p").SetTitle("Other").SetQpsLimit(1).SetTotalCredits(3).SetValidityDuration(4).ExecX(ctx)
	for i, code := range codes {
		if i == 1 {
			plans, _ := NewPlanService(db)
			if err := plans.Delete(ctx, "u", "p"); err != nil {
				t.Fatal(err)
			}
		}
		result, err := svc.Redeem(ctx, "u", code.Code)
		if err != nil || result.Message != "兑换成功！获得 Starter 订阅" {
			t.Fatal(result, err)
		}
	}
	rows := db.Subscription.Query().AllX(ctx)
	if len(rows) != 2 {
		t.Fatal(len(rows))
	}
	for _, s := range rows {
		if s.PlanName != "Starter" || s.Credits != 25 || s.QpsLimit != 8 || !s.EndDate.Equal(now.AddDate(0, 1, 0)) {
			t.Fatal(s)
		}
	}
}
