ALTER TABLE "Payment" ADD COLUMN "recoveryAttempts" integer NOT NULL DEFAULT 0;
ALTER TABLE "Payment" ADD COLUMN "recoveryNext" integer NOT NULL DEFAULT 0;
ALTER TABLE "Payment" ADD COLUMN "recoveryResult" text NOT NULL DEFAULT '';
CREATE INDEX "Payment_recovery_idx" ON "Payment" ("status", "recoveryNext", "updatedAt");
