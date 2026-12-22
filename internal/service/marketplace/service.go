// Package marketplace provides the public marketplace listing service.
package marketplace

import (
	"context"
	"fmt"

	"github.com/shuTwT/nex-api/ent"
	"github.com/shuTwT/nex-api/ent/api"
	"github.com/shuTwT/nex-api/ent/mcpservice"
	servicemcpgateway "github.com/shuTwT/nex-api/internal/service/mcpgateway"
	"github.com/shuTwT/nex-api/internal/service/stats"
	"github.com/shuTwT/nex-api/pkg/domain/model"
)

type APIView = model.MarketplaceAPIResp
type MCPView = model.MarketplaceMCPResp

// ListOptions filters a marketplace listing.
type ListOptions struct {
	Page     int
	Limit    int
	Search   string
	Category string
	Type     string
	Sort     string
}

// Service owns marketplace queries; the handler only adapts HTTP.
type Service struct {
	db       *ent.Client
	stats    *stats.Store
	executor servicemcpgateway.Executor
}

func NewService(db *ent.Client, statStore *stats.Store) (*Service, error) {
	if db == nil || statStore == nil {
		return nil, fmt.Errorf("marketplace: database and stats store are required")
	}
	executor, err := servicemcpgateway.NewProxyExecutor(servicemcpgateway.StdioOptions{})
	if err != nil {
		return nil, fmt.Errorf("marketplace: create MCP tool discovery executor: %w", err)
	}
	return &Service{db: db, stats: statStore, executor: executor}, nil
}

// snapshot reads the global stats snapshot, degrading to an empty snapshot
// when the stats service (Redis) is unavailable so the public marketplace
// stays available.
func (s *Service) snapshot(ctx context.Context) stats.Snapshot {
	snapshot, err := s.stats.Snapshot(ctx)
	if err != nil {
		return stats.Snapshot{}
	}
	return snapshot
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
	matches, err := query.Clone().Select(api.FieldID, api.FieldAlias, api.FieldCallCount).All(ctx)
	if err != nil {
		return nil, 0, fmt.Errorf("rank marketplace APIs: %w", err)
	}
	snapshot := s.snapshot(ctx)
	rows := make([]candidate, len(matches))
	for i, item := range matches {
		rows[i] = candidate{id: item.ID, key: item.Alias, calls: canonicalOrDatabase(snapshot.APIs, item.Alias, int64(item.CallCount))}
	}
	ids, recent := rankedPage(ctx, rows, options, s.stats.RecentAPICalls)
	views := make([]APIView, 0, len(ids))
	if len(ids) == 0 {
		return views, len(rows), nil
	}
	items, err := query.Where(api.IDIn(ids...)).WithCategory().All(ctx)
	if err != nil {
		return nil, 0, fmt.Errorf("list marketplace APIs: %w", err)
	}
	byID := make(map[string]*ent.Api, len(items))
	for _, item := range items {
		byID[item.ID] = item
	}
	for _, id := range ids {
		if item := byID[id]; item != nil {
			views = append(views, s.toAPIView(item, snapshot, false, recent[item.Alias]))
		}
	}
	return views, len(rows), nil
}

// GetAPI returns one active API by ID.
func (s *Service) GetAPI(ctx context.Context, id string) (APIView, error) {
	item, err := s.db.Api.Query().Where(api.ID(id), api.IsActive(true)).WithCategory().Only(ctx)
	if err != nil {
		return APIView{}, err
	}
	trend, _ := s.stats.APIRequestTrend(ctx, item.Alias, 24)
	return s.toAPIView(item, s.snapshot(ctx), true, sumInt64(trend)), nil
}

// APIStats returns aggregate API counts.
func (s *Service) APIStats(ctx context.Context) (model.MarketplaceAPIStats, error) {
	var result model.MarketplaceAPIStats
	items, err := s.db.Api.Query().Where(api.IsActive(true)).Select(api.FieldPricing, api.FieldAlias, api.FieldCategoryId, api.FieldCallCount).WithCategory().All(ctx)
	if err != nil {
		return result, fmt.Errorf("marketplace API stats: %w", err)
	}
	snapshot := s.snapshot(ctx)
	categories := filters{}

	for _, item := range items {
		if item.Pricing == 0 {
			result.FreeAPIs++
		}
		result.TotalCallCount += canonicalOrDatabase(snapshot.APIs, item.Alias, int64(item.CallCount))
		if c := item.Edges.Category; c != nil {
			categories.add(c.ID, c.Name)
		}
	}
	result.TotalAPIs = len(items)
	result.PaidAPIs = len(items) - result.FreeAPIs
	result.Categories = categories.sorted()

	return result, nil
}

