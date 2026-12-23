package payment

import (
	"testing"
	"time"

	"github.com/shuTwT/nex-api/internal/infra/pay"
	"github.com/shuTwT/nex-api/internal/service/gateway"
)

func TestLedgerLifecycle(t *testing.T) {
	ctx := t.Context()
	db := newPaymentTestClient(t)
	start := time.Now().UTC().Add(-time.Hour).Truncate(time.Second)
	service, _ := NewService(db, "", fixedClock{start})
	plan := db.SubscriptionPlan.Create().SetTitle("Trial").SetPrice(0).SetTotalCredits(10).SetValidityDuration(1).SetValidityUnit("day").SetIsActive(true).SaveX(ctx)
	order, err := service.CreateSubscriptionPayment(ctx, "u-1", plan.ID, pay.PaymentMethodFree, "")
	if err != nil {
		t.Fatal(err)
	}
	cat := db.ApiCategory.Create().SetName("Tools").SetDescription("").SaveX(ctx)
	api := db.Api.Create().SetName("Test").SetAlias("test").SetCategory(cat).SetMethod("GET").SetDescription("").SetEndpoint("/test").SetPricing(5).SaveX(ctx)
	accountant := gateway.NewEntAccountant(db)
	read := func(n, net int) {
		t.Helper()
		events, count, err := service.Ledger(ctx, "u-1", 1, 100)
		if err != nil || count != n || len(events) != n {
			t.Fatal(events, count, err)
		}
		sum := 0
		for _, r := range events {
			sum += r.Credits
		}
		if sum != net {
			t.Fatalf("net=%d want %d: %v", sum, net, events)
		}
	}
	read(1, 10)
	reserve := func(n int) gateway.CreditReservation {
		t.Helper()
		r, e := accountant.Reserve(ctx, gateway.CreditRequest{UserID: "u-1", APIID: api.ID, Credits: n})
		if e != nil {
			t.Fatal(e)
		}
		return r
	}
	r := reserve(4)
	service.clock = fixedClock{time.Now().Add(time.Minute)}
	read(2, 6)
	if err = accountant.Finalize(ctx, r); err != nil {
		t.Fatal(err)
	}
	read(2, 6)
	r = reserve(9)
	read(4, -3)
	before := time.Now().UnixMicro()
	if err = accountant.Refund(ctx, r); err != nil {
		t.Fatal(err)
	}
	read(6, 6)
	for _, entry := range db.CreditLedger.Query().AllX(ctx) {
		if entry.Kind == "refund" && (entry.AtMicros < before || entry.Estimated) {
			t.Fatal(entry)
		}
	}
	service.clock = fixedClock{start.Add(24 * time.Hour)}
	read(7, 0)
	events, count, err := service.Ledger(ctx, "u-1", 1, 1)
	if err != nil || count != 7 || events[0].Kind != "到期" || events[0].Credits != -6 {
		t.Fatal(events, count, err)
	}
	last, _, err := service.Ledger(ctx, "u-1", 7, 1)
	if err != nil || last[0].Reference != order.PaymentID {
		t.Fatal(last, err)
	}
	if items, total, err := service.Ledger(ctx, "u-1", 8, 1); err != nil || len(items) != 0 || total != 7 {
		t.Fatal(items, total, err)
	}
}

func TestLedgerFailureRollsBackRecharge(t *testing.T) {
	ctx := t.Context()
	db := newPaymentTestClient(t)
	s, _ := NewService(db, "")
	order := db.Payment.Create().SetUserId("u-1").SetOutTradeNo("conflict").SetMethod("mock").SetAmount(5).SetCurrency("CNY").SetStatus("pending").SetMetadata(`{"type":"recharge","credits":50}`).SaveX(ctx)
	db.CreditLedger.Create().SetID("recharge:conflict").SetUserId("u-1").SetKind("recharge").SetSource("通用积分").SetReference("conflict").SetCredits(50).SetAtMicros(time.Now().UnixMicro()).SaveX(ctx)
	_, err := s.applyCallback(ctx, pay.PaymentMethodMock, pay.ProviderCallback{OutTradeNo: order.OutTradeNo, Status: pay.PaymentStatePaid, HasAmount: true, Amount: 5, Currency: "CNY", PaidAt: time.Now(), CallbackKey: "rollback"})
	if err == nil || db.Payment.GetX(ctx, order.ID).Status != "pending" || db.User.GetX(ctx, "u-1").Credits != 1000 || db.CreditLedger.Query().CountX(ctx) != 1 {
		t.Fatal("inconsistent rollback", err)
	}
}
