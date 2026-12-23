// Package dashboard provides the dashboard/usage statistics service.
package dashboard

import (
	"context"
	"fmt"
	"sort"
	"time"

	"entgo.io/ent/dialect/sql"

	"github.com/shuTwT/nex-api/ent"
	"github.com/shuTwT/nex-api/ent/api"
	"github.com/shuTwT/nex-api/ent/apiusage"
	"github.com/shuTwT/nex-api/ent/subscription"
	"github.com/shuTwT/nex-api/ent/user"
	"github.com/shuTwT/nex-api/internal/service/stats"
	"github.com/shuTwT/nex-api/pkg/domain/model"
)

type ActivityView = model.DashboardActivityResp
type TopAPIView = model.DashboardTopAPIResp

// Service owns dashboard queries; the handler only adapts HTTP.
type Service struct {
	db    *ent.Client
	stats *stats.Store
}

func NewService(db *ent.Client, statStore *stats.Store) (*Service, error) {
	if db == nil || statStore == nil {
		return nil, fmt.Errorf("dashboard: database and stats store are required")
	}
	return &Service{db: db, stats: statStore}, nil
}

// DashboardStats returns the per-user dashboard counters.
func (s *Service) DashboardStats(ctx context.Context, userID string) (map[string]int64, error) {
	now := time.Now()
	firstDay := time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, now.Location())
	monthly, err := monthlyCreditsUsed(ctx, s.db, userID, firstDay)
	if err != nil {
		return nil, fmt.Errorf("sum monthly credits: %w", err)
	}
	counts, err := stats.CountsByAPI(ctx, stats.SuccessfulCalls(s.db).Where(apiusage.UserId(userID)))
	if err != nil {
		return nil, fmt.Errorf("read dashboard counters: %w", err)
	}
	var apiCalls int64
	for _, row := range counts {
		apiCalls += row.Count
	}
	active := len(counts)
	account, err := s.db.User.Query().Where(user.ID(userID)).Select(user.FieldCredits).Only(ctx)
	if err != nil && !ent.IsNotFound(err) {
		return nil, fmt.Errorf("load account balance: %w", err)
	}
	balance := 0
	if account != nil {
		balance = account.Credits
	}
	return map[string]int64{"monthlyCreditsUsed": int64(monthly), "apiCalls": apiCalls, "accountBalance": int64(balance), "activeApis": int64(active)}, nil
}

func monthlyCreditsUsed(ctx context.Context, db *ent.Client, userID string, firstDay time.Time) (int, error) {
	return stats.SuccessfulCalls(db).
		Where(apiusage.UserId(userID), apiusage.CreatedAtGTE(firstDay)).
		Aggregate(func(selector *sql.Selector) string {
			return "COALESCE(" + sql.Sum(selector.C(apiusage.FieldCredits)) + ", 0)"
		}).
		Int(ctx)
}

// Activity returns the ten most recent usage rows for the user.
func (s *Service) Activity(ctx context.Context, userID string) ([]ActivityView, error) {
	return recentCalls(ctx, s.db.ApiUsage.Query().Where(apiusage.UserId(userID)))
}
func recentCalls(ctx context.Context, q *ent.ApiUsageQuery) ([]ActivityView, error) {
	items, err := q.WithAPI().Order(apiusage.ByCreatedAt(sql.OrderDesc())).Limit(10).All(ctx)
	if err != nil {
		return nil, fmt.Errorf("list recent activity: %w", err)
	}
	activities := make([]ActivityView, 0, len(items))
	for _, item := range items {
		name, alias := "", ""
		if item.Edges.API != nil {
			name, alias = item.Edges.API.Name, item.Edges.API.Alias
		}
		activities = append(activities, ActivityView{ID: item.ID, APIName: name, APIAlias: alias, Credits: item.Credits, Status: item.Status, CreatedAt: item.CreatedAt.UTC().Format(timeFormat)})
	}
	return activities, nil
}

