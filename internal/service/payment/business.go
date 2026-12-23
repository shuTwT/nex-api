package payment

import (
	"context"
	"encoding/json"
	"fmt"
	"strconv"
	"strings"
	"time"

	"github.com/shuTwT/nex-api/ent"
	"github.com/shuTwT/nex-api/ent/subscription"
	pay "github.com/shuTwT/nex-api/internal/infra/pay"
	appRuntime "github.com/shuTwT/nex-api/internal/service/apierror"
)

type paymentMetadata struct {
	Type        string  `json:"type"`
	PlanID      string  `json:"planId"`
	Credits     int     `json:"credits"`
	CreditPrice float64 `json:"creditPrice"`
}

func (s *Service) grantBusinessValue(ctx context.Context, tx *ent.Tx, record *ent.Payment, now time.Time) error {
	var metadata paymentMetadata
	if err := json.Unmarshal([]byte(record.Metadata), &metadata); err != nil {
		return fmt.Errorf("decode payment metadata: %w", err)
	}
	switch metadata.Type {
	case "recharge":
		if metadata.Credits <= 0 {
			return appRuntime.NewValidationError(appRuntime.FieldError{Field: "credits", Reason: "must be positive"})
		}
		return addCredits(ctx, tx, record.UserId, metadata.Credits, now)
	case "subscription":
		return activatePaidSubscription(ctx, tx, record, metadata.PlanID, now)
	default:
		return nil
	}
}

// Zero-value orders settle locally. The payment, subscription and credits
// become visible together, without creating a third-party charge.
func (s *Service) settleFreeSubscription(ctx context.Context, userID, planID string) (CreatePaymentResult, error) {
	now := s.clock.Now().UTC()
	tradeNo := newTradeNo()
	metadata, err := json.Marshal(map[string]string{"type": "subscription", "planId": planID})
	if err != nil {
		return CreatePaymentResult{}, err
	}
	var order *ent.Payment
	err = runTransaction(ctx, s.client, func(tx *ent.Tx) error {
		var err error
		order, err = tx.Payment.Create().SetUserId(userID).SetOutTradeNo(tradeNo).
			SetMethod(string(pay.PaymentMethodFree)).SetAmount(0).SetCurrency("CNY").
			SetStatus(string(pay.PaymentStatePaid)).SetPaidAt(now).SetMetadata(string(metadata)).
			SetCreatedAt(now).SetUpdatedAt(now).Save(ctx)
		if err != nil {
			return fmt.Errorf("store zero-value payment: %w", err)
		}
		return s.grantBusinessValue(ctx, tx, order, now)
	})
	if err != nil {
		return CreatePaymentResult{}, err
	}
	return CreatePaymentResult{Success: true, PaymentID: order.ID, OutTradeNo: tradeNo}, nil
}

func activatePaidSubscription(ctx context.Context, tx *ent.Tx, record *ent.Payment, planID string, now time.Time) error {
	if planID == "" {
		return appRuntime.NewValidationError(appRuntime.FieldError{Field: "planId", Reason: "required"})
	}
	plan, err := tx.SubscriptionPlan.Get(ctx, planID)
	if ent.IsNotFound(err) {
		return fmt.Errorf("subscription plan %q: %w", planID, appRuntime.ErrNotFound)
	}
	if err != nil {
		return fmt.Errorf("load paid subscription plan: %w", err)
	}
	if record.Method == string(pay.PaymentMethodFree) {
		if !plan.IsActive || plan.Price != 0 {
			return appRuntime.NewError(appRuntime.KindConflict, "plan_changed", "plan is no longer free and active", appRuntime.ErrConflict)
		}
		active, err := tx.Subscription.Query().Where(subscription.UserId(record.UserId), subscription.PlanId(plan.ID), subscription.IsActive(true), subscription.EndDateGTE(now)).Exist(ctx)
		if err != nil {
			return err
		}
		if active {
			return appRuntime.NewError(appRuntime.KindConflict, "already_subscribed", "subscription is already active", appRuntime.ErrConflict)
		}
	}
	if _, err := tx.Subscription.Update().Where(subscription.UserId(record.UserId), subscription.IsActive(true)).SetIsActive(false).SetUpdatedAt(now).Save(ctx); err != nil {
		return fmt.Errorf("deactivate subscription: %w", err)
	}
	endDate, err := subscriptionEndDate(now, plan.ValidityUnit, plan.ValidityDuration)
	if err != nil {
		return err
	}
	if _, err := tx.Subscription.Create().SetUserId(record.UserId).SetPlanId(plan.ID).SetPlanName(plan.Title).SetCredits(plan.TotalCredits).SetPrice(record.Amount).SetStartDate(now).SetEndDate(endDate).SetIsActive(true).SetPaymentId(record.ID).SetCreatedAt(now).SetUpdatedAt(now).Save(ctx); err != nil {
		return fmt.Errorf("create paid subscription: %w", err)
	}
	return addCredits(ctx, tx, record.UserId, plan.TotalCredits, now)
}

func addCredits(ctx context.Context, tx *ent.Tx, userID string, credits int, now time.Time) error {
	if _, err := tx.User.UpdateOneID(userID).AddCredits(credits).SetUpdatedAt(now).Save(ctx); err != nil {
		if ent.IsNotFound(err) {
			return fmt.Errorf("user %q: %w", userID, appRuntime.ErrNotFound)
		}
		return fmt.Errorf("grant credits: %w", err)
	}
	return nil
}

func subscriptionEndDate(start time.Time, unit string, duration int) (time.Time, error) {
	if duration < 1 {
		return time.Time{}, appRuntime.NewValidationError(appRuntime.FieldError{Field: "validityDuration", Reason: "must be positive"})
	}
	switch strings.ToLower(unit) {
	case "day":
		return start.AddDate(0, 0, duration), nil
	case "week":
		return start.AddDate(0, 0, duration*7), nil
	case "month":
		return start.AddDate(0, duration, 0), nil
	case "year":
		return start.AddDate(duration, 0, 0), nil
	default:
		return time.Time{}, appRuntime.NewValidationError(appRuntime.FieldError{Field: "validityUnit", Reason: "unsupported"})
	}
}

func parseSettingFloat(values map[string]string, key string, fallback float64) float64 {
	value, err := strconv.ParseFloat(values[key], 64)
	if err != nil {
		return fallback
	}
	return value
}
