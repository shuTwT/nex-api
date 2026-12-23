package payment

import (
	"context"
	"encoding/csv"
	"io"
	"strconv"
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
	return s.FilteredLedger(ctx, userID, page, limit, LedgerFilter{})
}

type LedgerFilter struct {
	Kind, Direction, Source, Reference string
	From, Until                        time.Time
}

func (f LedgerFilter) query(db *ent.Client, userID string, now time.Time) (*ent.CreditLedgerQuery, error) {
	q := db.CreditLedger.Query().Where(creditledger.UserId(userID), creditledger.AtMicrosLTE(now.UnixMicro()))
	if f.Kind != "" {
		if _, ok := ledgerLabels[f.Kind]; !ok {
			return nil, apierror.ErrValidation
		}
		q.Where(creditledger.Kind(f.Kind))
	}
	switch f.Direction {
	case "income":
		q.Where(creditledger.CreditsGT(0))
	case "expense":
		q.Where(creditledger.CreditsLT(0))
	case "":
	default:
		return nil, apierror.ErrValidation
	}
	switch f.Source {
	case "general":
		q.Where(creditledger.SubscriptionIdIsNil())
	case "subscription":
		q.Where(creditledger.SubscriptionIdNotNil())
	case "":
	default:
		return nil, apierror.ErrValidation
	}
	if f.Reference != "" {
		q.Where(creditledger.Reference(f.Reference))
	}
	if !f.From.IsZero() {
		q.Where(creditledger.AtMicrosGTE(f.From.UnixMicro()))
	}
	if !f.Until.IsZero() {
		if !f.From.Before(f.Until) {
			return nil, apierror.ErrValidation
		}
		q.Where(creditledger.AtMicrosLT(f.Until.UnixMicro()))
	}
	return q, nil
}
func (s *Service) FilteredLedger(ctx context.Context, userID string, page, limit int, f LedgerFilter) ([]model.CreditEvent, int, error) {
	if page < 1 || limit < 1 || limit > 100 {
		return nil, 0, apierror.ErrValidation
	}
	tx, err := s.client.Tx(ctx)
	if err != nil {
		return nil, 0, err
	}
	defer tx.Rollback()
	q, err := f.query(tx.Client(), userID, s.clock.Now())
	if err != nil {
		return nil, 0, err
	}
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

func (s *Service) ExportLedger(ctx context.Context, userID string, f LedgerFilter, out io.Writer) error {
	base, err := f.query(s.client, userID, s.clock.Now())
	if err != nil {
		return err
	}
	const batch = 500
	base.Order(ent.Desc(creditledger.FieldAtMicros, creditledger.FieldID))
	writer := csv.NewWriter(out)
	var last *ent.CreditLedger
	for {
		q := base.Clone()
		if last != nil {
			q.Where(creditledger.Or(creditledger.AtMicrosLT(last.AtMicros), creditledger.And(creditledger.AtMicrosEQ(last.AtMicros), creditledger.IDLT(last.ID))))
		}
		rows, err := q.Limit(batch).All(ctx)
		if err != nil {
			return err
		}
		if last == nil {
			if err := writer.Write([]string{"\uFEFF时间 (UTC)", "类型", "积分来源", "变动", "关联编号", "订阅编号", "估算"}); err != nil {
				return err
			}
		}
		for _, r := range rows {
			if err := writer.Write([]string{time.UnixMicro(r.AtMicros).UTC().Format(time.RFC3339Nano), ledgerLabels[r.Kind], r.Source, strconv.Itoa(r.Credits), r.Reference, r.SubscriptionId, strconv.FormatBool(r.Estimated)}); err != nil {
				return err
			}
		}
		writer.Flush()
		if err := writer.Error(); err != nil {
			return err
		}
		if len(rows) < batch {
			return nil
		}
		last = rows[len(rows)-1]
	}
}
