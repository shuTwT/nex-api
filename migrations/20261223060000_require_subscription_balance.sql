-- Only pre-allocation subscriptions lack a balance. Zero is a valid balance.
DELETE FROM "Subscription" WHERE "remainingCredits" IS NULL;
ALTER TABLE "Subscription" ADD COLUMN "balance" integer NOT NULL DEFAULT 0;
UPDATE "Subscription" SET "balance" = "remainingCredits";
ALTER TABLE "Subscription" DROP COLUMN "remainingCredits";
ALTER TABLE "Subscription" RENAME COLUMN "balance" TO "remainingCredits";
