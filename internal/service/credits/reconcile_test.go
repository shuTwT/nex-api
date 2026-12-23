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
