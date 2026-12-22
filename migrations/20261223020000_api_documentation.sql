ALTER TABLE "Api" ADD COLUMN "details" text;
ALTER TABLE "Api" ADD COLUMN "requestExample" text;
ALTER TABLE "Api" ADD COLUMN "responseExample" text;
ALTER TABLE "ApiParameter" ADD COLUMN "location" text NOT NULL DEFAULT 'query';
ALTER TABLE "ApiParameter" ADD COLUMN "example" text;
ALTER TABLE "ApiParameter" ADD COLUMN "position" integer NOT NULL DEFAULT 0;
ALTER TABLE "ApiResponse" ADD COLUMN "example" text;
ALTER TABLE "ApiResponse" ADD COLUMN "position" integer NOT NULL DEFAULT 0;
