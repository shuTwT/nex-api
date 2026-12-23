package credits_test

import (
	"strings"
	"testing"
	"time"

	_ "github.com/mattn/go-sqlite3"
	"github.com/shuTwT/nex-api/ent/enttest"
	"github.com/shuTwT/nex-api/internal/service/credits"
	"github.com/shuTwT/nex-api/internal/service/gateway"
)

func TestCreditReconciliation(t *testing.T) {
	ctx := t.Context()
	db := enttest.Open(t, "sqlite3", "file:"+t.TempDir()+"/credits.db?_fk=1")
	defer db.Close()
	u := db.User.Create().SetEmail("u@example.org").SetUsername("user").SetPassword("unused").SetCredits(10).SaveX(ctx)
	cat := db.ApiCategory.Create().SetName("Tools").SetDescription("").SaveX(ctx)
	api := db.Api.Create().SetName("Test").SetAlias("test").SetCategory(cat).SetMethod("GET").SetDescription("").SetEndpoint("/test").SaveX(ctx)
	tx, err := db.Tx(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if err := credits.InitialBalance(ctx, tx, u); err != nil {
		t.Fatal(err)
	}
	plan := tx.SubscriptionPlan.Create().SetTitle("trial").SetTotalCredits(3).SetPrice(1).SetValidityDuration(1).SetValidityUnit("day").SaveX(ctx)
	sub, err := credits.Grant(ctx, tx, u.ID, plan, 0, time.Now(), nil)
	if err != nil {
		t.Fatal(err)
	}
	if err = tx.Commit(); err != nil {
		t.Fatal(err)
	}
	a := gateway.NewEntAccountant(db)
	r, err := a.Reserve(ctx, gateway.CreditRequest{APIID: api.ID, UserID: u.ID, Credits: 6})
	if err != nil {
		t.Fatal(err)
	}
	if err = credits.Reconcile(ctx, db, time.Now()); err != nil {
		t.Fatal(err)
	}
	if err = a.Refund(ctx, r); err != nil {
		t.Fatal(err)
	}
	if err = credits.Reconcile(ctx, db, time.Now()); err != nil {
		t.Fatal(err)
	}
	db.User.UpdateOneID(u.ID).SetCredits(1).ExecX(ctx)
	db.Subscription.UpdateOneID(sub.ID).SetRemainingCredits(2).ExecX(ctx)
	db.Payment.Create().SetUserId(u.ID).SetStatus("paid").SetMethod("mock").SetAmount(1).SetOutTradeNo("broken").SetMetadata(`{"type":"recharge","credits":1}`).SaveX(ctx)
	db.CreditAllocation.Update().SetCredits(4).ExecX(ctx)
	err = credits.Reconcile(ctx, db, time.Now())
	if err == nil {
		t.Fatal("missed discrepancies")
	}
	for _, key := range []string{"wallet", "subscription", "recharge", "allocation", "debit", "refund"} {
		if !strings.Contains(err.Error(), key) {
			t.Error(key, err)
		}
	}
	if db.User.GetX(ctx, u.ID).Credits != 1 {
		t.Fatal("audit changed balance")
	}
}

func TestReconcilePlanTermsAndScheduledExpiry(t *testing.T) {
	ctx := t.Context()
	db := enttest.Open(t, "sqlite3", "file:"+t.TempDir()+"/terms.db?_fk=1")
	defer db.Close()
	u := db.User.Create().SetEmail("user@example.org").SetUsername("test").SetPassword("unused").SetCredits(0).SaveX(ctx)
	start := time.Date(2026, 1, 31, 12, 0, 0, 123456789, time.UTC)
	o := db.Payment.Create().SetUserId(u.ID).SetStatus("paid").SetMethod("mock").SetAmount(10).SetOutTradeNo("order").SetMetadata(`{"type":"subscription","planSnapshot":{"title":"A","totalCredits":25,"qpsLimit":2,"validityDuration":1,"validityUnit":"month"}}`).SaveX(ctx)
	tx, err := db.Tx(ctx)
	if err != nil {
		t.Fatal(err)
	}
	plan := tx.SubscriptionPlan.Create().SetTitle("A").SetQpsLimit(2).SetTotalCredits(25).SetPrice(10).SetValidityDuration(1).SetValidityUnit("month").SaveX(ctx)
	sub, err := credits.Grant(ctx, tx, u.ID, plan, 10, start, &o.ID)
	if err != nil {
		t.Fatal(err)
	}
	if err := tx.Commit(); err != nil {
		t.Fatal(err)
	}
	now := start.Add(time.Hour)
	for _, at := range []time.Time{now, sub.EndDate} {
		if err := credits.Reconcile(ctx, db, at); err != nil {
			t.Fatal(err)
		}
	}
	db.CreditLedger.UpdateOneID("expiry:" + sub.ID).SetAtMicros(sub.EndDate.UnixMilli() * 1000).ExecX(ctx)
	if err := credits.Reconcile(ctx, db, now); err != nil {
		t.Fatal(err)
	}
	db.CreditLedger.UpdateOneID("expiry:" + sub.ID).SetAtMicros(start.UnixMicro()).ExecX(ctx)
	db.Payment.UpdateOneID(o.ID).SetMetadata(`{"type":"subscription","planSnapshot":{"title":"B","totalCredits":50,"qpsLimit":8,"validityDuration":2,"validityUnit":"month"}}`).ExecX(ctx)
	err = credits.Reconcile(ctx, db, now)
	for _, kind := range []string{"expiry-time", "visible", "plan-credits", "plan-qps", "plan-name", "plan-end"} {
		if err == nil || !strings.Contains(err.Error(), kind) {
			t.Fatal(kind, err)
		}
	}
}

func TestReconcileRefundAfterExpiry(t *testing.T) {
	ctx := t.Context()
	db := enttest.Open(t, "sqlite3", "file:"+t.TempDir()+"/late.db?_fk=1")
	defer db.Close()
	u := db.User.Create().SetEmail("late@example.org").SetUsername("late").SetPassword("unused").SetCredits(0).SaveX(ctx)
	cat := db.ApiCategory.Create().SetName("Tools").SetDescription("").SaveX(ctx)
	api := db.Api.Create().SetName("Test").SetAlias("test").SetCategory(cat).SetMethod("GET").SetDescription("").SetEndpoint("/test").SaveX(ctx)
	start := time.Now().UTC().Add(-48 * time.Hour)
	tx, err := db.Tx(ctx)
	if err != nil {
		t.Fatal(err)
	}
	plan := tx.SubscriptionPlan.Create().SetTitle("expired").SetTotalCredits(10).SetPrice(1).SetValidityDuration(1).SetValidityUnit("day").SaveX(ctx)
	if _, err = credits.Grant(ctx, tx, u.ID, plan, 1, start, nil); err != nil {
		t.Fatal(err)
	}
	usage := tx.ApiUsage.Create().SetUserId(u.ID).SetApiId(api.ID).SetStatus("reserved").SetCredits(4).SetCreatedAt(start.Add(time.Hour)).SaveX(ctx)
	if err = credits.Reserve(ctx, tx, usage, usage.CreatedAt); err != nil {
		t.Fatal(err)
	}
	tx.ApiUsage.UpdateOneID(usage.ID).SetStatus("failed").ExecX(ctx)
	if err = credits.Refund(ctx, tx, usage.ID); err != nil {
		t.Fatal(err)
	}
	if err = tx.Commit(); err != nil {
		t.Fatal(err)
	}
	if err = credits.Reconcile(ctx, db, time.Now()); err != nil {
		t.Fatal(err)
	}
}

func TestRunHistoryPreservesDifferences(t *testing.T) {
	ctx := t.Context()
	db := enttest.Open(t, "sqlite3", "file:"+t.TempDir()+"/history.db?_fk=1")
	defer db.Close()
	u := db.User.Create().SetUsername("history").SetEmail("history@example.org").SetPassword("unused").SetCredits(8).SaveX(ctx)
	if err := credits.RunReconciliation(ctx, db); err == nil {
		t.Fatal("expected discrepancy")
	}
	diff := db.CreditReconciliation.Query().OnlyX(ctx)
	if diff.Discrepancies != 1 || diff.Status != "difference" || !strings.Contains(diff.Details, u.ID) {
		t.Fatal(diff)
	}
	db.User.UpdateOneID(u.ID).SetCredits(0).ExecX(ctx)
	if err := credits.RunReconciliation(ctx, db); err != nil {
		t.Fatal(err)
	}
	if db.CreditReconciliation.Query().CountX(ctx) != 2 || db.CreditReconciliation.GetX(ctx, diff.ID).Details != diff.Details {
		t.Fatal("old report overwritten")
	}
}
