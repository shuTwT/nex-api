package pay

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"time"

	"github.com/shuTwT/nex-api/internal/infra/pay/paytest"
)

func TestEpayChannelTypeFollowsServedMethod(t *testing.T) {
	alipay := NewEpayProvider(EpayConfiguration{APIURL: "https://epay.example.com", PID: "1001"}, PaymentMethodAlipay, nil)
	if alipay.Method() != PaymentMethodAlipay || alipay.channelType() != "alipay" {
		t.Fatalf("alipay provider = %s / %s", alipay.Method(), alipay.channelType())
	}
	wechat := NewEpayProvider(EpayConfiguration{APIURL: "https://epay.example.com", PID: "1001"}, PaymentMethodWeChat, nil)
	if wechat.Method() != PaymentMethodWeChat || wechat.channelType() != "wxpay" {
		t.Fatalf("wechat provider = %s / %s", wechat.Method(), wechat.channelType())
	}
}

func TestEpayConfiguredRequiresBothKeys(t *testing.T) {
	base := EpayConfiguration{APIURL: "https://epay.example.com", PID: "1001"}
	if EpayConfigured(base) {
		t.Fatal("missing RSA keys must not be configured")
	}
	if EpayConfigured(EpayConfiguration{APIURL: base.APIURL, PID: base.PID, MerchantPrivateKey: "private"}) {
		t.Fatal("v2 without platform public key must not be configured")
	}
	if !EpayConfigured(EpayConfiguration{APIURL: base.APIURL, PID: base.PID, MerchantPrivateKey: "private", PlatformPublicKey: "public"}) {
		t.Fatal("v2 with both keys should be configured")
	}
	if EpayConfigured(EpayConfiguration{PID: base.PID, MerchantPrivateKey: "private", PlatformPublicKey: "public"}) {
		t.Fatal("missing gateway URL must not be configured")
	}
}

func TestCanonicalEpayValuesSortsAndSkipsBlankAndSignatureFields(t *testing.T) {
	values := url.Values{"type": {"alipay"}, "money": {"10.00"}, "name": {""}, "sign": {"forged"}, "sign_type": {"RSA"}, "out_trade_no": {"PAY-1"}}
	if got := canonicalEpayValues(values); got != "money=10.00&out_trade_no=PAY-1&type=alipay" {
		t.Fatalf("canonical = %q", got)
	}
}

func TestEpayV2CreateSendsSignedRequestAndParsesPayTarget(t *testing.T) {
	_, merchantPrivatePEM, merchantPublicPEM := paytest.RSAKeypair(t)
	var received url.Values
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/api/pay/create" {
			t.Errorf("create path = %s", r.URL.Path)
		}
		if err := r.ParseForm(); err != nil {
			t.Errorf("parse create form: %v", err)
		}
		received = r.Form
		publicKey, err := parseRSAPublicKey(merchantPublicPEM)
		if err != nil {
			t.Errorf("parse merchant public key: %v", err)
			return
		}
		if err := verifyRSASignature(publicKey, canonicalEpayValues(r.Form), r.Form.Get("sign")); err != nil {
			t.Errorf("create request signature: %v", err)
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = io.WriteString(w, `{"code":0,"trade_no":"T1","pay_type":"jump","pay_info":"https://pay.example.com/cashier/1"}`)
	}))
	defer server.Close()
	provider := NewEpayProvider(EpayConfiguration{APIURL: server.URL, PID: "1001", MerchantPrivateKey: merchantPrivatePEM, PlatformPublicKey: merchantPublicPEM}, PaymentMethodWeChat, nil)
	result, err := provider.Create(context.Background(), ProviderCreateRequest{OutTradeNo: "PAY-ABC", Amount: 20, Currency: "CNY", Subject: "会员套餐", ClientIP: "203.0.113.7", NotifyURL: "https://app.example.com/api/payment/callback/wechat", ReturnURL: "https://app.example.com/payment/result"})
	if err != nil {
		t.Fatal(err)
	}
	if result.PayURL != "https://pay.example.com/cashier/1" || result.QRCodeURL != "" {
		t.Fatalf("create result = %+v", result)
	}
	if received.Get("type") != "wxpay" || received.Get("method") != "jump" || received.Get("money") != "20.00" || received.Get("out_trade_no") != "PAY-ABC" || received.Get("clientip") != "203.0.113.7" || received.Get("timestamp") == "" {
		t.Fatalf("create request = %v", received)
	}
}

