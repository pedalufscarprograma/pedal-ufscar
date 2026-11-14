import { BadRequestException } from '@nestjs/common';
import { LoanRequestsService } from '../loan-requests/loan-requests.service';
import { LoanRequestStatus } from '../loan-requests/entities/loan-request.entity';
import { LoansService } from './loans.service';
import { LoanStatus } from './entities/loan.entity';
import { LoanRenewalStatus } from './entities/loan-renewal.entity';
import {
  Equipment,
  EquipmentStatus,
  EquipmentType,
} from '../equipments/entities/equipment.entity';
import { UserStatus, UserType } from '../users/entities/user.entity';
import { NotificationsService } from '../notifications/notifications.service';
import { NotificationType } from '../notifications/entities/notification.entity';
import { RealtimeGateway } from '../realtime/realtime.gateway';

/**
 * Simulador transacional de PostgreSQL com suporte real a:
 * - Bloqueio pessimista de linha (`SELECT ... FOR UPDATE` / `pessimistic_write`) com fila de espera assíncrona
 * - Undo log por transação (COMMIT preserva alterações; ROLLBACK reverte exclusivamente as alterações feitas pela própria transação que falhou, sem sobrescrever commits concorrentes)
 */
class PostgresTransactionalTestHarness {
  public equipments = new Map<string, Equipment>();
  public loanRequests = new Map<string, any>();
  public loans = new Map<string, any>();
  public notifications: any[] = [];

  private rowLocks = new Map<string, Promise<void>>();
  public lockLog: string[] = [];

  private async acquireRowLock(key: string): Promise<() => void> {
    while (this.rowLocks.has(key)) {
      await this.rowLocks.get(key);
    }
    let releaseFn!: () => void;
    const lockPromise = new Promise<void>((resolve) => {
      releaseFn = () => {
        this.rowLocks.delete(key);
        resolve();
      };
    });
    this.rowLocks.set(key, lockPromise);
    return releaseFn;
  }

  public createDataSource(options?: { failOnLoanSave?: boolean }) {
    return {
      transaction: async <T>(
        runInTransaction: (manager: any) => Promise<T>,
      ): Promise<T> => {
        const releaseCallbacks: Array<() => void> = [];

        // Undo log isolado por transação: registra o valor anterior apenas das linhas tocadas por ESTA transação
        const undoEquipments = new Map<string, Equipment | undefined>();
        const undoRequests = new Map<string, any | undefined>();
        const insertedLoanIds = new Set<string>();

        const manager = {
          getRepository: (entity: any) => {
            const entityName = entity?.name || String(entity);

            if (entityName === 'Equipment') {
              return {
                findOne: async ({ where, lock }: any) => {
                  const id = where?.id;
                  if (lock?.mode === 'pessimistic_write' && id) {
                    const release = await this.acquireRowLock(`eq:${id}`);
                    releaseCallbacks.push(release);
                    this.lockLog.push(`LOCK_EQUIPMENT:${id}`);
                  }
                  const found = this.equipments.get(id);
                  return found ? { ...found } : null;
                },
                save: async (eq: Equipment) => {
                  if (!undoEquipments.has(eq.id)) {
                    const prev = this.equipments.get(eq.id);
                    undoEquipments.set(eq.id, prev ? { ...prev } : undefined);
                  }
                  // Pequeno yield assíncrono para forçar interleaving real entre transações concorrentes
                  await new Promise((r) => setTimeout(r, 5));
                  const copy = { ...eq };
                  this.equipments.set(copy.id, copy);
                  return copy;
                },
              };
            }

            if (entityName === 'LoanRequest') {
              return {
                findOne: async ({ where, lock }: any) => {
                  const id = where?.id;
                  if (lock?.mode === 'pessimistic_write' && id) {
                    const release = await this.acquireRowLock(`req:${id}`);
                    releaseCallbacks.push(release);
                    this.lockLog.push(`LOCK_REQUEST:${id}`);
                  }
                  const found = this.loanRequests.get(id);
                  return found ? { ...found } : null;
                },
                save: async (req: any) => {
                  if (!undoRequests.has(req.id)) {
                    const prev = this.loanRequests.get(req.id);
                    undoRequests.set(req.id, prev ? { ...prev } : undefined);
                  }
                  const copy = { ...req };
                  this.loanRequests.set(copy.id, copy);
                  return copy;
                },
              };
            }

            if (entityName === 'Loan') {
              return {
                findOne: async ({ where }: any) => {
                  const userId = where?.user?.id;
                  for (const loan of this.loans.values()) {
                    if (
                      loan.user?.id === userId &&
                      (loan.status === LoanStatus.ACTIVE ||
                        loan.status === LoanStatus.LATE)
                    ) {
                      return { ...loan };
                    }
                  }
                  return null;
                },
                create: (data: any) => ({
                  id: `loan-${this.loans.size + 1}`,
                  ...data,
                }),
                save: async (loan: any) => {
                  if (options?.failOnLoanSave) {
                    throw new Error(
                      'Simulated database failure while persisting loan record',
                    );
                  }
                  const copy = {
                    ...loan,
                    id: loan.id || `loan-${this.loans.size + 1}`,
                  };
                  insertedLoanIds.add(copy.id);
                  this.loans.set(copy.id, copy);
                  return copy;
                },
              };
            }

            throw new Error(`Unsupported repository in harness: ${entityName}`);
          },
        };

        try {
          return await runInTransaction(manager);
        } catch (error) {
          // ROLLBACK ATÔMICO: desfaz todas as alterações realizadas por esta transação
          for (const [id, prev] of undoEquipments.entries()) {
            if (prev === undefined) {
              this.equipments.delete(id);
            } else {
              this.equipments.set(id, prev);
            }
          }
          for (const [id, prev] of undoRequests.entries()) {
            if (prev === undefined) {
              this.loanRequests.delete(id);
            } else {
              this.loanRequests.set(id, prev);
            }
          }
          for (const loanId of insertedLoanIds) {
            this.loans.delete(loanId);
          }
          throw error;
        } finally {
          // Libera todos os locks adquiridos por esta transação
          for (const release of releaseCallbacks.reverse()) {
            release();
          }
        }
      },
    };
  }
}

