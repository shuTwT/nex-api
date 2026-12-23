package payment

import (
	"context"
	"encoding/json"
	"testing"
	"time"

	"github.com/shuTwT/nex-api/internal/infra/pay"
)

func TestRechargeDecimalCredits(t *testing.T) {
	for _, tc := range []struct {
		amount, price float64
		want          int
	}{
		{10.1, 0.1, 101}, {10.29, 0.01, 1029}, {10.19, 0.1, 101}, {10, 0.003, 3333}, {1, 1e-7, 10000000},
		{10.001, 0.01, 0}, {0.01, 1, 0}, {10, 0, 0}, {10, -1, 0}, {1, 1e-30, 0},
	} {
		got, valid := rechargeCredits(tc.amount, tc.price)
		if got != tc.want || valid != (tc.want > 0) {
			t.Errorf("%v / %v: got %d, %t, want %d", tc.amount, tc.price, got, valid, tc.want)
		}
	}
}

func TestRechargeRejectsWrongPreviewAndGrantsOnce(t *testing.T) {
	ctx := t.Context()
	db := newPaymentTestClient(t)
	db.SystemSetting.Create().SetKey("creditPrice").SetValue("0.10").SetCategory("payment").SaveX(ctx)
	s, err := NewServiceWithProviders(db, []pay.Provider{pay.NewMockProvider(pay.MockPaymentConfiguration{Enabled: true})})
	if err != nil {
		t.Fatal(err)
	}
	for _, n := range []int{100, 102} {
		if _, err := s.CreateRechargePayment(ctx, "u-1", 10.10, n, pay.PaymentMethodMock, ""); err == nil {
			t.Fatalf("accepted %d credits", n)
		}
	}
	if db.Payment.Query().ExistX(ctx) {
		t.Fatal("invalid preview created a payment")
	}
	order, err := s.CreateRechargePayment(ctx, "u-1", 10.10, 101, pay.PaymentMethodMock, "")
	if err != nil {
		t.Fatal(err)
	}
	for range 2 {
		_, err = s.applyCallback(ctx, pay.PaymentMethodMock, pay.ProviderCallback{OutTradeNo: order.OutTradeNo, Status: pay.PaymentStatePaid, HasAmount: true, Amount: 10.10, Currency: "CNY", PaidAt: time.Now(), CallbackKey: "top-up"})
		if err != nil {
			t.Fatal(err)
		}
	}
	entry := db.CreditLedger.Query().OnlyX(ctx)
	if entry.Kind != "recharge" || entry.Reference != order.OutTradeNo || entry.Credits != 101 {
		t.Fatal(entry)
	}
	if got := db.User.GetX(ctx, "u-1").Credits; got != 1101 {
		t.Fatalf("credits = %d", got)
	}
}

func TestSubscriptionSettlesAtOrderTerms(t *testing.T) {
	for _, change := range []string{"edit", "delete"} {
		t.Run(change, func(t *testing.T) {
			ctx := t.Context()
			db := newPaymentTestClient(t)
			s, err := NewServiceWithProviders(db, []pay.Provider{pay.NewMockProvider(pay.MockPaymentConfiguration{Enabled: true})})
			if err != nil {
				t.Fatal(err)
			}
			plan := db.SubscriptionPlan.Create().SetTitle("Original").SetPrice(10).SetTotalCredits(100).SetQpsLimit(20).SetValidityDuration(30).SetValidityUnit("day").SaveX(ctx)
			order, err := s.CreateSubscriptionPayment(ctx, "u-1", plan.ID, pay.PaymentMethodMock, "")
			if err != nil {
				t.Fatal(err)
			}
			var meta paymentMetadata
			if err := json.Unmarshal([]byte(db.Payment.GetX(ctx, order.PaymentID).Metadata), &meta); err != nil || meta.PlanSnapshot == nil || meta.PlanID != plan.ID {
				t.Fatalf("order snapshot: %+v, %v", meta, err)
			}
			view, err := s.GetPayment(ctx, order.OutTradeNo)
			if err != nil || view.PlanName != "Original" || view.PlanSnapshot == nil || view.PlanSnapshot.TotalCredits != 100 {
				t.Fatalf("payment view %+v: %v", view, err)
			}
			wantID := plan.ID
			if change == "edit" {
				db.SubscriptionPlan.UpdateOneID(plan.ID).SetTitle("New").SetPrice(30).SetTotalCredits(20).SetQpsLimit(2).SetValidityDuration(7).SetValidityUnit("week").SetIsActive(false).ExecX(ctx)
			} else {
				db.SubscriptionPlan.DeleteOneID(plan.ID).ExecX(ctx)
				wantID = ""
			}
			for range 2 {
				p, err := s.applyCallback(ctx, pay.PaymentMethodMock, pay.ProviderCallback{OutTradeNo: order.OutTradeNo, Status: pay.PaymentStatePaid, HasAmount: true, Amount: 10, Currency: "CNY", PaidAt: time.Now(), CallbackKey: "subscribe"})
				if err != nil || p.Status != "paid" {
					t.Fatalf("payment: %+v, %v", p, err)
				}
			}
			sub := db.Subscription.Query().OnlyX(ctx)
			if sub.PaymentId != order.PaymentID || sub.PlanId != wantID || sub.PlanName != "Original" || sub.Price != 10 || sub.Credits != 100 || sub.RemainingCredits != 100 || sub.QpsLimit != 20 || !sub.EndDate.Equal(sub.StartDate.AddDate(0, 0, 30)) {
				t.Fatalf("grant: %+v", sub)
			}
		})
	}
}

