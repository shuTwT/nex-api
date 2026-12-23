package credits

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/shuTwT/nex-api/ent"
	appRuntime "github.com/shuTwT/nex-api/internal/service/apierror"
	"github.com/shuTwT/nex-api/pkg/domain/model"
)

func SnapshotPlan(plan *ent.SubscriptionPlan) model.PaymentPlan {
	return model.PaymentPlan{
		Title: plan.Title, TotalCredits: plan.TotalCredits, QPSLimit: plan.QpsLimit,
		ValidityDuration: plan.ValidityDuration, ValidityUnit: plan.ValidityUnit,
	}
}

// SnapshotGrant preserves the original terms while allowing the catalog row to be removed.
func SnapshotGrant(id string, snapshot model.PaymentPlan) *ent.SubscriptionPlan {
	return &ent.SubscriptionPlan{ID: id, Title: snapshot.Title, TotalCredits: snapshot.TotalCredits, QpsLimit: snapshot.QPSLimit, ValidityDuration: snapshot.ValidityDuration, ValidityUnit: snapshot.ValidityUnit}
}

func calculateEndDate(start time.Time, unit string, duration int) (time.Time, error) {
	if duration < 1 {
		return time.Time{}, appRuntime.NewValidationError(appRuntime.FieldError{Field: "validityDuration", Reason: "must be positive"})
	}
	switch strings.ToLower(strings.TrimSpace(unit)) {
	case "day":
		return start.AddDate(0, 0, duration), nil
	case "week":
		return start.AddDate(0, 0, duration*7), nil
	case "month":
		return start.AddDate(0, duration, 0), nil
	case "year":
		return start.AddDate(duration, 0, 0), nil
	default:
		return time.Time{}, appRuntime.NewValidationError(appRuntime.FieldError{Field: "validityUnit", Reason: "must be day, week, month, or year"})
	}
}

// Grant snapshots the plan at activation. Redemptions have no payment ID.
func Grant(ctx context.Context, tx *ent.Tx, userID string, plan *ent.SubscriptionPlan, price float64, start time.Time, paymentID *string) (*ent.Subscription, error) {
	end, err := calculateEndDate(start, plan.ValidityUnit, plan.ValidityDuration)
	if err != nil {
		return nil, err
	}
	builder := tx.Subscription.Create().
		SetUserId(userID).
		SetPlanName(plan.Title).
		SetCredits(plan.TotalCredits).
		SetRemainingCredits(plan.TotalCredits).
		SetQpsLimit(plan.QpsLimit).
		SetPrice(price).
		SetNillablePaymentId(paymentID).
		SetStartDate(start).
		SetEndDate(end).
		SetIsActive(true).
		SetCreatedAt(start).
		SetUpdatedAt(start)
	if plan.ID != "" {
		builder.SetPlanId(plan.ID)
	}
	created, err := builder.Save(ctx)
	if err != nil {
		if ent.IsConstraintError(err) {
			return nil, fmt.Errorf("create subscription: %w", appRuntime.ErrConflict)
		}
		return nil, fmt.Errorf("create subscription: %w", err)
	}
	ref := created.ID
	if paymentID != nil {
		ref = *paymentID
	}
	if err := post(ctx, tx, userID, GrantKind, "grant:"+created.ID, ref, created, created.Credits, start); err != nil {
		return nil, err
	}
	if err := scheduleExpiry(ctx, tx, created, created.RemainingCredits); err != nil {
		return nil, err
	}
	return created, nil
}