describe('Grupo 3 — Validações Adicionais (Concorrência PostgreSQL, Rollback e Reconexão)', () => {
  const operator = {
    id: 'op-001',
    fullName: 'Operador Presencial',
    userType: UserType.OPERATOR,
    status: UserStatus.APPROVED,
  } as any;

  const studentA = {
    id: 'stu-A',
    fullName: 'Estudante A',
    email: 'a@estudante.ufscar.br',
    userType: UserType.STUDENT,
    status: UserStatus.APPROVED,
    termsAccepted: true,
  } as any;

  const studentB = {
    id: 'stu-B',
    fullName: 'Estudante B',
    email: 'b@estudante.ufscar.br',
    userType: UserType.STUDENT,
    status: UserStatus.APPROVED,
    termsAccepted: true,
  } as any;

  let harness: PostgresTransactionalTestHarness;
  let auditLogsMock: { register: jest.Mock };
  let notificationsMock: {
    createSuccess: jest.Mock;
    createWarning: jest.Mock;
    createInfo: jest.Mock;
  };
  let operatingHoursMock: {
    calculateValidReturnDate: jest.Mock;
    findAll: jest.Mock;
  };
  let realtimeMock: {
    emitToAdmins: jest.Mock;
    emitToUser: jest.Mock;
  };

  beforeEach(() => {
    harness = new PostgresTransactionalTestHarness();

    harness.equipments.set('bike-1', {
      id: 'bike-1',
      code: 'B-01',
      name: 'Bicicleta 01',
      type: EquipmentType.BIKE,
      status: EquipmentStatus.AVAILABLE,
      isPublished: true,
    } as Equipment);

    harness.equipments.set('bike-2', {
      id: 'bike-2',
      code: 'B-02',
      name: 'Bicicleta 02',
      type: EquipmentType.BIKE,
      status: EquipmentStatus.AVAILABLE,
      isPublished: true,
    } as Equipment);

    harness.equipments.set('helmet-1', {
      id: 'helmet-1',
      code: 'CAP-01',
      name: 'Capacete 01',
      type: EquipmentType.HELMET,
      status: EquipmentStatus.AVAILABLE,
      isPublished: false,
    } as Equipment);

    harness.equipments.set('helmet-2', {
      id: 'helmet-2',
      code: 'CAP-02',
      name: 'Capacete 02',
      type: EquipmentType.HELMET,
      status: EquipmentStatus.AVAILABLE,
      isPublished: false,
    } as Equipment);

    harness.equipments.set('lock-1', {
      id: 'lock-1',
      code: 'TRV-01',
      name: 'Trava 01',
      type: EquipmentType.LOCK,
      status: EquipmentStatus.AVAILABLE,
      isPublished: false,
    } as Equipment);

    harness.equipments.set('lock-2', {
      id: 'lock-2',
      code: 'TRV-02',
      name: 'Trava 02',
      type: EquipmentType.LOCK,
      status: EquipmentStatus.AVAILABLE,
      isPublished: false,
    } as Equipment);

    auditLogsMock = {
      register: jest.fn().mockResolvedValue({ id: 'audit-1' }),
    };
    notificationsMock = {
      createSuccess: jest.fn().mockResolvedValue({}),
      createWarning: jest.fn().mockResolvedValue({}),
      createInfo: jest.fn().mockResolvedValue({}),
    };
    operatingHoursMock = {
      calculateValidReturnDate: jest
        .fn()
        .mockResolvedValue(new Date(Date.now() + 86400_000)),
      findAll: jest.fn().mockResolvedValue([]),
    };
    realtimeMock = {
      emitToAdmins: jest.fn(),
      emitToUser: jest.fn(),
    };
  });

  function buildLoanRequestsService(dataSource: any) {
    const loanRequestsRepo = {
      find: jest.fn().mockResolvedValue([]),
    };
    const settingsRepo = {
      findOne: jest.fn().mockResolvedValue({ value: '24' }),
    };

    return new LoanRequestsService(
      loanRequestsRepo as any,
      {} as any,
      {} as any,
      {} as any,
      settingsRepo as any,
      notificationsMock as any,
      operatingHoursMock as any,
      realtimeMock as any,
      dataSource as any,
      auditLogsMock as any,
    );
  }

  // =========================================================================
  // 1. Duas retiradas simultâneas tentando utilizar a mesma bicicleta
  // =========================================================================
  it('1. impede duas retiradas simultâneas tentando utilizar a mesma bicicleta (B-01)', async () => {
    harness.loanRequests.set('req-A', {
      id: 'req-A',
      user: studentA,
      equipment: harness.equipments.get('bike-1'),
      status: LoanRequestStatus.APPROVED,
      purpose: 'Aula no departamento de física',
      notes: null,
      pickupExpiredAt: new Date(Date.now() + 3600_000),
    });

    harness.loanRequests.set('req-B', {
      id: 'req-B',
      user: studentB,
      equipment: harness.equipments.get('bike-1'),
      status: LoanRequestStatus.APPROVED,
      purpose: 'Laboratório de química',
      notes: null,
      pickupExpiredAt: new Date(Date.now() + 3600_000),
    });

    const service = buildLoanRequestsService(harness.createDataSource());

    const results = await Promise.allSettled([
      service.convertToLoan(
        'req-A',
        {
          helmetId: 'helmet-1',
          lockId: 'lock-1',
          responsibilityTermAccepted: true,
          signatureImage: 'data:image/png;base64,AAA',
        },
        operator,
      ),
      service.convertToLoan(
        'req-B',
        {
          helmetId: 'helmet-2',
          lockId: 'lock-2',
          responsibilityTermAccepted: true,
          signatureImage: 'data:image/png;base64,BBB',
        },
        operator,
      ),
    ]);

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter(
      (r): r is PromiseRejectedResult => r.status === 'rejected',
    );

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toBeInstanceOf(BadRequestException);
    expect(rejected[0].reason.message).toContain(
      'Esta bicicleta não está mais disponível.',
    );

    // Somente 1 empréstimo foi criado e os acessórios da segunda tentativa continuam AVAILABLE
    expect(harness.loans.size).toBe(1);
    expect(harness.equipments.get('bike-1')?.status).toBe(
      EquipmentStatus.LOANED,
    );
    expect(harness.equipments.get('helmet-2')?.status).toBe(
      EquipmentStatus.AVAILABLE,
    );
    expect(harness.equipments.get('lock-2')?.status).toBe(
      EquipmentStatus.AVAILABLE,
    );
  });

  // =========================================================================
  // 2. Duas retiradas simultâneas tentando utilizar o mesmo capacete
  // =========================================================================
  it('2. impede duas retiradas simultâneas tentando utilizar o mesmo capacete (CAP-01)', async () => {
    harness.loanRequests.set('req-A', {
      id: 'req-A',
      user: studentA,
      equipment: harness.equipments.get('bike-1'),
      status: LoanRequestStatus.APPROVED,
      purpose: 'Aula no AT-9',
      notes: null,
      pickupExpiredAt: new Date(Date.now() + 3600_000),
    });

    harness.loanRequests.set('req-B', {
      id: 'req-B',
      user: studentB,
      equipment: harness.equipments.get('bike-2'),
      status: LoanRequestStatus.APPROVED,
      purpose: 'Estágio no campus',
      notes: null,
      pickupExpiredAt: new Date(Date.now() + 3600_000),
    });

    const service = buildLoanRequestsService(harness.createDataSource());

    const results = await Promise.allSettled([
      service.convertToLoan(
        'req-A',
        {
          helmetId: 'helmet-1',
          lockId: 'lock-1',
          responsibilityTermAccepted: true,
          signatureImage: 'data:image/png;base64,AAA',
        },
        operator,
      ),
      service.convertToLoan(
        'req-B',
        {
          helmetId: 'helmet-1', // Mesmo capacete!
          lockId: 'lock-2',
          responsibilityTermAccepted: true,
          signatureImage: 'data:image/png;base64,BBB',
        },
        operator,
      ),
    ]);

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter(
      (r): r is PromiseRejectedResult => r.status === 'rejected',
    );

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toBeInstanceOf(BadRequestException);
    expect(rejected[0].reason.message).toContain('Capacete não disponível.');

    // A segunda bicicleta (bike-2) e a segunda trava (lock-2) permanecem AVAILABLE após rollback
    expect(harness.loans.size).toBe(1);
    expect(harness.equipments.get('bike-2')?.status).toBe(
      EquipmentStatus.AVAILABLE,
    );
    expect(harness.equipments.get('lock-2')?.status).toBe(
      EquipmentStatus.AVAILABLE,
    );
  });

  // =========================================================================
  // 3. Duas retiradas simultâneas tentando utilizar a mesma trava
  // =========================================================================
  it('3. impede duas retiradas simultâneas tentando utilizar a mesma trava (TRV-01)', async () => {
    harness.loanRequests.set('req-A', {
      id: 'req-A',
      user: studentA,
      equipment: harness.equipments.get('bike-1'),
      status: LoanRequestStatus.APPROVED,
      purpose: 'Biblioteca Comunitária',
      notes: null,
      pickupExpiredAt: new Date(Date.now() + 3600_000),
    });

    harness.loanRequests.set('req-B', {
      id: 'req-B',
      user: studentB,
      equipment: harness.equipments.get('bike-2'),
      status: LoanRequestStatus.APPROVED,
      purpose: 'Restaurante Universitário',
      notes: null,
      pickupExpiredAt: new Date(Date.now() + 3600_000),
    });

    const service = buildLoanRequestsService(harness.createDataSource());

    const results = await Promise.allSettled([
      service.convertToLoan(
        'req-A',
        {
          helmetId: 'helmet-1',
          lockId: 'lock-1',
          responsibilityTermAccepted: true,
          signatureImage: 'data:image/png;base64,AAA',
        },
        operator,
      ),
      service.convertToLoan(
        'req-B',
        {
          helmetId: 'helmet-2',
          lockId: 'lock-1', // Mesma trava!
          responsibilityTermAccepted: true,
          signatureImage: 'data:image/png;base64,BBB',
        },
        operator,
      ),
    ]);

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter(
      (r): r is PromiseRejectedResult => r.status === 'rejected',
    );

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toBeInstanceOf(BadRequestException);
    expect(rejected[0].reason.message).toContain('Trava não disponível.');

    // A segunda bicicleta (bike-2) e o segundo capacete (helmet-2) permanecem AVAILABLE após rollback
    expect(harness.loans.size).toBe(1);
    expect(harness.equipments.get('bike-2')?.status).toBe(
      EquipmentStatus.AVAILABLE,
    );
    expect(harness.equipments.get('helmet-2')?.status).toBe(
      EquipmentStatus.AVAILABLE,
    );
  });

  // =========================================================================
  // 4. Reversão completa da transação quando ocorrer falha durante a retirada
  // =========================================================================
  it('4. reverte integralmente o status da bicicleta, capacete, trava e solicitação se ocorrer falha durante a retirada', async () => {
    harness.loanRequests.set('req-fail', {
      id: 'req-fail',
      user: studentA,
      equipment: harness.equipments.get('bike-1'),
      status: LoanRequestStatus.APPROVED,
      purpose: 'Deslocamento acadêmico',
      notes: null,
      pickupExpiredAt: new Date(Date.now() + 3600_000),
    });

    const failingDataSource = harness.createDataSource({
      failOnLoanSave: true,
    });
    const service = buildLoanRequestsService(failingDataSource);

    await expect(
      service.convertToLoan(
        'req-fail',
        {
          helmetId: 'helmet-1',
          lockId: 'lock-1',
          responsibilityTermAccepted: true,
          signatureImage: 'data:image/png;base64,AAA',
        },
        operator,
      ),
    ).rejects.toThrow('Simulated database failure while persisting loan record');

    // Nenhum equipamento pode ter ficado preso como LOANED
    expect(harness.equipments.get('bike-1')?.status).toBe(
      EquipmentStatus.AVAILABLE,
    );
    expect(harness.equipments.get('helmet-1')?.status).toBe(
      EquipmentStatus.AVAILABLE,
    );
    expect(harness.equipments.get('lock-1')?.status).toBe(
      EquipmentStatus.AVAILABLE,
    );
    // Solicitação continua APPROVED para permitir nova tentativa
    expect(harness.loanRequests.get('req-fail')?.status).toBe(
      LoanRequestStatus.APPROVED,
    );
    expect(harness.loans.size).toBe(0);
    // Nenhum log de auditoria de sucesso ou notificação foi disparado
    expect(auditLogsMock.register).not.toHaveBeenCalled();
  });

  // =========================================================================
  // 5. Persistência das notificações de rejeição no banco de dados
  // =========================================================================
  it('5. persiste notificações de rejeição (solicitação e renovação) no repositório e permite consulta posterior pelo usuário', async () => {
    const persistedNotifications: any[] = [];
    const notificationsRepo = {
      create: jest.fn((data) => ({
        id: `notif-${persistedNotifications.length + 1}`,
        createdAt: new Date(),
        ...data,
      })),
      save: jest.fn(async (notif) => {
        persistedNotifications.push(notif);
        return notif;
      }),
      find: jest.fn(async ({ where }: any) => {
        const targetId = where?.user?.id;
        return persistedNotifications.filter((n) => n.user?.id === targetId);
      }),
    };
    const usersRepo = {
      findOne: jest.fn(async ({ where }: any) => {
        if (where?.id === studentA.id) return studentA;
        if (where?.id === operator.id) return operator;
        return null;
      }),
    };

    const realNotificationsService = new NotificationsService(
      notificationsRepo as any,
      usersRepo as any,
      realtimeMock as any,
    );

    const pendingRequest = {
      id: 'req-reject-persist',
      user: studentA,
      equipment: harness.equipments.get('bike-1'),
      status: LoanRequestStatus.PENDING,
      purpose: 'Ir à aula',
    };
    const loanRequestsRepo = {
      find: jest.fn().mockResolvedValue([]),
      findOne: jest.fn().mockResolvedValue(pendingRequest),
      save: jest.fn(async (r) => r),
    };

    const lrService = new LoanRequestsService(
      loanRequestsRepo as any,
      usersRepo as any,
      {} as any,
      {} as any,
      {} as any,
      realNotificationsService,
      {} as any,
      realtimeMock as any,
      undefined,
      auditLogsMock as any,
    );

    await lrService.review(
      'req-reject-persist',
      {
        status: LoanRequestStatus.REJECTED,
        adminNotes: 'Pneu em substituição na oficina.',
      },
      operator,
    );

    const pendingRenewal = {
      id: 'ren-reject-persist',
      status: LoanRenewalStatus.PENDING,
      requestedBy: studentA,
      loan: {
        id: 'loan-active-1',
        user: studentA,
        equipment: harness.equipments.get('bike-2'),
      },
    };
    const renewalsRepo = {
      findOne: jest.fn().mockResolvedValue(pendingRenewal),
      save: jest.fn(async (r) => r),
    };

    const loansService = new LoansService(
      {} as any,
      renewalsRepo as any,
      usersRepo as any,
      {} as any,
      {} as any,
      auditLogsMock as any,
      realNotificationsService,
      {} as any,
      realtimeMock as any,
    );

    await loansService.rejectRenewal(
      'ren-reject-persist',
      operator.id,
      'Fila de espera para B-02.',
    );

    const userHistory = await realNotificationsService.findByUser(studentA.id);
    expect(userHistory).toHaveLength(2);
    expect(userHistory[0]).toEqual(
      expect.objectContaining({
        title: 'Solicitação rejeitada',
        type: NotificationType.WARNING,
        isRead: false,
      }),
    );
    expect(userHistory[0].message).toContain('B-01');
    expect(userHistory[0].message).toContain(
      'Pneu em substituição na oficina.',
    );

    expect(userHistory[1]).toEqual(
      expect.objectContaining({
        title: 'Renovação rejeitada',
        type: NotificationType.WARNING,
        isRead: false,
      }),
    );
    expect(userHistory[1].message).toContain('B-02');
    expect(userHistory[1].message).toContain('Fila de espera para B-02.');
  });

  // =========================================================================
  // 6. Recebimento das notificações após reconexão do usuário
  // =========================================================================
  it('6. preserva notificações geradas enquanto desconectado e restabelece sala Socket.IO após reconexão do usuário', async () => {
    const gateway = new RealtimeGateway();
    const roomEvents = new Map<string, Array<{ event: string; payload: any }>>();
    const activeRooms = new Map<string, Set<string>>();

    gateway.server = {
      to: jest.fn((room: string) => ({
        emit: jest.fn((event: string, payload: any) => {
          const socketsInRoom = activeRooms.get(room);
          if (socketsInRoom && socketsInRoom.size > 0) {
            const list = roomEvents.get(room) || [];
            list.push({ event, payload });
            roomEvents.set(room, list);
          }
        }),
      })),
      emit: jest.fn(),
    } as any;

    const createMockSocket = (socketId: string) => ({
      id: socketId,
      join: jest.fn((room: string) => {
        const set = activeRooms.get(room) || new Set<string>();
        set.add(socketId);
        activeRooms.set(room, set);
      }),
      emit: jest.fn(),
    });

    // 1. Conexão inicial do estudante
    const socket1 = createMockSocket('socket-1');
    gateway.registerUser(socket1 as any, {
      userId: studentA.id,
      userType: 'student',
    });
    expect(activeRooms.get(`user:${studentA.id}`)?.has('socket-1')).toBe(true);

    // 2. Estudante perde a conexão
    gateway.handleDisconnect(socket1 as any);
    activeRooms.get(`user:${studentA.id}`)?.delete('socket-1');

    // 3. Enquanto está desconectado, ocorre rejeição — persistida no banco
    const persistedNotifications: any[] = [];
    const notificationsRepo = {
      create: jest.fn((d) => ({ id: 'notif-offline-1', ...d })),
      save: jest.fn(async (n) => {
        persistedNotifications.push(n);
        return n;
      }),
      find: jest.fn(async () => persistedNotifications),
    };
    const usersRepo = {
      findOne: jest.fn().mockResolvedValue(studentA),
    };
    const notificationsService = new NotificationsService(
      notificationsRepo as any,
      usersRepo as any,
      gateway,
    );

    await notificationsService.createWarning(
      studentA.id,
      'Solicitação rejeitada',
      'Sua solicitação para a bicicleta B-01 — Bicicleta 01 foi rejeitada. Motivo: Manutenção.',
    );

    // Notificação está salva no banco mesmo com o socket desconectado
    expect(persistedNotifications).toHaveLength(1);

    // 4. Estudante reconecta com novo socket ('socket-2'), re-executa register-user e carrega notificações persistidas
    const socket2 = createMockSocket('socket-2');
    gateway.registerUser(socket2 as any, {
      userId: studentA.id,
      userType: 'student',
    });

    const loadedOnReconnect = await notificationsService.findByUser(
      studentA.id,
    );
    expect(loadedOnReconnect).toHaveLength(1);
    expect(loadedOnReconnect[0].title).toBe('Solicitação rejeitada');

    // 5. Novo evento em tempo real após reconexão chega imediatamente na sala `user:stu-A`
    gateway.emitToUser(studentA.id, 'loan-requests.updated', {
      type: 'loan_request_rejected',
      equipmentCode: 'B-01',
    });

    const delivered = roomEvents.get(`user:${studentA.id}`) || [];
    expect(delivered).toHaveLength(1);
    expect(delivered[0]).toEqual({
      event: 'loan-requests.updated',
      payload: {
        type: 'loan_request_rejected',
        equipmentCode: 'B-01',
      },
    });
  });
});
