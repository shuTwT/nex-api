package tickets

import (
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/shuTwT/nex-api/internal/infra/config"
	"github.com/shuTwT/nex-api/internal/infra/database"
	"github.com/shuTwT/nex-api/internal/service/auth"
	"github.com/shuTwT/nex-api/internal/service/tickets"
	"github.com/shuTwT/nex-api/pkg/domain/model"
)

func TestTicketLifecycle(t *testing.T) {
	ctx := t.Context()
	db, err := database.Open(ctx, config.Database{URL: t.TempDir() + "/tickets.db"}, slog.Default())
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	for _, id := range []string{"alice", "bob", "admin"} {
		db.User.Create().SetID(id).SetUsername(id).SetPassword("test").SetEmail(id + "@example.com").SaveX(ctx)
	}
	r := chi.NewRouter()
	RegisterRoutes(r, tickets.NewService(db))
	call := func(id, path, body string, status int, out any) {
		t.Helper()
		method := "GET"
		if body != "" {
			method = "POST"
		}
		req := httptest.NewRequestWithContext(ctx, method, "/api/tickets"+path, strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		if id != "" {
			role := "user"
			if id == "admin" {
				role = "admin"
			}
			req = req.WithContext(auth.WithAuthContext(ctx, auth.AuthContext{User: auth.User{ID: id, Role: role}}))
		}
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)
		if rec.Code != status {
			t.Fatalf("%s %s %s: %d %s", id, method, path, rec.Code, rec.Body.String())
		}
		if out != nil {
			var res struct{ Data json.RawMessage }
			if err := json.Unmarshal(rec.Body.Bytes(), &res); err != nil {
				t.Fatal(err)
			}
			if err := json.Unmarshal(res.Data, out); err != nil {
				t.Fatal(err)
			}
		}
	}
	call("", "", "", 401, nil)
	call("alice", "", `{"subject":"  ","body":"failed","category":"other"}`, 400, nil)
	var item model.TicketResp
	call("alice", "", `{"subject":"  未到账  ","category":"billing","reference":"PAY-123","body":"请核实"}`, 201, &item)
	if item.Subject != "未到账" || item.Status != "pending" || len(item.Messages) != 1 || item.Owner != "alice" {
		t.Fatal(item)
	}
	path := fmt.Sprintf("/%d", item.ID)
	events := path + "/events"
	var page model.TicketPage
	call("bob", "", "", 200, &page)
	if page.Total != 0 || page.Counts["pending"] != 0 {
		t.Fatal(page)
	}
	call("bob", path, "", 404, nil)
	call("bob", events, `{"action":"close"}`, 404, nil)
	call("admin", "?category=billing&search=pay-123&status=pending", "", 200, &page)
	if page.Total != 1 || page.Counts["pending"] != 1 || len(page.List) != 1 || len(page.List[0].Messages) != 0 {
		t.Fatal(page)
	}
	call("admin", events, `{"action":"reply","body":"已核实"}`, 200, &item)
	if item.Status != "answered" || !item.Messages[1].Staff {
		t.Fatal(item)
	}
	call("alice", events, `{"action":"reply","body":"请补充说明"}`, 200, &item)
	if item.Status != "pending" {
		t.Fatal(item)
	}
	call("alice", events, `{"action":"close"}`, 200, &item)
	if item.Status != "closed" {
		t.Fatal(item)
	}
	call("admin", events, `{"action":"reply","body":"test"}`, 409, nil)
	call("alice", events, `{"action":"reopen"}`, 200, nil)
	call("alice", path, "", 200, &item)
	if item.Status != "pending" || len(item.Messages) != 5 || item.Messages[4].Action != "reopen" {
		t.Fatal(item)
	}
}
