package membership

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/shuTwT/nex-api/ent"
	"github.com/shuTwT/nex-api/internal/service/credits"
	"github.com/shuTwT/nex-api/pkg/domain/model"

	"github.com/shuTwT/nex-api/ent/subscriptionplan"
	appRuntime "github.com/shuTwT/nex-api/internal/service/apierror"
)

type MembershipService struct {
	client *ent.Client
	clock  Clock
}

func NewMembershipService(client *ent.Client, clocks ...Clock) (*MembershipService, error) {
	if client == nil {
		return nil, errors.New("membership: ent client is nil")
	}
	return &MembershipService{client: client, clock: selectClock(clocks)}, nil
}

func (s *MembershipService) ListPlans(ctx context.Context) ([]*ent.SubscriptionPlan, error) {
	if err := validateContext(ctx); err != nil {
		return nil, err
	}
	plans, err := s.client.SubscriptionPlan.Query().
		Where(subscriptionplan.IsActive(true)).
		Order(subscriptionplan.BySortOrder()).
		All(ctx)
	if err != nil {
		return nil, fmt.Errorf("list active subscription plans: %w", err)
	}
	return plans, nil
}

func (s *MembershipService) Current(ctx context.Context, userID string) (*ent.Subscription, error) {
	if err := validateContext(ctx); err != nil {
		return nil, err
	}
	if err := validateUserID(userID); err != nil {
		return nil, err
	}
	b, err := credits.Active(ctx, s.client, userID, s.clock.Now())
	if err != nil {
		return nil, err
	}
	var latest *ent.Subscription
	for _, item := range b.Subscriptions {
		if latest == nil || item.CreatedAt.After(latest.CreatedAt) {
			latest = item
		}
	}
	if latest != nil && latest.PlanId != "" {
		latest.Edges.Plan, err = latest.QueryPlan().Only(ctx)
	}
	return latest, err
}

func (s *MembershipService) Summary(ctx context.Context, userID string) (model.SubscriptionSummary, error) {
	return credits.Summary(ctx, s.client, userID, s.clock.Now())
}

func (s *MembershipService) CurrentSubscription(ctx context.Context, userID string) (*ent.Subscription, error) {
	return s.Current(ctx, userID)
}

func updateUserCredits(ctx context.Context, tx *ent.Tx, userID string, credits int, now time.Time) error {
	_, err := tx.User.UpdateOneID(userID).
		AddCredits(credits).
		SetUpdatedAt(now).
		Save(ctx)
	if ent.IsNotFound(err) {
		return fmt.Errorf("user %q: %w", userID, appRuntime.ErrNotFound)
	}
	if err != nil {
		return fmt.Errorf("update user credits: %w", err)
	}
	return nil
}
