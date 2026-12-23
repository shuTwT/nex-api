CREATE TABLE "CreditLedger" (
  "id" text NOT NULL PRIMARY KEY,
  "kind" text NOT NULL,
  "source" text NOT NULL,
  "subscriptionId" text NULL,
  "reference" text NOT NULL,
  "credits" integer NOT NULL,
  "atMicros" integer NOT NULL,
  "estimated" boolean NOT NULL DEFAULT false,
  "userId" text NOT NULL,
  CONSTRAINT "CreditLedger_User_user" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE RESTRICT
);

-- Reconstruct each source independently. A failed historical request has no
-- separate refund timestamp. A future expiry is adjusted until it takes effect.
WITH debits AS (
  SELECT coalesce(a.id,u.id) id,u.id ref,u.createdAt stamp,coalesce(a.credits,u.credits) amount,
         s.planName,s.id sub,u.status,u.userId
  FROM ApiUsage u LEFT JOIN CreditAllocation a ON u.id=a.apiUsageId
  LEFT JOIN Subscription s ON s.id=a.subscriptionId AND s.userId=u.userId
  WHERE u.credits>0
), events(id,kind,ref,stamp,amount,source,sub,owner,estimated) AS (
  SELECT 'debit:'||id,CASE WHEN status='reserved' THEN 'reserved' ELSE 'debit' END,
         ref,stamp,-amount,planName,sub,userId,0 FROM debits
  UNION ALL SELECT 'refund:'||id,'refund',ref,stamp,amount,planName,sub,userId,1 FROM debits WHERE status='failed'
  UNION ALL SELECT 'recharge:'||outTradeNo,'recharge',outTradeNo,coalesce(paidAt,updatedAt),
         cast(json_extract(metadata,'$.credits') AS integer),NULL,NULL,userId,paidAt IS NULL
    FROM Payment WHERE status='paid' AND CASE WHEN json_valid(metadata)
      THEN json_extract(metadata,'$.type')='recharge' AND json_extract(metadata,'$.credits')>0 ELSE 0 END
  UNION ALL SELECT 'redemption:'||id,'redemption',id,coalesce(usedAt,updatedAt),credits,NULL,NULL,usedBy,usedAt IS NULL
    FROM RedemptionCode WHERE isUsed AND type='quota'
  UNION ALL SELECT 'grant:'||id,'grant',coalesce(paymentId,id),startDate,credits,planName,id,userId,0 FROM Subscription
  UNION ALL SELECT 'expiry:'||id,'expiry',id,endDate,-remainingCredits,planName,id,userId,0 FROM Subscription
  UNION ALL SELECT 'adjustment:'||id,'adjustment',id,createdAt,cast(details AS integer),NULL,NULL,userId,0
    FROM AuditLog WHERE action='credits.adjust'
), times AS (
  SELECT *,instr(substr(stamp,12),' ')+12 AS zoneStart FROM events WHERE amount<>0
), normalized AS (
  -- Accept RFC3339, SQLite timestamps, Unix seconds/milliseconds and Go's ±HHMM zone suffix.
  SELECT *,CASE WHEN typeof(stamp) IN ('integer','real') THEN
    CASE WHEN abs(stamp)>100000000000 THEN stamp*1000 ELSE stamp*1000000 END
    ELSE cast(round((coalesce(julianday(stamp),julianday(substr(stamp,1,zoneStart-2)||substr(stamp,zoneStart,3)||':'||substr(stamp,zoneStart+3,2)))-2440587.5)*86400000) AS integer)*1000 END AS micros
  FROM times
)
INSERT INTO CreditLedger(id,kind,reference,atMicros,credits,source,subscriptionId,userId,estimated)
SELECT id,kind,ref,micros,amount,coalesce(source,'通用积分'),sub,owner,estimated FROM normalized
WHERE EXISTS (SELECT 1 FROM User WHERE User.id=owner);

-- Including the scheduled expiry, each subscription must net to zero.
-- Keep missing historical usage separate from the general wallet.
INSERT INTO CreditLedger(id,kind,reference,atMicros,credits,source,subscriptionId,userId,estimated)
SELECT 'opening:sub:'||subscriptionId,'opening',subscriptionId,unixepoch('now')*1000000,
       -sum(credits),source,subscriptionId,userId,1
FROM CreditLedger WHERE subscriptionId IS NOT NULL
GROUP BY userId,subscriptionId,source HAVING sum(credits)<>0;

-- Preserve the authoritative wallet balance. The difference includes signup
-- credits and legacy changes for which no individual journal entry exists.
WITH known AS (
  SELECT userId,sum(credits) AS net FROM CreditLedger WHERE subscriptionId IS NULL GROUP BY userId
)
INSERT INTO CreditLedger(id,kind,reference,atMicros,credits,source,userId,estimated)
SELECT 'opening:'||u.id,'opening',u.id,unixepoch('now')*1000000,u.credits-coalesce(k.net,0),'通用积分',u.id,1
FROM User u LEFT JOIN known k ON k.userId=u.id WHERE u.credits<>coalesce(k.net,0);

CREATE INDEX "CreditLedger_user_time_idx" ON "CreditLedger" ("userId","atMicros","id");
CREATE INDEX "CreditLedger_reference_kind_idx" ON "CreditLedger" ("reference","kind");
