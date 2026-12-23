// Package credits owns subscription eligibility and per-source accounting.
package credits

import (
	"context"
	"sort"
	"time"

	"github.com/shuTwT/nex-api/ent"
	"github.com/shuTwT/nex-api/ent/subscription"
	"github.com/shuTwT/nex-api/ent/user"
	"github.com/shuTwT/nex-api/pkg/domain/model"
)

type Benefits struct {
	Subscriptions []*ent.Subscription
	Remaining     int
	QPSLimit      int
}

// Active compares instants in Go because SQLite may store different UTC offsets.
// The same ordering drives both the UI and the debit path.
func Active(ctx context.Context, db *ent.Client, userID string, now time.Time) (Benefits, error) {
	// Exclude old rows before loading. A one-day margin keeps all local offsets
	// for the exact comparison below.
	rows, err := db.Subscription.Query().Where(subscription.UserId(userID), subscription.IsActive(true), subscription.EndDateGTE(now.UTC().Add(-24*time.Hour))).All(ctx)
	if err != nil {
		return Benefits{}, err
	}
	return Evaluate(rows, now), nil
}

// Evaluate also accepts subscriptions eager-loaded for an entire admin page.
func Evaluate(rows []*ent.Subscription, now time.Time) Benefits {
	b := Benefits{Subscriptions: make([]*ent.Subscription, 0, len(rows))}
	for _, s := range rows {
		if !s.IsActive || s.StartDate.After(now) || !s.EndDate.After(now) {
			continue
		}
		b.Subscriptions = append(b.Subscriptions, s)
		b.Remaining += s.RemainingCredits
		b.QPSLimit = max(b.QPSLimit, s.QpsLimit)
	}
	sort.Slice(b.Subscriptions, func(i, j int) bool {
		a, z := b.Subscriptions[i], b.Subscriptions[j]
		if !a.EndDate.Equal(z.EndDate) {
			return a.EndDate.Before(z.EndDate)
		}
		if !a.StartDate.Equal(z.StartDate) {
			return a.StartDate.Before(z.StartDate)
		}
		if !a.CreatedAt.Equal(z.CreatedAt) {
			return a.CreatedAt.Before(z.CreatedAt)
		}
		return a.ID < z.ID
	})
	return b
}

// Summary reads the wallet and active subscriptions from one database snapshot.
func Summary(ctx context.Context, db *ent.Client, userID string, now time.Time) (model.SubscriptionSummary, error) {
	var result model.SubscriptionSummary
	tx, err := db.Tx(ctx)
	if err != nil {
		return result, err
	}
	defer tx.Rollback()
	account, err := tx.User.Query().Where(user.ID(userID)).Select(user.FieldCredits).Only(ctx)
	if err != nil {
		return result, err
	}
	b, err := Active(ctx, tx.Client(), userID, now)
	if err != nil {
		return result, err
	}
	result.GeneralCredits = account.Credits
	result.AccountBalance = account.Credits + b.Remaining
	result.QPSLimit = b.QPSLimit
	result.Subscriptions = make([]model.UsageSubscriptionResp, 0, len(b.Subscriptions))

	for _, s := range b.Subscriptions {
		item := model.UsageSubscriptionResp{
			ID: s.ID, PlanID: s.PlanId, PlanName: s.PlanName,
			Credits: s.Credits, RemainingCredits: s.RemainingCredits,
			StartDate: s.StartDate, EndDate: s.EndDate, QPSLimit: s.QpsLimit,
		}
		item.Spent = s.Credits - s.RemainingCredits
		result.Subscriptions = append(result.Subscriptions, item)
	}
	return result, tx.Commit()
}
