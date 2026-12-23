// Package marketplace provides the public marketplace listing service.
package marketplace

import (
	"context"
	"fmt"

	"entgo.io/ent/dialect/sql"

	"github.com/shuTwT/nex-api/ent"
	"github.com/shuTwT/nex-api/ent/api"
	"github.com/shuTwT/nex-api/ent/apiusage"
	"github.com/shuTwT/nex-api/internal/service/catalog"
	"github.com/shuTwT/nex-api/internal/service/stats"
	"github.com/shuTwT/nex-api/pkg/domain/model"
)

type APIView = model.MarketplaceAPIResp

// ListOptions filters a marketplace listing.
type ListOptions struct {
	Page     int
	Limit    int
	Search   string
	Category string
	Sort     string
}

// Service owns marketplace queries; the handler only adapts HTTP.
type Service struct {
	db      *ent.Client
	stats   *stats.Store
	ranking rankCache
}

func NewService(db *ent.Client, statStore *stats.Store) (*Service, error) {
	if db == nil || statStore == nil {
		return nil, fmt.Errorf("marketplace: database and stats store are required")
	}
	return &Service{db: db, stats: statStore}, nil
}

// ListAPIs returns a page of active marketplace APIs.
func (s *Service) ListAPIs(ctx context.Context, options ListOptions) ([]APIView, int, error) {
	query := s.db.Api.Query().Where(api.IsActive(true))
	if options.Search != "" {
		query = query.Where(api.Or(api.NameContainsFold(options.Search), api.DescriptionContainsFold(options.Search), api.AliasContainsFold(options.Search)))
	}
	if options.Category != "" && options.Category != "all" {
		query = query.Where(api.CategoryId(options.Category))
	}
	total, err := query.Clone().Count(ctx)
	if err != nil {
		return nil, 0, err
	}
	if options.Page < 1 || options.Limit < 1 || total == 0 || options.Page-1 > (total-1)/options.Limit {
		return []APIView{}, total, nil
	}
	start := (options.Page - 1) * options.Limit
	var ids []string
	var recent map[string]int64
	if options.Sort == "calls" {
		rows, err := s.ranking.sorted(ctx, query, options, total, s.stats.RecentAPICalls)
		if err != nil {
			return nil, 0, err
		}
		if start >= len(rows) {
			return []APIView{}, total, nil
		}
		recent = make(map[string]int64)
		for _, row := range rows[start : start+min(options.Limit, len(rows)-start)] {
			ids = append(ids, row.id)
			recent[row.key] = row.calls
		}
	} else {
		rows, err := query.Clone().Order(ent.Desc(api.FieldCallCount), api.ByID()).Offset(start).Limit(options.Limit).Select(api.FieldID, api.FieldAlias).All(ctx)
		if err != nil {
			return nil, 0, err
		}
		names := make([]string, len(rows))
		for i, row := range rows {
			ids = append(ids, row.ID)
			names[i] = row.Alias
		}
		recent, _ = s.stats.RecentAPICalls(ctx, names)
	}
	views := make([]APIView, 0, len(ids))
	if len(ids) == 0 {
		return views, total, nil
	}
	items, err := query.Where(api.IDIn(ids...)).WithCategory().All(ctx)
	if err != nil {
		return nil, 0, fmt.Errorf("list marketplace APIs: %w", err)
	}
	users, err := s.userCounts(ctx, ids)
	if err != nil {
		return nil, 0, err
	}
	byID := make(map[string]*ent.Api, len(items))
	for _, item := range items {
		byID[item.ID] = item
	}
	for _, id := range ids {
		if item := byID[id]; item != nil {
			views = append(views, s.toAPIView(item, users[id], false, recent[item.Alias]))
		}
	}
	return views, total, nil
}

// GetAPI returns one active API by ID.
func (s *Service) GetAPI(ctx context.Context, id string) (APIView, error) {
	item, err := catalog.WithDocumentation(s.db.Api.Query().Where(api.ID(id), api.IsActive(true)).WithCategory()).Only(ctx)
	if err != nil {
		return APIView{}, err
	}
	trend, _ := s.stats.APIRequestTrend(ctx, item.Alias, 24)
	users, err := s.userCounts(ctx, []string{id})
	if err != nil {
		return APIView{}, err
	}
	view := s.toAPIView(item, users[id], true, sumInt64(trend))
	view.CatalogDocumentation = catalog.DocumentationFromEntity(item)
	return view, nil
}

// APIStats returns aggregate API counts.
func (s *Service) APIStats(ctx context.Context) (model.MarketplaceAPIStats, error) {
	var result model.MarketplaceAPIStats
	items, err := s.db.Api.Query().Where(api.IsActive(true)).Select(api.FieldPricing, api.FieldAlias, api.FieldCategoryId, api.FieldCallCount).WithCategory().All(ctx)
	if err != nil {
		return result, fmt.Errorf("marketplace API stats: %w", err)
	}

	categories := filters{}

	for _, item := range items {
		if item.Pricing == 0 {
			result.FreeAPIs++
		}
		result.TotalCallCount += int64(item.CallCount)
		if c := item.Edges.Category; c != nil {
			categories.add(c.ID, c.Name)
		}
	}
	result.TotalAPIs = len(items)
	result.PaidAPIs = len(items) - result.FreeAPIs
	result.Categories = categories.sorted()

	return result, nil
}

func (s *Service) toAPIView(item *ent.Api, users int, detail bool, recent int64) APIView {
	return APIView{ID: item.ID, Name: item.Name, Description: item.Description, Alias: item.Alias, Endpoint: item.Endpoint, Method: item.Method, Pricing: item.Pricing, Category: item.Edges.Category.Name, IsFree: item.Pricing == 0, IsActive: detail && item.IsActive, TodayCallCount: recent, UserCount: users, TotalCallCount: int64(item.CallCount), CreatedAt: item.CreatedAt.UTC().Format(timeFormat), UpdatedAt: item.UpdatedAt.UTC().Format(timeFormat)}
}

const timeFormat = "2006-01-02T15:04:05.000Z"

func (s *Service) userCounts(ctx context.Context, ids []string) (map[string]int, error) {
	var rows []struct {
		APIID string `json:"apiId"`
		Users int    `json:"users"`
	}
	err := stats.SuccessfulCalls(s.db).Where(apiusage.ApiIdIn(ids...)).GroupBy(apiusage.FieldApiId).Aggregate(func(sel *sql.Selector) string {
		return sql.As(sql.Count(sql.Distinct(sel.C(apiusage.FieldUserId))), "users")
	}).Scan(ctx, &rows)
	if err != nil {
		return nil, fmt.Errorf("count API users: %w", err)
	}
	counts := make(map[string]int, len(rows))
	for _, row := range rows {
		counts[row.APIID] = row.Users
	}
	return counts, nil
}

func sumInt64(values []int64) int64 {
	var total int64
	for _, value := range values {
		total += value
	}
	return total
}
