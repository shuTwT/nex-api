CREATE TABLE "Ticket" (
  "id" integer NOT NULL PRIMARY KEY AUTOINCREMENT,
  "subject" text NOT NULL,
  "category" text NOT NULL,
  "reference" text NOT NULL DEFAULT '',
  "status" text NOT NULL,
  "createdAt" datetime NOT NULL,
  "updatedAt" datetime NOT NULL,
  "userId" text NOT NULL,
  CONSTRAINT "Ticket_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE
);
CREATE INDEX "Ticket_user_updated_idx" ON "Ticket" ("userId", "updatedAt");
CREATE INDEX "Ticket_status_updated_idx" ON "Ticket" ("status", "updatedAt");
CREATE TABLE "TicketMessage" (
  "id" integer NOT NULL PRIMARY KEY AUTOINCREMENT,
  "authorId" text NOT NULL,
  "staff" bool NOT NULL,
  "action" text NOT NULL,
  "body" text NOT NULL,
  "createdAt" datetime NOT NULL,
  "ticketId" integer NOT NULL,
  CONSTRAINT "TicketMessage_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "Ticket" ("id") ON DELETE CASCADE
);
CREATE INDEX "TicketMessage_ticket_id_idx" ON "TicketMessage" ("ticketId", "id");
