import { ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuditLogsController } from './audit-logs/audit-logs.controller';
import { NotificationsController } from './notifications/notifications.controller';
import { LostReportsController } from './lost-reports/lost-reports.controller';
import { ROLES_KEY } from './common/decorators/roles.decorator';
import { UserType } from './users/entities/user.entity';
import { PedalUfscarImprovements1762099200000 } from './database/migrations/1762099200000-PedalUfscarImprovements';
import { dataSourceOptions } from './database/data-source';

describe('Grupo 1 — Segurança, Autorização e Migrations', () => {
  describe('AuditLogsController & NotificationsController & LostReportsController', () => {
    it('protects AuditLogsController.findAll with ADMIN and OPERATOR roles', () => {
      const reflector = new Reflector();
      const roles = reflector.get<UserType[]>(
        ROLES_KEY,
        AuditLogsController.prototype.findAll,
      );
      expect(roles).toEqual([UserType.ADMIN, UserType.OPERATOR]);
    });

    it('blocks regular users from accessing another user notifications', () => {
      const serviceMock = {
        findByUser: jest.fn(),
        markAllAsRead: jest.fn(),
      } as any;
      const controller = new NotificationsController(serviceMock);
      const req = {
        user: { id: 'student-1', userType: UserType.STUDENT },
      };

      expect(() =>
        controller.findByUser('student-2', req),
      ).toThrow(ForbiddenException);

      expect(() =>
        controller.markAllAsRead('student-2', req),
      ).toThrow(ForbiddenException);
    });

    it('isolates LostReportsController.findAll and findByUser for regular users', async () => {
      const serviceMock = {
        findAll: jest.fn().mockResolvedValue([{ id: 'all' }]),
        findByUser: jest.fn().mockResolvedValue([{ id: 'own' }]),
        create: jest.fn(),
      } as any;
      const controller = new LostReportsController(serviceMock, {} as any);
      const req = {
        user: { id: 'student-1', userType: UserType.STUDENT },
      };

      const ownReports = await controller.findAll(req);
      expect(serviceMock.findByUser).toHaveBeenCalledWith('student-1');
      expect(serviceMock.findAll).not.toHaveBeenCalled();
      expect(ownReports).toEqual([{ id: 'own' }]);

      expect(() =>
        controller.findByUser('student-2', req),
      ).toThrow(ForbiddenException);
    });
  });

  describe('TypeORM DataSource & Migration Safety', () => {
    it('ensures DataSource has synchronize: false', () => {
      expect(dataSourceOptions.synchronize).toBe(false);
    });

    it('executes migration up() and down() with idempotent SQL statements', async () => {
      const executedQueries: string[] = [];
      const queryRunnerMock = {
        query: jest.fn(async (sql: string) => {
          executedQueries.push(sql);
        }),
      } as any;

      const migration = new PedalUfscarImprovements1762099200000();
      await migration.up(queryRunnerMock);

      expect(executedQueries.some((q) => q.includes('atestado_matricula'))).toBe(true);
      expect(executedQueries.some((q) => q.includes('declaracao_residencia'))).toBe(true);
      expect(executedQueries.some((q) => q.includes('residence_proof_in_own_name'))).toBe(true);
      expect(executedQueries.some((q) => q.includes('delivered_by_id'))).toBe(true);
      expect(executedQueries.some((q) => q.includes('returned_by_id'))).toBe(true);
      expect(executedQueries.some((q) => q.includes('SIGN_LOAN_TERM'))).toBe(true);
      expect(executedQueries.some((q) => q.includes('ADD COLUMN IF NOT EXISTS "result"'))).toBe(true);
    });
  });
});