// ListMCP returns a page of active marketplace MCP services.
func (s *Service) ListMCP(ctx context.Context, options ListOptions) ([]MCPView, int, error) {
	query := s.db.McpService.Query().Where(mcpservice.IsActive(true))
	if options.Search != "" {
		query = query.Where(mcpservice.Or(mcpservice.NameContainsFold(options.Search), mcpservice.IdentifierContainsFold(options.Search), mcpservice.DescriptionContainsFold(options.Search)))
	}
	if options.Category == "uncategorized" {
		query = query.Where(mcpservice.CategoryIdIsNil())
	} else if options.Category != "" && options.Category != "all" {
		query = query.Where(mcpservice.CategoryId(options.Category))
	}
	if options.Type != "" && options.Type != "all" {
		query = query.Where(mcpservice.Type(options.Type))
	}
	matches, err := query.Clone().Select(mcpservice.FieldID, mcpservice.FieldIdentifier, mcpservice.FieldCallCount).All(ctx)
	if err != nil {
		return nil, 0, fmt.Errorf("rank marketplace MCPs: %w", err)
	}
	snapshot := s.snapshot(ctx)
	rows := make([]candidate, len(matches))
	for i, item := range matches {
		rows[i] = candidate{id: item.ID, key: item.Identifier, calls: canonicalOrDatabase(snapshot.MCPs, item.Identifier, int64(item.CallCount))}
	}
	ids, recent := rankedPage(ctx, rows, options, s.stats.RecentMCPCalls)
	views := make([]MCPView, 0, len(ids))
	if len(ids) == 0 {
		return views, len(rows), nil
	}
	items, err := query.Where(mcpservice.IDIn(ids...)).WithCategory().All(ctx)
	if err != nil {
		return nil, 0, fmt.Errorf("list marketplace MCPs: %w", err)
	}
	byID := make(map[string]*ent.McpService, len(items))
	for _, item := range items {
		byID[item.ID] = item
	}
	for _, id := range ids {
		if item := byID[id]; item != nil {
			views = append(views, s.toMCPView(item, snapshot, false, recent[item.Identifier]))
		}
	}
	return views, len(rows), nil
}

// GetMCP returns one active MCP service by ID.
func (s *Service) GetMCP(ctx context.Context, id string) (MCPView, error) {
	item, err := s.db.McpService.Query().Where(mcpservice.ID(id), mcpservice.IsActive(true)).WithCategory().Only(ctx)
	if err != nil {
		return MCPView{}, err
	}
	trend, _ := s.stats.MCPRequestTrend(ctx, item.Identifier, 24)
	return s.toMCPView(item, s.snapshot(ctx), true, sumInt64(trend)), nil
}

// MCPStats returns aggregate MCP service counts.
func (s *Service) MCPStats(ctx context.Context) (model.MarketplaceMCPStats, error) {
	var result model.MarketplaceMCPStats
	items, err := s.db.McpService.Query().Where(mcpservice.IsActive(true)).Select(mcpservice.FieldPricing, mcpservice.FieldIdentifier, mcpservice.FieldCategoryId, mcpservice.FieldCallCount, mcpservice.FieldType).WithCategory().All(ctx)
	if err != nil {
		return result, fmt.Errorf("marketplace MCP stats: %w", err)
	}
	snapshot := s.snapshot(ctx)
	categories := filters{}
	types := filters{}
	for _, item := range items {
		if item.Pricing == 0 {
			result.FreeServices++
		}
		result.TotalCallCount += canonicalOrDatabase(snapshot.MCPs, item.Identifier, int64(item.CallCount))
		if c := item.Edges.Category; c != nil {
			categories.add(c.ID, c.Name)
		} else {
			categories.add("uncategorized", "未分类")
		}
		types.add(item.Type, item.Type)
	}
	result.TotalServices = len(items)
	result.PaidServices = len(items) - result.FreeServices
	result.Categories = categories.sorted()
	result.Types = types.sorted()
	return result, nil
}

func (s *Service) toAPIView(item *ent.Api, snapshot stats.Snapshot, detail bool, recent int64) APIView {
	return APIView{ID: item.ID, Name: item.Name, Description: item.Description, Alias: item.Alias, Endpoint: item.Endpoint, Method: item.Method, Pricing: item.Pricing, Category: item.Edges.Category.Name, IsFree: item.Pricing == 0, IsActive: detail && item.IsActive, TodayCallCount: recent, UserCount: countAPIUsers(snapshot.UserAPIs, item.Alias), TotalCallCount: canonicalOrDatabase(snapshot.APIs, item.Alias, int64(item.CallCount)), CreatedAt: item.CreatedAt.UTC().Format(timeFormat), UpdatedAt: item.UpdatedAt.UTC().Format(timeFormat)}
}

func (s *Service) toMCPView(item *ent.McpService, snapshot stats.Snapshot, detail bool, recent int64) MCPView {
	category := "未分类"
	if item.Edges.Category != nil {
		category = item.Edges.Category.Name
	}
	return MCPView{ID: item.ID, Name: item.Name, Identifier: item.Identifier, Category: category, Description: item.Description, Documentation: item.Documentation, Type: item.Type, Pricing: item.Pricing, IsFree: item.Pricing == 0, IsActive: detail && item.IsActive, TodayCallCount: recent, UserCount: countMCPUsers(snapshot.UserMCPs, item.Identifier), TotalCallCount: canonicalOrDatabase(snapshot.MCPs, item.Identifier, int64(item.CallCount)), CreatedAt: item.CreatedAt.UTC().Format(timeFormat), UpdatedAt: item.UpdatedAt.UTC().Format(timeFormat)}
}

const timeFormat = "2006-01-02T15:04:05.000Z"

func canonicalOrDatabase(values map[string]int64, key string, fallback int64) int64 {
	value, ok := values[key]
	if ok {
		return value
	}
	return fallback
}

func countAPIUsers(values map[stats.UserAPIKey]int64, alias string) int {
	count := 0
	for key, value := range values {
		if key.Alias == alias && value > 0 {
			count++
		}
	}
	return count
}

func countMCPUsers(values map[stats.UserMCPKey]int64, identifier string) int {
	count := 0
	for key, value := range values {
		if key.Identifier == identifier && value > 0 {
			count++
		}
	}
	return count
}

func sumInt64(values []int64) int64 {
	var total int64
	for _, value := range values {
		total += value
	}
	return total
}
