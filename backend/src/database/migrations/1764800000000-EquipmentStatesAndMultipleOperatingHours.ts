import { MigrationInterface, QueryRunner } from 'typeorm';

export class EquipmentStatesAndMultipleOperatingHours1764800000000
  implements MigrationInterface
{
  name = 'EquipmentStatesAndMultipleOperatingHours1764800000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. Criar ENUM para estado administrativo dos equipamentos (idempotente)
    await queryRunner.query(`
      DO $$ BEGIN
        CREATE TYPE "public"."equipments_administrative_status_enum" AS ENUM (
          'active',
          'in_storage',
          'internal_use',
          'inactive'
        );
      EXCEPTION
        WHEN duplicate_object THEN NULL;
      END $$;
    `);

    // 2. Adicionar coluna administrative_status em equipments sem perder dados existentes
    await queryRunner.query(`
      ALTER TABLE "public"."equipments"
      ADD COLUMN IF NOT EXISTS "administrative_status"
      "public"."equipments_administrative_status_enum" NOT NULL DEFAULT 'active';
    `);

    // 3. Preservar registros legados 'inactive' SEM convertê-los indevidamente em 'in_storage'
    //    (auditoria identificou bicicletas destinadas a sucata e registros de teste em 'inactive')
    await queryRunner.query(`
      UPDATE "public"."equipments"
      SET "administrative_status" = 'inactive'
      WHERE "status" = 'inactive';
    `);

    // 4. Garantir consistência de publicação: equipamentos em estado restritivo não podem permanecer publicados
    await queryRunner.query(`
      UPDATE "public"."equipments"
      SET "is_published" = false
      WHERE "administrative_status" <> 'active'
         OR "status" IN ('maintenance', 'lost', 'damaged', 'inactive');
    `);

    // 5. Índice composto para consultas públicas/administrativas por tipo, estado administrativo, condição operacional e publicação
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_equipments_admin_status_op_status_published"
      ON "public"."equipments" ("type", "administrative_status", "status", "is_published");
    `);

    // 6. Criar tabela de múltiplos períodos de funcionamento por dia
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "public"."operating_hour_periods" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "operating_hour_id" uuid NOT NULL,
        "open_time" character varying(5) NOT NULL,
        "close_time" character varying(5) NOT NULL,
        "sort_order" integer NOT NULL DEFAULT 0,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_operating_hour_periods_id" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_operating_hour_periods_range" CHECK ("open_time" < "close_time"),
        CONSTRAINT "FK_operating_hour_periods_operating_hour"
          FOREIGN KEY ("operating_hour_id")
          REFERENCES "public"."operating_hours"("id")
          ON DELETE CASCADE
      );
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_operating_hour_periods_hour_order"
      ON "public"."operating_hour_periods" ("operating_hour_id", "sort_order", "open_time");
    `);

    // 7. Converter de forma idempotente todos os horários existentes em operating_hours para operating_hour_periods
    //    Dias fechados (is_open = false) permanecem preservados sem períodos.
    await queryRunner.query(`
      INSERT INTO "public"."operating_hour_periods" (
        "operating_hour_id",
        "open_time",
        "close_time",
        "sort_order"
      )
      SELECT
        oh."id",
        oh."open_time",
        oh."close_time",
        0
      FROM "public"."operating_hours" oh
      WHERE oh."is_open" = true
        AND oh."open_time" IS NOT NULL
        AND oh."close_time" IS NOT NULL
        AND oh."open_time" < oh."close_time"
        AND NOT EXISTS (
          SELECT 1
          FROM "public"."operating_hour_periods" p
          WHERE p."operating_hour_id" = oh."id"
        );
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP INDEX IF EXISTS "public"."idx_operating_hour_periods_hour_order";
    `);

    await queryRunner.query(`
      DROP TABLE IF EXISTS "public"."operating_hour_periods";
    `);

    await queryRunner.query(`
      DROP INDEX IF EXISTS "public"."idx_equipments_admin_status_op_status_published";
    `);

    await queryRunner.query(`
      ALTER TABLE "public"."equipments"
      DROP COLUMN IF EXISTS "administrative_status";
    `);

    await queryRunner.query(`
      DROP TYPE IF EXISTS "public"."equipments_administrative_status_enum";
    `);
  }
}
