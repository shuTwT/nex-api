package accounts

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	_ "github.com/mattn/go-sqlite3"
	"github.com/shuTwT/nex-api/ent/enttest"
	"github.com/shuTwT/nex-api/internal/service/accounts"
	"github.com/shuTwT/nex-api/internal/service/auth"
)

func TestUserCreditUpdateContract(t *testing.T) {
	db := enttest.Open(t, "sqlite3", "file:"+t.TempDir()+"/accounts.db?_fk=1")
	t.Cleanup(func() { db.Close() })
	ctx := auth.WithAuthContext(t.Context(), auth.AuthContext{User: auth.User{ID: "admin", Role: "admin"}})
	db.User.Create().SetID("admin").SetRole("admin").SetUsername("admin").SetEmail("admin@example.org").SetPassword("unused").SaveX(ctx)
	target := db.User.Create().SetUsername("alice").SetEmail("alice@example.org").SetPassword("unused").SetCredits(50).SaveX(ctx)
	users, err := accounts.NewUserService(db)
	if err != nil {
		t.Fatal(err)
	}
	h := NewHandler(Services{Users: users})
	for _, tc := range []struct {
		body            string
		status, balance int
	}{
		{`{"username":"changed"}`, http.StatusOK, 50},
		{`{"credits":100}`, http.StatusBadRequest, 50},
		{`{"expectedCredits":0,"credits":100}`, http.StatusConflict, 50},
		{`{"expectedCredits":50,"credits":0}`, http.StatusOK, 0},
		{`{"expectedCredits":0,"credits":15}`, http.StatusOK, 15},
	} {
		r := httptest.NewRequestWithContext(ctx, http.MethodPut, "/api/users/"+target.ID, strings.NewReader(tc.body))
		r.Header.Set("Content-Type", "application/json")
		recorder := httptest.NewRecorder()
		h.ServeHTTP(recorder, r)
		if recorder.Code != tc.status || db.User.GetX(ctx, target.ID).Credits != tc.balance {
			t.Fatalf("update %s: got %d %s", tc.body, recorder.Code, recorder.Body.String())
		}
	}
}
