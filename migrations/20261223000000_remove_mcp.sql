DROP TABLE IF EXISTS "McpUsage";
DROP TABLE IF EXISTS "McpService";

DELETE FROM "ApiCategory"
WHERE "id" = 'mcp-category-uncategorized'
  AND "name" = '未分类' AND "description" = '尚未归类的服务' AND "icon" IS NULL
  AND NOT EXISTS (SELECT 1 FROM "Api" WHERE "categoryId" = 'mcp-category-uncategorized');
