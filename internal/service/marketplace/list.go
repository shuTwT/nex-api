package marketplace

import (
	"cmp"
	"context"
	"slices"

	"github.com/shuTwT/nex-api/pkg/domain/model"
)

type candidate struct {
	id, key string
	calls   int64
}

// Redis counters may be newer than database callCount. Rank lightweight rows
// first, then fetch full records only for the requested page.
func rankedPage(ctx context.Context, rows []candidate, opts ListOptions, recent func(context.Context, []string) (map[string]int64, error)) ([]string, map[string]int64) {
	if len(rows) == 0 || opts.Page < 1 || opts.Limit < 1 || opts.Page-1 > (len(rows)-1)/opts.Limit {
		return nil, nil
	}
	readCounts := func(items []candidate) map[string]int64 {
		names := make([]string, len(items))
		for i, item := range items {
			names[i] = item.key
		}
		counts, _ := recent(ctx, names) // As for details, missing Redis data displays as zero.
		return counts
	}
	var counts map[string]int64
	if opts.Sort == "calls" {
		counts = readCounts(rows)
		for i, row := range rows {
			rows[i].calls = counts[row.key]
		}
	}
	slices.SortFunc(rows, func(a, b candidate) int {
		if n := cmp.Compare(b.calls, a.calls); n != 0 {
			return n
		}
		return cmp.Compare(a.id, b.id)
	})
	start := (opts.Page - 1) * opts.Limit
	page := rows[start:min(start+opts.Limit, len(rows))]
	if opts.Sort != "calls" {
		counts = readCounts(page)
	}
	ids := make([]string, len(page))
	for i, row := range page {
		ids[i] = row.id
	}
	return ids, counts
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