func TestOrderAndLedgerScope(t *testing.T) {
	ctx := t.Context()
	db := newPaymentTestClient(t)
	s, _ := NewService(db, "")
	for _, state := range []string{"paid", "pending"} {
		db.Payment.Create().SetUserId("u-1").SetOutTradeNo(state).SetMethod("mock").SetAmount(5).SetCurrency("CNY").SetStatus("pending").SetMetadata(`{"type":"recharge","credits":50}`).SetCreatedAt(time.Now().Add(-time.Minute)).SetUpdatedAt(time.Now().Add(-time.Minute)).SaveX(ctx)
	}
	if _, err := s.applyCallback(ctx, pay.PaymentMethodMock, pay.ProviderCallback{OutTradeNo: "paid", Status: pay.PaymentStatePaid, HasAmount: true, Amount: 5, Currency: "CNY", PaidAt: time.Now(), CallbackKey: "scope"}); err != nil {
		t.Fatal(err)
	}
	orders, n, err := s.Orders(ctx, "u-1", "paid", 1, 10)
	if err != nil || n != 1 || len(orders) != 1 || orders[0].Credits != 50 {
		t.Fatalf("orders %+v %d %v", orders, n, err)
	}
	rows, n, err := s.Ledger(ctx, "u-1", 1, 10)
	if err != nil || n != 1 || len(rows) != 1 || rows[0].Credits != 50 {
		t.Fatalf("ledger %+v %d %v", rows, n, err)
	}
	if _, n, err = s.Ledger(ctx, "other", 1, 10); err != nil || n != 0 {
		t.Fatalf("scope %d %v", n, err)
	}
}

func TestHistoricalSubscriptionTitle(t *testing.T) {
	ctx := t.Context()
	db := newPaymentTestClient(t)
	s, _ := NewService(db, "")
	plan := db.SubscriptionPlan.Create().SetTitle("原始套餐").SetPrice(0).SetTotalCredits(80).SetQpsLimit(5).SetValidityDuration(7).SetValidityUnit("day").SetIsActive(true).SaveX(ctx)
	order, err := s.CreateSubscriptionPayment(ctx, "u-1", plan.ID, pay.PaymentMethodFree, "")
	if err != nil {
		t.Fatal(err)
	}
	db.SubscriptionPlan.UpdateOneID(plan.ID).SetTitle("已改名").ExecX(ctx)
	view, err := s.GetPayment(ctx, order.OutTradeNo)
	if err != nil || view.PlanSnapshot == nil || view.PlanSnapshot.Title != "原始套餐" || view.PlanSnapshot.QPSLimit != 5 || view.PlanSnapshot.TotalCredits != 80 {
		t.Fatalf("free snapshot: %+v %v", view, err)
	}
	db.Payment.UpdateOneID(order.PaymentID).SetMetadata(`{"type":"subscription"}`).ExecX(ctx)
	for _, read := range []func(context.Context, string) (PaymentView, error){s.GetPayment, s.QueryPayment} {
		v, err := read(ctx, order.OutTradeNo)
		if err != nil || v.PlanName != "原始套餐" || v.PlanSnapshot != nil {
			t.Fatalf("historical title: %+v %v", v, err)
		}
	}
	rows, n, err := s.Orders(ctx, "u-1", "paid", 1, 10)
	if err != nil || n != 1 || len(rows) != 1 || rows[0].PlanName != "原始套餐" {
		t.Fatal(rows, n, err)
	}
}
