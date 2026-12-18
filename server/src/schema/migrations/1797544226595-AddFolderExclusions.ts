import { Kysely, sql } from 'kysely';

export async function up(db: Kysely<any>): Promise<void> {
  await sql`CREATE OR REPLACE FUNCTION asset_folder_exclusion_insert()
  RETURNS TRIGGER
  LANGUAGE PLPGSQL
  AS $$
    BEGIN
      WITH excluded AS (
        INSERT INTO asset_exclusion ("assetId", "visibility")
        SELECT inserted_asset."id", inserted_asset."visibility"
        FROM inserted_asset
        WHERE inserted_asset."visibility" != 'hidden'
          AND EXISTS (
            SELECT FROM excluded_folder
            WHERE excluded_folder."ownerId" = inserted_asset."ownerId"
              AND starts_with(inserted_asset."originalPath", excluded_folder."path" || '/')
          )
        ON CONFLICT ("assetId") DO NOTHING
        RETURNING "assetId"
      )
      UPDATE asset
      SET "visibility" = 'hidden'
      FROM excluded
      WHERE asset."id" = excluded."assetId";
      RETURN NULL;
    END
  $$;`.execute(db);
  await sql`CREATE OR REPLACE FUNCTION asset_folder_exclusion_update()
  RETURNS TRIGGER
  LANGUAGE PLPGSQL
  AS $$
    BEGIN
      IF EXISTS (
        SELECT FROM excluded_folder
        WHERE excluded_folder."ownerId" = NEW."ownerId"
          AND starts_with(NEW."originalPath", excluded_folder."path" || '/')
      ) THEN
        IF NEW."visibility" != 'hidden' THEN
          INSERT INTO asset_exclusion ("assetId", "visibility")
          VALUES (NEW."id", NEW."visibility")
          ON CONFLICT ("assetId") DO NOTHING;
          UPDATE asset SET "visibility" = 'hidden' WHERE "id" = NEW."id";
        END IF;
      ELSE
        WITH restored AS (
          DELETE FROM asset_exclusion WHERE "assetId" = NEW."id" RETURNING "visibility"
        )
        UPDATE asset
        SET "visibility" = CASE
          WHEN EXISTS (SELECT FROM asset AS still WHERE still."livePhotoVideoId" = asset."id") THEN 'hidden'
          ELSE restored."visibility"
        END
        FROM restored
        WHERE asset."id" = NEW."id";
      END IF;
      RETURN NULL;
    END
  $$;`.execute(db);
  await sql`CREATE OR REPLACE TRIGGER "asset_folder_exclusion_update"
  AFTER UPDATE ON "asset"
  FOR EACH ROW
  WHEN ((OLD."ownerId", OLD."originalPath") IS DISTINCT FROM (NEW."ownerId", NEW."originalPath"))
  EXECUTE FUNCTION asset_folder_exclusion_update();`.execute(db);
  await sql`CREATE OR REPLACE TRIGGER "asset_folder_exclusion_insert"
  AFTER INSERT ON "asset"
  REFERENCING NEW TABLE AS "inserted_asset"
  FOR EACH STATEMENT
  EXECUTE FUNCTION asset_folder_exclusion_insert();`.execute(db);
  await sql`CREATE TABLE "asset_exclusion" (
  "assetId" uuid NOT NULL,
  "visibility" asset_visibility_enum NOT NULL,
  CONSTRAINT "asset_exclusion_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "asset" ("id") ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT "asset_exclusion_pkey" PRIMARY KEY ("assetId")
);`.execute(db);
  await sql`CREATE TABLE "excluded_folder" (
  "ownerId" uuid NOT NULL,
  "path" text NOT NULL,
  "createdAt" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "excluded_folder_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "user" ("id") ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT "excluded_folder_pkey" PRIMARY KEY ("ownerId", "path")
);`.execute(db);
  await sql`CREATE INDEX "excluded_folder_ownerId_idx" ON "excluded_folder" ("ownerId");`.execute(db);
  await sql`INSERT INTO "migration_overrides" ("name", "value") VALUES ('function_asset_folder_exclusion_insert', '{"type":"function","name":"asset_folder_exclusion_insert","sql":"CREATE OR REPLACE FUNCTION asset_folder_exclusion_insert()\\n  RETURNS TRIGGER\\n  LANGUAGE PLPGSQL\\n  AS $$\\n    BEGIN\\n      WITH excluded AS (\\n        INSERT INTO asset_exclusion (\\"assetId\\", \\"visibility\\")\\n        SELECT inserted_asset.\\"id\\", inserted_asset.\\"visibility\\"\\n        FROM inserted_asset\\n        WHERE inserted_asset.\\"visibility\\" != ''hidden''\\n          AND EXISTS (\\n            SELECT FROM excluded_folder\\n            WHERE excluded_folder.\\"ownerId\\" = inserted_asset.\\"ownerId\\"\\n              AND starts_with(inserted_asset.\\"originalPath\\", excluded_folder.\\"path\\" || ''/'')\\n          )\\n        ON CONFLICT (\\"assetId\\") DO NOTHING\\n        RETURNING \\"assetId\\"\\n      )\\n      UPDATE asset\\n      SET \\"visibility\\" = ''hidden''\\n      FROM excluded\\n      WHERE asset.\\"id\\" = excluded.\\"assetId\\";\\n      RETURN NULL;\\n    END\\n  $$;"}'::jsonb);`.execute(db);
  await sql`INSERT INTO "migration_overrides" ("name", "value") VALUES ('function_asset_folder_exclusion_update', '{"type":"function","name":"asset_folder_exclusion_update","sql":"CREATE OR REPLACE FUNCTION asset_folder_exclusion_update()\\n  RETURNS TRIGGER\\n  LANGUAGE PLPGSQL\\n  AS $$\\n    BEGIN\\n      IF EXISTS (\\n        SELECT FROM excluded_folder\\n        WHERE excluded_folder.\\"ownerId\\" = NEW.\\"ownerId\\"\\n          AND starts_with(NEW.\\"originalPath\\", excluded_folder.\\"path\\" || ''/'')\\n      ) THEN\\n        IF NEW.\\"visibility\\" != ''hidden'' THEN\\n          INSERT INTO asset_exclusion (\\"assetId\\", \\"visibility\\")\\n          VALUES (NEW.\\"id\\", NEW.\\"visibility\\")\\n          ON CONFLICT (\\"assetId\\") DO NOTHING;\\n          UPDATE asset SET \\"visibility\\" = ''hidden'' WHERE \\"id\\" = NEW.\\"id\\";\\n        END IF;\\n      ELSE\\n        WITH restored AS (\\n          DELETE FROM asset_exclusion WHERE \\"assetId\\" = NEW.\\"id\\" RETURNING \\"visibility\\"\\n        )\\n        UPDATE asset\\n        SET \\"visibility\\" = CASE\\n          WHEN EXISTS (SELECT FROM asset AS still WHERE still.\\"livePhotoVideoId\\" = asset.\\"id\\") THEN ''hidden''\\n          ELSE restored.\\"visibility\\"\\n        END\\n        FROM restored\\n        WHERE asset.\\"id\\" = NEW.\\"id\\";\\n      END IF;\\n      RETURN NULL;\\n    END\\n  $$;"}'::jsonb);`.execute(db);
  await sql`INSERT INTO "migration_overrides" ("name", "value") VALUES ('trigger_asset_folder_exclusion_update', '{"type":"trigger","name":"asset_folder_exclusion_update","sql":"CREATE OR REPLACE TRIGGER \\"asset_folder_exclusion_update\\"\\n  AFTER UPDATE ON \\"asset\\"\\n  FOR EACH ROW\\n  WHEN ((OLD.\\"ownerId\\", OLD.\\"originalPath\\") IS DISTINCT FROM (NEW.\\"ownerId\\", NEW.\\"originalPath\\"))\\n  EXECUTE FUNCTION asset_folder_exclusion_update();"}'::jsonb);`.execute(db);
  await sql`INSERT INTO "migration_overrides" ("name", "value") VALUES ('trigger_asset_folder_exclusion_insert', '{"type":"trigger","name":"asset_folder_exclusion_insert","sql":"CREATE OR REPLACE TRIGGER \\"asset_folder_exclusion_insert\\"\\n  AFTER INSERT ON \\"asset\\"\\n  REFERENCING NEW TABLE AS \\"inserted_asset\\"\\n  FOR EACH STATEMENT\\n  EXECUTE FUNCTION asset_folder_exclusion_insert();"}'::jsonb);`.execute(db);
}

export async function down(db: Kysely<any>): Promise<void> {
  await sql`DROP TRIGGER "asset_folder_exclusion_insert" ON "asset";`.execute(db);
  await sql`DROP FUNCTION asset_folder_exclusion_insert;`.execute(db);
  await sql`DROP TRIGGER "asset_folder_exclusion_update" ON "asset";`.execute(db);
  await sql`DROP FUNCTION asset_folder_exclusion_update;`.execute(db);
  await sql`DROP TABLE "asset_exclusion";`.execute(db);
  await sql`DROP TABLE "excluded_folder";`.execute(db);
  await sql`DELETE FROM "migration_overrides" WHERE "name" = 'function_asset_folder_exclusion_insert';`.execute(db);
  await sql`DELETE FROM "migration_overrides" WHERE "name" = 'function_asset_folder_exclusion_update';`.execute(db);
  await sql`DELETE FROM "migration_overrides" WHERE "name" = 'trigger_asset_folder_exclusion_update';`.execute(db);
  await sql`DELETE FROM "migration_overrides" WHERE "name" = 'trigger_asset_folder_exclusion_insert';`.execute(db);
}
