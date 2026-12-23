package payment

import (
	"errors"
	"io"
	"net"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/shuTwT/nex-api/internal/middleware"
	"github.com/shuTwT/nex-api/internal/pkg/utils/httpkit"
	serviceauthz "github.com/shuTwT/nex-api/internal/service/authz"
	servicepayment "github.com/shuTwT/nex-api/internal/service/payment"
	"github.com/shuTwT/nex-api/pkg/domain/model"
)

type Handler struct {
	service *servicepayment.Service
}

func NewHandler(service *servicepayment.Service) (*Handler, error) {
	if service == nil {
		return nil, errors.New("payment: service is nil")
	}
	return &Handler{service: service}, nil
}

func RegisterRoutes(r chi.Router, handler *Handler) error {
	if r == nil || handler == nil {
		return errors.New("payment: mux and handler are required")
	}
	user := func(next http.Handler) http.Handler { return middleware.RequireUser(next) }
	r.Get("/api/payment/methods", handler.methods)
	r.Method(http.MethodPost, "/api/payment/orders", user(http.HandlerFunc(handler.createOrder)))
	r.Method(http.MethodGet, "/api/payment/orders", user(http.HandlerFunc(handler.orders)))
	r.Method(http.MethodGet, "/api/payment/ledger", user(http.HandlerFunc(handler.ledger)))
	r.Method(http.MethodGet, "/api/payment/user", user(http.HandlerFunc(handler.history)))
	r.Method(http.MethodGet, "/api/payment/settings", user(http.HandlerFunc(handler.settings)))
	r.Method(http.MethodGet, "/api/payment/{outTradeNo}/status", user(http.HandlerFunc(handler.status)))
	r.Method(http.MethodGet, "/api/payment/{outTradeNo}", user(http.HandlerFunc(handler.get)))
	r.Method(http.MethodPost, "/api/payment/{outTradeNo}/cancel", user(http.HandlerFunc(handler.cancel)))
	r.Method(http.MethodPost, "/api/recharge", user(http.HandlerFunc(handler.recharge)))
	// Epay gateways notify via POST form or GET query depending on the
	// implementation, so both methods hit the same handlers.
	r.Post("/api/payment/callback/wechat", handler.wechatCallback)
	r.Get("/api/payment/callback/wechat", handler.wechatCallback)
	r.Post("/api/payment/callback/alipay", handler.alipayCallback)
	r.Get("/api/payment/callback/alipay", handler.alipayCallback)
	r.Post("/api/payment/callback/mock", handler.mockCallback)
	return nil
}

func RegisterServiceRoutes(r chi.Router, service *servicepayment.Service) error {
	handler, err := NewHandler(service)
	if err != nil {
		return err
	}
	return RegisterRoutes(r, handler)
}

// clientIP returns the payer IP for the epay clientip field: the first
// X-Forwarded-For hop when a proxy supplied one, otherwise the remote address
// without its port.
func clientIP(r *http.Request) string {
	if forwarded := r.Header.Get("X-Forwarded-For"); forwarded != "" {
		if first := strings.TrimSpace(strings.Split(forwarded, ",")[0]); first != "" {
			return first
		}
	}
	if host, _, err := net.SplitHostPort(r.RemoteAddr); err == nil {
		return host
	}
	return r.RemoteAddr
}

// methods handles GET /api/payment/methods.
//
// @Summary GET /api/payment/methods
// @ID payment_methods_route_get
// @Tags payment
// @Produce json
// @Success 200 {object} main.SwaggerEnvelope{data=[]string}
// @Failure 400 {object} main.SwaggerEnvelope
// @Failure 401 {object} main.SwaggerEnvelope
// @Failure 403 {object} main.SwaggerEnvelope
// @Failure 500 {object} main.SwaggerEnvelope
// @Router /api/payment/methods [get]
func (h *Handler) methods(w http.ResponseWriter, r *http.Request) {
	methods, err := h.service.AvailableMethods(r.Context())
	if err != nil {
		httpkit.WriteError(w, r, err)
		return
	}
	httpkit.WriteData(w, http.StatusOK, methods)
}

