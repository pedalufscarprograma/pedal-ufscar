import { ForbiddenException } from '@nestjs/common';
import { ROLES_KEY } from '../common/decorators/roles.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import { AuditLogsController } from './audit-logs.controller';
import { AuditLogsService } from './audit-logs.service';
import { AuditAction } from './entities/audit-log.entity';
import { EquipmentsController } from '../equipments/equipments.controller';
import { EquipmentsService } from '../equipments/equipments.service';
import {
  EquipmentStatus,
  EquipmentType,
} from '../equipments/entities/equipment.entity';
import { UsersService } from '../users/users.service';
import { UserStatus, UserType } from '../users/entities/user.entity';
import { LoanRequestsController } from '../loan-requests/loan-requests.controller';
import { LoanRequestsService } from '../loan-requests/loan-requests.service';
import { LoanRequestStatus } from '../loan-requests/entities/loan-request.entity';
import { LoansController } from '../loans/loans.controller';
import { LoansService } from '../loans/loans.service';
import { LoanStatus } from '../loans/entities/loan.entity';
import { LoanRenewalStatus } from '../loans/entities/loan-renewal.entity';
import { MaintenanceController } from '../maintenance/maintenance.controller';
import { MaintenanceService } from '../maintenance/maintenance.service';
import { MaintenanceStatus } from '../maintenance/entities/maintenance-record.entity';
import { LostReportsController } from '../lost-reports/lost-reports.controller';
import { LostReportsService } from '../lost-reports/lost-reports.service';
import { LostReportType } from '../lost-reports/entities/lost-report.entity';

