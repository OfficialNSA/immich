import { Kysely, sql } from 'kysely';

export async function up(db: Kysely<any>): Promise<void> {
  await sql`CREATE TABLE "asset_caption" (
  "assetId" uuid NOT NULL,
  "caption" text NOT NULL,
  CONSTRAINT "asset_caption_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "asset" ("id") ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT "asset_caption_pkey" PRIMARY KEY ("assetId")
);`.execute(db);
  await sql`CREATE TABLE "calendar" (
  "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
  "ownerId" uuid NOT NULL,
  "name" character varying NOT NULL,
  "url" text,
  "createdAt" timestamp with time zone NOT NULL DEFAULT now(),
  "syncedAt" timestamp with time zone,
  "syncError" text,
  CONSTRAINT "calendar_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "user" ("id") ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT "calendar_pkey" PRIMARY KEY ("id")
);`.execute(db);
  await sql`CREATE INDEX "calendar_ownerId_idx" ON "calendar" ("ownerId");`.execute(db);
  await sql`CREATE TABLE "calendar_event" (
  "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
  "calendarId" uuid NOT NULL,
  "title" character varying NOT NULL,
  "location" text,
  "startAt" timestamp with time zone NOT NULL,
  "endAt" timestamp with time zone NOT NULL,
  "isAllDay" boolean NOT NULL DEFAULT false,
  CONSTRAINT "calendar_event_calendarId_fkey" FOREIGN KEY ("calendarId") REFERENCES "calendar" ("id") ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT "calendar_event_pkey" PRIMARY KEY ("id")
);`.execute(db);
  await sql`CREATE INDEX "calendar_event_startAt_endAt_idx" ON "calendar_event" ("startAt", "endAt");`.execute(db);
  await sql`CREATE INDEX "calendar_event_calendarId_idx" ON "calendar_event" ("calendarId");`.execute(db);
  await sql`CREATE TABLE "ignored_file" (
  "path" text NOT NULL,
  "createdAt" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "ignored_file_pkey" PRIMARY KEY ("path")
);`.execute(db);
}

export async function down(db: Kysely<any>): Promise<void> {
  await sql`DROP TABLE "asset_caption";`.execute(db);
  await sql`DROP TABLE "calendar_event";`.execute(db);
  await sql`DROP TABLE "calendar";`.execute(db);
  await sql`DROP TABLE "ignored_file";`.execute(db);
}
