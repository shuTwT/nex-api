package payment

import (
	"context"
	"encoding/json"
	"fmt"
	"strconv"
	"time"

	"github.com/shuTwT/nex-api/ent"
	pay "github.com/shuTwT/nex-api/internal/infra/pay"
	appRuntime "github.com/shuTwT/nex-api/internal/service/apierror"
	"github.com/shuTwT/nex-api/internal/service/credits"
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
		// The insert serializes concurrent SQLite writers. Re-read the time here
		// because a later request may have acquired the lock first.
		return s.grantBusinessValue(ctx, tx, order, s.clock.Now().UTC())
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
		benefits, err := credits.Active(ctx, tx.Client(), record.UserId, now)
		if err != nil {
			return err
		}
		for _, active := range benefits.Subscriptions {
			if active.PlanId == plan.ID {
				return appRuntime.NewError(appRuntime.KindConflict, "already_subscribed", "subscription is already active", appRuntime.ErrConflict)
			}
		}
	}
	_, err = credits.Grant(ctx, tx, record.UserId, plan, record.Amount, now, &record.ID)
	return err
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

func parseSettingFloat(values map[string]string, key string, fallback float64) float64 {
	value, err := strconv.ParseFloat(values[key], 64)
	if err != nil {
		return fallback
	}
	return value
}
