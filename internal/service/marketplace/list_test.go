package marketplace

import (
	"context"
	"fmt"
	_ "github.com/mattn/go-sqlite3"
	"github.com/shuTwT/nex-api/ent/enttest"
	"testing"
	"time"
)

func TestRecentRankingBatchesAndCache(t *testing.T) {
	ctx := t.Context()
	db := enttest.Open(t, "sqlite3", "file:"+t.TempDir()+"/market.db?_fk=1")
	defer db.Close()
	cat := db.ApiCategory.Create().SetName("test").SetDescription("").SaveX(ctx)
	tx, err := db.Tx(ctx)
	if err != nil {
		t.Fatal(err)
	}
	for i := range 257 {
		id := fmt.Sprintf("item-%03d", i)
		tx.Api.Create().SetID(id).SetName(id).SetAlias(id).SetDescription("").SetEndpoint("/" + id).SetMethod("GET").SetCategoryID(cat.ID).SaveX(ctx)
	}
	if err := tx.Commit(); err != nil {
		t.Fatal(err)
	}
	var cache rankCache
	calls := 0
	recent := func(_ context.Context, keys []string) (map[string]int64, error) {
		calls++
		if len(keys) > 256 {
			t.Fatal(len(keys))
		}
		return map[string]int64{"item-256": 30}, nil
	}
	for i, want := range []int{2, 2, 4, 6} {
		opts := ListOptions{Sort: "calls", Page: i + 1}
		if i >= 2 {
			opts.Search = "item"
		}
		if i == 3 {
			cache.expires = time.Time{}
		}
		rows, err := cache.sorted(ctx, db.Api.Query(), opts, 257, recent)
		if err != nil || calls != want || len(rows) != 257 || rows[0].id != "item-256" || rows[1].id != "item-000" {
			t.Fatal(i, err, calls, len(rows))
		}
	}
}
