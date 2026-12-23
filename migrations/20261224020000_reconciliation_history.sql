CREATE TABLE "CreditReconciliation" (
  "id" text NOT NULL PRIMARY KEY,
  "startedAt" datetime NOT NULL,
  "durationMs" integer NOT NULL,
  "status" text NOT NULL,
  "discrepancies" integer NOT NULL,
  "details" text NOT NULL
);
CREATE INDEX "CreditReconciliation_started_idx" ON "CreditReconciliation" ("startedAt", "id");
