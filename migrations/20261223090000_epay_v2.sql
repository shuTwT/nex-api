-- Without an explicit V2 selection, the old service used the legacy protocol.
UPDATE "SystemSetting" SET "value" = 'false', "updatedAt" = CURRENT_TIMESTAMP
WHERE "key" = 'epayEnabled' AND NOT EXISTS (
  SELECT 1 FROM "SystemSetting" WHERE "key" = 'epayVersion' AND "value" = 'v2' AND "category" = 'payment'
);
DELETE FROM "SystemSetting" WHERE "key" IN ('epayVersion', 'epayKey');