// createOrder handles POST /api/payment/orders: creates a payment order for a
// subscription plan (recharge orders go through POST /api/recharge).
//
// @Summary POST /api/payment/orders
// @ID payment_orders_route_post
// @Tags payment
// @Accept json
// @Produce json
// @Param body body model.SubscriptionPaymentCreateReq true "request payload"
// @Security SessionCookie
// @Success 200 {object} main.SwaggerEnvelope{data=model.PaymentCreateResp}
// @Failure 400 {object} main.SwaggerEnvelope
// @Failure 401 {object} main.SwaggerEnvelope
// @Failure 403 {object} main.SwaggerEnvelope
// @Failure 500 {object} main.SwaggerEnvelope
// @Router /api/payment/orders [post]
func (h *Handler) createOrder(w http.ResponseWriter, r *http.Request) {
	request, err := httpkit.DecodeJSONValue[model.SubscriptionPaymentCreateReq](r)
	if err != nil {
		httpkit.WriteError(w, r, err)
		return
	}
	principal, err := serviceauthz.RequestPrincipal(r.Context())
	if err != nil {
		httpkit.WriteError(w, r, err)
		return
	}
	result, err := h.service.CreateSubscriptionPaymentByMethod(r.Context(), principal.UserID, request.PlanID, request.Method, clientIP(r))
	if err != nil {
		httpkit.WriteError(w, r, err)
		return
	}
	httpkit.WriteData(w, http.StatusCreated, result)
}

// recharge handles POST /api/recharge.
//
// @Summary POST /api/recharge
// @ID recharge_route_post
// @Tags payment
// @Accept json
// @Produce json
// @Param body body model.RechargePaymentCreateReq true "request payload"
// @Security SessionCookie
// @Success 200 {object} main.SwaggerEnvelope{data=model.PaymentCreateResp}
// @Failure 400 {object} main.SwaggerEnvelope
// @Failure 401 {object} main.SwaggerEnvelope
// @Failure 403 {object} main.SwaggerEnvelope
// @Failure 500 {object} main.SwaggerEnvelope
// @Router /api/recharge [post]
func (h *Handler) recharge(w http.ResponseWriter, r *http.Request) {
	request, err := httpkit.DecodeJSONValue[model.RechargePaymentCreateReq](r)
	if err != nil {
		httpkit.WriteError(w, r, err)
		return
	}
	principal, err := serviceauthz.RequestPrincipal(r.Context())
	if err != nil {
		httpkit.WriteError(w, r, err)
		return
	}
	result, err := h.service.CreateRechargePaymentByMethod(r.Context(), principal.UserID, request.Amount, request.Credits, request.Method, clientIP(r))
	if err != nil {
		httpkit.WriteError(w, r, err)
		return
	}
	httpkit.WriteData(w, http.StatusCreated, result)
}

// history handles GET /api/payment/user.
//
// @Summary GET /api/payment/user
// @ID payment_user_route_get
// @Tags payment
// @Produce json
// @Security SessionCookie
// @Success 200 {object} main.SwaggerEnvelope{data=[]model.PaymentResp}
// @Failure 400 {object} main.SwaggerEnvelope
// @Failure 401 {object} main.SwaggerEnvelope
// @Failure 403 {object} main.SwaggerEnvelope
// @Failure 500 {object} main.SwaggerEnvelope
// @Router /api/payment/user [get]
func (h *Handler) history(w http.ResponseWriter, r *http.Request) {
	principal, err := serviceauthz.RequestPrincipal(r.Context())
	if err != nil {
		httpkit.WriteError(w, r, err)
		return
	}
	payments, err := h.service.ListHistory(r.Context(), principal.UserID)
	if err != nil {
		httpkit.WriteError(w, r, err)
		return
	}
	httpkit.WriteData(w, http.StatusOK, payments)
}

// settings handles GET /api/payment/settings.
//
// @Summary GET /api/payment/settings
// @ID payment_settings_route_get
// @Tags payment
// @Produce json
// @Success 200 {object} main.SwaggerEnvelope{data=model.PaymentSettingsResp}
// @Failure 400 {object} main.SwaggerEnvelope
// @Failure 401 {object} main.SwaggerEnvelope
// @Failure 403 {object} main.SwaggerEnvelope
// @Failure 500 {object} main.SwaggerEnvelope
// @Router /api/payment/settings [get]
func (h *Handler) settings(w http.ResponseWriter, r *http.Request) {
	settings, err := h.service.Settings(r.Context())
	if err != nil {
		httpkit.WriteError(w, r, err)
		return
	}
	httpkit.WriteData(w, http.StatusOK, settings)
}

