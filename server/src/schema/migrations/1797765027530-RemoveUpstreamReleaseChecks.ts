import { Kysely, sql } from 'kysely';

export async function up(db: Kysely<any>): Promise<void> {
  await sql`
    UPDATE "system_metadata"
    SET "value" = "value" - 'newVersionCheck'
    WHERE "key" = 'system-config'
  `.execute(db);
  await sql`DELETE FROM "system_metadata" WHERE "key" = 'version-check-state'`.execute(db);
  await sql`
    UPDATE "api_key"
    SET "permissions" = array_remove(array_remove("permissions", 'server.versionCheck'), 'server.apkLinks')
  `.execute(db);
}

export async function down(): Promise<void> {}
