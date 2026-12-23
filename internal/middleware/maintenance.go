package middleware

import (
	"net/http"
	"strings"

	"github.com/shuTwT/nex-api/ent"
	"github.com/shuTwT/nex-api/ent/systemsetting"
	"github.com/shuTwT/nex-api/internal/pkg/utils/httpkit"
	"github.com/shuTwT/nex-api/internal/service/authz"
)

func Maintenance(db *ent.Client, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		p := r.URL.Path
		if !strings.HasPrefix(p, "/api/") || strings.HasPrefix(p, "/api/auth/") || strings.HasPrefix(p, "/api/system/") || strings.HasPrefix(p, "/api/payment/callback/") || p == "/api/system-settings/announcement" {
			next.ServeHTTP(w, r)
			return
		}
		if a, err := authz.RequestPrincipal(r.Context()); err == nil && a.Role == "admin" && !strings.HasPrefix(p, "/api/v1/") {
			next.ServeHTTP(w, r)
			return
		}
		active, err := db.SystemSetting.Query().Where(systemsetting.Key("maintenanceMode"), systemsetting.Value("true")).Exist(r.Context())
		if err != nil {
			httpkit.WriteError(w, r, err)
			return
		}
		if active {
			httpkit.WriteFail(w, r, 503, "maintenance", "系统维护中，请稍后再试", nil)
			return
		}
		next.ServeHTTP(w, r)
	})
}
