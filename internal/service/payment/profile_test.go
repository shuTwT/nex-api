package payment

import (
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"time"

	"github.com/shuTwT/nex-api/ent/payment"
	"github.com/shuTwT/nex-api/ent/systemsetting"
	pay "github.com/shuTwT/nex-api/internal/infra/pay"
	"github.com/shuTwT/nex-api/internal/infra/pay/paytest"
)

func TestOrderKeepsProviderAcrossRotation(t *testing.T) {
	ctx := t.Context()
	db := newPaymentTestClient(t)
	_, private, _ := paytest.RSAKeypair(t)
	old, _, public := paytest.RSAKeypair(t)
	other, _, newPublic := paytest.RSAKeypair(t)
	gateway := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.FormValue("pid") != "1001" {
			t.Error("switched merchant")
		}
		switch r.URL.Path {
		case "/api/pay/create":
			_, _ = io.WriteString(w, `{"code":0,"pay_info":"https://example.org/checkout"}`)
		case "/api/pay/query":
			_, _ = io.WriteString(w, `{"code":0,"status":0,"money":"10.00"}`)
		case "/api/pay/close":
			_, _ = io.WriteString(w, `{"code":0}`)
		default:
			t.Error(r.URL.Path)
		}
	}))
	defer gateway.Close()
	for key, v := range map[string]string{"epayApiUrl": gateway.URL, "epayEnabled": "true", "epayPid": "1001", "epayMerchantPrivateKey": private, "epayPlatformPublicKey": public} {
		db.SystemSetting.Create().SetKey(key).SetValue(v).SetCategory("payment").SaveX(ctx)
	}
	s, _ := NewService(db, "https://example.org")
	place := func() string {
		t.Helper()
		o, err := s.CreateRechargePayment(ctx, "u-1", 10, 10, pay.PaymentMethodAlipay, "")
		if err != nil {
			t.Fatal(err)
		}
		return o.OutTradeNo
	}
	a, b := place(), place()
	record := db.Payment.Query().Where(payment.OutTradeNo(a)).OnlyX(ctx)
	if db.PaymentProfile.Query().CountX(ctx) != 1 || strings.Contains(record.Metadata, "PRIVATE KEY") || !strings.Contains(record.Metadata, "profileId") {
		t.Fatal("profile not isolated or reused")
	}
	for key, v := range map[string]string{"epayEnabled": "false", "epayPid": "2002", "epayApiUrl": "", "epayPlatformPublicKey": newPublic} {
		db.SystemSetting.Update().Where(systemsetting.Key(key)).SetValue(v).ExecX(ctx)
	}
	s, _ = NewService(db, "https://example.org")
	if err := s.CancelPayment(ctx, b); err != nil {
		t.Fatal(err)
	}
	form := url.Values{"pid": {"1001"}, "out_trade_no": {a}, "trade_no": {"txn"}, "money": {"10.00"}, "trade_status": {"TRADE_SUCCESS"}, "sign_type": {"RSA"}}
	form.Set("sign", paytest.SignEpay(form, other))
	if _, err := s.HandleCallback(ctx, pay.PaymentMethodAlipay, pay.ProviderCallbackRequest{Form: form}); err == nil {
		t.Fatal("accepted new key on old order")
	}
	form.Set("sign", paytest.SignEpay(form, old))
	if _, err := s.HandleCallback(ctx, pay.PaymentMethodAlipay, pay.ProviderCallbackRequest{Form: form}); err != nil {
		t.Fatal(err)
	}
	if db.User.GetX(ctx, "u-1").Credits != 1010 {
		t.Fatal("missing credit")
	}
}

func TestQueryExpiresOrderWithoutScheduler(t *testing.T) {
	ctx := t.Context()
	s, p, order := recoveryFixture(t, "pending")
	p.status.Status = pay.PaymentStatePending
	s.client.Payment.UpdateOneID(order.ID).SetExpiredAt(time.Now().Add(-time.Minute)).ExecX(ctx)
	for range 2 {
		v, e := s.QueryPayment(ctx, order.OutTradeNo)
		if e != nil || v.Status != "expired" {
			t.Fatal(v.Status, e)
		}
	}
	if len(p.cancelled) != 1 {
		t.Fatal(p.cancelled)
	}
}

func TestRetryUnconfirmedPaymentAfterRestart(t *testing.T) {
	ctx := t.Context()
	s, p, order := recoveryFixture(t, "expired")
	p.queryErr = pay.ErrProviderUnavailable
	if _, err := s.HandleCallback(ctx, p.Method(), pay.ProviderCallbackRequest{}); err == nil {
		t.Fatal("expected failed query")
	}
	if s.client.Payment.GetX(ctx, order.ID).ConfirmationId != "trade" {
		t.Fatal("no persistent confirmation request")
	}
	restarted, _ := NewServiceWithProviders(s.client, []pay.Provider{p})
	p.queryErr = nil
	p.status.TransactionID = "mismatch"
	if _, err := restarted.ExpirePendingPayments(ctx); err == nil || s.client.CreditLedger.Query().ExistX(ctx) {
		t.Fatal("mismatch was credited")
	}
	p.status.TransactionID = "trade"
	for range 2 {
		if _, err := restarted.ExpirePendingPayments(ctx); err != nil {
			t.Fatal(err)
		}
	}
	final := s.client.Payment.GetX(ctx, order.ID)
	if final.Status != "paid" || final.ConfirmationId != "" || s.client.CreditLedger.Query().CountX(ctx) != 1 {
		t.Fatal("incorrect recovery")
	}
}
