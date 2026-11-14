import { BadRequestException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { LoansService } from './loans.service';
import { Loan, LoanStatus } from './entities/loan.entity';
import {
  LoanRenewal,
  LoanRenewalStatus,
} from './entities/loan-renewal.entity';
import { User, UserStatus, UserType } from '../users/entities/user.entity';
import {
  Equipment,
  EquipmentStatus,
  EquipmentType,
} from '../equipments/entities/equipment.entity';
import { MaintenanceService } from '../maintenance/maintenance.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { SettingsService } from '../settings/settings.service';
import { Setting } from '../settings/entities/setting.entity';
import { OperatingHoursService } from '../operating-hours/operating-hours.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';

describe('LoansService (Grupo 3 — Retirada, Devolução, Renovação e Rejeição)', () => {
  let service: LoansService;
  let loansRepository: Record<string, jest.Mock>;
  let loanRenewalsRepository: Record<string, jest.Mock>;
  let usersRepository: Record<string, jest.Mock>;
  let equipmentsRepository: Record<string, jest.Mock>;
  let maintenanceService: Record<string, jest.Mock>;
  let notificationsService: Record<string, jest.Mock>;
  let auditLogsService: Record<string, jest.Mock>;
  let settingsService: Record<string, jest.Mock>;
  let operatingHoursService: Record<string, jest.Mock>;
  let realtimeGateway: Record<string, jest.Mock>;
  let dataSourceMock: { transaction: jest.Mock };

  beforeEach(async () => {
    loansRepository = {
      findOne: jest.fn(),
      find: jest.fn().mockResolvedValue([]),
      create: jest.fn((data) => ({ id: 'loan-1', ...data })),
      save: jest.fn(async (entity) => entity),
    };

    loanRenewalsRepository = {
      findOne: jest.fn(),
      find: jest.fn().mockResolvedValue([]),
      create: jest.fn((data) => ({ id: 'renewal-1', ...data })),
      save: jest.fn(async (entity) => entity),
    };

    usersRepository = {
      findOne: jest.fn(),
      find: jest.fn().mockResolvedValue([]),
      save: jest.fn(async (entity) => entity),
    };

    equipmentsRepository = {
      findOne: jest.fn(),
      save: jest.fn(async (entity) => entity),
    };

    maintenanceService = {
      create: jest.fn().mockResolvedValue({ id: 'maint-1' }),
    };

    notificationsService = {
      createSuccess: jest.fn().mockResolvedValue({ id: 'notif-1' }),
      createWarning: jest.fn().mockResolvedValue({ id: 'notif-2' }),
      createInfo: jest.fn().mockResolvedValue({ id: 'notif-3' }),
    };

    auditLogsService = {
      register: jest.fn().mockResolvedValue({ id: 'audit-1' }),
    };

    settingsService = {
      getNumberValue: jest.fn().mockResolvedValue(24),
    };

    operatingHoursService = {
      calculateValidReturnDate: jest
        .fn()
        .mockResolvedValue(new Date('2026-11-06T18:00:00.000Z')),
      findAll: jest.fn().mockResolvedValue([]),
    };

    realtimeGateway = {
      emitToAdmins: jest.fn(),
      emitToUser: jest.fn(),
    };

    dataSourceMock = {
      transaction: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        LoansService,
        {
          provide: getRepositoryToken(Loan),
          useValue: loansRepository,
        },
        {
          provide: getRepositoryToken(LoanRenewal),
          useValue: loanRenewalsRepository,
        },
        {
          provide: getRepositoryToken(User),
          useValue: usersRepository,
        },
        {
          provide: getRepositoryToken(Equipment),
          useValue: equipmentsRepository,
        },
        {
          provide: getRepositoryToken(Setting),
          useValue: {
            findOne: jest.fn().mockResolvedValue({ value: '24' }),
          },
        },
        {
          provide: OperatingHoursService,
          useValue: operatingHoursService,
        },
        {
          provide: MaintenanceService,
          useValue: maintenanceService,
        },
        {
          provide: NotificationsService,
          useValue: notificationsService,
        },
        {
          provide: AuditLogsService,
          useValue: auditLogsService,
        },
        {
          provide: SettingsService,
          useValue: settingsService,
        },
        {
          provide: RealtimeGateway,
          useValue: realtimeGateway,
        },
        {
          provide: DataSource,
          useValue: dataSourceMock,
        },
      ],
    }).compile();

    service = module.get<LoansService>(LoansService);
  });

  describe('Melhoria 5 & 7 — Criação direta de empréstimo com finalidade, capacete e trava obrigatórios', () => {
    it('rejeita criação direta sem finalidade, capacete ou trava', async () => {
      await expect(
        service.create({
          userId: 'user-1',
          equipmentId: 'bike-1',
          helmetId: 'helmet-1',
          lockId: 'lock-1',
          expectedReturnDate: '2026-11-05T18:00:00.000Z',
          purpose: '   ',
        }),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.create({
          userId: 'user-1',
          equipmentId: 'bike-1',
          helmetId: '',
          lockId: 'lock-1',
          expectedReturnDate: '2026-11-05T18:00:00.000Z',
          purpose: 'Atividade de extensão',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('valida tipos de equipamento (BIKE, HELMET, LOCK) e registra empréstimo atômico com deliveredBy', async () => {
      const equipmentsMap = new Map<string, any>([
        [
          'bike-1',
          {
            id: 'bike-1',
            code: 'B-50',
            name: 'Bicicleta Urbana',
            type: EquipmentType.BIKE,
            status: EquipmentStatus.AVAILABLE,
          },
        ],
        [
          'helmet-1',
          {
            id: 'helmet-1',
            code: 'CAP-10',
            name: 'Capacete Azul',
            type: EquipmentType.HELMET,
            status: EquipmentStatus.AVAILABLE,
          },
        ],
        [
          'lock-1',
          {
            id: 'lock-1',
            code: 'TRV-10',
            name: 'Trava Cabo',
            type: EquipmentType.LOCK,
            status: EquipmentStatus.AVAILABLE,
          },
        ],
      ]);

      dataSourceMock.transaction.mockImplementation(async (cb) => {
        const manager = {
          getRepository: (entity: any) => {
            if (entity === User) {
              return {
                findOne: jest.fn().mockResolvedValue({
                  id: 'user-1',
                  fullName: 'Pedro Aluno',
                  status: UserStatus.APPROVED,
                  suspendedUntil: null,
                }),
              };
            }
            if (entity === Equipment) {
              return {
                findOne: jest.fn(async ({ where, lock }: any) => {
                  expect(lock?.mode).toBe('pessimistic_write');
                  return equipmentsMap.get(where.id);
                }),
                save: jest.fn(async (eq) => {
                  equipmentsMap.set(eq.id, eq);
                  return eq;
                }),
              };
            }
            if (entity === Loan) {
              return {
                findOne: jest.fn().mockResolvedValue(null),
                create: jest.fn((data) => ({ id: 'loan-direct-1', ...data })),
                save: jest.fn(async (l) => l),
              };
            }
            return {};
          },
        };
        return cb(manager);
      });

      const operator = {
        id: 'op-2',
        fullName: 'Fernanda Operadora',
        userType: UserType.OPERATOR,
      } as User;

      const loan = await service.create(
        {
          userId: 'user-1',
          equipmentId: 'bike-1',
          helmetId: 'helmet-1',
          lockId: 'lock-1',
          expectedReturnDate: '2026-11-05T18:00:00.000Z',
          purpose: 'Participação em congresso no campus Norte',
          responsibilityTermAccepted: true,
          signatureImage: 'data:image/png;base64,abc',
        },
        operator,
      );

      expect(loan.purpose).toBe('Participação em congresso no campus Norte');
      expect(loan.equipment.id).toBe('bike-1');
      expect(loan.helmet?.id).toBe('helmet-1');
      expect(loan.lock?.id).toBe('lock-1');
      expect(loan.deliveredBy?.id).toBe('op-2');
      expect(equipmentsMap.get('bike-1').status).toBe(EquipmentStatus.LOANED);
      expect(equipmentsMap.get('helmet-1').status).toBe(EquipmentStatus.LOANED);
      expect(equipmentsMap.get('lock-1').status).toBe(EquipmentStatus.LOANED);
    });
  });

  describe('Melhoria 4 — Notificações de aprovação e rejeição de renovação', () => {
    it('inclui a bicicleta relacionada e a justificativa na notificação persistida e em tempo real ao rejeitar renovação', async () => {
      usersRepository.findOne.mockResolvedValue({
        id: 'admin-1',
        fullName: 'Admin Avaliador',
        userType: UserType.ADMIN,
      });

      loanRenewalsRepository.findOne.mockResolvedValue({
        id: 'ren-1',
        status: LoanRenewalStatus.PENDING,
        loan: {
          id: 'loan-1',
          user: {
            id: 'user-1',
            fullName: 'Lucas Estudante',
          },
          equipment: {
            id: 'bike-1',
            code: 'B-300',
            name: 'Caloi Explorer',
          },
        },
      });

      const rejected = await service.rejectRenewal(
        'ren-1',
        'admin-1',
        'Há fila de espera para esta bicicleta no período da tarde.',
      );

      expect(rejected.status).toBe(LoanRenewalStatus.REJECTED);
      expect(rejected.reviewNotes).toBe(
        'Há fila de espera para esta bicicleta no período da tarde.',
      );

      expect(notificationsService.createWarning).toHaveBeenCalledWith(
        'user-1',
        'Renovação rejeitada',
        expect.stringContaining('B-300 — Caloi Explorer'),
      );
      expect(notificationsService.createWarning).toHaveBeenCalledWith(
        'user-1',
        'Renovação rejeitada',
        expect.stringContaining(
          'Há fila de espera para esta bicicleta no período da tarde.',
        ),
      );

      expect(realtimeGateway.emitToUser).toHaveBeenCalledWith(
        'user-1',
        'user.notification.sound',
        expect.objectContaining({
          title: 'Renovação rejeitada',
          type: 'renewal_rejected',
          equipmentCode: 'B-300',
          equipmentName: 'Caloi Explorer',
          reason: 'Há fila de espera para esta bicicleta no período da tarde.',
        }),
      );
    });

    it('aprova renovação atualizando data prevista e notificando o usuário', async () => {
      usersRepository.findOne.mockResolvedValue({
        id: 'admin-1',
        fullName: 'Admin Avaliador',
        userType: UserType.ADMIN,
      });

      const mockLoan = {
        id: 'loan-1',
        status: LoanStatus.ACTIVE,
        expectedReturnDate: new Date('2026-11-05T18:00:00.000Z'),
        user: {
          id: 'user-1',
          fullName: 'Lucas Estudante',
        },
        equipment: {
          id: 'bike-1',
          code: 'B-300',
          name: 'Caloi Explorer',
        },
      };

      loansRepository.findOne.mockResolvedValue(mockLoan);

      loanRenewalsRepository.findOne.mockResolvedValue({
        id: 'ren-2',
        status: LoanRenewalStatus.PENDING,
        requestedReturnDate: new Date('2026-11-06T18:00:00.000Z'),
        loan: mockLoan,
      });

      const approved = await service.approveRenewal(
        'ren-2',
        'admin-1',
        'Renovação deferida.',
      );

      expect(approved.status).toBe(LoanRenewalStatus.APPROVED);
      expect(notificationsService.createSuccess).toHaveBeenCalledWith(
        'user-1',
        'Renovação aprovada',
        expect.stringContaining('B-300 — Caloi Explorer'),
      );
    });
  });

  describe('Devolução e compatibilidade com empréstimos antigos', () => {
    it('devolve bicicleta, capacete e trava e registra returnedBy na devolução', async () => {
      const mockLoan = {
        id: 'loan-complete',
        status: LoanStatus.ACTIVE,
        expectedReturnDate: new Date(Date.now() + 3600_000),
        user: { id: 'user-1', fullName: 'Ana' },
        equipment: {
          id: 'bike-1',
          code: 'B-10',
          name: 'Caloi 10',
          status: EquipmentStatus.LOANED,
        },
        helmet: {
          id: 'helmet-1',
          code: 'CAP-10',
          name: 'Capacete',
          status: EquipmentStatus.LOANED,
        },
        lock: {
          id: 'lock-1',
          code: 'TRV-10',
          name: 'Trava',
          status: EquipmentStatus.LOANED,
        },
      };

      loansRepository.findOne.mockResolvedValue(mockLoan);

      const operator = {
        id: 'op-1',
        fullName: 'Operador Retorno',
      } as User;

      const returned = await service.returnLoan(
        'loan-complete',
        { returnNotes: 'Tudo certo' },
        operator,
      );

      expect(returned.status).toBe(LoanStatus.RETURNED);
      expect(returned.returnedBy?.id).toBe('op-1');
      expect(mockLoan.equipment.status).toBe(EquipmentStatus.AVAILABLE);
      expect(mockLoan.helmet.status).toBe(EquipmentStatus.AVAILABLE);
      expect(mockLoan.lock.status).toBe(EquipmentStatus.AVAILABLE);
    });

    it('mantém compatibilidade ao devolver empréstimos antigos sem capacete ou trava (nullable)', async () => {
      const legacyLoan = {
        id: 'loan-legacy',
        status: LoanStatus.ACTIVE,
        expectedReturnDate: new Date(Date.now() + 3600_000),
        user: { id: 'user-1', fullName: 'Usuário Antigo' },
        equipment: {
          id: 'bike-legacy',
          code: 'BIKE-01',
          name: 'Bike Antiga',
          status: EquipmentStatus.LOANED,
        },
        helmet: null,
        lock: null,
      };

      loansRepository.findOne.mockResolvedValue(legacyLoan);

      const returned = await service.returnLoan('loan-legacy', {
        returnNotes: 'Empréstimo legado devolvido',
      });

      expect(returned.status).toBe(LoanStatus.RETURNED);
      expect(legacyLoan.equipment.status).toBe(EquipmentStatus.AVAILABLE);
    });
  });
});
