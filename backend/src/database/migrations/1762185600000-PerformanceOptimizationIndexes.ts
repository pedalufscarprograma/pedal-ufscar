import { MigrationInterface, QueryRunner } from 'typeorm';

export class PerformanceOptimizationIndexes1762185600000
  implements MigrationInterface
{
  name = 'PerformanceOptimizationIndexes1762185600000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_users_status"
      ON "users" ("status")
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_users_created_at"
      ON "users" ("created_at" DESC)
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_user_documents_user_id_type"
      ON "user_documents" ("userId", "type")
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_equipments_type_status_published"
      ON "equipments" ("type", "status", "is_published")
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_loan_requests_status_pickup_expired"
      ON "loan_requests" ("status", "pickup_expired_at")
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_loan_requests_user_status"
      ON "loan_requests" ("userId", "status")
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_loan_requests_created_at"
      ON "loan_requests" ("created_at" DESC)
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_loans_status_expected_return"
      ON "loans" ("status", "expected_return_date")
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_loans_user_status"
      ON "loans" ("userId", "status")
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_loans_created_at"
      ON "loans" ("created_at" DESC)
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_loan_renewals_status_created_at"
      ON "loan_renewals" ("status", "created_at" DESC)
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_loan_renewals_loan_status"
      ON "loan_renewals" ("loanId", "status")
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_notifications_user_read_created_at"
      ON "notifications" ("userId", "is_read", "created_at" DESC)
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_audit_logs_created_at"
      ON "audit_logs" ("created_at" DESC)
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_audit_logs_entity_action"
      ON "audit_logs" ("entity", "action")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_audit_logs_entity_action"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_audit_logs_created_at"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_notifications_user_read_created_at"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_loan_renewals_loan_status"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_loan_renewals_status_created_at"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_loans_created_at"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_loans_user_status"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_loans_status_expected_return"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_loan_requests_created_at"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_loan_requests_user_status"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_loan_requests_status_pickup_expired"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_equipments_type_status_published"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_user_documents_user_id_type"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_users_created_at"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_users_status"`);
  }
}
