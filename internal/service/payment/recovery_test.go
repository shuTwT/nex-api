package payment

import (
	"context"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"testing"
	"time"

	"github.com/shuTwT/nex-api/ent"
	pay "github.com/shuTwT/nex-api/internal/infra/pay"
	"github.com/shuTwT/nex-api/internal/infra/pay/paytest"
)

type recoveryProvider struct {
	recordingProvider
	status   pay.ProviderStatus
	queryErr error
	notice   pay.ProviderCallback
}

func (p *recoveryProvider) Query(context.Context, string) (pay.ProviderStatus, error) {
	return p.status, p.queryErr
}

func (p *recoveryProvider) VerifyCallback(context.Context, pay.ProviderCallbackRequest) (pay.ProviderCallback, error) {
	return p.notice, nil
}

func recoveryFixture(t *testing.T, state string) (*Service, *recoveryProvider, *ent.Payment) {
	t.Helper()
	db := newPaymentTestClient(t)
	order := db.Payment.Create().SetUserId("u-1").SetMethod("alipay").SetOutTradeNo("late").SetAmount(10).SetStatus(state).SetMetadata(`{"type":"recharge","credits":50}`).SaveX(t.Context())
	p := &recoveryProvider{recordingProvider: recordingProvider{method: pay.PaymentMethodAlipay},
		status: pay.ProviderStatus{Status: pay.PaymentStatePaid, TransactionID: "trade", Amount: 10, Currency: "CNY", PaidAt: time.Now().UTC()},
		notice: pay.ProviderCallback{Status: pay.PaymentStatePaid, TransactionID: "trade", OutTradeNo: order.OutTradeNo, Amount: 10, HasAmount: true, Currency: "CNY", CallbackKey: "alipay:trade"}}
	s, err := NewServiceWithProviders(db, []pay.Provider{p})
	if err != nil {
		t.Fatal(err)
	}
	return s, p, order
}

func TestLatePayment(t *testing.T) {
	for _, state := range []string{"cancelled", "expired", "failed"} {
		t.Run(state, func(t *testing.T) {
			ctx := t.Context()
			s, p, o := recoveryFixture(t, state)
			for range 2 {
				v, err := s.HandleCallback(ctx, p.Method(), pay.ProviderCallbackRequest{})
				if err != nil || v.Status != "paid" {
					t.Fatal(v.Status, err)
				}
			}
			if s.client.User.GetX(ctx, o.UserId).Credits != 1050 || s.client.CreditLedger.Query().OnlyX(ctx).Credits != 50 || s.client.Payment.GetX(ctx, o.ID).CallbackVersion != 1 {
				t.Fatal("expected one settlement")
			}
		})
	}
}

func TestQueryClosedOrder(t *testing.T) {
	s, _, o := recoveryFixture(t, "expired")
	v, e := s.QueryPayment(t.Context(), o.OutTradeNo)
	if e != nil || v.Status != "paid" {
		t.Fatal(v.Status, e)
	}
}

func TestCancelAlreadyPaidAtProvider(t *testing.T) {
	s, p, o := recoveryFixture(t, "pending")
	err := s.CancelPayment(t.Context(), o.OutTradeNo)
	if !errors.Is(err, pay.ErrPaymentAlreadyPaid) || len(p.cancelled) != 0 || s.client.Payment.GetX(t.Context(), o.ID).Status != "paid" {
		t.Fatal(err, p.cancelled)
	}
}

func TestLatePaymentRequiresMatchingQuery(t *testing.T) {
	for _, change := range []func(*recoveryProvider){
		func(p *recoveryProvider) { p.status.TransactionID = "other" },
		func(p *recoveryProvider) { p.status.Amount = 9 },
		func(p *recoveryProvider) { p.status.Currency = "USD" },
		func(p *recoveryProvider) { p.status.Status = pay.PaymentStatePending },
		func(p *recoveryProvider) { p.queryErr = errors.New("offline") },
		func(p *recoveryProvider) { p.notice.Amount = 12 },
	} {
		s, p, o := recoveryFixture(t, "expired")
		change(p)
		ctx := t.Context()
		_, err := s.HandleCallback(ctx, p.Method(), pay.ProviderCallbackRequest{})
		if err == nil || s.client.Payment.GetX(ctx, o.ID).Status != "expired" || s.client.CreditLedger.Query().ExistX(ctx) {
			t.Fatal("unexpected settlement", err)
		}
	}
}

