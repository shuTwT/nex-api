package dashboard

import (
	"github.com/shuTwT/nex-api/internal/service/auth"
	"net/http/httptest"
	"testing"
)

func TestOverviewPermissions(t *testing.T) {
	for _, tc := range []struct {
		role, scope string
		want        int
	}{{"", "personal", 401}, {"user", "platform", 403}, {"user", "other", 400}} {
		r := httptest.NewRequest("GET", "/api/dashboard/overview?scope="+tc.scope, nil)
		if tc.role != "" {
			r = r.WithContext(auth.WithAuthContext(r.Context(), auth.AuthContext{User: auth.User{ID: "alice", Role: tc.role}}))
		}
		w := httptest.NewRecorder()
		new(Handler).overview(w, r)
		if w.Code != tc.want {
			t.Errorf("%s %s: got %d, want %d", tc.role, tc.scope, w.Code, tc.want)
		}
	}
}