// TopAPIs returns the user's top five APIs by call count.
func (s *Service) TopAPIs(ctx context.Context, userID string) ([]TopAPIView, error) {
	counts, err := stats.CountsByAPI(ctx, stats.SuccessfulCalls(s.db).Where(apiusage.UserId(userID)))
	if err != nil {
		return nil, fmt.Errorf("read top API counters: %w", err)
	}
	sort.SliceStable(counts, func(i, j int) bool { return counts[i].Count > counts[j].Count })
	if len(counts) > 5 {
		counts = counts[:5]
	}
	if len(counts) == 0 {
		return []TopAPIView{}, nil
	}
	total := int64(0)
	for _, item := range counts {
		total += item.Count
	}
	ids := make([]string, 0, len(counts))
	for _, item := range counts {
		ids = append(ids, item.APIID)
	}
	details, err := s.db.Api.Query().Where(api.IDIn(ids...)).All(ctx)
	if err != nil {
		return nil, fmt.Errorf("load top API details: %w", err)
	}
	names := make(map[string]string, len(details))
	for _, detail := range details {
		names[detail.ID] = detail.Name
	}
	result := make([]TopAPIView, 0, len(counts))
	for _, item := range counts {
		name := names[item.APIID]
		if name == "" {
			name = item.APIID
		}
		percentage := 0
		if total > 0 {
			percentage = int((item.Count*100 + total/2) / total)
		}
		result = append(result, TopAPIView{Name: name, Calls: item.Count, Percentage: percentage})
	}
	return result, nil
}

// UsageTrend returns hourly usage labels and datasets for the user.
func (s *Service) UsageTrend(ctx context.Context, userID, role string) (map[string]any, error) {
	now := time.Now()
	labels := make([]string, 0, 7)
	for offset := 6; offset >= 0; offset-- {
		labels = append(labels, now.Add(-time.Duration(offset)*time.Hour).Format("15:00"))
	}
	userTrend, err := s.stats.HourlyUsageTrend(ctx, userID, 7)
	if err != nil {
		return nil, fmt.Errorf("read user usage trend: %w", err)
	}
	datasets := []map[string]any{{"label": "我的积分消耗", "data": userTrend, "borderColor": "rgb(59, 130, 246)", "backgroundColor": "rgba(59, 130, 246, 0.1)"}}
	if role == "admin" {
		globalTrend, trendErr := s.stats.HourlyUsageTrend(ctx, "", 7)
		if trendErr != nil {
			return nil, fmt.Errorf("read global usage trend: %w", trendErr)
		}
		datasets = []map[string]any{{"label": "全局积分消耗", "data": globalTrend, "borderColor": "rgb(59, 130, 246)", "backgroundColor": "rgba(59, 130, 246, 0.1)"}, {"label": "我的积分消耗", "data": userTrend, "borderColor": "rgb(16, 185, 129)", "backgroundColor": "rgba(16, 185, 129, 0.1)"}}
	}
	return map[string]any{"labels": labels, "datasets": datasets}, nil
}

// Usage aggregates the recorded price, never the current catalog price.
func (s *Service) Usage(ctx context.Context, userID string) (model.UsageResp, error) {
	return s.usageAt(ctx, userID, time.Now())
}

