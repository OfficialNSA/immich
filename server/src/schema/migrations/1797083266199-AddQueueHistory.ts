import { Kysely, sql } from 'kysely';

export async function up(db: Kysely<any>): Promise<void> {
  await sql`CREATE TABLE "queue_history" (
  "queueName" character varying NOT NULL,
  "createdAt" timestamp with time zone NOT NULL,
  "active" integer NOT NULL,
  "waiting" integer NOT NULL,
  "delayed" integer NOT NULL,
  "failed" integer NOT NULL,
  "isPaused" boolean NOT NULL,
  CONSTRAINT "queue_history_pkey" PRIMARY KEY ("queueName", "createdAt")
);`.execute(db);
}

export async function down(db: Kysely<any>): Promise<void> {
  await sql`DROP TABLE "queue_history";`.execute(db);
}
