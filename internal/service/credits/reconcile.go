package credits

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/shuTwT/nex-api/ent"
	"github.com/shuTwT/nex-api/pkg/domain/model"
)

// Reconcile reports discrepancies from a single SQLite read snapshot. Include
// scheduled expiry in the lifetime total, but never in a current wallet sum.
// Limit the sample stored in ScheduledJob.lastError, not the count checked.
func Reconcile(ctx context.Context, db *ent.Client, now time.Time) error {
	tx, err := db.Tx(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	db = tx.Client()
	rows, err := db.ReportRows(ctx, `
WITH balances AS (
 SELECT userId,subscriptionId,
   sum(CASE WHEN atMicros<=? THEN credits ELSE 0 END) AS visible,
   sum(CASE WHEN kind<>'expiry' THEN credits ELSE 0 END) AS remaining,
   sum(credits) AS lifetime,
   sum(CASE WHEN kind='grant' THEN credits ELSE 0 END) AS granted
 FROM CreditLedger GROUP BY userId,subscriptionId
), discrepancies(kind,ref,expected,actual) AS (
 SELECT 'wallet',u.id,u.credits,coalesce(b.visible,0)
 FROM User u LEFT JOIN balances b ON b.userId=u.id AND b.subscriptionId IS NULL
 WHERE u.credits<>coalesce(b.visible,0)
 UNION ALL
 SELECT 'subscription',s.id,s.remainingCredits,coalesce(b.remaining,0)
 FROM Subscription s LEFT JOIN balances b ON b.userId=s.userId AND b.subscriptionId=s.id
 WHERE s.remainingCredits<>coalesce(b.remaining,0)
 UNION ALL
 SELECT 'grant',s.id,s.credits,coalesce(b.granted,0)
 FROM Subscription s LEFT JOIN balances b ON b.userId=s.userId AND b.subscriptionId=s.id
 WHERE s.credits<>coalesce(b.granted,0)
 UNION ALL
 SELECT 'expiry',subscriptionId,0,lifetime FROM balances WHERE subscriptionId IS NOT NULL AND lifetime<>0
 UNION ALL
 SELECT 'ledger-owner',l.id,1,0 FROM CreditLedger l
 LEFT JOIN Subscription s ON s.id=l.subscriptionId AND s.userId=l.userId
 WHERE l.subscriptionId IS NOT NULL AND s.id IS NULL
 UNION ALL
 SELECT 'subscription-order',s.id,1,0 FROM Subscription s
 LEFT JOIN Payment p ON p.id=s.paymentId AND p.userId=s.userId AND p.status='paid'
 WHERE s.paymentId IS NOT NULL AND p.id IS NULL
 UNION ALL
 SELECT 'grant-source',s.id,1,0 FROM Subscription s
 LEFT JOIN CreditLedger l ON l.id='grant:'||s.id AND l.subscriptionId=s.id AND l.userId=s.userId AND l.kind='grant'
 WHERE s.credits<>0 AND (l.id IS NULL OR l.credits<>s.credits)
 UNION ALL
 SELECT 'recharge',p.outTradeNo,coalesce(cast(json_extract(p.metadata,'$.credits') AS integer),0),coalesce(l.credits,0)
 FROM Payment p LEFT JOIN CreditLedger l ON l.id='recharge:'||p.outTradeNo AND l.userId=p.userId AND l.kind='recharge'
 WHERE p.status='paid' AND CASE WHEN json_valid(p.metadata) THEN json_extract(p.metadata,'$.type')='recharge'
   AND (l.id IS NULL OR l.credits IS NOT cast(json_extract(p.metadata,'$.credits') AS integer)) ELSE 0 END
 UNION ALL
 SELECT 'order',p.outTradeNo,1,0 FROM Payment p
 LEFT JOIN Subscription s ON s.paymentId=p.id AND s.userId=p.userId
 WHERE p.status='paid' AND s.id IS NULL AND CASE WHEN json_valid(p.metadata)
   THEN json_extract(p.metadata,'$.type')='subscription' AND json_type(p.metadata,'$.planSnapshot')='object' ELSE 0 END
 UNION ALL
 SELECT 'allocation',u.id,u.credits,sum(a.credits) FROM ApiUsage u JOIN CreditAllocation a ON a.apiUsageId=u.id
 GROUP BY u.id HAVING sum(a.credits)<>u.credits
 UNION ALL
 SELECT 'debit',u.id,-coalesce(a.credits,u.credits),coalesce(l.credits,0)
 FROM ApiUsage u LEFT JOIN CreditAllocation a ON a.apiUsageId=u.id
 LEFT JOIN CreditLedger l ON l.id='debit:'||coalesce(a.id,u.id) AND l.reference=u.id AND l.userId=u.userId
    AND l.subscriptionId IS a.subscriptionId AND l.kind=CASE WHEN u.status='reserved' THEN 'reserved' ELSE 'debit' END
 WHERE u.credits>0 AND coalesce(l.credits,0)<>-coalesce(a.credits,u.credits)
 UNION ALL
 SELECT 'refund',u.id,coalesce(a.credits,u.credits),coalesce(l.credits,0)
 FROM ApiUsage u LEFT JOIN CreditAllocation a ON a.apiUsageId=u.id
 LEFT JOIN CreditLedger l ON l.id='refund:'||coalesce(a.id,u.id) AND l.reference=u.id AND l.userId=u.userId
    AND l.subscriptionId IS a.subscriptionId AND l.kind='refund'
 WHERE u.status='failed' AND u.credits>0 AND coalesce(l.credits,0)<>coalesce(a.credits,u.credits)
)
SELECT kind,ref,expected,actual,count(*) OVER () FROM discrepancies LIMIT 20`, now.UnixMicro())
	if err != nil {
		return fmt.Errorf("credit reconciliation: %w", err)
	}
	defer rows.Close()
	var count int
	var details []string
	for rows.Next() {
		var kind, ref string
		var expected, actual int64
		if err := rows.Scan(&kind, &ref, &expected, &actual, &count); err != nil {
			return err
		}
		details = append(details, fmt.Sprintf("%s %s 应为 %d，实际 %d", kind, ref, expected, actual))
	}
	if err := rows.Err(); err != nil {
		return err
	}
	if err := rows.Close(); err != nil {
		return err
	}
	// Use the same calendar arithmetic as Grant, including month-end rollover.
	// Read only the scheduled expiry: late refunds have their own expiry events.
	terms, err := db.ReportRows(ctx, `SELECT s.id,s.startDate,s.endDate,s.credits,s.qpsLimit,s.planName,s.isActive,e.atMicros,
 CASE WHEN json_valid(p.metadata) THEN json_extract(p.metadata,'$.planSnapshot') END,
 coalesce(b.visible,0),s.remainingCredits
 FROM Subscription s LEFT JOIN Payment p ON p.id=s.paymentId AND p.status='paid' AND p.userId=s.userId
 LEFT JOIN (SELECT subscriptionId,userId,sum(credits) AS visible FROM CreditLedger
            WHERE subscriptionId IS NOT NULL AND atMicros<=? GROUP BY subscriptionId,userId) b
 ON b.subscriptionId=s.id AND b.userId=s.userId
 LEFT JOIN CreditLedger e ON e.id='expiry:'||s.id AND e.kind='expiry' AND e.subscriptionId=s.id AND e.userId=s.userId`, now.UnixMicro())
	if err != nil {
		return err
	}
	defer terms.Close()
	for terms.Next() {
		var id, name string
		var start, end time.Time
		var total, qps, visible, remaining int
		var active bool
		var expiry sql.NullInt64
		var raw sql.NullString
		if err := terms.Scan(&id, &start, &end, &total, &qps, &name, &active, &expiry, &raw, &visible, &remaining); err != nil {
			return err
		}
		report := func(kind string, want, got any) {
			count++
			if len(details) < 20 {
				details = append(details, fmt.Sprintf("%s %s 应为 %v，实际 %v", kind, id, want, got))
			}
		}
		// Historical SQL backfill rounded to milliseconds.
		if expiry.Valid && (expiry.Int64 < end.UnixMicro()-1000 || expiry.Int64 > end.UnixMicro()+1000) {
			report("expiry-time", end.UnixMicro(), expiry.Int64)
		}
		spendable := 0
		if active && !now.Before(start) && now.Before(end) {
			spendable = remaining
		}
		if visible != spendable {
			report("visible", spendable, visible)
		}
		if !expiry.Valid && remaining > 0 && now.Before(end) {
			report("expiry-missing", 1, 0)
		}
		if !raw.Valid {
			continue
		}
		var plan model.PaymentPlan
		if json.Unmarshal([]byte(raw.String), &plan) != nil {
			report("snapshot", "valid", "invalid")
			continue
		}
		if plan.TotalCredits != total {
			report("plan-credits", plan.TotalCredits, total)
		}
		if plan.QPSLimit != qps {
			report("plan-qps", plan.QPSLimit, qps)
		}
		if plan.Title != name {
			report("plan-name", plan.Title, name)
		}
		want, err := calculateEndDate(start, plan.ValidityUnit, plan.ValidityDuration)
		if err != nil {
			report("plan-duration", "valid", "invalid")
		} else if !want.Equal(end) {
			report("plan-end", want, end)
		}
	}
	if err := terms.Err(); err != nil {
		return err
	}
	if count > 0 {
		return &reconciliationDifference{count, strings.Join(details, "\n")}
	}
	return nil
}

type reconciliationDifference struct {
	count   int
	details string
}

func (e *reconciliationDifference) Error() string {
	return fmt.Sprintf("积分对账发现 %d 项差异，列出其中 %d 项\n%s", e.count, min(20, e.count), e.details)
}

// RunReconciliation writes only the completed report, after releasing the read snapshot.
func RunReconciliation(ctx context.Context, db *ent.Client) error {
	start := time.Now().UTC()
	err := Reconcile(ctx, db, start)
	status, details, count := "success", "", 0
	if diff, ok := err.(*reconciliationDifference); ok {
		status, details, count = "difference", diff.details, diff.count
	} else if err != nil {
		status, details = "failed", err.Error()
	}
	saveCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
	defer cancel()
	saveErr := db.CreditReconciliation.Create().SetStartedAt(start).SetDurationMs(time.Since(start).Milliseconds()).SetStatus(status).SetDetails(details).SetDiscrepancies(count).Exec(saveCtx)
	return errors.Join(err, saveErr)
}
