package dashboard

import (
	"context"
	"math"
	"sort"
	"time"

	"github.com/shuTwT/nex-api/ent"
	"github.com/shuTwT/nex-api/ent/api"
	"github.com/shuTwT/nex-api/ent/apiusage"
	"github.com/shuTwT/nex-api/ent/payment"
	"github.com/shuTwT/nex-api/ent/ticket"
	"github.com/shuTwT/nex-api/ent/user"
	"github.com/shuTwT/nex-api/internal/infra/pay"
	"github.com/shuTwT/nex-api/internal/service/credits"
	"github.com/shuTwT/nex-api/pkg/domain/model"
)

func (s *Service) Overview(ctx context.Context, id string, platform bool) (*model.OverviewResp, error) {
	if !platform {
		return s.overviewAt(ctx, id, false, time.Now())
	}
	// Only the platform-wide aggregate is shared. Personal balances are always live.
	s.platformMu.Lock()
	defer s.platformMu.Unlock()
	now := time.Now()
	if s.platform != nil && now.Sub(s.platformAt) < 10*time.Second && now.YearDay() == s.platformAt.YearDay() {
		return s.platform, nil
	}
	out, err := s.overviewAt(ctx, id, true, now)
	if err == nil {
		s.platform = out
		s.platformAt = now
	}
	return out, err
}

func (s *Service) overviewAt(ctx context.Context, id string, platform bool, now time.Time) (*model.OverviewResp, error) {
	today := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, now.Location())
	week := today.AddDate(0, 0, -6)
	month := today.AddDate(0, 0, 1-today.Day())
	out := &model.OverviewResp{Days: make([]model.OverviewDay, 7)}
	days := map[string]*model.OverviewDay{}
	for i := range out.Days {
		d := &out.Days[i]
		d.Date = week.AddDate(0, 0, i).Format(time.DateOnly)
		days[d.Date] = d
	}
	since := week
	recent := s.db.ApiUsage.Query()

	if platform {
		out.Platform = &model.PlatformOverview{}
		if err := s.platformStats(ctx, out.Platform, days, today, month, week, now); err != nil {
			return nil, err
		}
		recent.Where(apiusage.Status("failed"))
	} else {
		summary, err := credits.Summary(ctx, s.db, id, now)
		if err != nil {
			return nil, err
		}
		out.Personal = &model.PersonalOverview{Balance: summary.AccountBalance, SubscriptionSummary: summary}
		if month.Before(since) {
			since = month
		}

		recent.Where(apiusage.UserId(id))
	}
	var err error
	out.Recent, err = recentCalls(ctx, recent)
	if err != nil {
		return nil, err
	}
	active := map[string]bool{}
	popular, spending := map[string]int{}, map[string]int{}
	query := `SELECT createdAt,apiId,userId,status,credits FROM ApiUsage WHERE status IN ('success','failed') AND createdAt>=?`
	args := []any{since.AddDate(0, 0, -1)}
	if !platform {
		query += " AND userId=?"
		args = append(args, id)
	}
	rows, err := s.db.ReportRows(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var r ent.ApiUsage
	for rows.Next() {
		if err = rows.Scan(&r.CreatedAt, &r.ApiId, &r.UserId, &r.Status, &r.Credits); err != nil {
			return nil, err
		}
		at := r.CreatedAt.In(now.Location())
		if at.After(now) {
			continue
		}
		success := r.Status == "success"
		if p := out.Personal; p != nil && success && !at.Before(month) {
			p.MonthCredits += r.Credits
		}
		if at.Before(week) {
			continue
		}
		day := days[at.Format(time.DateOnly)]
		day.Calls++
		if platform && !at.Before(today) {
			active[r.UserId] = true
		}
		if success {
			day.Success++
			day.Credits += r.Credits
			popular[r.ApiId]++
			if platform && r.Credits > 0 {
				spending[r.UserId] += r.Credits
			}
		}
	}
	if err = rows.Err(); err != nil {
		return nil, err
	}
	out.APIs = topFive(popular)
	if len(out.APIs) > 0 {
		items, err := s.db.Api.Query().Where(api.IDIn(rankIDs(out.APIs)...)).Select(api.FieldName).All(ctx)
		if err != nil {
			return nil, err
		}
		for _, item := range items {
			setRankName(out.APIs, item.ID, item.Name)
		}
	}
	if p := out.Platform; p != nil {
		p.ActiveUsers = len(active)
		p.TopUsers = topFive(spending)
		if len(p.TopUsers) > 0 {
			accounts, err := s.db.User.Query().Where(user.IDIn(rankIDs(p.TopUsers)...)).Select(user.FieldUsername).All(ctx)
			if err != nil {
				return nil, err
			}
			for _, item := range accounts {
				setRankName(p.TopUsers, item.ID, item.Username)
			}
		}
	}
	return out, nil
}

func (s *Service) platformStats(ctx context.Context, p *model.PlatformOverview, days map[string]*model.OverviewDay, today, month, week, now time.Time) error {
	var err error
	p.Users, err = s.db.User.Query().Count(ctx)
	if err != nil {
		return err
	}
	joined, err := s.db.User.Query().Where(user.CreatedAtGTE(today.AddDate(0, 0, -1))).Select(user.FieldCreatedAt).All(ctx)
	if err != nil {
		return err
	}
	for _, u := range joined {
		if !u.CreatedAt.Before(today) && !u.CreatedAt.After(now) {
			p.NewUsers++
		}
	}
	p.PendingTickets, err = s.db.Ticket.Query().Where(ticket.Status("pending")).Count(ctx)
	if err != nil {
		return err
	}
	orders := s.db.Payment.Query().Where(payment.MethodNEQ(string(pay.PaymentMethodMock)), payment.Currency("CNY"), payment.AmountGT(0))
	pending, err := orders.Clone().Where(payment.Status(string(pay.PaymentStatePending))).Select(payment.FieldExpiredAt).All(ctx)
	if err != nil {
		return err
	}
	for _, o := range pending {
		if o.ExpiredAt.IsZero() || o.ExpiredAt.After(now) {
			p.PendingOrders++
		}
	}
	since := month
	if week.Before(since) {
		since = week
	}
	paid, err := orders.Where(payment.Status(string(pay.PaymentStatePaid)), payment.PaidAtGTE(since.AddDate(0, 0, -1))).Select(payment.FieldPaidAt, payment.FieldAmount).All(ctx)
	if err != nil {
		return err
	}
	for _, o := range paid {
		if o.PaidAt.After(now) {
			continue
		}
		cents := int64(math.Round(o.Amount * 100))
		if !o.PaidAt.Before(month) {
			p.MonthRevenueCents += cents
		}
		if day := days[o.PaidAt.In(now.Location()).Format(time.DateOnly)]; day != nil {
			day.RevenueCents += cents
		}
	}
	return nil
}
func topFive(values map[string]int) []model.OverviewRank {
	rows := make([]model.OverviewRank, 0, len(values))
	for id, v := range values {
		rows = append(rows, model.OverviewRank{ID: id, Value: v})
	}
	sort.Slice(rows, func(i, j int) bool {
		if rows[i].Value == rows[j].Value {
			return rows[i].ID < rows[j].ID
		}
		return rows[i].Value > rows[j].Value
	})
	return rows[:min(5, len(rows))]
}
func rankIDs(rows []model.OverviewRank) []string {
	ids := make([]string, len(rows))
	for i, r := range rows {
		ids[i] = r.ID
	}
	return ids
}
func setRankName(rows []model.OverviewRank, id, name string) {
	for i, r := range rows {
		if r.ID == id {
			rows[i].Name = name
			return
		}
	}
}
