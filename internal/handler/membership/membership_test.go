package membership

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/go-chi/chi/v5"
	_ "github.com/mattn/go-sqlite3"
	"github.com/shuTwT/nex-api/ent/enttest"
	serviceauth "github.com/shuTwT/nex-api/internal/service/auth"
	servicemembership "github.com/shuTwT/nex-api/internal/service/membership"
)

func TestRegisterRoutes_listPlansIncludesZeroPrice(t *testing.T) {
	client := enttest.Open(t, "sqlite3", "file:"+t.TempDir()+"/membership.db?_fk=1")
	t.Cleanup(func() { _ = client.Close() })
	if _, err := client.SubscriptionPlan.Create().SetID("free-plan").SetTitle("Free").SetPrice(0).SetTotalCredits(100).SetSortOrder(0).SetValidityDuration(1).SetValidityUnit("month").SetCreditResetCycle("month").SetIsActive(true).Save(context.Background()); err != nil {
		t.Fatal(err)
	}
	plans, err := servicemembership.NewPlanService(client)
	if err != nil {
		t.Fatal(err)
	}
	membership, err := servicemembership.NewMembershipService(client)
	if err != nil {
		t.Fatal(err)
	}
	redemption, err := servicemembership.NewRedemptionService(client)
	if err != nil {
		t.Fatal(err)
	}
	handler, err := NewHandler(plans, membership, redemption)
	if err != nil {
		t.Fatal(err)
	}
	mux := chi.NewRouter()
	if err := RegisterRoutes(mux, handler); err != nil {
		t.Fatal(err)
	}

	request := httptest.NewRequest(http.MethodGet, "/api/subscription-plans", nil)
	request = request.WithContext(serviceauth.WithAuthContext(request.Context(), serviceauth.AuthContext{User: serviceauth.User{ID: "admin-1", Role: "admin"}}))
	recorder := httptest.NewRecorder()
	mux.ServeHTTP(recorder, request)
	if recorder.Code != http.StatusOK {
		t.Fatalf("status = %d, body = %s", recorder.Code, recorder.Body.String())
	}

	var envelope struct {
		Code int `json:"code"`
		Data struct {
			List []map[string]json.RawMessage `json:"list"`
		} `json:"data"`
	}
	if err := json.Unmarshal(recorder.Body.Bytes(), &envelope); err != nil {
		t.Fatal(err)
	}
	if envelope.Code != 0 || len(envelope.Data.List) != 1 {
		t.Fatalf("response = %s", recorder.Body.String())
	}
	if price, exists := envelope.Data.List[0]["price"]; !exists || string(price) != "0" {
		t.Fatalf("price = %s, want JSON value 0; body = %s", price, recorder.Body.String())
	}
}

func TestPublicPricingReflectsCatalogChanges(t *testing.T) {
	ctx := t.Context()
	db := enttest.Open(t, "sqlite3", "file:"+t.TempDir()+"/prices.db?_fk=1")
	defer db.Close()
	plans, _ := servicemembership.NewPlanService(db)
	membership, _ := servicemembership.NewMembershipService(db)
	redemption, _ := servicemembership.NewRedemptionService(db)
	mux := chi.NewRouter()
	if err := RegisterServiceRoutes(mux, plans, membership, redemption); err != nil {
		t.Fatal(err)
	}
	plan := db.SubscriptionPlan.Create().SetTitle("体验套餐").SetPrice(0).SetTotalCredits(20).SetValidityDuration(7).SetValidityUnit("day").SetIsActive(true).SaveX(ctx)
	read := func() []map[string]any {
		t.Helper()
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/membership/plans", nil))
		var body struct{ Data []map[string]any }
		if rec.Code != 200 || json.Unmarshal(rec.Body.Bytes(), &body) != nil || body.Data == nil {
			t.Fatal(rec.Code, rec.Body.String())
		}
		return body.Data
	}
	if rows := read(); len(rows) != 1 || rows[0]["price"] != float64(0) {
		t.Fatal(rows)
	}
	db.SubscriptionPlan.UpdateOneID(plan.ID).SetTitle("进阶套餐").SetPrice(19.9).SetQpsLimit(8).ExecX(ctx)
	if rows := read(); len(rows) != 1 || rows[0]["title"] != "进阶套餐" || rows[0]["price"] != 19.9 || rows[0]["qpsLimit"] != float64(8) {
		t.Fatal(rows)
	}
	db.SubscriptionPlan.UpdateOneID(plan.ID).SetIsActive(false).ExecX(ctx)
	if rows := read(); len(rows) != 0 {
		t.Fatal(rows)
	}
}