func TestConcurrentSubscriptionRecovery(t *testing.T) {
	ctx := t.Context()
	s, p, o := recoveryFixture(t, "cancelled")
	s.client.Payment.UpdateOneID(o.ID).SetMetadata(`{"type":"subscription","planId":"removed","planSnapshot":{"title":"original","totalCredits":25,"validityDuration":1,"validityUnit":"month"}}`).ExecX(ctx)
	const attempts = 8
	results := make(chan error, attempts)
	for i := range attempts {
		go func() {
			if i%2 == 0 {
				_, err := s.QueryPayment(ctx, o.OutTradeNo)
				results <- err
				return
			}
			_, err := s.HandleCallback(ctx, p.Method(), pay.ProviderCallbackRequest{})
			results <- err
		}()
	}
	for range attempts {
		if err := <-results; err != nil {
			t.Error(err)
		}
	}
	sub := s.client.Subscription.Query().OnlyX(ctx)
	if sub.RemainingCredits != 25 || sub.PlanName != "original" || s.client.CreditLedger.Query().CountX(ctx) != 2 || s.client.Payment.GetX(ctx, o.ID).CallbackVersion != 1 {
		t.Fatal("expected one subscription and one scheduled expiry")
	}
}

func TestRecoveryRejectsReusedTransaction(t *testing.T) {
	ctx := t.Context()
	s, p, o := recoveryFixture(t, "expired")
	s.client.Payment.Create().SetUserId(o.UserId).SetMethod(o.Method).SetStatus("paid").SetAmount(o.Amount).SetTransactionId(p.status.TransactionID).SetOutTradeNo("other").SaveX(ctx)
	if _, err := s.QueryPayment(ctx, o.OutTradeNo); err == nil || s.client.CreditLedger.Query().ExistX(ctx) {
		t.Fatal("reused transaction")
	}
}

type closeRaceProvider struct{ *recoveryProvider }

func (p *closeRaceProvider) Cancel(context.Context, string) error {
	p.status.Status = pay.PaymentStatePaid
	return errors.New("order paid during close")
}

func TestPaymentWinsCloseRace(t *testing.T) {
	ctx := t.Context()
	s, p, o := recoveryFixture(t, "pending")
	p.status.Status = pay.PaymentStatePending
	s.providers[p.Method()] = &closeRaceProvider{p}
	zone := time.FixedZone("SGT", 8*60*60)
	s.client.Payment.UpdateOneID(o.ID).SetExpiredAt(time.Now().In(zone).Add(-time.Hour)).ExecX(ctx)
	future := s.client.Payment.Create().SetUserId(o.UserId).SetMethod(o.Method).SetAmount(10).SetOutTradeNo("future").SetStatus("pending").SetExpiredAt(time.Now().In(time.FixedZone("west", -8*60*60)).Add(time.Hour)).SaveX(ctx)
	n, err := s.ExpirePendingPayments(ctx)
	if s.client.Payment.GetX(ctx, future.ID).Status != "pending" {
		t.Fatal("premature close")
	}
	if n != 0 || err != nil || s.client.Payment.GetX(ctx, o.ID).Status != "paid" || s.client.User.GetX(ctx, o.UserId).Credits != 1050 {
		t.Fatal(n, err)
	}
}

func TestEpayLateNotificationAfterProviderRetry(t *testing.T) {
	ctx := t.Context()
	db := newPaymentTestClient(t)
	o := db.Payment.Create().SetUserId("u-1").SetMethod("alipay").SetOutTradeNo("order-1").SetAmount(10).SetStatus("expired").SetMetadata(`{"type":"recharge","credits":50,"gateway":"epay"}`).SaveX(ctx)
	_, merchant, _ := paytest.RSAKeypair(t)
	platform, _, pub := paytest.RSAKeypair(t)
	responses := make(chan string, 4)
	responses <- `{"code":0,"out_trade_no":"order-2","status":1,"money":"10.00","trade_no":"txn-1"}`
	responses <- `{"code":0,"out_trade_no":"order-1","status":2,"money":"10.00","trade_no":"txn-1"}`
	responses <- `{"code":0,"out_trade_no":"order-1","status":1,"money":"10.00","trade_no":"txn-1"}`
	close(responses)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/api/pay/query" || r.FormValue("out_trade_no") != o.OutTradeNo {
			t.Errorf("unexpected request: %s", r.URL.Path)
		}
		response, ok := <-responses
		if !ok {
			t.Error("duplicate callback queried a settled order")
		}
		_, _ = io.WriteString(w, response)
	}))
	defer server.Close()
	provider := pay.NewEpayProvider(pay.EpayConfiguration{APIURL: server.URL, PID: "1001", MerchantPrivateKey: merchant, PlatformPublicKey: pub}, pay.PaymentMethodAlipay, nil)
	s, _ := NewServiceWithProviders(db, []pay.Provider{provider})
	form := url.Values{"pid": {"1001"}, "out_trade_no": {o.OutTradeNo}, "trade_no": {"txn-1"}, "money": {"10.00"}, "trade_status": {"TRADE_SUCCESS"}, "sign_type": {"RSA"}}
	form.Set("sign", paytest.SignEpay(form, platform))
	for attempt := range 4 {
		_, err := s.HandleCallback(ctx, provider.Method(), pay.ProviderCallbackRequest{Form: form})
		if attempt < 2 {
			if err == nil || db.CreditLedger.Query().ExistX(ctx) {
				t.Fatal("unconfirmed payment credited")
			}
		} else if err != nil {
			t.Fatal(err)
		}
	}
	if db.User.GetX(ctx, o.UserId).Credits != 1050 || db.CreditLedger.Query().CountX(ctx) != 1 {
		t.Fatal("expected a single payment")
	}
}

