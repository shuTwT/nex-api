package membership

import (
	"context"
	"encoding/csv"
	"fmt"
	"io"
	"strings"
	"time"

	"github.com/shuTwT/nex-api/ent"
	"github.com/shuTwT/nex-api/ent/redemptioncode"
	"github.com/shuTwT/nex-api/ent/subscriptionplan"
)

func (s *RedemptionService) Export(ctx context.Context, ids []string) (string, error) {
	var builder strings.Builder
	err := s.ExportCSV(ctx, ids, RedemptionListFilter{}, &builder)
	return builder.String(), err
}

func (s *RedemptionService) ExportCSV(ctx context.Context, ids []string, filter RedemptionListFilter, out io.Writer) error {
	const batch = 500
	if err := validateContext(ctx); err != nil {
		return err
	}
	ids = uniqueNonEmpty(ids)
	base := s.filteredCodes(filter).Order(ent.Desc(redemptioncode.FieldCreatedAt, redemptioncode.FieldID))
	if len(ids) > 0 {
		base.Where(redemptioncode.IDIn(ids...))
	}
	writer := csv.NewWriter(out)
	var last *ent.RedemptionCode
	for {
		query := base.Clone()
		if last != nil {
			query.Where(redemptioncode.Or(redemptioncode.CreatedAtLT(last.CreatedAt), redemptioncode.And(redemptioncode.CreatedAtEQ(last.CreatedAt), redemptioncode.IDLT(last.ID))))
		}
		items, err := query.Limit(batch).All(ctx)
		if err != nil {
			return fmt.Errorf("export redemption codes: %w", err)
		}
		if last == nil {
			if _, err := io.WriteString(out, "\uFEFF兑换码,类型,订阅计划,积分,过期时间,状态,创建时间\n"); err != nil {
				return err
			}
		}
		for _, item := range items {
			credits := "-"
			planName := "-"
			if item.Type == "quota" {
				credits = fmt.Sprintf("%d", item.Credits)
			}
			if item.Type == "subscription" && item.PlanName != "" {
				planName = item.PlanName
			}
			expires := "永久"
			if !item.ExpiresAt.IsZero() {
				expires = item.ExpiresAt.UTC().Format(time.RFC3339)
			}
			if err := writer.Write([]string{item.Code, item.Type, planName, credits, expires, usedLabel(item.IsUsed), item.CreatedAt.UTC().Format(time.RFC3339)}); err != nil {
				return fmt.Errorf("write redemption CSV: %w", err)
			}
		}
		writer.Flush()
		if err := writer.Error(); err != nil {
			return fmt.Errorf("flush redemption CSV: %w", err)
		}
		if len(items) < batch {
			return nil
		}
		last = items[len(items)-1]
	}
}

// ListPlans returns the active subscription plans for the redemption form.
func (s *RedemptionService) ListPlans(ctx context.Context) ([]*ent.SubscriptionPlan, error) {
	if err := validateContext(ctx); err != nil {
		return nil, err
	}
	if s.client == nil {
		return nil, fmt.Errorf("membership: ent client is nil")
	}
	plans, err := s.client.SubscriptionPlan.Query().Where(subscriptionplan.IsActive(true)).Order(subscriptionplan.BySortOrder()).All(ctx)
	if err != nil {
		return nil, fmt.Errorf("list redemption plans: %w", err)
	}
	return plans, nil
}