// get handles GET /api/payment/{outTradeNo}.
//
// @Summary GET /api/payment/{outTradeNo}
// @ID payment_outtradeno_route_get
// @Tags payment
// @Produce json
// @Param outTradeNo path string true "outTradeNo"
// @Security SessionCookie
// @Success 200 {object} main.SwaggerEnvelope{data=model.PaymentResp}
// @Failure 400 {object} main.SwaggerEnvelope
// @Failure 401 {object} main.SwaggerEnvelope
// @Failure 403 {object} main.SwaggerEnvelope
// @Failure 500 {object} main.SwaggerEnvelope
// @Router /api/payment/{outTradeNo} [get]
func (h *Handler) get(w http.ResponseWriter, r *http.Request) {
	h.respondOwnedPayment(w, r, false)
}

// status handles GET /api/payment/{outTradeNo}/status.
//
// @Summary GET /api/payment/{outTradeNo}/status
// @ID payment_outtradeno_status_route_get
// @Tags payment
// @Produce json
// @Param outTradeNo path string true "outTradeNo"
// @Security SessionCookie
// @Success 200 {object} main.SwaggerEnvelope{data=model.PaymentResp}
// @Failure 400 {object} main.SwaggerEnvelope
// @Failure 401 {object} main.SwaggerEnvelope
// @Failure 403 {object} main.SwaggerEnvelope
// @Failure 500 {object} main.SwaggerEnvelope
// @Router /api/payment/{outTradeNo}/status [get]
func (h *Handler) status(w http.ResponseWriter, r *http.Request) {
	h.respondOwnedPayment(w, r, true)
}

func (h *Handler) respondOwnedPayment(w http.ResponseWriter, r *http.Request, refresh bool) {
	outTradeNo := r.PathValue("outTradeNo")
	view, err := h.service.GetPayment(r.Context(), outTradeNo)
	if err != nil {
		httpkit.WriteError(w, r, err)
		return
	}
	principal, err := serviceauthz.RequestPrincipal(r.Context())
	if err != nil {
		httpkit.WriteError(w, r, err)
		return
	}
	if err := serviceauthz.CheckOwnership(principal, view.UserID); err != nil {
		httpkit.WriteError(w, r, err)
		return
	}
	// A status refresh may settle a payment. Check ownership before querying the provider.
	if refresh {
		view, err = h.service.QueryPayment(r.Context(), outTradeNo)
		if err != nil {
			httpkit.WriteError(w, r, err)
			return
		}
	}
	httpkit.WriteData(w, http.StatusOK, view)
}

// cancel handles POST /api/payment/{outTradeNo}/cancel.
//
// @Summary POST /api/payment/{outTradeNo}/cancel
// @ID payment_outtradeno_cancel_route_post
// @Tags payment
// @Produce json
// @Param outTradeNo path string true "outTradeNo"
// @Security SessionCookie
// @Success 200 {object} main.SwaggerEnvelope{data=map[string]string}
// @Failure 400 {object} main.SwaggerEnvelope
// @Failure 401 {object} main.SwaggerEnvelope
// @Failure 403 {object} main.SwaggerEnvelope
// @Failure 500 {object} main.SwaggerEnvelope
// @Router /api/payment/{outTradeNo}/cancel [post]
func (h *Handler) cancel(w http.ResponseWriter, r *http.Request) {
	outTradeNo := r.PathValue("outTradeNo")
	view, err := h.service.GetPayment(r.Context(), outTradeNo)
	if err != nil {
		httpkit.WriteError(w, r, err)
		return
	}
	principal, err := serviceauthz.RequestPrincipal(r.Context())
	if err != nil {
		httpkit.WriteError(w, r, err)
		return
	}
	if err := serviceauthz.CheckOwnership(principal, view.UserID); err != nil {
		httpkit.WriteError(w, r, err)
		return
	}
	if err := h.service.CancelPayment(r.Context(), outTradeNo); err != nil {
		httpkit.WriteError(w, r, err)
		return
	}
	httpkit.WriteData(w, http.StatusOK, struct {
		Message string `json:"message"`
	}{Message: "payment cancelled"})
}

