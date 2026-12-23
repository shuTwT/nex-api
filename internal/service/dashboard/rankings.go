package dashboard

import (
	"context"
	"sort"

	"github.com/shuTwT/nex-api/ent/api"
	"github.com/shuTwT/nex-api/ent/apitoken"
	"github.com/shuTwT/nex-api/pkg/domain/model"
)

type ranking struct {
	week, month map[string]model.UsageRankingResp
}

func newRanking() ranking {
	return ranking{week: make(map[string]model.UsageRankingResp), month: make(map[string]model.UsageRankingResp)}
}

func (r ranking) add(id string, credits int, recent bool) {
	add := func(rows map[string]model.UsageRankingResp) {
		row := rows[id]
		row.ID = id
		row.Calls++
		row.Credits += credits
		rows[id] = row
	}
	add(r.month)
	if recent {
		add(r.week)
	}
}

func (r ranking) ids() []string {
	ids := make([]string, 0, len(r.month))
	for id := range r.month {
		if id != "" {
			ids = append(ids, id)
		}
	}
	return ids
}

func (r ranking) sorted(names map[string]string, missing string) model.UsageRankings {
	sorted := func(rows map[string]model.UsageRankingResp) []model.UsageRankingResp {
		list := make([]model.UsageRankingResp, 0, len(rows))
		for id, row := range rows {
			row.Name = names[id]
			if row.Name == "" {
				row.Name = missing
			}
			list = append(list, row)
		}
		sort.Slice(list, func(i, j int) bool {
			a, b := list[i], list[j]
			if a.Credits != b.Credits {
				return a.Credits > b.Credits
			}
			if a.Calls != b.Calls {
				return a.Calls > b.Calls
			}
			return a.ID < b.ID
		})
		return list
	}
	return model.UsageRankings{Last7Days: sorted(r.week), Last30Days: sorted(r.month)}
}

func (s *Service) rankings(ctx context.Context, userID string, apis, tokens ranking) (model.UsageRankings, model.UsageRankings, error) {
	var empty model.UsageRankings
	apiNames := map[string]string{}
	if ids := apis.ids(); len(ids) > 0 {
		items, err := s.db.Api.Query().Where(api.IDIn(ids...)).Select(api.FieldID, api.FieldName).All(ctx)
		if err != nil {
			return empty, empty, err
		}
		for _, item := range items {
			apiNames[item.ID] = item.Name
		}
	}
	tokenNames := map[string]string{"": "未记录密钥"}
	if ids := tokens.ids(); len(ids) > 0 {
		keys, err := s.db.ApiToken.Query().Where(apitoken.UserId(userID), apitoken.IDIn(ids...)).Select(apitoken.FieldID, apitoken.FieldName).All(ctx)
		if err != nil {
			return empty, empty, err
		}
		for _, key := range keys {
			tokenNames[key.ID] = key.Name
		}
	}
	return apis.sorted(apiNames, "已删除 API"), tokens.sorted(tokenNames, "已删除密钥"), nil
}
