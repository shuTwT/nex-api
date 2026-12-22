package stats

import (
	"context"
	"fmt"

	"github.com/shuTwT/nex-api/ent"
	"github.com/shuTwT/nex-api/ent/api"
	"github.com/shuTwT/nex-api/ent/apiusage"
)

// SuccessfulCalls is shared by billing summaries and per-API statistics.
func SuccessfulCalls(db *ent.Client) *ent.ApiUsageQuery {
	return db.ApiUsage.Query().Where(apiusage.StatusEQ("success"))
}

type APICount struct {
	APIID string `json:"apiId"`
	Count int64  `json:"count"`
}

func CountsByAPI(ctx context.Context, query *ent.ApiUsageQuery) ([]APICount, error) {
	var rows []APICount
	err := query.GroupBy(apiusage.FieldApiId).Aggregate(ent.Count()).Scan(ctx, &rows)
	return rows, err
}

// ReconcileCalls only repairs undercounts. Older installations may have
// historical calls without usage rows, and finalization can race this scan.
func ReconcileCalls(ctx context.Context, db *ent.Client) error {
	rows, err := CountsByAPI(ctx, SuccessfulCalls(db))
	if err != nil {
		return fmt.Errorf("count settled calls: %w", err)
	}
	for _, row := range rows {
		count := int(row.Count)
		if err := db.Api.Update().Where(api.ID(row.APIID), api.CallCountLT(count)).SetCallCount(count).Exec(ctx); err != nil {
			return fmt.Errorf("reconcile API %s: %w", row.APIID, err)
		}
	}
	return nil
}