describe('Grupo 4 — Histórico de Auditoria (12 Cenários Obrigatórios)', () => {
  const adminActor = {
    id: 'admin-uuid-001',
    fullName: 'Carlos Administrador',
    email: 'admin@ufscar.br',
    userType: UserType.ADMIN,
    status: UserStatus.APPROVED,
  } as any;

  const operatorActor = {
    id: 'operator-uuid-002',
    fullName: 'Fernanda Operadora',
    email: 'operadora@ufscar.br',
    userType: UserType.OPERATOR,
    status: UserStatus.APPROVED,
  } as any;

  const mechanicActor = {
    id: 'mechanic-uuid-003',
    fullName: 'Roberto Mecânico',
    email: 'mecanico@ufscar.br',
    userType: UserType.MECHANIC,
    status: UserStatus.APPROVED,
  } as any;

  const studentActor = {
    id: 'student-uuid-004',
    fullName: 'Ana Carolina Estudante',
    email: 'ana.estudante@estudante.ufscar.br',
    userType: UserType.STUDENT,
    status: UserStatus.APPROVED,
    termsAccepted: true,
  } as any;

  let auditLogsServiceMock: {
    register: jest.Mock;
    findAll: jest.Mock;
  };

  beforeEach(() => {
    auditLogsServiceMock = {
      register: jest.fn().mockImplementation(async (payload) => ({
        id: 'audit-log-id',
        userId: payload.userId ?? null,
        userName: payload.userName ?? null,
        action: payload.action,
        entity: payload.entity,
        entityId: payload.entityId ?? null,
        description: payload.description,
        result: payload.result ?? 'SUCCESS',
        createdAt: new Date(),
      })),
      findAll: jest.fn().mockResolvedValue([]),
    };
  });

  // =========================================================================
  // 1. Cadastro de equipamentos por administradores
  // =========================================================================
  describe('1. Cadastro de equipamentos por administradores', () => {
    it('registra CREATE_EQUIPMENT com userId e userName reais do administrador autenticado', async () => {
      const equipmentsRepo = {
        findOne: jest.fn().mockResolvedValue(null),
        create: jest.fn((data) => ({ id: 'bike-001', ...data })),
        save: jest.fn(async (data) => ({ id: 'bike-001', ...data })),
      };
      const cloudinaryMock = { deleteFile: jest.fn(), uploadFile: jest.fn() };

      const service = new EquipmentsService(
        equipmentsRepo as any,
        auditLogsServiceMock as any,
        cloudinaryMock as any,
      );
      const controller = new EquipmentsController(
        service,
        cloudinaryMock as any,
      );

      await controller.create(
        {
          type: EquipmentType.BIKE,
          code: 'B-25',
          name: 'Bicicleta Caloi Aro 29',
        },
        { user: adminActor },
      );

      expect(auditLogsServiceMock.register).toHaveBeenCalledTimes(1);
      expect(auditLogsServiceMock.register).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: adminActor.id,
          userName: adminActor.fullName,
          action: AuditAction.CREATE_EQUIPMENT,
          entity: 'equipments',
          entityId: 'bike-001',
        }),
      );
    });
  });

  // =========================================================================
  // 2. Alteração de equipamentos por operadores
  // =========================================================================
  describe('2. Alteração de equipamentos por operadores', () => {
    it('registra UPDATE_EQUIPMENT, CHANGE_EQUIPMENT_STATUS, PUBLISH_EQUIPMENT e UNPUBLISH_EQUIPMENT com o operador autenticado', async () => {
      const mockBike = {
        id: 'bike-002',
        type: EquipmentType.BIKE,
        code: 'B-10',
        name: 'Bicicleta Urbana',
        status: EquipmentStatus.AVAILABLE,
        isPublished: false,
      };
      const equipmentsRepo = {
        findOne: jest.fn().mockResolvedValue(mockBike),
        save: jest.fn(async (data) => data),
      };
      const cloudinaryMock = { deleteFile: jest.fn(), uploadFile: jest.fn() };

      const service = new EquipmentsService(
        equipmentsRepo as any,
        auditLogsServiceMock as any,
        cloudinaryMock as any,
      );
      const controller = new EquipmentsController(
        service,
        cloudinaryMock as any,
      );

      await controller.update(
        'bike-002',
        { name: 'Bicicleta Urbana Revisada' },
        { user: operatorActor },
      );
      await controller.publish('bike-002', { user: operatorActor });
      await controller.unpublish('bike-002', { user: operatorActor });
      await controller.updateStatus(
        'bike-002',
        { status: EquipmentStatus.MAINTENANCE },
        { user: operatorActor },
      );

      expect(auditLogsServiceMock.register).toHaveBeenCalledTimes(4);
      expect(auditLogsServiceMock.register).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({
          userId: operatorActor.id,
          userName: operatorActor.fullName,
          action: AuditAction.UPDATE_EQUIPMENT,
          entity: 'equipments',
          entityId: 'bike-002',
        }),
      );
      expect(auditLogsServiceMock.register).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({
          userId: operatorActor.id,
          userName: operatorActor.fullName,
          action: AuditAction.PUBLISH_EQUIPMENT,
          entity: 'equipments',
          entityId: 'bike-002',
        }),
      );
      expect(auditLogsServiceMock.register).toHaveBeenNthCalledWith(
        3,
        expect.objectContaining({
          userId: operatorActor.id,
          userName: operatorActor.fullName,
          action: AuditAction.UNPUBLISH_EQUIPMENT,
          entity: 'equipments',
          entityId: 'bike-002',
        }),
      );
      expect(auditLogsServiceMock.register).toHaveBeenNthCalledWith(
        4,
        expect.objectContaining({
          userId: operatorActor.id,
          userName: operatorActor.fullName,
          action: AuditAction.CHANGE_EQUIPMENT_STATUS,
          entity: 'equipments',
          entityId: 'bike-002',
        }),
      );
    });
  });

  // =========================================================================
  // 3. Aprovação e rejeição/bloqueio/suspensão/cancelamento de usuários
  // =========================================================================
  describe('3. Aprovação, suspensão, bloqueio e cancelamento de usuários', () => {
    it('registra APPROVE_USER, SUSPEND_USER, BLOCK_USER e CANCEL_USER com o administrador autenticado', async () => {
      const targetUser = {
        id: 'user-target-01',
        fullName: 'Lucas Estudante',
        email: 'lucas@estudante.ufscar.br',
        status: UserStatus.PENDING,
        documents: [],
      };
      const usersRepo = {
        findOne: jest.fn().mockResolvedValue(targetUser),
        save: jest.fn(async (u) => u),
      };
      const docsRepo = {};
      const notificationsMock = {
        createSuccess: jest.fn(),
        createWarning: jest.fn(),
      };
      const realtimeMock = {
        emitToAdmins: jest.fn(),
        emitToUser: jest.fn(),
      };
      const cloudinaryMock = { deleteFile: jest.fn(), uploadFile: jest.fn() };

      const usersService = new UsersService(
        usersRepo as any,
        docsRepo as any,
        auditLogsServiceMock as any,
        notificationsMock as any,
        realtimeMock as any,
        cloudinaryMock as any,
      );

      await usersService.approve(targetUser.id, adminActor);
      await usersService.suspend(targetUser.id, adminActor);
      await usersService.block(targetUser.id, adminActor);
      await usersService.cancel(targetUser.id, adminActor);

      expect(auditLogsServiceMock.register).toHaveBeenCalledTimes(4);
      expect(auditLogsServiceMock.register).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({
          userId: adminActor.id,
          userName: adminActor.fullName,
          action: AuditAction.APPROVE_USER,
          entity: 'users',
          entityId: targetUser.id,
        }),
      );
      expect(auditLogsServiceMock.register).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({
          userId: adminActor.id,
          userName: adminActor.fullName,
          action: AuditAction.SUSPEND_USER,
          entity: 'users',
          entityId: targetUser.id,
        }),
      );
      expect(auditLogsServiceMock.register).toHaveBeenNthCalledWith(
        3,
        expect.objectContaining({
          userId: adminActor.id,
          userName: adminActor.fullName,
          action: AuditAction.BLOCK_USER,
          entity: 'users',
          entityId: targetUser.id,
        }),
      );
      expect(auditLogsServiceMock.register).toHaveBeenNthCalledWith(
        4,
        expect.objectContaining({
          userId: adminActor.id,
          userName: adminActor.fullName,
          action: AuditAction.CANCEL_USER,
          entity: 'users',
          entityId: targetUser.id,
        }),
      );
    });
  });

  // =========================================================================
  // 4. Aprovação e rejeição de solicitações de empréstimos
  // =========================================================================
  describe('4. Aprovação e rejeição de solicitações de empréstimos', () => {
    it('registra CREATE_LOAN_REQUEST pelo estudante e APPROVE_LOAN_REQUEST / REJECT_LOAN_REQUEST pelo operador', async () => {
      const bike = {
        id: 'bike-004',
        type: EquipmentType.BIKE,
        code: 'B-04',
        name: 'Bicicleta Sense',
        status: EquipmentStatus.AVAILABLE,
      };
      let currentRequest: any = null;

      const loanRequestsRepo = {
        find: jest.fn().mockResolvedValue([]),
        findOne: jest.fn().mockImplementation(async ({ where }: any) => {
          if (where?.id) return currentRequest;
          return null;
        }),
        create: jest.fn((data) => ({ id: 'req-001', ...data })),
        save: jest.fn(async (data) => {
          currentRequest = { id: 'req-001', ...data };
          return currentRequest;
        }),
      };
      const usersRepo = {
        findOne: jest.fn().mockResolvedValue(studentActor),
      };
      const equipmentsRepo = {
        findOne: jest.fn().mockResolvedValue(bike),
      };
      const loansRepo = {
        findOne: jest.fn().mockResolvedValue(null),
      };
      const settingsRepo = {
        findOne: jest.fn().mockResolvedValue({ value: '24' }),
      };
      const notificationsMock = {
        createInfo: jest.fn(),
        createSuccess: jest.fn(),
        createWarning: jest.fn(),
      };
      const operatingHoursMock = {
        getNextAvailablePickupWindow: jest.fn().mockResolvedValue({
          pickupDate: '2099-05-10',
          pickupStartTime: '08:00',
          pickupEndTime: '18:00',
          dayOfWeek: 1,
        }),
        findAll: jest.fn().mockResolvedValue([]),
      };
      const realtimeMock = {
        emitToAdmins: jest.fn(),
        emitToUser: jest.fn(),
      };

      const service = new LoanRequestsService(
        loanRequestsRepo as any,
        usersRepo as any,
        equipmentsRepo as any,
        loansRepo as any,
        settingsRepo as any,
        notificationsMock as any,
        operatingHoursMock as any,
        realtimeMock as any,
        undefined,
        auditLogsServiceMock as any,
      );

      await service.create(
        {
          userId: studentActor.id,
          equipmentId: bike.id,
          purpose: 'Ir para aula no departamento de computação',
        },
        studentActor,
      );

      await service.review(
        'req-001',
        { status: LoanRequestStatus.APPROVED },
        operatorActor,
      );

      // Simula nova solicitação pendente para testar rejeição
      currentRequest.status = LoanRequestStatus.PENDING;
      await service.review(
        'req-001',
        {
          status: LoanRequestStatus.REJECTED,
          adminNotes: 'Bicicleta reservada para manutenção preventiva.',
        },
        adminActor,
      );

      expect(auditLogsServiceMock.register).toHaveBeenCalledTimes(3);
      expect(auditLogsServiceMock.register).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({
          userId: studentActor.id,
          userName: studentActor.fullName,
          action: AuditAction.CREATE_LOAN_REQUEST,
          entity: 'loan_requests',
          entityId: 'req-001',
        }),
      );
      expect(auditLogsServiceMock.register).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({
          userId: operatorActor.id,
          userName: operatorActor.fullName,
          action: AuditAction.APPROVE_LOAN_REQUEST,
          entity: 'loan_requests',
          entityId: 'req-001',
        }),
      );
      expect(auditLogsServiceMock.register).toHaveBeenNthCalledWith(
        3,
        expect.objectContaining({
          userId: adminActor.id,
          userName: adminActor.fullName,
          action: AuditAction.REJECT_LOAN_REQUEST,
          entity: 'loan_requests',
          entityId: 'req-001',
        }),
      );
    });
  });

  // =========================================================================
  // 5. Retirada e devolução de bicicletas
  // =========================================================================
  describe('5. Retirada e devolução de bicicletas', () => {
    it('registra CONVERT_LOAN_REQUEST na retirada e RETURN_LOAN na devolução com o operador responsável', async () => {
      const bike = {
        id: 'bike-005',
        type: EquipmentType.BIKE,
        code: 'B-05',
        name: 'Bicicleta Aro 29',
        status: EquipmentStatus.AVAILABLE,
      };
      const helmet = {
        id: 'helmet-005',
        type: EquipmentType.HELMET,
        code: 'CAP-05',
        name: 'Capacete M',
        status: EquipmentStatus.AVAILABLE,
      };
      const lock = {
        id: 'lock-005',
        type: EquipmentType.LOCK,
        code: 'TRV-05',
        name: 'Trava U-Lock',
        status: EquipmentStatus.AVAILABLE,
      };

      const approvedRequest = {
        id: 'req-005',
        user: studentActor,
        equipment: bike,
        status: LoanRequestStatus.APPROVED,
        purpose: 'Deslocamento entre áreas Norte e Sul do campus',
        notes: null,
        pickupExpiredAt: new Date(Date.now() + 3600_000),
      };

      const loanRequestsRepo = {
        find: jest.fn().mockResolvedValue([]),
        findOne: jest.fn().mockResolvedValue(approvedRequest),
        save: jest.fn(async (r) => r),
      };
      const equipmentsRepo = {
        findOne: jest.fn().mockImplementation(async ({ where }: any) => {
          if (where.id === bike.id) return bike;
          if (where.id === helmet.id) return helmet;
          if (where.id === lock.id) return lock;
          return null;
        }),
        save: jest.fn(async (eq) => eq),
      };
      let createdLoanEntity: any = null;
      const loansRepo = {
        find: jest.fn().mockResolvedValue([]),
        findOne: jest.fn().mockImplementation(async ({ where }: any) => {
          if (where?.id === 'loan-005') return createdLoanEntity;
          return null;
        }),
        create: jest.fn((data) => ({ id: 'loan-005', ...data })),
        save: jest.fn(async (data) => {
          createdLoanEntity = { id: 'loan-005', ...data };
          return createdLoanEntity;
        }),
      };
      const settingsRepo = {
        findOne: jest.fn().mockResolvedValue({ value: '24' }),
      };
      const notificationsMock = {
        createInfo: jest.fn(),
        createSuccess: jest.fn(),
        createWarning: jest.fn(),
      };
      const operatingHoursMock = {
        calculateValidReturnDate: jest
          .fn()
          .mockResolvedValue(new Date(Date.now() + 86400_000)),
        findAll: jest.fn().mockResolvedValue([]),
      };
      const realtimeMock = {
        emitToAdmins: jest.fn(),
        emitToUser: jest.fn(),
      };

      const loanRequestsService = new LoanRequestsService(
        loanRequestsRepo as any,
        {} as any,
        equipmentsRepo as any,
        loansRepo as any,
        settingsRepo as any,
        notificationsMock as any,
        operatingHoursMock as any,
        realtimeMock as any,
        undefined,
        auditLogsServiceMock as any,
      );

      await loanRequestsService.convertToLoan(
        'req-005',
        {
          helmetId: helmet.id,
          lockId: lock.id,
          responsibilityTermAccepted: true,
          signatureImage: 'data:image/png;base64,iVBORw0KGgo=',
        },
        operatorActor,
      );

      const loansService = new LoansService(
        loansRepo as any,
        {} as any,
        {} as any,
        equipmentsRepo as any,
        settingsRepo as any,
        auditLogsServiceMock as any,
        notificationsMock as any,
        operatingHoursMock as any,
        realtimeMock as any,
      );

      await loansService.returnLoan(
        'loan-005',
        { returnNotes: 'Devolvida sem avarias' },
        operatorActor,
      );

      expect(auditLogsServiceMock.register).toHaveBeenCalledTimes(2);
      expect(auditLogsServiceMock.register).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({
          userId: operatorActor.id,
          userName: operatorActor.fullName,
          action: AuditAction.CONVERT_LOAN_REQUEST,
          entity: 'loans',
          entityId: 'loan-005',
        }),
      );
      expect(auditLogsServiceMock.register).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({
          userId: operatorActor.id,
          userName: operatorActor.fullName,
          action: AuditAction.RETURN_LOAN,
          entity: 'loans',
          entityId: 'loan-005',
        }),
      );
    });
  });

  // =========================================================================
  // 6. Solicitação e análise de renovações
  // =========================================================================
  describe('6. Solicitação e análise de renovações', () => {
    it('registra REQUEST_LOAN_RENEWAL com o estudante e APPROVE_LOAN_RENEWAL / REJECT_LOAN_RENEWAL com o operador', async () => {
      const activeLoan = {
        id: 'loan-006',
        user: studentActor,
        equipment: { id: 'bike-006', code: 'B-06', name: 'Bicicleta 06' },
        status: LoanStatus.ACTIVE,
        expectedReturnDate: new Date(Date.now() + 12 * 3600_000),
      };
      let currentRenewal: any = null;

      const loansRepo = {
        find: jest.fn().mockResolvedValue([]),
        findOne: jest.fn().mockResolvedValue(activeLoan),
        save: jest.fn(async (l) => l),
      };
      const renewalsRepo = {
        findOne: jest.fn().mockImplementation(async ({ where }: any) => {
          if (where?.id === 'ren-001') return currentRenewal;
          return null;
        }),
        create: jest.fn((data) => ({ id: 'ren-001', ...data })),
        save: jest.fn(async (data) => {
          currentRenewal = { id: 'ren-001', ...data };
          return currentRenewal;
        }),
      };
      const usersRepo = {
        findOne: jest.fn().mockResolvedValue(operatorActor),
      };
      const settingsRepo = {
        findOne: jest.fn().mockResolvedValue({ value: '24' }),
      };
      const notificationsMock = {
        createSuccess: jest.fn(),
        createWarning: jest.fn(),
      };
      const operatingHoursMock = {
        calculateValidReturnDate: jest
          .fn()
          .mockResolvedValue(new Date(Date.now() + 48 * 3600_000)),
      };
      const realtimeMock = {
        emitToAdmins: jest.fn(),
        emitToUser: jest.fn(),
      };

      const loansService = new LoansService(
        loansRepo as any,
        renewalsRepo as any,
        usersRepo as any,
        {} as any,
        settingsRepo as any,
        auditLogsServiceMock as any,
        notificationsMock as any,
        operatingHoursMock as any,
        realtimeMock as any,
      );

      await loansService.requestRenewal(
        activeLoan.id,
        studentActor.id,
        'Preciso utilizar para atividade acadêmica à tarde',
      );

      await loansService.approveRenewal(
        'ren-001',
        operatorActor.id,
        undefined,
        'Renovação deferida',
      );

      currentRenewal.status = LoanRenewalStatus.PENDING;
      await loansService.rejectRenewal(
        'ren-001',
        operatorActor.id,
        'Alta demanda de bicicletas no turno',
      );

      expect(auditLogsServiceMock.register).toHaveBeenCalledTimes(3);
      expect(auditLogsServiceMock.register).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({
          userId: studentActor.id,
          userName: studentActor.fullName,
          action: AuditAction.REQUEST_LOAN_RENEWAL,
          entity: 'loan_renewals',
          entityId: 'ren-001',
        }),
      );
      expect(auditLogsServiceMock.register).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({
          userId: operatorActor.id,
          userName: operatorActor.fullName,
          action: AuditAction.APPROVE_LOAN_RENEWAL,
          entity: 'loan_renewals',
          entityId: 'ren-001',
        }),
      );
      expect(auditLogsServiceMock.register).toHaveBeenNthCalledWith(
        3,
        expect.objectContaining({
          userId: operatorActor.id,
          userName: operatorActor.fullName,
          action: AuditAction.REJECT_LOAN_RENEWAL,
          entity: 'loan_renewals',
          entityId: 'ren-001',
        }),
      );
    });
  });

  // =========================================================================
  // 7. Cadastro e conclusão de manutenções
  // =========================================================================
  describe('7. Cadastro e conclusão de manutenções', () => {
    it('registra CREATE_MAINTENANCE e FINISH_MAINTENANCE com o responsável autenticado', async () => {
      const bike = {
        id: 'bike-007',
        code: 'B-07',
        name: 'Bicicleta Mountain Bike',
        status: EquipmentStatus.AVAILABLE,
      };
      let savedMaintenance: any = null;

      const maintenanceRepo = {
        create: jest.fn((data) => ({ id: 'maint-001', ...data })),
        save: jest.fn(async (data) => {
          savedMaintenance = { id: 'maint-001', ...data };
          return savedMaintenance;
        }),
        findOne: jest.fn().mockImplementation(async () => savedMaintenance),
      };
      const equipmentsRepo = {
        findOne: jest.fn().mockResolvedValue(bike),
        save: jest.fn(async (eq) => eq),
      };
      const usersRepo = {
        findOne: jest.fn().mockResolvedValue(mechanicActor),
      };

      const service = new MaintenanceService(
        maintenanceRepo as any,
        equipmentsRepo as any,
        usersRepo as any,
        auditLogsServiceMock as any,
      );
      const controller = new MaintenanceController(service);

      await controller.create(
        {
          equipmentId: bike.id,
          problemDescription: 'Freio traseiro desregulado',
        },
        { user: operatorActor },
      );

      await controller.finish(
        'maint-001',
        {
          solutionDescription: 'Cabo de freio substituído e regulado',
        },
        { user: mechanicActor },
      );

      expect(auditLogsServiceMock.register).toHaveBeenCalledTimes(2);
      expect(auditLogsServiceMock.register).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({
          userId: operatorActor.id,
          userName: operatorActor.fullName,
          action: AuditAction.CREATE_MAINTENANCE,
          entity: 'maintenance',
          entityId: 'maint-001',
        }),
      );
      expect(auditLogsServiceMock.register).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({
          userId: mechanicActor.id,
          userName: mechanicActor.fullName,
          action: AuditAction.FINISH_MAINTENANCE,
          entity: 'maintenance',
          entityId: 'maint-001',
        }),
      );
    });
  });

  // =========================================================================
  // 8. Assinatura de termos (SIGN_LOAN_TERM, nunca RETURN_LOAN)
  // =========================================================================
  describe('8. Assinatura de termos', () => {
    it('utiliza a ação SIGN_LOAN_TERM (e nunca RETURN_LOAN) registrando o usuário responsável', async () => {
      const loan = {
        id: 'loan-008',
        user: studentActor,
        equipment: { id: 'bike-008', code: 'B-08', name: 'Bicicleta 08' },
        status: LoanStatus.ACTIVE,
      };
      const loansRepo = {
        findOne: jest.fn().mockResolvedValue(loan),
        save: jest.fn(async (l) => l),
      };

      const loansService = new LoansService(
        loansRepo as any,
        {} as any,
        {} as any,
        {} as any,
        {} as any,
        auditLogsServiceMock as any,
        {} as any,
        {} as any,
        {} as any,
      );

      await loansService.signTerm(
        'loan-008',
        {
          responsibilityTermAccepted: true,
          responsibilityTermText: 'Declaro responsabilidade pelo equipamento.',
          signatureImage: 'data:image/png;base64,iVBORw0KGgo=',
        },
        studentActor,
      );

      expect(auditLogsServiceMock.register).toHaveBeenCalledTimes(1);
      const registeredCall = auditLogsServiceMock.register.mock.calls[0][0];
      expect(registeredCall.action).toBe(AuditAction.SIGN_LOAN_TERM);
      expect(registeredCall.action).not.toBe(AuditAction.RETURN_LOAN);
      expect(registeredCall.userId).toBe(studentActor.id);
      expect(registeredCall.userName).toBe(studentActor.fullName);
      expect(registeredCall.entity).toBe('loans');
      expect(registeredCall.entityId).toBe('loan-008');
    });
  });

  // =========================================================================
  // 9. Expiração automática de solicitações ("Sistema")
  // =========================================================================
  describe('9. Expiração automática de solicitações e empréstimos', () => {
    it('registra EXPIRE_LOAN_REQUEST com userName="Sistema" e userId=null exclusivamente em rotina automática', async () => {
      const overdueApprovedRequest = {
        id: 'req-expired-009',
        user: studentActor,
        equipment: { id: 'bike-009', code: 'B-09', name: 'Bicicleta 09' },
        status: LoanRequestStatus.APPROVED,
        pickupExpiredAt: new Date(Date.now() - 60_000),
        adminNotes: null,
      };
      const loanRequestsRepo = {
        find: jest.fn().mockResolvedValue([overdueApprovedRequest]),
        save: jest.fn(async (r) => r),
      };
      const notificationsMock = {
        createWarning: jest.fn(),
      };
      const realtimeMock = {
        emitToUser: jest.fn(),
      };

      const service = new LoanRequestsService(
        loanRequestsRepo as any,
        {} as any,
        {} as any,
        {} as any,
        {} as any,
        notificationsMock as any,
        {} as any,
        realtimeMock as any,
        undefined,
        auditLogsServiceMock as any,
      );

      await service.expireApprovedRequests();

      expect(auditLogsServiceMock.register).toHaveBeenCalledTimes(1);
      expect(auditLogsServiceMock.register).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: null,
          userName: 'Sistema',
          action: AuditAction.EXPIRE_LOAN_REQUEST,
          entity: 'loan_requests',
          entityId: 'req-expired-009',
        }),
      );
    });
  });

  // =========================================================================
  // 10. Isolamento de identidade entre usuários
  // =========================================================================
  describe('10. Isolamento de identidade entre usuários (contexto JWT vs. payload)', () => {
    it('impede que um estudante envie solicitação ou ocorrência em nome de outro usuário e utiliza sempre req.user', async () => {
      const loanRequestsServiceMock = {
        create: jest.fn().mockResolvedValue({ id: 'req-010' }),
      };
      const lrController = new LoanRequestsController(
        loanRequestsServiceMock as any,
      );

      expect(() =>
        lrController.create(
          {
            userId: 'other-student-uuid-999',
            equipmentId: 'bike-010',
            purpose: 'Tentativa de falsificar identidade',
          },
          { user: studentActor },
        ),
      ).toThrow(ForbiddenException);

      // Na manutenção, mesmo que dto.reportedById ou dto.mechanicId traga outro ID, prevalece o actor autenticado (req.user)
      const bike = {
        id: 'bike-010',
        code: 'B-10',
        name: 'Bicicleta 10',
        status: EquipmentStatus.AVAILABLE,
      };
      const maintenanceRepo = {
        create: jest.fn((d) => ({ id: 'maint-010', ...d })),
        save: jest.fn(async (d) => ({ id: 'maint-010', ...d })),
      };
      const equipmentsRepo = {
        findOne: jest.fn().mockResolvedValue(bike),
        save: jest.fn(async (e) => e),
      };
      const usersRepo = {
        findOne: jest.fn().mockResolvedValue({
          id: 'spoofed-id',
          fullName: 'Usuário Forjado',
        }),
      };

      const maintService = new MaintenanceService(
        maintenanceRepo as any,
        equipmentsRepo as any,
        usersRepo as any,
        auditLogsServiceMock as any,
      );
      const maintController = new MaintenanceController(maintService);

      await maintController.create(
        {
          equipmentId: bike.id,
          reportedById: 'spoofed-id',
          problemDescription: 'Pneu furado',
        },
        { user: operatorActor },
      );

      expect(auditLogsServiceMock.register).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: operatorActor.id,
          userName: operatorActor.fullName,
          action: AuditAction.CREATE_MAINTENANCE,
        }),
      );
    });
  });

  // =========================================================================
  // 11. Proteção contra alteração indevida do histórico
  // =========================================================================
  describe('11. Proteção contra visualização, alteração ou exclusão indevida do histórico', () => {
    it('restringe AuditLogsController apenas a ADMIN e OPERATOR e não expõe métodos de criação, edição ou exclusão', () => {
      const rolesMetadata = Reflect.getMetadata(
        ROLES_KEY,
        AuditLogsController.prototype.findAll,
      );
      expect(rolesMetadata).toEqual([UserType.ADMIN, UserType.OPERATOR]);

      const prototypeMethods = Object.getOwnPropertyNames(
        AuditLogsController.prototype,
      ).filter((name) => name !== 'constructor');
      expect(prototypeMethods).toEqual(['findAll']);

      const reflectorMock = {
        getAllAndOverride: jest
          .fn()
          .mockReturnValue([UserType.ADMIN, UserType.OPERATOR]),
      };
      const rolesGuard = new RolesGuard(reflectorMock as any);

      const studentContext = {
        getHandler: () => AuditLogsController.prototype.findAll,
        getClass: () => AuditLogsController,
        switchToHttp: () => ({
          getRequest: () => ({ user: studentActor }),
        }),
      } as any;

      expect(() => rolesGuard.canActivate(studentContext)).toThrow(
        ForbiddenException,
      );
    });
  });

  // =========================================================================
  // 12. Ausência de registros duplicados
  // =========================================================================
  describe('12. Ausência de registros duplicados', () => {
    it('gera exatamente 1 registro de auditoria para cada operação executada (incluindo ocorrências de perda/furto)', async () => {
      const loan = {
        id: 'loan-012',
        user: studentActor,
        equipment: {
          id: 'bike-012',
          code: 'B-12',
          name: 'Bicicleta 12',
          status: EquipmentStatus.LOANED,
        },
        status: LoanStatus.ACTIVE,
      };
      const lostReportsRepo = {
        create: jest.fn((d) => ({ id: 'report-012', ...d })),
        save: jest.fn(async (d) => ({ id: 'report-012', ...d })),
        findOne: jest.fn().mockResolvedValue({
          id: 'report-012',
          loan,
          user: studentActor,
        }),
      };
      const loansRepo = {
        findOne: jest.fn().mockResolvedValue(loan),
        save: jest.fn(async (l) => l),
      };
      const usersRepo = {
        findOne: jest.fn().mockResolvedValue(studentActor),
      };
      const equipmentsRepo = {
        save: jest.fn(async (e) => e),
      };
      const notificationsMock = {
        createWarning: jest.fn(),
        createInfo: jest.fn(),
      };
      const realtimeMock = {
        emitToAdmins: jest.fn(),
        emitToUser: jest.fn(),
      };

      const lostReportsService = new LostReportsService(
        lostReportsRepo as any,
        loansRepo as any,
        usersRepo as any,
        equipmentsRepo as any,
        notificationsMock as any,
        realtimeMock as any,
        auditLogsServiceMock as any,
      );
      const lostReportsController = new LostReportsController(
        lostReportsService,
        {} as any,
      );

      await lostReportsController.create(
        {
          loanId: loan.id,
          userId: studentActor.id,
          type: LostReportType.THEFT,
          description: 'Furto próximo ao bicicletário da biblioteca',
        },
        { user: studentActor },
      );

      expect(auditLogsServiceMock.register).toHaveBeenCalledTimes(1);

      await lostReportsController.markAsReviewed(
        'report-012',
        { adminNotes: 'Boletim de ocorrência verificado.' },
        { user: adminActor },
      );

      expect(auditLogsServiceMock.register).toHaveBeenCalledTimes(2);
    });
  });
});
