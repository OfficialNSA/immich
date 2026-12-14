import { Kysely, sql } from 'kysely';

export async function up(db: Kysely<any>): Promise<void> {
  await sql`ALTER TABLE "asset_caption" ADD "phrases" jsonb;`.execute(db);
  await sql`CREATE TABLE "caption_search" (
  "assetId" uuid NOT NULL,
  "text" text NOT NULL,
  "embedding" vector(384) NOT NULL,
  CONSTRAINT "caption_search_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "asset" ("id") ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT "caption_search_pkey" PRIMARY KEY ("assetId")
);`.execute(db);
  await sql`ALTER TABLE "caption_search" ALTER COLUMN "embedding" SET STORAGE EXTERNAL;`.execute(db);
}

export async function down(db: Kysely<any>): Promise<void> {
  await sql`ALTER TABLE "asset_caption" DROP COLUMN "phrases";`.execute(db);
  await sql`DROP TABLE "caption_search";`.execute(db);
}