func TestClosedWithoutSuccessNotification(t *testing.T) {
	ctx := t.Context()
	for _, state := range []string{"failed", "expired", "cancelled"} {
		s, p, o := recoveryFixture(t, "pending")
		p.notice.Status = pay.PaymentState(state)
		if _, err := s.HandleCallback(ctx, p.Method(), pay.ProviderCallbackRequest{}); err != nil {
			t.Fatal(err)
		}
		for range 2 {
			if _, err := s.ExpirePendingPayments(ctx); err != nil {
				t.Fatal(err)
			}
		}
		order := s.client.Payment.GetX(ctx, o.ID)
		if order.Status != "paid" || order.RecoveryResult != "paid" || s.client.User.GetX(ctx, o.UserId).Credits != 1050 || s.client.CreditLedger.Query().CountX(ctx) != 1 {
			t.Fatal(state, order.Status)
		}
	}
}

func TestClosedRecoveryBackoff(t *testing.T) {
	ctx := t.Context()
	s, p, o := recoveryFixture(t, "expired")
	start := time.Now().UTC()
	p.status.Amount = 11
	for attempt, hours := range []int{0, 1, 6, 24} {
		restarted, _ := NewServiceWithProviders(s.client, []pay.Provider{p}, fixedClock{start.Add(time.Duration(hours) * time.Hour)})
		if _, err := restarted.ExpirePendingPayments(ctx); !errors.Is(err, pay.ErrAmountMismatch) {
			t.Fatal(err)
		}
		if _, err := restarted.ExpirePendingPayments(ctx); err != nil {
			t.Fatal("retried too soon", err)
		}
		if n := s.client.Payment.GetX(ctx, o.ID).RecoveryAttempts; n != attempt+1 {
			t.Fatal(n)
		}
	}
	if s.client.CreditLedger.Query().ExistX(ctx) || s.client.Payment.GetX(ctx, o.ID).RecoveryResult != "review:settlement_error" {
		t.Fatal("expected manual review")
	}
	p.status.Amount = 10
	if _, err := s.HandleCallback(ctx, p.Method(), pay.ProviderCallbackRequest{}); err != nil || s.client.User.GetX(ctx, o.UserId).Credits != 1050 {
		t.Fatal(err)
	}
}

func TestRecoveryRespectsLookback(t *testing.T) {
	s, _, o := recoveryFixture(t, "cancelled")
	ctx := t.Context()
	s.client.Payment.UpdateOneID(o.ID).SetUpdatedAt(time.Now().Add(-96 * time.Hour)).ExecX(ctx)
	if _, err := s.ExpirePendingPayments(ctx); err != nil || s.client.CreditLedger.Query().ExistX(ctx) {
		t.Fatal(err)
	}
}

func TestDistinctTransactionScopes(t *testing.T) {
	ctx := t.Context()
	s, p, o := recoveryFixture(t, "pending")
	s.client.Payment.Create().SetUserId(o.UserId).SetMethod("wechat").SetStatus("paid").SetAmount(10).SetTransactionId(p.notice.TransactionID).SetOutTradeNo("wechat").SaveX(ctx)
	if _, err := s.HandleCallback(ctx, p.Method(), pay.ProviderCallbackRequest{}); err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		method, merchant, host string
		reject                 bool
	}{
		{"alipay", "A", "one", false}, {"wechat", "A", "one", true}, {"alipay", "B", "one", false}, {"alipay", "A", "two", false},
	} {
		id := tc.method + tc.merchant + tc.host
		s.client.PaymentProfile.Create().SetID(id).SetMethod(tc.method).SetConfig(`{"Epay":{"APIURL":"https://` + tc.host + `","PID":"` + tc.merchant + `","MerchantPrivateKey":"` + id + `"}}`).ExecX(ctx)
		s.client.Payment.Create().SetUserId(o.UserId).SetMethod(tc.method).SetAmount(10).SetOutTradeNo(id).SetMetadata(`{"gateway":"epay","profileId":"` + id + `","type":"recharge","credits":50}`).ExecX(ctx)
		cb := p.notice
		cb.OutTradeNo = id
		cb.CallbackKey = "epay:trade"
		_, err := s.applyCallback(ctx, pay.PaymentMethod(tc.method), cb)
		if (err != nil) != tc.reject || (tc.reject && !errors.Is(err, pay.ErrInvalidTransition)) {
			t.Fatal(id, err)
		}
	}
	if s.client.User.GetX(ctx, o.UserId).Credits != 1200 {
		t.Fatal("incorrect settlement count")
	}
}