func TestEpayV2CreateMapsQrcodePayTypeToQRCodeURL(t *testing.T) {
	_, merchantPrivatePEM, merchantPublicPEM := paytest.RSAKeypair(t)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = io.WriteString(w, `{"code":0,"trade_no":"T2","pay_type":"qrcode","pay_info":"weixin://wxpay/bizpayurl?pr=abc"}`)
	}))
	defer server.Close()
	provider := NewEpayProvider(EpayConfiguration{APIURL: server.URL, PID: "1001", MerchantPrivateKey: merchantPrivatePEM, PlatformPublicKey: merchantPublicPEM}, PaymentMethodWeChat, nil)
	result, err := provider.Create(context.Background(), ProviderCreateRequest{OutTradeNo: "PAY-QR", Amount: 5, Currency: "CNY", Subject: "充值"})
	if err != nil {
		t.Fatal(err)
	}
	if result.QRCodeURL != "weixin://wxpay/bizpayurl?pr=abc" || result.PayURL != "" {
		t.Fatalf("create result = %+v", result)
	}
}

func TestEpayV2CreateRejectsGatewayError(t *testing.T) {
	_, merchantPrivatePEM, merchantPublicPEM := paytest.RSAKeypair(t)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = io.WriteString(w, `{"code":-1,"msg":"签名错误"}`)
	}))
	defer server.Close()
	provider := NewEpayProvider(EpayConfiguration{APIURL: server.URL, PID: "1001", MerchantPrivateKey: merchantPrivatePEM, PlatformPublicKey: merchantPublicPEM}, PaymentMethodAlipay, nil)
	if _, err := provider.Create(context.Background(), ProviderCreateRequest{OutTradeNo: "PAY-E", Amount: 1, Currency: "CNY", Subject: "x"}); err == nil || !strings.Contains(err.Error(), "签名错误") {
		t.Fatalf("expected gateway error, got %v", err)
	}
}

func TestEpayV2VerifyCallbackUsesPlatformKey(t *testing.T) {
	platformKey, _, platformPublicPEM := paytest.RSAKeypair(t)
	provider := NewEpayProvider(EpayConfiguration{APIURL: "https://epay.example.com", PID: "1001", MerchantPrivateKey: "not-used", PlatformPublicKey: platformPublicPEM}, PaymentMethodAlipay, nil)
	form := url.Values{
		"pid":          {"1001"},
		"trade_no":     {"T3"},
		"out_trade_no": {"PAY-V2"},
		"type":         {"alipay"},
		"name":         {"会员"},
		"money":        {"30.00"},
		"trade_status": {"TRADE_SUCCESS"},
		"timestamp":    {time.Now().Format("2006-01-02 15:04:05")},
		"sign_type":    {"RSA"},
	}
	form.Set("sign", paytest.SignEpay(form, platformKey))
	callback, err := provider.VerifyCallback(context.Background(), ProviderCallbackRequest{Form: form})
	if err != nil {
		t.Fatal(err)
	}
	if callback.Status != PaymentStatePaid || callback.Amount != 30 || callback.CallbackKey != "epay:T3" {
		t.Fatalf("callback = %+v", callback)
	}
	for state, want := range map[string]PaymentState{"WAIT_BUYER_PAY": PaymentStatePending, "TRADE_CLOSED": PaymentStateCancelled, "UNKNOWN": ""} {
		form.Set("trade_status", state)
		form.Set("sign", paytest.SignEpay(form, platformKey))
		got, err := provider.VerifyCallback(t.Context(), ProviderCallbackRequest{Form: form})
		if (err != nil) != (want == "") || got.Status != want {
			t.Fatal(state, got.Status, err)
		}
	}
	form.Set("trade_status", "TRADE_SUCCESS")
	form.Set("sign", paytest.SignEpay(form, platformKey))
	form.Set("sign_type", "unsupported")
	if _, err := provider.VerifyCallback(t.Context(), ProviderCallbackRequest{Form: form}); err == nil {
		t.Fatal("unexpected signature type accepted")
	}
	form.Set("sign_type", "RSA")
	// Mutate the amount without re-signing: the signature still covers the
	// original value, so the gateway must reject the payload.
	form.Set("money", "999.00")
	if _, err := provider.VerifyCallback(context.Background(), ProviderCallbackRequest{Form: form}); err == nil {
		t.Fatal("expected mutated V2 payload to be rejected")
	}
	// Signed with a foreign key must be rejected.
	_, foreignPrivatePEM, _ := paytest.RSAKeypair(t)
	foreignKey, err := parseRSAPrivateKey(foreignPrivatePEM)
	if err != nil {
		t.Fatal(err)
	}
	form.Set("money", "30.00")
	form.Set("sign", paytest.SignEpay(form, foreignKey))
	if _, err := provider.VerifyCallback(context.Background(), ProviderCallbackRequest{Form: form}); err == nil {
		t.Fatal("expected foreign platform key to be rejected")
	}
}

