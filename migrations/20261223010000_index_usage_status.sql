CREATE INDEX IF NOT EXISTS "ApiUsage_status_apiId_userId_idx" ON "ApiUsage" ("status", "apiId", "userId");
CREATE INDEX IF NOT EXISTS "ApiUsage_userId_status_createdAt_idx" ON "ApiUsage" ("userId", "status", "createdAt");

UPDATE "ScheduledJob" SET "description" = '按成功结算记录补齐累计调用次数'
WHERE "taskKey" = 'stats_sync' AND "description" = '周期性将 Redis 调用计数同步到数据库';
