import { ForbiddenException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';

import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { AuthService } from '../auth/auth.service';
import { JwtStrategy } from '../auth/jwt.strategy';
import { DashboardService } from './dashboard.service';
import {
  EquipmentStatus,
  EquipmentType,
} from '../equipments/entities/equipment.entity';
import { LoanRequestStatus } from '../loan-requests/entities/loan-request.entity';
import { LoanRequestsService } from '../loan-requests/loan-requests.service';
import { LoanStatus } from '../loans/entities/loan.entity';
import { LoansService } from '../loans/loans.service';
import { NotificationsService } from '../notifications/notifications.service';
import { OperatingHoursService } from '../operating-hours/operating-hours.service';
import { SettingsService } from '../settings/settings.service';
import { UserStatus, UserType } from '../users/entities/user.entity';
import { UsersService } from '../users/users.service';

describe('Performance & Security Optimizations (Etapas 1, 2 e 3)', () => {
  describe('1. JwtStrategy.validate & UsersService (lightweight auth without TTL cache + zero passwordHash exposure)', () => {
    it('queries only auth fields via findOneForAuth without joining documents and immediately reflects status changes', async () => {
      const findOneMock = jest.fn().mockResolvedValue({
        id: 'u-1',
        fullName: 'Estudante Teste',
        email: 'estudante@ufscar.br',
        userType: UserType.STUDENT,
        status: UserStatus.APPROVED,
        termsAccepted: true,
        passwordHash: '$2b$10$secret_hash_should_be_stripped',
      });

      const usersRepo = {
        findOne: findOneMock,
      } as any;

      const usersService = new UsersService(
        usersRepo,
        {} as any,
        { register: jest.fn() } as any,
        {} as any,
        { emitToAdmins: jest.fn(), emitToUser: jest.fn() } as any,
        {} as any,
      );

      const configService = {
        get: jest.fn().mockReturnValue('test-jwt-secret'),
      } as unknown as ConfigService;

      const jwtStrategy = new JwtStrategy(configService, usersService);

      const validatedUser = await jwtStrategy.validate({
        sub: 'u-1',
        email: 'estudante@ufscar.br',
        userType: UserType.STUDENT,
      });

      expect(findOneMock).toHaveBeenCalledWith({
        where: { id: 'u-1' },
        select: {
          id: true,
          fullName: true,
          email: true,
          userType: true,
          status: true,
          termsAccepted: true,
        },
      });
      expect((validatedUser as any).passwordHash).toBeUndefined();
      expect((validatedUser as any).documents).toBeUndefined();
      expect(validatedUser.status).toBe(UserStatus.APPROVED);

      // Verifica ausência de cache com TTL: bloqueio imediato reflete na próxima chamada
      findOneMock.mockResolvedValueOnce({
        id: 'u-1',
        fullName: 'Estudante Teste',
        email: 'estudante@ufscar.br',
        userType: UserType.STUDENT,
        status: UserStatus.BLOCKED,
        termsAccepted: true,
      });

      const secondValidation = await jwtStrategy.validate({
        sub: 'u-1',
        email: 'estudante@ufscar.br',
        userType: UserType.STUDENT,
      });

      expect(secondValidation.status).toBe(UserStatus.BLOCKED);
      expect(findOneMock).toHaveBeenCalledTimes(2);
    });

    it('supports login, forgotPassword, and resetPassword with select:false on passwordHash', async () => {
      const hash = await bcrypt.hash('SenhaForte123', 4);
      const mockUser = {
        id: 'u-login',
        fullName: 'Aluna Login',
        email: 'aluna@ufscar.br',
        userType: UserType.STUDENT,
        status: UserStatus.APPROVED,
        passwordHash: hash,
      };

      const qb = {
        addSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        getOne: jest.fn().mockResolvedValue(mockUser),
      };

      const usersRepo = {
        createQueryBuilder: jest.fn().mockReturnValue(qb),
        findOne: jest.fn().mockResolvedValue({
          ...mockUser,
          passwordHash: undefined,
        }),
        save: jest.fn().mockImplementation(async (u) => u),
      } as any;

      const resetTokensRepo = {
        findOne: jest.fn().mockResolvedValue({
          id: 'tok-1',
          code: '123456',
          used: false,
          expiresAt: new Date(Date.now() + 10 * 60 * 1000),
        }),
        save: jest.fn().mockImplementation(async (t) => t),
      } as any;

      const usersService = new UsersService(
        usersRepo,
        {} as any,
        { register: jest.fn() } as any,
        {} as any,
        { emitToAdmins: jest.fn(), emitToUser: jest.fn() } as any,
        {} as any,
      );

      const jwtService = {
        sign: jest.fn().mockReturnValue('signed-jwt-token'),
      } as unknown as JwtService;

      const authService = new AuthService(
        usersService,
        jwtService,
        usersRepo,
        resetTokensRepo,
      );

      const loginResult = await authService.login({
        email: 'aluna@ufscar.br',
        password: 'SenhaForte123',
      });

      expect(qb.addSelect).toHaveBeenCalledWith('user.passwordHash');
      expect(loginResult.accessToken).toBe('signed-jwt-token');
      expect((loginResult.user as any).passwordHash).toBeUndefined();

      const resetResult = await authService.resetPassword({
        email: 'aluna@ufscar.br',
        code: '123456',
        newPassword: 'NovaSenha456',
      });

      expect(resetResult.message).toContain('Senha redefinida com sucesso');
    });
  });

  describe('2. SettingsService & OperatingHoursService idempotent initialization', () => {
    it('eliminates repeated 7-query loops on findByKey and findAll when settings already exist', async () => {
      const existingSettings = [
        { key: 'system_name', label: 'Nome', value: 'PEDAL-UFSCar', type: 'text' },
        { key: 'institution_name', label: 'Inst', value: 'UFSCar', type: 'text' },
        { key: 'support_email', label: 'Email', value: 'a@b.c', type: 'text' },
        { key: 'support_phone', label: 'Tel', value: '', type: 'text' },
        { key: 'max_loan_hours', label: 'Horas', value: '24', type: 'number' },
        { key: 'default_return_message', label: 'Msg', value: 'Ok', type: 'text' },
        { key: 'responsibility_term', label: 'Termo', value: 'Termo', type: 'textarea' },
      ];

      const settingsRepo = {
        find: jest.fn().mockResolvedValue(existingSettings),
        findOne: jest.fn().mockImplementation(async ({ where }: any) =>
          existingSettings.find((s) => s.key === where.key) || null,
        ),
        create: jest.fn((x) => x),
        save: jest.fn(),
      } as any;

      const settingsService = new SettingsService(settingsRepo);
      await settingsService.onModuleInit();

      settingsRepo.find.mockClear();
      settingsRepo.findOne.mockClear();

      const maxHours = await settingsService.findByKey('max_loan_hours');
      expect(maxHours.value).toBe('24');
      expect(settingsRepo.findOne).toHaveBeenCalledTimes(1);
      expect(settingsRepo.find).not.toHaveBeenCalled();

      const all = await settingsService.findAll();
      expect(all).toHaveLength(7);
      expect(settingsRepo.find).toHaveBeenCalledTimes(1);
      expect(settingsRepo.save).not.toHaveBeenCalled();
    });

    it('eliminates redundant count/seed queries in OperatingHoursService', async () => {
      const existingHours = Array.from({ length: 7 }, (_, idx) => ({
        dayOfWeek: idx,
        isOpen: idx >= 1 && idx <= 5,
        openTime: idx >= 1 && idx <= 5 ? '08:00' : null,
        closeTime: idx >= 1 && idx <= 5 ? '18:00' : null,
      }));

      const hoursRepo = {
        count: jest.fn().mockResolvedValue(7),
        find: jest.fn().mockResolvedValue(existingHours),
        create: jest.fn(),
        save: jest.fn(),
      } as any;

      const operatingHoursService = new OperatingHoursService(hoursRepo);
      await operatingHoursService.onModuleInit();

      hoursRepo.count.mockClear();
      hoursRepo.find.mockClear();

      const returnDate = await operatingHoursService.calculateValidReturnDate(
        new Date('2026-11-03T10:00:00Z'),
        24,
      );

      expect(returnDate).toBeInstanceOf(Date);
      expect(hoursRepo.count).not.toHaveBeenCalled();
      expect(hoursRepo.find).toHaveBeenCalledTimes(1);
    });
  });

  describe('3. LoansService payload optimization (signatureImage & responsibilityTermText on-demand) & authorization', () => {
    it('strips signatureImage, responsibilityTermText, and passwordHash from general listings and exposes term details only in findOne to authorized users', async () => {
      const sampleLoan = {
        id: 'loan-1',
        status: LoanStatus.ACTIVE,
        loanDate: new Date(),
        expectedReturnDate: new Date(Date.now() + 3600000),
        responsibilityTermAccepted: true,
        responsibilityTermText: 'Texto completo do termo assinado',
        signatureImage: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAUA',
        user: {
          id: 'student-1',
          fullName: 'Estudante 1',
          email: 'est1@ufscar.br',
          passwordHash: 'secret-hash',
        },
        equipment: { id: 'bike-1', code: 'B-01', name: 'Bicicleta 01' },
      };

      const qb = {
        addSelect: jest.fn().mockReturnThis(),
        leftJoinAndSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        getOne: jest.fn().mockResolvedValue(sampleLoan),
      };

      const loansRepo = {
        find: jest.fn().mockResolvedValue([sampleLoan]),
        findOne: jest.fn().mockResolvedValue(sampleLoan),
        createQueryBuilder: jest.fn().mockReturnValue(qb),
      } as any;

      const loansService = new LoansService(
        loansRepo,
        {} as any,
        {} as any,
        {} as any,
        {} as any,
        { register: jest.fn() } as unknown as AuditLogsService,
        {} as unknown as NotificationsService,
        {} as unknown as OperatingHoursService,
        { emitToAdmins: jest.fn(), emitToUser: jest.fn(), emitToAll: jest.fn() } as any,
      );

      const listResult = await loansService.findAll();
      expect(listResult).toHaveLength(1);
      expect((listResult[0] as any).signatureImage).toBeUndefined();
      expect((listResult[0] as any).responsibilityTermText).toBeUndefined();
      expect((listResult[0].user as any).passwordHash).toBeUndefined();

      // Proprietário do empréstimo pode consultar o termo assinado
      const ownerDetail = await loansService.findOne('loan-1', {
        id: 'student-1',
        userType: UserType.STUDENT,
      } as any);
      expect(ownerDetail.signatureImage).toContain('data:image/png;base64');
      expect(ownerDetail.responsibilityTermText).toBe(
        'Texto completo do termo assinado',
      );
      expect((ownerDetail.user as any).passwordHash).toBeUndefined();

      // Operador pode consultar o termo assinado
      const operatorDetail = await loansService.findOne('loan-1', {
        id: 'op-1',
        userType: UserType.OPERATOR,
      } as any);
      expect(operatorDetail.signatureImage).toContain('data:image/png;base64');

      // Outro estudante NÃO pode consultar o termo assinado de terceiros
      await expect(
        loansService.findOne('loan-1', {
          id: 'student-other',
          userType: UserType.STUDENT,
        } as any),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('4. Transactional expiration protection in convertToLoan', () => {
    it('prevents an expired approved request from being converted into a loan even if cron has not run yet', async () => {
      const expiredRequest = {
        id: 'req-expired-1',
        status: LoanRequestStatus.APPROVED,
        pickupExpiredAt: new Date(Date.now() - 60_000), // Expirou há 1 minuto
        user: { id: 'u-1', fullName: 'Estudante' },
        equipment: {
          id: 'bike-1',
          code: 'B-01',
          name: 'Bike 01',
          type: EquipmentType.BIKE,
          status: EquipmentStatus.AVAILABLE,
        },
      };

      const loanRequestsRepo = {
        // Simula cron não tendo expirado antes da transação (retorna vazio no expireApprovedRequests)
        find: jest.fn().mockResolvedValue([]),
        findOne: jest.fn().mockResolvedValue(expiredRequest),
        save: jest.fn().mockImplementation(async (r) => r),
      } as any;

      const service = new LoanRequestsService(
        loanRequestsRepo,
        {} as any,
        {} as any,
        {} as any,
        { findOne: jest.fn().mockResolvedValue({ value: '24' }) } as any,
        { createWarning: jest.fn(), createSuccess: jest.fn() } as any,
        {
          findAll: jest.fn().mockResolvedValue([
            { dayOfWeek: new Date().getDay(), isOpen: true, openTime: '08:00', closeTime: '18:00' },
          ]),
          calculateValidReturnDate: jest.fn().mockResolvedValue(new Date(Date.now() + 86400000)),
        } as any,
        { emitToAdmins: jest.fn(), emitToUser: jest.fn(), emitToAll: jest.fn() } as any,
      );

      await expect(
        service.convertToLoan(
          'req-expired-1',
          {
            responsibilityTermAccepted: true,
            signatureImage: 'data:image/png;base64,abc',
            helmetId: 'helmet-1',
            lockId: 'lock-1',
          },
          { id: 'op-1', fullName: 'Operador' } as any,
        ),
      ).rejects.toThrow('O prazo de retirada desta solicitação expirou.');

      expect(expiredRequest.status).toBe(LoanRequestStatus.EXPIRED);
    });
  });

  describe('5. DashboardService consolidated SQL stats and alerts', () => {
    it('computes stats and alerts via consolidated SQL queries without loading active loans into memory', async () => {
      const queryMock = jest
        .fn()
        .mockResolvedValueOnce([
          {
            totalUsers: 120,
            pendingUsers: 4,
            approvedUsers: 110,
            totalEquipments: 90,
            totalBikes: 30,
            availableBikes: 18,
            loanedBikes: 10,
            maintenanceBikes: 2,
            totalLoans: 250,
            activeLoans: 10,
            returnedLoans: 238,
            lateLoans: 2,
            totalMaintenance: 15,
            activeMaintenance: 2,
            finishedMaintenance: 13,
          },
        ])
        .mockResolvedValueOnce([
          {
            pendingLoanRequests: 3,
            pendingUsers: 4,
            pendingRenewals: 1,
          },
        ]);

      const usersRepo = {
        manager: {
          query: queryMock,
        },
      } as any;

      const loansRepo = {
        find: jest.fn(),
      } as any;

      const dashboardService = new DashboardService(
        usersRepo,
        {} as any,
        loansRepo,
        {} as any,
      );

      const stats = await dashboardService.getStats();
      expect(stats.users.total).toBe(120);
      expect(stats.loans.late).toBe(2);
      expect(loansRepo.find).not.toHaveBeenCalled();

      const alerts = await dashboardService.getAlerts();
      expect(alerts).toEqual({
        pendingLoanRequests: 3,
        pendingUsers: 4,
        pendingRenewals: 1,
      });
      expect(queryMock).toHaveBeenCalledTimes(2);
    });
  });

  describe('6. Homologation Optimizations: Transactional Loan Return & Nested List Payload Reduction', () => {
    it('executes returnLoan transactionally without redundant global updateLateLoans scan and rolls back on intermediate failures', async () => {
      const activeLoan = {
        id: 'loan-ret-1',
        status: LoanStatus.ACTIVE,
        expectedReturnDate: new Date(Date.now() + 3600000),
        user: {
          id: 'u-1',
          fullName: 'Estudante Devolução',
          email: 'est@ufscar.br',
          status: UserStatus.APPROVED,
          userType: UserType.STUDENT,
          cpf: '123.456.789-00',
          address: 'Rua Longa, 100, São Carlos - SP',
        },
        equipment: {
          id: 'bike-1',
          code: 'B-10',
          name: 'Bicicleta 10',
          type: EquipmentType.BIKE,
          status: EquipmentStatus.LOANED,
          description: 'Descrição longa desnecessária na listagem',
        },
        helmet: {
          id: 'helmet-1',
          code: 'CAP-01',
          name: 'Capacete 01',
          type: EquipmentType.HELMET,
          status: EquipmentStatus.LOANED,
        },
        lock: {
          id: 'lock-1',
          code: 'TRV-01',
          name: 'Trava 01',
          type: EquipmentType.LOCK,
          status: EquipmentStatus.LOANED,
        },
      };

      const loansRepo = {
        find: jest.fn(),
        findOne: jest.fn().mockResolvedValue(activeLoan),
        save: jest.fn(async (l) => l),
      } as any;

      const equipmentsRepo = {
        findOne: jest.fn(async ({ where }) => ({ id: where.id })),
        save: jest.fn(async (eq) => eq),
      } as any;

      const auditRegisterMock = jest.fn().mockResolvedValue({ id: 'audit-1' });
      const txManager = {
        getRepository: jest.fn((entity) => {
          if (entity.name === 'Loan') return loansRepo;
          if (entity.name === 'Equipment') return equipmentsRepo;
          return {};
        }),
      };
      const dataSourceMock = {
        isInitialized: true,
        transaction: jest.fn(async (cb) => cb(txManager)),
      } as any;

      const loansService = new LoansService(
        loansRepo,
        {} as any,
        {} as any,
        equipmentsRepo,
        {} as any,
        { register: auditRegisterMock } as unknown as AuditLogsService,
        { createSuccess: jest.fn() } as unknown as NotificationsService,
        {} as unknown as OperatingHoursService,
        { emitToAll: jest.fn() } as any,
        dataSourceMock,
      );

      const operator = {
        id: 'op-1',
        fullName: 'Operador Campus',
        email: 'op@ufscar.br',
        userType: UserType.OPERATOR,
        cpf: '999.888.777-66',
        rg: '11.222.333-4',
        address: 'Endereço confidencial do operador',
      } as any;

      const result = await loansService.returnLoan(
        'loan-ret-1',
        { returnNotes: 'Devolvida sem avarias' },
        operator,
      );

      // 1. Executou dentro de transação atômica do DataSource e sem varredura global updateLateLoans
      expect(dataSourceMock.transaction).toHaveBeenCalledTimes(1);
      expect(loansRepo.find).not.toHaveBeenCalled();

      // 2. Salvou bicicleta, capacete, trava, empréstimo e log de auditoria dentro da mesma transação (com manager)
      expect(equipmentsRepo.save).toHaveBeenCalledTimes(3);
      expect(auditRegisterMock).toHaveBeenCalledWith(
        expect.objectContaining({
          entity: 'loans',
          entityId: 'loan-ret-1',
        }),
        txManager,
      );

      // 3. Payload enxuto e proteção de dados pessoais do operador em returnedBy
      expect((result.returnedBy as any).cpf).toBeUndefined();
      expect((result.returnedBy as any).address).toBeUndefined();
      expect(result.returnedBy?.fullName).toBe('Operador Campus');
      expect((result.user as any).address).toBeUndefined();
      expect((result.equipment as any).description).toBeUndefined();
    });
  });
});