func TestEpayV2QueryAndCloseSendSignedRequests(t *testing.T) {
	_, merchantPrivatePEM, merchantPublicPEM := paytest.RSAKeypair(t)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if err := r.ParseForm(); err != nil {
			t.Errorf("parse form: %v", err)
		}
		publicKey, err := parseRSAPublicKey(merchantPublicPEM)
		if err != nil {
			t.Errorf("parse merchant public key: %v", err)
			return
		}
		if err := verifyRSASignature(publicKey, canonicalEpayValues(r.Form), r.Form.Get("sign")); err != nil {
			t.Errorf("%s signature: %v", r.URL.Path, err)
		}
		w.Header().Set("Content-Type", "application/json")
		switch r.URL.Path {
		case "/api/pay/query":
			_, _ = io.WriteString(w, `{"code":0,"trade_no":"T7","out_trade_no":"PAY-V2","status":1,"money":"5.00","endtime":"2026-08-06 22:56:12"}`)
		case "/api/pay/close":
			_, _ = io.WriteString(w, `{"code":0,"msg":"ok"}`)
		default:
			t.Errorf("unexpected path %s", r.URL.Path)
		}
	}))
	defer server.Close()
	provider := NewEpayProvider(EpayConfiguration{APIURL: server.URL, PID: "1001", MerchantPrivateKey: merchantPrivatePEM, PlatformPublicKey: merchantPublicPEM}, PaymentMethodAlipay, nil)
	status, err := provider.Query(context.Background(), "PAY-V2")
	if err != nil {
		t.Fatal(err)
	}
	if status.Status != PaymentStatePaid || status.TransactionID != "T7" || status.Amount != 5 {
		t.Fatalf("status = %+v", status)
	}
	if err := provider.Cancel(context.Background(), "PAY-V2"); err != nil {
		t.Fatal(err)
	}
}

func TestEpayV2QueryAndCloseReportGatewayFailure(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = io.WriteString(w, `{"code":-1,"msg":"商户ID不存在"}`)
	}))
	defer server.Close()
	_, priv, pub := paytest.RSAKeypair(t)
	provider := NewEpayProvider(EpayConfiguration{APIURL: server.URL, PID: "1001", MerchantPrivateKey: priv, PlatformPublicKey: pub}, PaymentMethodAlipay, nil)
	if err := provider.Cancel(t.Context(), "PAY-X"); err == nil || !strings.Contains(err.Error(), "商户ID不存在") {
		t.Fatalf("expected close failure, got %v", err)
	}
	if _, err := provider.Query(context.Background(), "PAY-X"); err == nil || !strings.Contains(err.Error(), "商户ID不存在") {
		t.Fatalf("expected gateway failure, got %v", err)
	}
}

func TestEpayCloseRequiresExplicitSuccess(t *testing.T) {
	_, priv, pub := paytest.RSAKeypair(t)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = io.WriteString(w, `{"msg":"unknown"}`)
	}))
	defer server.Close()
	provider := NewEpayProvider(EpayConfiguration{APIURL: server.URL, PID: "1001", MerchantPrivateKey: priv, PlatformPublicKey: pub}, PaymentMethodAlipay, nil)
	if err := provider.Cancel(t.Context(), "PAY-X"); err == nil {
		t.Fatal("missing gateway status must not close a local order")
	}
}
