import { BadRequestException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { LoanRequestsService } from './loan-requests.service';
import {
  LoanRequest,
  LoanRequestStatus,
} from './entities/loan-request.entity';
import { User, UserStatus, UserType } from '../users/entities/user.entity';
import {
  Equipment,
  EquipmentStatus,
  EquipmentType,
} from '../equipments/entities/equipment.entity';
import { Loan } from '../loans/entities/loan.entity';
import { Setting } from '../settings/entities/setting.entity';
import { OperatingHoursService } from '../operating-hours/operating-hours.service';
import { NotificationsService } from '../notifications/notifications.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';

describe('LoanRequestsService (Grupo 3 — Empréstimos, Rejeição, Finalidade e Concorrência)', () => {
  let service: LoanRequestsService;
  let loanRequestsRepository: Record<string, jest.Mock>;
  let usersRepository: Record<string, jest.Mock>;
  let equipmentsRepository: Record<string, jest.Mock>;
  let loansRepository: Record<string, jest.Mock>;
  let notificationsService: Record<string, jest.Mock>;
  let realtimeGateway: Record<string, jest.Mock>;
  let operatingHoursService: Record<string, jest.Mock>;
  let dataSourceMock: { transaction: jest.Mock };

  beforeEach(async () => {
    loanRequestsRepository = {
      findOne: jest.fn(),
      find: jest.fn().mockResolvedValue([]),
      create: jest.fn((data) => ({ id: 'req-new', ...data })),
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

    loansRepository = {
      findOne: jest.fn().mockResolvedValue(null),
      create: jest.fn((data) => ({ id: 'loan-created', ...data })),
      save: jest.fn(async (entity) => entity),
    };

    notificationsService = {
      createSuccess: jest.fn().mockResolvedValue({ id: 'notif-1' }),
      createWarning: jest.fn().mockResolvedValue({ id: 'notif-2' }),
      createInfo: jest.fn().mockResolvedValue({ id: 'notif-3' }),
    };

    realtimeGateway = {
      emitToAdmins: jest.fn(),
      emitToUser: jest.fn(),
    };

    operatingHoursService = {
      getNextAvailablePickupWindow: jest.fn().mockResolvedValue({
        pickupDate: '2026-11-03',
        pickupStartTime: '08:00',
        pickupEndTime: '18:00',
        expiresAt: new Date('2026-11-03T18:00:00.000Z'),
      }),
      calculateValidReturnDate: jest
        .fn()
        .mockResolvedValue(new Date('2026-11-04T18:00:00.000Z')),
      findAll: jest.fn().mockResolvedValue([
        {
          dayOfWeek: 3,
          isOpen: true,
          openTime: '08:00',
          closeTime: '18:00',
        },
      ]),
    };

    dataSourceMock = {
      transaction: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        LoanRequestsService,
        {
          provide: getRepositoryToken(LoanRequest),
          useValue: loanRequestsRepository,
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
          provide: getRepositoryToken(Loan),
          useValue: loansRepository,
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
          provide: NotificationsService,
          useValue: notificationsService,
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

    service = module.get<LoanRequestsService>(LoanRequestsService);
  });

  describe('Melhoria 5 — Finalidade obrigatória na solicitação', () => {
    it('rejeita solicitação sem finalidade ou apenas com espaços em branco', async () => {
      await expect(
        service.create({
          userId: 'user-1',
          equipmentId: 'bike-1',
          purpose: '   ',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('cria solicitação com finalidade em texto livre informada pelo solicitante', async () => {
      usersRepository.findOne.mockResolvedValue({
        id: 'user-1',
        fullName: 'Maria Estudante',
        status: UserStatus.APPROVED,
        termsAccepted: true,
        suspendedUntil: null,
      });

      equipmentsRepository.findOne.mockResolvedValue({
        id: 'bike-1',
        code: 'B-101',
        name: 'Caloi Andes',
        type: EquipmentType.BIKE,
        status: EquipmentStatus.AVAILABLE,
      });

      loanRequestsRepository.findOne.mockResolvedValue(null);

      const created = await service.create({
        userId: 'user-1',
        equipmentId: 'bike-1',
        purpose: 'Deslocamento entre o AT8 e o Departamento de Computação.',
      });

      expect(created.purpose).toBe(
        'Deslocamento entre o AT8 e o Departamento de Computação.',
      );
      expect(loanRequestsRepository.save).toHaveBeenCalled();
    });
  });

  describe('Melhoria 4 — Notificações de aprovação e rejeição de solicitação', () => {
    it('persiste e emite notificação em tempo real com bicicleta e justificativa ao rejeitar solicitação', async () => {
      const mockRequest = {
        id: 'req-1',
        status: LoanRequestStatus.PENDING,
        user: {
          id: 'user-1',
          fullName: 'João Silva',
          email: 'joao@estudante.ufscar.br',
        },
        equipment: {
          id: 'bike-1',
          code: 'B-205',
          name: 'Bicicleta Aro 29',
        },
      };

      loanRequestsRepository.findOne.mockResolvedValue(mockRequest);

      const reviewed = await service.review('req-1', {
        status: LoanRequestStatus.REJECTED,
        adminNotes: 'Documentação pendente de conferência presencial.',
      });

      expect(reviewed.status).toBe(LoanRequestStatus.REJECTED);
      expect(reviewed.adminNotes).toBe(
        'Documentação pendente de conferência presencial.',
      );

      expect(notificationsService.createWarning).toHaveBeenCalledWith(
        'user-1',
        'Solicitação rejeitada',
        expect.stringContaining('B-205 — Bicicleta Aro 29'),
      );
      expect(notificationsService.createWarning).toHaveBeenCalledWith(
        'user-1',
        'Solicitação rejeitada',
        expect.stringContaining(
          'Documentação pendente de conferência presencial.',
        ),
      );

      expect(realtimeGateway.emitToUser).toHaveBeenCalledWith(
        'user-1',
        'loan-requests.updated',
        expect.objectContaining({
          type: 'loan_request_rejected',
          requestId: 'req-1',
          equipmentCode: 'B-205',
          equipmentName: 'Bicicleta Aro 29',
          reason: 'Documentação pendente de conferência presencial.',
        }),
      );

      expect(realtimeGateway.emitToUser).toHaveBeenCalledWith(
        'user-1',
        'user.notification.sound',
        expect.objectContaining({
          title: 'Solicitação rejeitada',
          type: 'loan_request_rejected',
          equipmentCode: 'B-205',
          equipmentName: 'Bicicleta Aro 29',
          reason: 'Documentação pendente de conferência presencial.',
          message: expect.stringContaining(
            'Documentação pendente de conferência presencial.',
          ),
        }),
      );
    });

    it('persiste e emite notificação em tempo real com janela de retirada ao aprovar solicitação', async () => {
      const mockRequest = {
        id: 'req-2',
        status: LoanRequestStatus.PENDING,
        user: {
          id: 'user-1',
          fullName: 'João Silva',
          email: 'joao@estudante.ufscar.br',
        },
        equipment: {
          id: 'bike-1',
          code: 'B-205',
          name: 'Bicicleta Aro 29',
        },
      };

      loanRequestsRepository.findOne.mockResolvedValue(mockRequest);

      const reviewed = await service.review('req-2', {
        status: LoanRequestStatus.APPROVED,
        adminNotes: 'Solicitação aprovada.',
      });

      expect(reviewed.status).toBe(LoanRequestStatus.APPROVED);
      expect(notificationsService.createSuccess).toHaveBeenCalledWith(
        'user-1',
        'Solicitação aprovada',
        expect.stringContaining('B-205 — Bicicleta Aro 29'),
      );
      expect(realtimeGateway.emitToUser).toHaveBeenCalledWith(
        'user-1',
        'user.notification.sound',
        expect.objectContaining({
          type: 'loan_request_approved',
          equipmentCode: 'B-205',
          equipmentName: 'Bicicleta Aro 29',
        }),
      );
    });
  });

  describe('Melhoria 7 — Capacete e trava obrigatórios e transações atômicas na retirada', () => {
    it('exige seleção obrigatória de capacete e trava ao converter solicitação em empréstimo', async () => {
      await expect(
        service.convertToLoan('req-1', {
          responsibilityTermAccepted: true,
          signatureImage: 'data:image/png;base64,abc',
          helmetId: '',
          lockId: 'lock-1',
        }),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.convertToLoan('req-1', {
          responsibilityTermAccepted: true,
          signatureImage: 'data:image/png;base64,abc',
          helmetId: 'helmet-1',
          lockId: '',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('associa bicicleta, capacete, trava e operador responsável (deliveredBy) na retirada', async () => {
      let createdLoanEntity: any = null;

      const state = {
        request: {
          id: 'req-1',
          status: LoanRequestStatus.APPROVED,
          purpose: 'Assistir aula no departamento de Física',
          notes: null,
          expectedReturnDate: new Date('2026-11-04T18:00:00.000Z'),
          user: { id: 'user-1', fullName: 'Ana Estudante' },
          equipment: {
            id: 'bike-1',
            code: 'B-10',
            name: 'Caloi 10',
            type: EquipmentType.BIKE,
            status: EquipmentStatus.AVAILABLE,
          },
        },
        equipments: new Map<string, any>([
          [
            'bike-1',
            {
              id: 'bike-1',
              code: 'B-10',
              name: 'Caloi 10',
              type: EquipmentType.BIKE,
              status: EquipmentStatus.AVAILABLE,
            },
          ],
          [
            'helmet-1',
            {
              id: 'helmet-1',
              code: 'CAP-01',
              name: 'Capacete M',
              type: EquipmentType.HELMET,
              status: EquipmentStatus.AVAILABLE,
            },
          ],
          [
            'lock-1',
            {
              id: 'lock-1',
              code: 'TRV-01',
              name: 'Trava U-Lock',
              type: EquipmentType.LOCK,
              status: EquipmentStatus.AVAILABLE,
            },
          ],
        ]),
      };

      dataSourceMock.transaction.mockImplementation(async (cb) => {
        const manager = {
          getRepository: (entity: any) => {
            if (entity === LoanRequest) {
              return {
                findOne: jest.fn(async () => state.request),
                save: jest.fn(async (r) => r),
              };
            }
            if (entity === Equipment) {
              return {
                findOne: jest.fn(async ({ where }: any) =>
                  state.equipments.get(where.id),
                ),
                save: jest.fn(async (eq) => {
                  state.equipments.set(eq.id, eq);
                  return eq;
                }),
              };
            }
            if (entity === Loan) {
              return {
                findOne: jest.fn().mockResolvedValue(null),
                create: jest.fn((data) => {
                  createdLoanEntity = { id: 'loan-99', ...data };
                  return createdLoanEntity;
                }),
                save: jest.fn(async (l) => l),
              };
            }
            return {};
          },
        };
        return cb(manager);
      });

      const operator = {
        id: 'op-1',
        fullName: 'Carlos Operador',
        userType: UserType.OPERATOR,
      } as User;

      const updatedRequest = await service.convertToLoan(
        'req-1',
        {
          responsibilityTermAccepted: true,
          signatureImage: 'data:image/png;base64,sig',
          helmetId: 'helmet-1',
          lockId: 'lock-1',
        },
        operator,
      );

      expect(updatedRequest.status).toBe(LoanRequestStatus.CONVERTED_TO_LOAN);
      expect(createdLoanEntity).not.toBeNull();
      expect(createdLoanEntity.equipment.id).toBe('bike-1');
      expect(createdLoanEntity.helmet.id).toBe('helmet-1');
      expect(createdLoanEntity.lock.id).toBe('lock-1');
      expect(createdLoanEntity.deliveredBy.id).toBe('op-1');
      expect(state.equipments.get('bike-1').status).toBe(
        EquipmentStatus.LOANED,
      );
      expect(state.equipments.get('helmet-1').status).toBe(
        EquipmentStatus.LOANED,
      );
      expect(state.equipments.get('lock-1').status).toBe(
        EquipmentStatus.LOANED,
      );
    });

    it('impede empréstimos simultâneos do mesmo capacete/trava/bicicleta via bloqueio transacional (pessimistic_write)', async () => {
      let lockPromise = Promise.resolve();

      const sharedEquipments = new Map<string, any>([
        [
          'bike-1',
          {
            id: 'bike-1',
            code: 'B-01',
            name: 'Bike 1',
            type: EquipmentType.BIKE,
            status: EquipmentStatus.AVAILABLE,
          },
        ],
        [
          'bike-2',
          {
            id: 'bike-2',
            code: 'B-02',
            name: 'Bike 2',
            type: EquipmentType.BIKE,
            status: EquipmentStatus.AVAILABLE,
          },
        ],
        [
          'helmet-shared',
          {
            id: 'helmet-shared',
            code: 'CAP-SHARED',
            name: 'Capacete Único',
            type: EquipmentType.HELMET,
            status: EquipmentStatus.AVAILABLE,
          },
        ],
        [
          'lock-1',
          {
            id: 'lock-1',
            code: 'TRV-01',
            name: 'Trava 1',
            type: EquipmentType.LOCK,
            status: EquipmentStatus.AVAILABLE,
          },
        ],
        [
          'lock-2',
          {
            id: 'lock-2',
            code: 'TRV-02',
            name: 'Trava 2',
            type: EquipmentType.LOCK,
            status: EquipmentStatus.AVAILABLE,
          },
        ],
      ]);

      const requestsMap = new Map<string, any>([
        [
          'req-a',
          {
            id: 'req-a',
            status: LoanRequestStatus.APPROVED,
            purpose: 'Aula 1',
            expectedReturnDate: new Date('2026-11-04T18:00:00.000Z'),
            user: { id: 'user-a', fullName: 'Usuário A' },
            equipment: sharedEquipments.get('bike-1'),
          },
        ],
        [
          'req-b',
          {
            id: 'req-b',
            status: LoanRequestStatus.APPROVED,
            purpose: 'Aula 2',
            expectedReturnDate: new Date('2026-11-04T18:00:00.000Z'),
            user: { id: 'user-b', fullName: 'Usuário B' },
            equipment: sharedEquipments.get('bike-2'),
          },
        ],
      ]);

      dataSourceMock.transaction.mockImplementation((cb) => {
        const next = lockPromise.then(async () => {
          const manager = {
            getRepository: (entity: any) => {
              if (entity === LoanRequest) {
                return {
                  findOne: jest.fn(async ({ where }: any) =>
                    requestsMap.get(where.id),
                  ),
                  save: jest.fn(async (r) => r),
                };
              }
              if (entity === Equipment) {
                return {
                  findOne: jest.fn(async ({ where, lock }: any) => {
                    expect(lock?.mode).toBe('pessimistic_write');
                    return sharedEquipments.get(where.id);
                  }),
                  save: jest.fn(async (eq) => {
                    sharedEquipments.set(eq.id, eq);
                    return eq;
                  }),
                };
              }
              if (entity === Loan) {
                return {
                  findOne: jest.fn().mockResolvedValue(null),
                  create: jest.fn((data) => ({ id: `loan-${Date.now()}`, ...data })),
                  save: jest.fn(async (l) => l),
                };
              }
              return {};
            },
          };
          return cb(manager);
        });

        lockPromise = next.catch(() => {});
        return next;
      });

      const results = await Promise.allSettled([
        service.convertToLoan('req-a', {
          responsibilityTermAccepted: true,
          signatureImage: 'data:image/png;base64,sigA',
          helmetId: 'helmet-shared',
          lockId: 'lock-1',
        }),
        service.convertToLoan('req-b', {
          responsibilityTermAccepted: true,
          signatureImage: 'data:image/png;base64,sigB',
          helmetId: 'helmet-shared',
          lockId: 'lock-2',
        }),
      ]);

      const fulfilled = results.filter((r) => r.status === 'fulfilled');
      const rejected = results.filter((r) => r.status === 'rejected');

      expect(fulfilled).toHaveLength(1);
      expect(rejected).toHaveLength(1);
      expect((rejected[0] as PromiseRejectedResult).reason).toBeInstanceOf(
        BadRequestException,
      );
    });
  });
});
