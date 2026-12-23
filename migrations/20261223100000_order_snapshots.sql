CREATE TABLE "PaymentProfile" (
  "id" text NOT NULL PRIMARY KEY,
  "method" text NOT NULL,
  "config" text NOT NULL
);
ALTER TABLE "Payment" ADD COLUMN "confirmationId" text NULL;
CREATE INDEX "Payment_confirmationId_idx" ON "Payment" ("confirmationId");
ALTER TABLE "RedemptionCode" ADD COLUMN "planSnapshot" text NULL;
-- Older codes have only a name. Freeze the last known terms before further edits.
UPDATE RedemptionCode AS r SET planSnapshot = (
  SELECT json_object('title',coalesce(nullif(r.planName,''),p.title),'totalCredits',p.totalCredits,
                     'qpsLimit',p.qpsLimit,'validityDuration',p.validityDuration,'validityUnit',p.validityUnit)
  FROM SubscriptionPlan p WHERE p.id=r.planId
) WHERE r.type='subscription' AND NOT r.isUsed;
