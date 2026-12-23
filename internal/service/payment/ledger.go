package payment

import (
	"context"
	"time"

	"github.com/shuTwT/nex-api/ent"
	"github.com/shuTwT/nex-api/ent/creditledger"
	"github.com/shuTwT/nex-api/internal/service/apierror"
	"github.com/shuTwT/nex-api/internal/service/credits"
	"github.com/shuTwT/nex-api/pkg/domain/model"
)

var ledgerLabels = map[string]string{
	credits.Initial:    "初始积分",
	credits.Opening:    "迁移差额",
	credits.Recharge:   "充值",
	credits.Redemption: "兑换",
	credits.Adjustment: "管理员调整",
	credits.GrantKind:  "订阅发放",
	credits.Reserved:   "预扣",
	credits.Debit:      "调用",
	credits.Returned:   "退回",
	credits.Expiry:     "到期",
}

// Ledger reads the total and the selected page at one snapshot. Future
// expiries become visible exactly when the corresponding benefit ends.
func (s *Service) Ledger(ctx context.Context, userID string, page, limit int) ([]model.CreditEvent, int, error) {
	if page < 1 || limit < 1 || limit > 100 {
		return nil, 0, apierror.ErrValidation
	}
	tx, err := s.client.Tx(ctx)
	if err != nil {
		return nil, 0, err
	}
	defer tx.Rollback()
	q := tx.CreditLedger.Query().Where(creditledger.UserId(userID), creditledger.AtMicrosLTE(s.clock.Now().UnixMicro()))
	total, err := q.Clone().Unique(false).Count(ctx)
	if err != nil {
		return nil, 0, err
	}
	items := make([]model.CreditEvent, 0, limit)
	if total > 0 && page-1 <= (total-1)/limit {
		rows, err := q.Order(ent.Desc(creditledger.FieldAtMicros, creditledger.FieldID)).Offset((page - 1) * limit).Limit(limit).All(ctx)
		if err != nil {
			return nil, 0, err
		}
		for _, r := range rows {
			label := ledgerLabels[r.Kind]
			if label == "" {
				label = r.Kind
			}
			items = append(items, model.CreditEvent{
				ID: r.ID, Kind: label, Source: r.Source, Reference: r.Reference,
				Credits: r.Credits, Estimated: r.Estimated, SubscriptionID: r.SubscriptionId,
				At: time.UnixMicro(r.AtMicros).UTC().Format(time.RFC3339Nano),
			})
		}
	}
	return items, total, tx.Commit()
}
