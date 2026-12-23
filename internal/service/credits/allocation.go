package credits

import (
	"context"
	"errors"
	"time"

	"github.com/shuTwT/nex-api/ent"
	"github.com/shuTwT/nex-api/ent/creditallocation"
	"github.com/shuTwT/nex-api/ent/subscription"
	"github.com/shuTwT/nex-api/ent/user"
)

var ErrInsufficient = errors.New("gateway: insufficient credits")

// Reserve runs after the usage insert has acquired SQLite's write lock. The
// caller rolls back the usage, allocations and debits together on any error.
func Reserve(ctx context.Context, tx *ent.Tx, usage *ent.ApiUsage, now time.Time) error {
	left := usage.Credits
	if left == 0 {
		return nil
	}
	b, err := Active(ctx, tx.Client(), usage.UserId, now)
	if err != nil {
		return err
	}
	for _, s := range b.Subscriptions {
		if s.RemainingCredits == 0 {
			continue
		}
		amount := min(left, s.RemainingCredits)
		n, err := tx.Subscription.Update().Where(subscription.ID(s.ID), subscription.RemainingCreditsGTE(amount)).AddRemainingCredits(-amount).Save(ctx)
		if err != nil {
			return err
		}
		if n != 1 {
			return ErrInsufficient
		}
		if err := tx.CreditAllocation.Create().SetApiUsageId(usage.ID).SetSubscriptionId(s.ID).SetCredits(amount).Exec(ctx); err != nil {
			return err
		}
		left -= amount
		if left == 0 {
			return nil
		}
	}
	n, err := tx.User.Update().Where(user.ID(usage.UserId), user.CreditsGTE(left)).AddCredits(-left).Save(ctx)
	if err != nil {
		return err
	}
	if n != 1 {
		return ErrInsufficient
	}
	return tx.CreditAllocation.Create().SetApiUsageId(usage.ID).SetCredits(left).Exec(ctx)
}

// Refund only runs after the reserved -> failed transition succeeds. Expired
// subscriptions get their own credits back without regaining eligibility.
func Refund(ctx context.Context, tx *ent.Tx, usageID string) error {
	usage, err := tx.ApiUsage.Get(ctx, usageID)
	if err != nil {
		return err
	}
	rows, err := tx.CreditAllocation.Query().Where(creditallocation.ApiUsageId(usageID)).All(ctx)
	if err != nil {
		return err
	}
	general := 0
	allocated := 0
	for _, row := range rows {
		allocated += row.Credits
		if row.SubscriptionId == "" {
			general += row.Credits
			continue
		}
		if err := tx.Subscription.UpdateOneID(row.SubscriptionId).AddRemainingCredits(row.Credits).Exec(ctx); err != nil {
			return err
		}
	}
	if allocated != usage.Credits {
		return errors.New("credit allocations do not match reserved amount")
	}
	if general > 0 {
		return tx.User.UpdateOneID(usage.UserId).AddCredits(general).Exec(ctx)
	}
	return nil
}
