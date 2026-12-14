import { Kysely, sql } from 'kysely';

export async function up(db: Kysely<any>): Promise<void> {
  await sql`ALTER TABLE "album" ADD COLUMN "folderPath" text;`.execute(db);
  await sql`CREATE UNIQUE INDEX "album_folderPath_idx" ON "album" ("folderPath");`.execute(db);
}

export async function down(db: Kysely<any>): Promise<void> {
  await sql`DROP INDEX "album_folderPath_idx";`.execute(db);
  await sql`ALTER TABLE "album" DROP COLUMN "folderPath";`.execute(db);
}
