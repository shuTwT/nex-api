package membership

import (
	"encoding/json"
	"testing"

	"github.com/shuTwT/nex-api/ent/enttest"
	"github.com/shuTwT/nex-api/internal/infra/pay"
	"github.com/shuTwT/nex-api/internal/service/payment"
)

func TestLegacyPendingSubscriptionSurvivesCatalogChanges(t *testing.T) {
	for _, change := range []string{"edit then delete", "delete"} {
		t.Run(change, func(t *testing.T) {
			ctx := t.Context()
			db := enttest.Open(t, "sqlite3", "file:"+t.TempDir()+"/legacy.db?_fk=1")
			t.Cleanup(func() { db.Close() })
			seedMembershipUser(t, db, "u-1", 0)
			seedPlan(t, db, "p1", "Original", 100, 1, "month")
			order := db.Payment.Create().SetUserId("u-1").SetOutTradeNo("legacy").SetMethod("mock").SetStatus("pending").SetAmount(10).SetCurrency("CNY").SetMetadata(`{"type":"subscription","planId":"p1","gateway":"preserve"}`).SaveX(ctx)
			plans, err := NewPlanService(db)
			if err != nil {
				t.Fatal(err)
			}
			if change == "edit then delete" {
				n := 30
				if _, err := plans.Update(ctx, "u-1", "p1", PlanUpdateInput{TotalCredits: &n}); err != nil {
					t.Fatal(err)
				}
			}
			if err := plans.Delete(ctx, "u-1", "p1"); err != nil {
				t.Fatal(err)
			}
			var fields map[string]any
			if err := json.Unmarshal([]byte(db.Payment.GetX(ctx, order.ID).Metadata), &fields); err != nil || fields["gateway"] != "preserve" {
				t.Fatalf("metadata=%v err=%v", fields, err)
			}
			payments, err := payment.NewServiceWithProviders(db, []pay.Provider{pay.NewMockProvider(pay.MockPaymentConfiguration{Enabled: true})})
			if err != nil {
				t.Fatal(err)
			}
			if _, err := payments.HandleCallback(ctx, pay.PaymentMethodMock, pay.ProviderCallbackRequest{Body: []byte(`{"outTradeNo":"legacy","success":true,"amount":10,"currency":"CNY"}`)}); err != nil {
				t.Fatal(err)
			}
			if sub := db.Subscription.Query().OnlyX(ctx); sub.Credits != 100 || sub.PlanName != "Original" || sub.PlanId != "" {
				t.Fatalf("grant: %+v", sub)
			}
		})
	}
}
