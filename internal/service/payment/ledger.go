package payment

import (
	"context"

	"github.com/shuTwT/nex-api/pkg/domain/model"
)

// Reconstruct only documented changes. Failed usages have no refund timestamp,
// so show both sides at the request time and retain the original allocation.
const ledgerSQL = `WITH debits AS (
 SELECT coalesce(a.id,u.id) id,u.id ref,u.createdAt atTime,coalesce(a.credits,u.credits) amount,
 coalesce(s.planName,'通用积分') source,u.status status
 FROM ApiUsage u LEFT JOIN CreditAllocation a ON u.id=a.apiUsageId
 LEFT JOIN Subscription s ON s.id=a.subscriptionId AND s.userId=u.userId
 WHERE u.userId=?1 AND u.credits>0
), events(id,kind,ref,atTime,amount,source) AS (
 SELECT id,CASE WHEN status='reserved' THEN '预扣' ELSE '调用' END,ref,atTime,-amount,source FROM debits
 UNION ALL SELECT id||'-refund','退回',ref,atTime,amount,source FROM debits WHERE status='failed'
 UNION ALL SELECT id,'充值',outTradeNo,coalesce(paidAt,updatedAt),json_extract(metadata,'$.credits'),'通用积分'
 FROM Payment WHERE userId=?1 AND status='paid' AND CASE WHEN json_valid(metadata) THEN json_extract(metadata,'$.type')='recharge' AND json_extract(metadata,'$.credits')>0 ELSE 0 END
 UNION ALL SELECT id,'兑换',id,usedAt,credits,'通用积分' FROM RedemptionCode WHERE usedBy=?1 AND isUsed AND type='quota'
 UNION ALL SELECT id,'订阅发放',coalesce(paymentId,id),startDate,credits,planName FROM Subscription WHERE userId=?1
 UNION ALL SELECT id||'-end','到期',id,endDate,-remainingCredits,planName FROM Subscription WHERE userId=?1 AND remainingCredits>0
 UNION ALL SELECT id,'管理员调整',id,createdAt,cast(details as integer),'通用积分' FROM AuditLog WHERE userId=?1 AND action='credits.adjust'
), timestamps AS (
 -- modernc also writes Go timestamps with a space followed by ±HHMM and zone name.
 SELECT *,instr(substr(atTime,12),' ')+12 AS zoneStart FROM events
), normalized AS (
 SELECT *,coalesce(strftime('%Y-%m-%dT%H:%M:%fZ',atTime),
 strftime('%Y-%m-%dT%H:%M:%fZ',substr(atTime,1,zoneStart-2)||substr(atTime,zoneStart,3)||':'||substr(atTime,zoneStart+3,2))) stamp FROM timestamps
), visible AS (
 SELECT id,kind,ref,stamp,amount,source FROM normalized WHERE stamp<=strftime('%Y-%m-%dT%H:%M:%fZ','now')
), page AS (
 SELECT * FROM visible ORDER BY stamp DESC,id DESC LIMIT ?2 OFFSET ?3
)
SELECT coalesce(id,''),coalesce(kind,''),coalesce(ref,''),coalesce(stamp,''),coalesce(amount,0),coalesce(source,''),total
FROM (SELECT count(*) total FROM visible) LEFT JOIN page ON true ORDER BY stamp DESC,id DESC`

func (s *Service) Ledger(ctx context.Context, userID string, page, limit int) ([]model.CreditEvent, int, error) {
	rows, err := s.client.ReportRows(ctx, ledgerSQL, userID, limit, (page-1)*limit)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	items := make([]model.CreditEvent, 0, limit)
	total := 0
	for rows.Next() {
		var e model.CreditEvent
		if err = rows.Scan(&e.ID, &e.Kind, &e.Reference, &e.At, &e.Credits, &e.Source, &total); err != nil {
			return nil, 0, err
		}
		if e.ID != "" {
			items = append(items, e)
		}
	}
	return items, total, rows.Err()
}
