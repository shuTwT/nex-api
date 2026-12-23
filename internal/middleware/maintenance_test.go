package middleware

import (
	"net/http"
	"net/http/httptest"
	"testing"

	_ "github.com/mattn/go-sqlite3"
	"github.com/shuTwT/nex-api/ent/enttest"
	"github.com/shuTwT/nex-api/internal/service/authz"
)

func TestMaintenanceRoutes(t *testing.T) {
	db := enttest.Open(t, "sqlite3", "file:"+t.TempDir()+"/settings.db?_fk=1")
	defer db.Close()
	db.SystemSetting.Create().SetKey("maintenanceMode").SetValue("true").SetCategory("operation").SaveX(t.Context())
	h := Maintenance(db, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(204) }))
	for _, tc := range []struct {
		path, role string
		status     int
	}{{"/api/auth/login", "", 204}, {"/api/payment/callback/wechat", "", 204}, {"/api/system-settings/announcement", "", 204}, {"/api/system-settings", "admin", 204}, {"/api/recharge", "user", 503}, {"/api/v1/demo", "admin", 503}} {
		w := httptest.NewRecorder()
		r := httptest.NewRequest("GET", tc.path, nil)
		if tc.role != "" {
			r = r.WithContext(authz.WithPrincipal(r.Context(), authz.Principal{UserID: "one", Role: tc.role}))
		}
		h.ServeHTTP(w, r)
		if w.Code != tc.status {
			t.Errorf("%s: %d", tc.path, w.Code)
		}
	}
}
