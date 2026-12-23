package credits

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/shuTwT/nex-api/ent"
	"github.com/shuTwT/nex-api/ent/creditallocation"
	"github.com/shuTwT/nex-api/ent/creditledger"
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
		if err := allocate(ctx, tx, usage, s, amount); err != nil {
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
	return allocate(ctx, tx, usage, nil, left)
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
	// The ledger migration used debit:<usage ID> only for legacy calls with
	// no allocation. Never guess the source of a missing modern allocation.
	if len(rows) == 0 && usage.Credits > 0 {
		debit, err := tx.CreditLedger.Query().Where(creditledger.Reference(usageID), creditledger.KindIn(Reserved, Debit, Returned)).Only(ctx)
		if err != nil {
			return fmt.Errorf("verify legacy reservation: %w", err)
		}
		if debit.ID != "debit:"+usageID || debit.UserId != usage.UserId || debit.Kind != Reserved || debit.SubscriptionId != "" || debit.Credits != -usage.Credits {
			return errors.New("unmatched legacy reservation")
		}
		row, err := tx.CreditAllocation.Create().SetID(usageID).SetApiUsageId(usageID).SetCredits(usage.Credits).SetCreatedAt(usage.CreatedAt).Save(ctx)
		if err != nil {
			return err
		}
		rows = append(rows, row)
	}
	general := 0
	allocated := 0
	now := time.Now()
	for _, row := range rows {
		allocated += row.Credits
		var sub *ent.Subscription
		if row.SubscriptionId == "" {
			general += row.Credits
		} else {
			sub, err = tx.Subscription.UpdateOneID(row.SubscriptionId).Where(subscription.UserId(usage.UserId)).AddRemainingCredits(row.Credits).Save(ctx)
			if err != nil {
				return err
			}
			if sub.EndDate.After(now) {
				if err = scheduleExpiry(ctx, tx, sub, sub.RemainingCredits); err != nil {
					return err
				}
			} else {
				// Restoring an expired source has zero spendable impact.
				if err = post(ctx, tx, usage.UserId, Expiry, "late-expiry:"+row.ID, usageID, sub, -row.Credits, now); err != nil {
					return err
				}
			}
		}
		if err = post(ctx, tx, usage.UserId, Returned, "refund:"+row.ID, usageID, sub, row.Credits, now); err != nil {
			return err
		}
	}
	if allocated != usage.Credits {
		return errors.New("credit allocations do not match reserved amount")
	}
	if err = Settle(ctx, tx, usageID); err != nil {
		return err
	}
	if general > 0 {
		return tx.User.UpdateOneID(usage.UserId).AddCredits(general).Exec(ctx)
	}
	return nil
}
