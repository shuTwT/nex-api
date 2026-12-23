-- NULL identifies legacy grants already included in User.credits.
ALTER TABLE "SubscriptionPlan" ADD COLUMN "qpsLimit" integer NOT NULL DEFAULT 0;
ALTER TABLE "Subscription" ADD COLUMN "qpsLimit" integer NOT NULL DEFAULT 0;
ALTER TABLE "Subscription" ADD COLUMN "remainingCredits" integer NULL;
CREATE TABLE "CreditAllocation" (
  "id" text NOT NULL PRIMARY KEY,
  "credits" integer NOT NULL,
  "createdAt" datetime NOT NULL,
  "apiUsageId" text NOT NULL,
  "subscriptionId" text NULL,
  CONSTRAINT "CreditAllocation_ApiUsage_usage" FOREIGN KEY ("apiUsageId") REFERENCES "ApiUsage" ("id") ON DELETE CASCADE,
  CONSTRAINT "CreditAllocation_Subscription_subscription" FOREIGN KEY ("subscriptionId") REFERENCES "Subscription" ("id") ON DELETE RESTRICT
);
CREATE INDEX "CreditAllocation_usage_idx" ON "CreditAllocation" ("apiUsageId");
