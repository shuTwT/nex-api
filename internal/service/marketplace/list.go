package marketplace

import (
	"cmp"
	"context"
	"slices"
	"sync"
	"time"

	"github.com/shuTwT/nex-api/ent"
	"github.com/shuTwT/nex-api/ent/api"

	"github.com/shuTwT/nex-api/pkg/domain/model"
)

type candidate struct {
	id, key string
	calls   int64
}

// Keep only the most recent filtered ranking. Search strings cannot cause
// unbounded growth, and requests for subsequent pages share one ordering.
type rankCache struct {
	mu               sync.Mutex
	search, category string
	expires          time.Time
	rows             []candidate
}

func (c *rankCache) sorted(ctx context.Context, query *ent.APIQuery, opts ListOptions, total int, recent func(context.Context, []string) (map[string]int64, error)) ([]candidate, error) {
	c.mu.Lock()

	if c.search == opts.Search && c.category == opts.Category && len(c.rows) == total && time.Now().Before(c.expires) {
		rows := c.rows
		c.mu.Unlock()
		return rows, nil
	}
	c.mu.Unlock()
	const batch = 256
	rows := make([]candidate, 0, total)
	var cursor string
	available := true
	for {
		q := query.Clone()
		if cursor != "" {
			q.Where(api.IDGT(cursor))
		}
		items, err := q.Order(api.ByID()).Limit(batch).Select(api.FieldID, api.FieldAlias).All(ctx)
		if err != nil {
			return nil, err
		}
		if len(items) == 0 {
			break
		}
		names := make([]string, len(items))
		for i, item := range items {
			names[i] = item.Alias
		}
		var counts map[string]int64
		if available {
			counts, err = recent(ctx, names)
			available = err == nil
		}
		for _, item := range items {
			rows = append(rows, candidate{id: item.ID, key: item.Alias, calls: counts[item.Alias]})
		}
		if len(items) < batch {
			break
		}
		cursor = items[len(items)-1].ID
	}
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	if !available {
		// Don't mix partial Redis results into the fallback ordering or cache them.
		for i := range rows {
			rows[i].calls = 0
		}
		return rows, nil
	}
	slices.SortFunc(rows, func(a, b candidate) int {
		if n := cmp.Compare(b.calls, a.calls); n != 0 {
			return n
		}
		return cmp.Compare(a.id, b.id)
	})
	c.mu.Lock()
	defer c.mu.Unlock()
	c.rows, c.search, c.category, c.expires = rows, opts.Search, opts.Category, time.Now().Add(30*time.Second)
	return rows, nil
}

type filters map[string]model.MarketplaceFilter

func (f filters) add(id, name string) {
	f[id] = model.MarketplaceFilter{ID: id, Name: name, Count: f[id].Count + 1}
}

func (f filters) sorted() []model.MarketplaceFilter {
	result := make([]model.MarketplaceFilter, 0, len(f))
	for _, v := range f {
		result = append(result, v)
	}
	slices.SortFunc(result, func(a, b model.MarketplaceFilter) int {
		if n := cmp.Compare(b.Count, a.Count); n != 0 {
			return n
		}
		return cmp.Compare(a.ID, b.ID)
	})
	return result
}