func (s *Service) usageAt(ctx context.Context, userID string, now time.Time) (model.UsageResp, error) {
	today := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, now.Location())
	start := today.AddDate(0, 0, -29)
	usage := func() *ent.ApiUsageQuery { return stats.SuccessfulCalls(s.db).Where(apiusage.UserId(userID)) }
	var totals []struct {
		Calls   int
		Credits int
	}
	err := usage().Aggregate(ent.As(ent.Count(), "calls"), func(q *sql.Selector) string {
		return "COALESCE(" + sql.Sum(q.C(apiusage.FieldCredits)) + ", 0) AS credits"
	}).Scan(ctx, &totals)
	if err != nil {
		return model.UsageResp{}, fmt.Errorf("load usage totals: %w", err)
	}
	plan, err := s.currentPlan(ctx, userID, now)
	if err != nil {
		return model.UsageResp{}, err
	}
	since := start
	if plan != nil && plan.StartDate.Before(since) {
		since = plan.StartDate
	}
	rows, err := usage().Where(apiusage.CreatedAtGTE(since.AddDate(0, 0, -1)), apiusage.CreditsGT(0)).Select(apiusage.FieldCreatedAt, apiusage.FieldCredits, apiusage.FieldApiId, apiusage.FieldTokenId).All(ctx)
	if err != nil {
		return model.UsageResp{}, fmt.Errorf("load settled credits: %w", err)
	}
	hourly, daily := make([]int, 24), make([]int, 30)
	dates := make([]string, 30)
	byDate := make(map[string]int, 30)
	for i := range dates {
		dates[i] = start.AddDate(0, 0, i).Format(time.DateOnly)
		byDate[dates[i]] = i
	}
	apis, tokens := newRanking(), newRanking()
	for _, row := range rows {
		at := row.CreatedAt.In(now.Location())
		if at.After(now) {
			continue
		}
		if plan != nil && !at.Before(plan.StartDate) {
			plan.Spent += row.Credits
		}
		day, ok := byDate[at.Format(time.DateOnly)]
		if !ok {
			continue
		}
		apis.add(row.ApiId, row.Credits, day >= 23)
		tokens.add(row.TokenId, row.Credits, day >= 23)
		daily[day] += row.Credits
		if day == 29 {
			hourly[at.Hour()] += row.Credits
		}
	}
	sum := func(values []int) int {
		n := 0
		for _, v := range values {
			n += v
		}
		return n
	}
	account, err := s.db.User.Query().Where(user.ID(userID)).Select(user.FieldCredits).Only(ctx)
	if err != nil {
		return model.UsageResp{}, fmt.Errorf("load usage balance: %w", err)
	}
	apiRanks, tokenRanks, err := s.rankings(ctx, userID, apis, tokens)
	if err != nil {
		return model.UsageResp{}, err
	}
	return model.UsageResp{
		Subscription: plan, APIs: apiRanks, Tokens: tokenRanks,
		AccountBalance: account.Credits, TotalUsage: totals[0].Calls, TotalCreditsSpent: totals[0].Credits,
		TodayCredits: daily[29], Last7DaysCredits: sum(daily[23:]), Last30DaysCredits: sum(daily),
		TodayHourlyCredits: hourly, DailyCredits: daily, Dates: dates,
	}, nil
}

// GlobalStats returns global or per-API request counters.
func (s *Service) GlobalStats(ctx context.Context, statsType string) (any, error) {
	if statsType != "global" && statsType != "all" {
		return map[string]string{"message": "Specify type=global or type=all"}, nil
	}
	items, err := s.db.Api.Query().Select(api.FieldAlias, api.FieldCallCount).All(ctx)
	if err != nil {
		return nil, fmt.Errorf("read global stats: %w", err)
	}
	counts := make(map[string]int64, len(items))
	var total int64
	for _, item := range items {
		counts[item.Alias] = int64(item.CallCount)
		total += int64(item.CallCount)
	}
	if statsType == "global" {
		return map[string]int64{"totalRequests": total}, nil
	}
	return counts, nil
}

// APIStats returns the request count for one API alias.
func (s *Service) APIStats(ctx context.Context, userID, alias string, perUser bool) (map[string]any, error) {
	var count int
	var err error
	if perUser {
		count, err = stats.SuccessfulCalls(s.db).Where(apiusage.UserId(userID), apiusage.HasAPIWith(api.Alias(alias))).Count(ctx)
	} else {
		var item *ent.Api
		item, err = s.db.Api.Query().Where(api.Alias(alias)).Select(api.FieldCallCount).Only(ctx)
		if ent.IsNotFound(err) {
			err = nil
		} else if err == nil {
			count = item.CallCount
		}
	}
	if err != nil {
		return nil, fmt.Errorf("read API stats: %w", err)
	}
	return map[string]any{"apiAlias": alias, "requestCount": int64(count)}, nil
}

const timeFormat = "2006-01-02T15:04:05.000Z"

func (s *Service) currentPlan(ctx context.Context, userID string, now time.Time) (*model.UsageSubscriptionResp, error) {
	var plan *model.UsageSubscriptionResp
	current, err := s.db.Subscription.Query().Where(subscription.UserId(userID), subscription.IsActive(true)).Order(subscription.ByCreatedAt(sql.OrderDesc())).First(ctx)
	if err != nil && !ent.IsNotFound(err) {
		return nil, fmt.Errorf("load subscription: %w", err)
	}
	if current != nil && !current.StartDate.After(now) && current.EndDate.After(now) {
		plan = &model.UsageSubscriptionResp{PlanName: current.PlanName, Credits: current.Credits, StartDate: current.StartDate, EndDate: current.EndDate}
	}
	// SQLite stores timestamps with different offsets. Compare actual instants in Go.
	return plan, nil
}