func writeRawJSON(w http.ResponseWriter, status int, value string) {
	writeRaw(w, status, "application/json", value)
}

func writeRaw(w http.ResponseWriter, status int, contentType, value string) {
	w.Header().Set("Content-Type", contentType)
	w.WriteHeader(status)
	_, _ = w.Write([]byte(value))
}

func historyPage(w http.ResponseWriter, r *http.Request) (string, int, int) {
	principal, err := serviceauthz.RequestPrincipal(r.Context())
	if err != nil {
		httpkit.WriteError(w, r, err)
		return "", 0, 0
	}
	q := r.URL.Query()
	page, limit := 1, 10
	if q.Has("page") {
		page, _ = strconv.Atoi(q.Get("page"))
	}
	if q.Has("limit") {
		limit, _ = strconv.Atoi(q.Get("limit"))
	}
	if page < 1 || page > 10000000 || limit < 1 || limit > 100 {
		httpkit.WriteFail(w, r, 400, "invalid_page", "分页参数不正确", nil)
		return "", 0, 0
	}
	return principal.UserID, page, limit
}

// @Summary GET /api/payment/orders
// @ID payment_orders_get
// @Tags payment
// @Produce json
// @Security SessionCookie
// @Param page query int false "Page"
// @Param limit query int false "Page size"
// @Param status query string false "Order status"
// @Success 200 {object} main.SwaggerEnvelope{data=main.SwaggerPage{list=[]model.PaymentResp}}
// @Router /api/payment/orders [get]
func (h *Handler) orders(w http.ResponseWriter, r *http.Request) {
	id, page, limit := historyPage(w, r)
	if id == "" {
		return
	}
	items, total, err := h.service.Orders(r.Context(), id, r.URL.Query().Get("status"), page, limit)
	if err != nil {
		httpkit.WriteError(w, r, err)
		return
	}
	httpkit.WritePaginated(w, items, page, limit, total)
}

// @Summary GET /api/payment/ledger
// @ID payment_ledger_get
// @Tags payment
// @Produce json
// @Security SessionCookie
// @Param page query int false "Page"
// @Param limit query int false "Page size"
// @Param kind query string false "Ledger kind"
// @Param direction query string false "income or expense"
// @Param source query string false "general or subscription"
// @Param reference query string false "Exact reference"
// @Param from query string false "Inclusive RFC3339 time"
// @Param until query string false "Exclusive RFC3339 time"
// @Param format query string false "csv for streaming download"
// @Success 200 {object} main.SwaggerEnvelope{data=main.SwaggerPage{list=[]model.CreditEvent}}
// @Router /api/payment/ledger [get]
func (h *Handler) ledger(w http.ResponseWriter, r *http.Request) {
	id, page, limit := historyPage(w, r)
	if id == "" {
		return
	}
	q := r.URL.Query()
	f := servicepayment.LedgerFilter{Kind: q.Get("kind"), Direction: q.Get("direction"), Source: q.Get("source"), Reference: strings.TrimSpace(q.Get("reference"))}
	for key, dst := range map[string]*time.Time{"from": &f.From, "until": &f.Until} {
		if raw := q.Get(key); raw != "" {
			t, err := time.Parse(time.RFC3339Nano, raw)
			if err != nil {
				httpkit.WriteFail(w, r, 400, "invalid_time", "时间格式不正确", nil)
				return
			}
			*dst = t
		}
	}
	if q.Get("format") == "csv" {
		httpkit.CSV(w, r, "credit-ledger.csv", func(out io.Writer) error { return h.service.ExportLedger(r.Context(), id, f, out) })
		return
	}
	items, total, err := h.service.FilteredLedger(r.Context(), id, page, limit, f)
	if err != nil {
		httpkit.WriteError(w, r, err)
		return
	}
	httpkit.WritePaginated(w, items, page, limit, total)
}
