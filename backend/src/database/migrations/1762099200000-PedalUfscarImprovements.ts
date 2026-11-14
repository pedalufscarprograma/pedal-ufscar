import { MigrationInterface, QueryRunner } from 'typeorm';

export class PedalUfscarImprovements1762099200000
  implements MigrationInterface
{
  name = 'PedalUfscarImprovements1762099200000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. Melhoria 1 e 2: Novos tipos de documento em user_documents_type_enum
    await queryRunner.query(`
      DO $$
      BEGIN
        IF EXISTS (SELECT 1 FROM pg_type WHERE typname = 'user_documents_type_enum') THEN
          ALTER TYPE "public"."user_documents_type_enum" ADD VALUE IF NOT EXISTS 'atestado_matricula';
          ALTER TYPE "public"."user_documents_type_enum" ADD VALUE IF NOT EXISTS 'declaracao_residencia';
        END IF;
      END
      $$;
    `);

    // 2. Melhoria 2: Indicador se o comprovante de residência está em nome do próprio usuário
    await queryRunner.query(`
      ALTER TABLE "users"
      ADD COLUMN IF NOT EXISTS "residence_proof_in_own_name" boolean DEFAULT true;
    `);

    await queryRunner.query(`
      UPDATE "users"
      SET "residence_proof_in_own_name" = true
      WHERE "residence_proof_in_own_name" IS NULL;
    `);

    await queryRunner.query(`
      ALTER TABLE "users"
      ALTER COLUMN "residence_proof_in_own_name" SET DEFAULT true;
    `);

    // 3. Melhoria 6 e 7: Janela de retirada em loan_requests e acessórios/operadores em loans
    await queryRunner.query(`
      DO $$
      BEGIN
        IF EXISTS (SELECT 1 FROM pg_type WHERE typname = 'loan_requests_status_enum') THEN
          ALTER TYPE "public"."loan_requests_status_enum" ADD VALUE IF NOT EXISTS 'expired';
        END IF;

        IF EXISTS (SELECT 1 FROM pg_type WHERE typname = 'loans_status_enum') THEN
          ALTER TYPE "public"."loans_status_enum" ADD VALUE IF NOT EXISTS 'damaged';
        END IF;
      END
      $$;
    `);

    await queryRunner.query(`
      ALTER TABLE "loan_requests"
      ADD COLUMN IF NOT EXISTS "pickup_date" date NULL,
      ADD COLUMN IF NOT EXISTS "pickup_start_time" character varying(5) NULL,
      ADD COLUMN IF NOT EXISTS "pickup_end_time" character varying(5) NULL,
      ADD COLUMN IF NOT EXISTS "pickup_expired_at" TIMESTAMP WITH TIME ZONE NULL;
    `);

    await queryRunner.query(`
      ALTER TABLE "loans"
      ADD COLUMN IF NOT EXISTS "helmetId" uuid NULL,
      ADD COLUMN IF NOT EXISTS "lockId" uuid NULL,
      ADD COLUMN IF NOT EXISTS "delivered_by_id" uuid NULL,
      ADD COLUMN IF NOT EXISTS "returned_by_id" uuid NULL;
    `);

    await queryRunner.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint WHERE conname = 'FK_loans_delivered_by_user'
        ) THEN
          ALTER TABLE "loans"
          ADD CONSTRAINT "FK_loans_delivered_by_user"
          FOREIGN KEY ("delivered_by_id") REFERENCES "users"("id")
          ON DELETE SET NULL ON UPDATE NO ACTION;
        END IF;

        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint WHERE conname = 'FK_loans_returned_by_user'
        ) THEN
          ALTER TABLE "loans"
          ADD CONSTRAINT "FK_loans_returned_by_user"
          FOREIGN KEY ("returned_by_id") REFERENCES "users"("id")
          ON DELETE SET NULL ON UPDATE NO ACTION;
        END IF;
      END
      $$;
    `);

    // 4. Melhoria 8: Expansão das ações de auditoria e coluna de resultado da operação
    await queryRunner.query(`
      DO $$
      BEGIN
        IF EXISTS (SELECT 1 FROM pg_type WHERE typname = 'audit_logs_action_enum') THEN
          ALTER TYPE "public"."audit_logs_action_enum" ADD VALUE IF NOT EXISTS 'CHANGE_EQUIPMENT_STATUS';
          ALTER TYPE "public"."audit_logs_action_enum" ADD VALUE IF NOT EXISTS 'PUBLISH_EQUIPMENT';
          ALTER TYPE "public"."audit_logs_action_enum" ADD VALUE IF NOT EXISTS 'UNPUBLISH_EQUIPMENT';
          ALTER TYPE "public"."audit_logs_action_enum" ADD VALUE IF NOT EXISTS 'CREATE_LOAN_REQUEST';
          ALTER TYPE "public"."audit_logs_action_enum" ADD VALUE IF NOT EXISTS 'APPROVE_LOAN_REQUEST';
          ALTER TYPE "public"."audit_logs_action_enum" ADD VALUE IF NOT EXISTS 'REJECT_LOAN_REQUEST';
          ALTER TYPE "public"."audit_logs_action_enum" ADD VALUE IF NOT EXISTS 'CANCEL_LOAN_REQUEST';
          ALTER TYPE "public"."audit_logs_action_enum" ADD VALUE IF NOT EXISTS 'EXPIRE_LOAN_REQUEST';
          ALTER TYPE "public"."audit_logs_action_enum" ADD VALUE IF NOT EXISTS 'CONVERT_LOAN_REQUEST';
          ALTER TYPE "public"."audit_logs_action_enum" ADD VALUE IF NOT EXISTS 'SIGN_LOAN_TERM';
          ALTER TYPE "public"."audit_logs_action_enum" ADD VALUE IF NOT EXISTS 'MARK_LOAN_LOST';
          ALTER TYPE "public"."audit_logs_action_enum" ADD VALUE IF NOT EXISTS 'MARK_LOAN_DAMAGED';
          ALTER TYPE "public"."audit_logs_action_enum" ADD VALUE IF NOT EXISTS 'EXPIRE_LOAN';
          ALTER TYPE "public"."audit_logs_action_enum" ADD VALUE IF NOT EXISTS 'REQUEST_LOAN_RENEWAL';
          ALTER TYPE "public"."audit_logs_action_enum" ADD VALUE IF NOT EXISTS 'APPROVE_LOAN_RENEWAL';
          ALTER TYPE "public"."audit_logs_action_enum" ADD VALUE IF NOT EXISTS 'REJECT_LOAN_RENEWAL';
          ALTER TYPE "public"."audit_logs_action_enum" ADD VALUE IF NOT EXISTS 'UPDATE_MAINTENANCE';
          ALTER TYPE "public"."audit_logs_action_enum" ADD VALUE IF NOT EXISTS 'CREATE_LOST_REPORT';
          ALTER TYPE "public"."audit_logs_action_enum" ADD VALUE IF NOT EXISTS 'REVIEW_LOST_REPORT';
          ALTER TYPE "public"."audit_logs_action_enum" ADD VALUE IF NOT EXISTS 'REJECT_LOST_REPORT';
          ALTER TYPE "public"."audit_logs_action_enum" ADD VALUE IF NOT EXISTS 'UPDATE_SETTING';
          ALTER TYPE "public"."audit_logs_action_enum" ADD VALUE IF NOT EXISTS 'UPDATE_OPERATING_HOURS';
        END IF;
      END
      $$;
    `);

    await queryRunner.query(`
      ALTER TABLE "audit_logs"
      ADD COLUMN IF NOT EXISTS "result" character varying(30) NOT NULL DEFAULT 'SUCCESS';
    `);

    await queryRunner.query(`
      UPDATE "audit_logs"
      SET "result" = 'SUCCESS'
      WHERE "result" IS NULL;
    `);

    await queryRunner.query(`
      ALTER TABLE "audit_logs"
      ALTER COLUMN "result" SET DEFAULT 'SUCCESS',
      ALTER COLUMN "result" SET NOT NULL;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "audit_logs"
      DROP COLUMN IF EXISTS "result";
    `);

    await queryRunner.query(`
      ALTER TABLE "loans"
      DROP CONSTRAINT IF EXISTS "FK_loans_returned_by_user";
    `);

    await queryRunner.query(`
      ALTER TABLE "loans"
      DROP CONSTRAINT IF EXISTS "FK_loans_delivered_by_user";
    `);

    await queryRunner.query(`
      ALTER TABLE "loans"
      DROP COLUMN IF EXISTS "returned_by_id";
    `);

    await queryRunner.query(`
      ALTER TABLE "loans"
      DROP COLUMN IF EXISTS "delivered_by_id";
    `);

    await queryRunner.query(`
      ALTER TABLE "users"
      DROP COLUMN IF EXISTS "residence_proof_in_own_name";
    `);
  }
}
