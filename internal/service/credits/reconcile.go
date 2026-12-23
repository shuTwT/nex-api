package credits

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/shuTwT/nex-api/ent"
)

// Reconcile reports discrepancies from a single SQLite read snapshot. Include
// scheduled expiry in the lifetime total, but never in a current wallet sum.
// Limit the sample stored in ScheduledJob.lastError, not the count checked.
func Reconcile(ctx context.Context, db *ent.Client, now time.Time) error {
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
	if count > 0 {
		return fmt.Errorf("积分对账发现 %d 项差异，列出其中 %d 项\n%s", count, len(details), strings.Join(details, "\n"))
	}
	return nil
}
