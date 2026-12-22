package marketplace

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	_ "github.com/mattn/go-sqlite3"
	"github.com/shuTwT/nex-api/ent/enttest"
	"github.com/shuTwT/nex-api/internal/infra/database/redistest"
	service "github.com/shuTwT/nex-api/internal/service/marketplace"
	"github.com/shuTwT/nex-api/internal/service/stats"
	"github.com/shuTwT/nex-api/pkg/domain/model"
)

func marketFixture(t *testing.T) *chi.Mux {
	t.Helper()
	ctx := t.Context()
	db := enttest.Open(t, "sqlite3", "file:"+t.TempDir()+"/market.db?_fk=1")
	t.Cleanup(func() { db.Close() })
	first := db.ApiCategory.Create().SetID("base").SetName("常用").SetDescription("").SaveX(ctx)
	last := db.ApiCategory.Create().SetID("extra").SetName("扩展").SetDescription("").SaveX(ctx)
	redis := redistest.New(t)
	store, err := stats.NewStore(redis)
	if err != nil {
		t.Fatal(err)
	}
	prefix := fmt.Sprintf("market-%d-", time.Now().UnixNano())
	for i := 1; i <= 24; i++ {
		cat, kind := first, "stdio"
		if i > 20 {
			cat, kind = last, "sse"
		}
		name := fmt.Sprintf("Item%02d", i)
		key := prefix + name
		db.Api.Create().SetName("API " + name).SetAlias(key).SetDescription("test").SetEndpoint("/" + name).SetMethod("GET").SetCategory(cat).SetCallCount(100 - i).SetIsActive(i <= 23).SaveX(ctx)
		m := db.McpService.Create().SetName("MCP " + name).SetIdentifier(key).SetType(kind).SetCallCount(100 - i).SetIsActive(i <= 23)
		if i != 23 {
			m.SetCategory(cat)
		}
		m.SaveX(ctx)
	}
	matrix := stats.NewKeyMatrix()
	hour := time.Now().UTC().Truncate(time.Hour)
	for _, key := range []string{matrix.APIRequestTrend(prefix+"Item22", hour), matrix.MCPRequestTrend(prefix+"Item22", hour)} {
		if err := redis.Set(ctx, key, 17, time.Minute*10).Err(); err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() { redis.Del(context.Background(), key) })
	}
	svc, err := service.NewService(db, store)
	if err != nil {
		t.Fatal(err)
	}
	h, err := NewHandler(svc)
	if err != nil {
		t.Fatal(err)
	}
	mux := chi.NewRouter()
	if err := RegisterRoutes(mux, h); err != nil {
		t.Fatal(err)
	}
	return mux
}

func TestMarketplacePages(t *testing.T) {
	mux := marketFixture(t)
	for _, tc := range []struct {
		path        string
		total, size int
		first       string
	}{
		{"apis?limit=5", 23, 5, "API Item01"},
		{"apis?page=2", 23, 3, "API Item21"},
		{"mcp-services?page=2", 23, 3, "MCP Item21"},
		{"apis?search=item22&category=extra", 1, 1, "API Item22"},
		{"mcp-services?type=sse&category=extra&search=item21", 1, 1, "MCP Item21"},
		{"mcp-services?category=uncategorized", 1, 1, "MCP Item23"},
		{"apis?sort=calls", 23, 20, "API Item22"},
		{"mcp-services?sort=calls", 23, 20, "MCP Item22"},
		{"apis?search=Item24", 0, 0, ""},
	} {
		t.Run(tc.path, func(t *testing.T) {
			w := httptest.NewRecorder()
			mux.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/api/marketplace/"+tc.path, nil))
			var res struct {
				Data struct {
					List []struct {
						Name           string
						TodayCallCount int
					}
					Total int
				}
			}
			if err := json.Unmarshal(w.Body.Bytes(), &res); err != nil {
				t.Fatal(err)
			}
			d := res.Data
			if strings.Contains(tc.path, "sort=calls") && len(d.List) > 0 && d.List[0].TodayCallCount != 17 {
				t.Errorf("recent calls = %d, want 17", d.List[0].TodayCallCount)
			}
			if w.Code != 200 || d.Total != tc.total || d.List == nil || len(d.List) != tc.size || tc.size > 0 && d.List[0].Name != tc.first {
				t.Fatalf("unexpected page: %.300s", w.Body.String())
			}
		})
	}
	for _, path := range []string{"stats", "mcp-stats"} {
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, httptest.NewRequest("GET", "/api/marketplace/"+path, nil))
		var res struct {
			Data struct{ Categories, Types []model.MarketplaceFilter }
		}
		if err := json.Unmarshal(w.Body.Bytes(), &res); err != nil {
			t.Fatal(err)
		}
		if len(res.Data.Categories) < 2 || res.Data.Categories[0].Count != 20 || path == "mcp-stats" && (len(res.Data.Types) != 2 || res.Data.Types[1].Count != 3) {
			t.Fatal(w.Body.String())
		}
	}
}
