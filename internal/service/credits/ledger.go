package credits

import (
	"context"
	"fmt"
	"time"

	"github.com/shuTwT/nex-api/ent"
	"github.com/shuTwT/nex-api/ent/creditledger"
)

// Kind codes are persisted. The wallet translates them only at the API boundary.
const (
	Initial    = "initial"
	Opening    = "opening"
	Recharge   = "recharge"
	Redemption = "redemption"
	Adjustment = "adjustment"
	GrantKind  = "grant"
	Reserved   = "reserved"
	Debit      = "debit"
	Returned   = "refund"
	Expiry     = "expiry"
)

func InitialBalance(ctx context.Context, tx *ent.Tx, u *ent.User) error {
	return General(ctx, tx, u.ID, Initial, u.ID, u.Credits, u.CreatedAt)
}

func General(ctx context.Context, tx *ent.Tx, userID, kind, reference string, delta int, at time.Time) error {
	return post(ctx, tx, userID, kind, kind+":"+reference, reference, nil, delta, at)
}

func post(ctx context.Context, tx *ent.Tx, userID, kind, id, ref string, sub *ent.Subscription, delta int, at time.Time) error {
	if delta == 0 {
		return nil
	}
	entry := tx.CreditLedger.Create().SetID(id).SetUserId(userID).SetKind(kind).SetReference(ref).SetCredits(delta).SetAtMicros(at.UnixMicro())
	if sub == nil {
		entry.SetSource("通用积分")
	} else {
		entry.SetSubscriptionId(sub.ID).SetSource(sub.PlanName)
	}
	if err := entry.Exec(ctx); err != nil {
		return fmt.Errorf("post ledger %s: %w", kind, err)
	}
	return nil
}

// The not-yet-effective expiry is the only scheduled amount. It tracks the
// unused credits in the same transaction, so no cron job or read-time writes
// are needed. Posted expiries are never rewritten by late refunds.
func scheduleExpiry(ctx context.Context, tx *ent.Tx, sub *ent.Subscription, remaining int) error {
	id := "expiry:" + sub.ID
	if remaining == 0 {
		_, err := tx.CreditLedger.Delete().Where(creditledger.ID(id)).Exec(ctx)
		return err
	}
	n, err := tx.CreditLedger.Update().Where(creditledger.ID(id)).SetCredits(-remaining).Save(ctx)
	if err != nil || n != 0 {
		return err
	}
	return post(ctx, tx, sub.UserId, Expiry, id, sub.ID, sub, -remaining, sub.EndDate)
}

func allocate(ctx context.Context, tx *ent.Tx, usage *ent.ApiUsage, sub *ent.Subscription, amount int) error {
	builder := tx.CreditAllocation.Create().SetApiUsageId(usage.ID).SetCredits(amount)
	if sub != nil {
		builder.SetSubscriptionId(sub.ID)
		if err := scheduleExpiry(ctx, tx, sub, sub.RemainingCredits-amount); err != nil {
			return err
		}
	}
	row, err := builder.Save(ctx)
	if err != nil {
		return err
	}
	return post(ctx, tx, usage.UserId, Reserved, "debit:"+row.ID, usage.ID, sub, -amount, usage.CreatedAt)
}

// Settlement changes only the pending label, never deducting a second time.
func Settle(ctx context.Context, tx *ent.Tx, usageID string) error {
	_, err := tx.CreditLedger.Update().Where(creditledger.Reference(usageID), creditledger.Kind(Reserved)).SetKind(Debit).Save(ctx)
	return err
}
