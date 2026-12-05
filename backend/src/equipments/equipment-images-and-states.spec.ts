import { BadRequestException, InternalServerErrorException } from '@nestjs/common';
import { EquipmentsController } from './equipments.controller';
import { EquipmentsService } from './equipments.service';
import {
  Equipment,
  EquipmentAdministrativeStatus,
  EquipmentStatus,
  EquipmentType,
} from './entities/equipment.entity';
import { LoanRequestsService } from '../loan-requests/loan-requests.service';
import { LoanRequestStatus } from '../loan-requests/entities/loan-request.entity';
import { LoansService } from '../loans/loans.service';
import { LoanStatus } from '../loans/entities/loan.entity';
import { MaintenanceService } from '../maintenance/maintenance.service';
import { UserStatus } from '../users/entities/user.entity';

describe('Equipamentos — Imagens (Cloudinary) e Estados Administrativos/Operacionais', () => {
  let service: EquipmentsService;
  let equipmentsRepository: any;
  let auditLogsService: any;
  let cloudinaryService: any;
  let loansRepository: any;
  let loanRequestsRepository: any;
  let maintenanceRepository: any;
  let realtimeGateway: any;

  beforeEach(() => {
    equipmentsRepository = {
      findOne: jest.fn(),
      create: jest.fn((data) => ({ id: 'eq-1', ...data })),
      save: jest.fn(async (data) => ({ ...data })),
      find: jest.fn(),
      count: jest.fn().mockResolvedValue(0),
    };
    auditLogsService = {
      register: jest.fn().mockResolvedValue(undefined),
    };
    cloudinaryService = {
      uploadFile: jest.fn(),
      deleteFile: jest.fn().mockResolvedValue(undefined),
    };
    loansRepository = {
      findOne: jest.fn().mockResolvedValue(null),
    };
    loanRequestsRepository = {
      findOne: jest.fn().mockResolvedValue(null),
    };
    maintenanceRepository = {
      findOne: jest.fn().mockResolvedValue(null),
    };
    realtimeGateway = {
      emitToAll: jest.fn(),
    };

    service = new EquipmentsService(
      equipmentsRepository,
      auditLogsService,
      cloudinaryService,
      loansRepository,
      loanRequestsRepository,
      maintenanceRepository,
      undefined,
      realtimeGateway,
    );
  });

  describe('Correção definitiva das imagens dos equipamentos', () => {
    it('NÃO deve excluir a imagem no Cloudinary nem limpar photoPublicId ao editar nome/código/descrição com photoPublicId vazio', async () => {
      const existing: Partial<Equipment> = {
        id: 'eq-photo-1',
        type: EquipmentType.BIKE,
        code: 'B-10',
        name: 'Caloi Antiga',
        description: 'Descrição original',
        photoUrl:
          'https://res.cloudinary.com/demo/image/upload/v1/pedal-ufscar/equipments/bike_10.jpg',
        photoPublicId: 'pedal-ufscar/equipments/bike_10',
        administrativeStatus: EquipmentAdministrativeStatus.ACTIVE,
        status: EquipmentStatus.AVAILABLE,
        isPublished: true,
      };

      equipmentsRepository.findOne
        .mockResolvedValueOnce(existing)
        .mockResolvedValueOnce(null);

      const updated = await service.update(
        'eq-photo-1',
        {
          code: 'B-11',
          name: 'Caloi Atualizada',
          photoUrl: existing.photoUrl,
          photoPublicId: '',
        },
        { id: 'admin-1', fullName: 'Admin Teste' },
      );

      expect(updated.code).toBe('B-11');
      expect(updated.photoUrl).toBe(existing.photoUrl);
      expect(existing.photoPublicId).toBe('pedal-ufscar/equipments/bike_10');
      expect(cloudinaryService.deleteFile).not.toHaveBeenCalled();
    });

    it('deve substituir a imagem e remover apenas o asset antigo quando um novo photoPublicId for enviado', async () => {
      const existing: Partial<Equipment> = {
        id: 'eq-photo-2',
        type: EquipmentType.BIKE,
        code: 'B-20',
        name: 'Caloi 20',
        photoUrl:
          'https://res.cloudinary.com/demo/image/upload/v1/pedal-ufscar/equipments/old.jpg',
        photoPublicId: 'pedal-ufscar/equipments/old',
        administrativeStatus: EquipmentAdministrativeStatus.ACTIVE,
        status: EquipmentStatus.AVAILABLE,
        isPublished: false,
      };

      equipmentsRepository.findOne.mockResolvedValueOnce(existing);

      const updated = await service.update('eq-photo-2', {
        photoUrl:
          'https://res.cloudinary.com/demo/image/upload/v2/pedal-ufscar/equipments/new.jpg',
        photoPublicId: 'pedal-ufscar/equipments/new',
      });

      expect(updated.photoUrl).toContain('new.jpg');
      expect(existing.photoPublicId).toBe('pedal-ufscar/equipments/new');
      expect(cloudinaryService.deleteFile).toHaveBeenCalledWith(
        'pedal-ufscar/equipments/old',
        'image',
      );
    });

    it('deve remover a imagem explicitamente quando removePhoto=true', async () => {
      const existing: Partial<Equipment> = {
        id: 'eq-photo-3',
        type: EquipmentType.BIKE,
        code: 'B-21',
        name: 'Caloi 21',
        photoUrl:
          'https://res.cloudinary.com/demo/image/upload/v1/pedal-ufscar/equipments/del.jpg',
        photoPublicId: 'pedal-ufscar/equipments/del',
        administrativeStatus: EquipmentAdministrativeStatus.ACTIVE,
        status: EquipmentStatus.AVAILABLE,
        isPublished: false,
      };

      equipmentsRepository.findOne.mockResolvedValueOnce(existing);

      const updated = await service.update('eq-photo-3', {
        removePhoto: true,
      });

      expect(updated.photoUrl).toBeNull();
      expect(existing.photoPublicId).toBeNull();
      expect(cloudinaryService.deleteFile).toHaveBeenCalledWith(
        'pedal-ufscar/equipments/del',
        'image',
      );
    });

    it('NÃO deve excluir a imagem ao alterar estado administrativo/operacional, publicar ou retirar publicação', async () => {
      const existing: Partial<Equipment> = {
        id: 'eq-photo-4',
        type: EquipmentType.BIKE,
        code: 'B-22',
        name: 'Caloi 22',
        photoUrl: 'https://res.cloudinary.com/demo/image/upload/v1/pedal-ufscar/equipments/b22.jpg',
        photoPublicId: 'pedal-ufscar/equipments/b22',
        administrativeStatus: EquipmentAdministrativeStatus.ACTIVE,
        status: EquipmentStatus.AVAILABLE,
        isPublished: false,
      };
      equipmentsRepository.findOne.mockResolvedValue(existing);

      await service.publish('eq-photo-4');
      expect(existing.photoUrl).toContain('b22.jpg');
      expect(existing.photoPublicId).toBe('pedal-ufscar/equipments/b22');

      await service.unpublish('eq-photo-4');
      expect(existing.photoUrl).toContain('b22.jpg');

      await service.updateStates('eq-photo-4', {
        administrativeStatus: EquipmentAdministrativeStatus.IN_STORAGE,
      });
      await service.updateStates('eq-photo-4', {
        administrativeStatus: EquipmentAdministrativeStatus.ACTIVE,
        status: EquipmentStatus.MAINTENANCE,
      });

      expect(existing.photoUrl).toContain('b22.jpg');
      expect(existing.photoPublicId).toBe('pedal-ufscar/equipments/b22');
      expect(cloudinaryService.deleteFile).not.toHaveBeenCalled();
    });

    it('NÃO deve excluir a imagem anterior quando ocorre falha no upload de uma nova imagem', async () => {
      const controller = new EquipmentsController(service, cloudinaryService);
      cloudinaryService.uploadFile.mockRejectedValueOnce(
        new InternalServerErrorException('Falha de rede no Cloudinary'),
      );

      await expect(
        controller.uploadFile({
          originalname: 'nova.jpg',
          mimetype: 'image/jpeg',
          buffer: Buffer.from('img'),
        } as any),
      ).rejects.toThrow(InternalServerErrorException);

      expect(cloudinaryService.deleteFile).not.toHaveBeenCalled();
      expect(equipmentsRepository.save).not.toHaveBeenCalled();
    });

    it('NÃO deve excluir a imagem anterior quando falha a atualização no banco de dados ou auditoria', async () => {
      const existing: Partial<Equipment> = {
        id: 'eq-photo-db-fail',
        type: EquipmentType.BIKE,
        code: 'B-23',
        name: 'Caloi 23',
        photoUrl: 'https://res.cloudinary.com/demo/image/upload/v1/pedal-ufscar/equipments/old23.jpg',
        photoPublicId: 'pedal-ufscar/equipments/old23',
        administrativeStatus: EquipmentAdministrativeStatus.ACTIVE,
        status: EquipmentStatus.AVAILABLE,
        isPublished: true,
      };

      equipmentsRepository.findOne.mockResolvedValueOnce(existing);
      equipmentsRepository.save.mockRejectedValueOnce(
        new Error('Erro simulado no PostgreSQL'),
      );

      await expect(
        service.update('eq-photo-db-fail', {
          photoUrl: 'https://res.cloudinary.com/demo/image/upload/v2/pedal-ufscar/equipments/new23.jpg',
          photoPublicId: 'pedal-ufscar/equipments/new23',
        }),
      ).rejects.toThrow('Erro simulado no PostgreSQL');

      expect(cloudinaryService.deleteFile).not.toHaveBeenCalled();
    });

    it('NÃO deve excluir a imagem no Cloudinary quando ela é compartilhada por outro equipamento', async () => {
      const existing: Partial<Equipment> = {
        id: 'eq-shared-1',
        type: EquipmentType.BIKE,
        code: 'B-60',
        name: 'Bike Compartilhada',
        photoUrl: 'https://res.cloudinary.com/demo/image/upload/v1/pedal-ufscar/equipments/shared.jpg',
        photoPublicId: 'pedal-ufscar/equipments/shared',
        administrativeStatus: EquipmentAdministrativeStatus.INACTIVE,
        status: EquipmentStatus.INACTIVE,
        isPublished: false,
      };

      equipmentsRepository.findOne.mockResolvedValueOnce(existing);
      // Simula outro registro (ex.: B-000) referenciando a mesma imagem
      equipmentsRepository.count.mockResolvedValueOnce(1);

      const updated = await service.update('eq-shared-1', {
        removePhoto: true,
      });

      expect(updated.photoUrl).toBeNull();
      expect(equipmentsRepository.count).toHaveBeenCalled();
      expect(cloudinaryService.deleteFile).not.toHaveBeenCalled();
    });

    it('deve excluir a imagem anterior SOMENTE APÓS confirmação segura da gravação no banco e auditoria', async () => {
      const callOrder: string[] = [];
      const existing: Partial<Equipment> = {
        id: 'eq-order-1',
        type: EquipmentType.BIKE,
        code: 'B-24',
        name: 'Caloi 24',
        photoUrl: 'https://res.cloudinary.com/demo/image/upload/v1/pedal-ufscar/equipments/old24.jpg',
        photoPublicId: 'pedal-ufscar/equipments/old24',
        administrativeStatus: EquipmentAdministrativeStatus.ACTIVE,
        status: EquipmentStatus.AVAILABLE,
        isPublished: true,
      };

      equipmentsRepository.findOne.mockResolvedValueOnce(existing);
      equipmentsRepository.save.mockImplementationOnce(async (data: any) => {
        callOrder.push('db.save');
        return { ...data };
      });
      auditLogsService.register.mockImplementationOnce(async () => {
        callOrder.push('audit.register');
      });
      cloudinaryService.deleteFile.mockImplementationOnce(async () => {
        callOrder.push('cloudinary.deleteFile');
      });

      await service.update('eq-order-1', {
        photoUrl: 'https://res.cloudinary.com/demo/image/upload/v2/pedal-ufscar/equipments/new24.jpg',
        photoPublicId: 'pedal-ufscar/equipments/new24',
      });

      expect(callOrder).toEqual(['db.save', 'audit.register', 'cloudinary.deleteFile']);
    });

    it('deve manter a imagem preservada após empréstimo, devolução e manutenção e visível nas áreas admin e estudante', async () => {
      const bikeWithPhoto: any = {
        id: 'eq-life-1',
        type: EquipmentType.BIKE,
        code: 'B-25',
        name: 'Caloi Ciclo Completo',
        photoUrl: 'https://res.cloudinary.com/demo/image/upload/v1/pedal-ufscar/equipments/b25.jpg',
        photoPublicId: 'pedal-ufscar/equipments/b25',
        administrativeStatus: EquipmentAdministrativeStatus.ACTIVE,
        status: EquipmentStatus.AVAILABLE,
        isPublished: true,
      };

      // 1. Manutenção (abertura e finalização) não altera nem remove foto
      const maintRepo = {
        create: jest.fn((d: any) => ({ id: 'm-1', ...d })),
        save: jest.fn(async (d: any) => d),
        findOne: jest.fn(async () => ({
          id: 'm-1',
          equipment: bikeWithPhoto,
          status: 'in_progress',
        })),
      };
      const eqRepoForMaint = {
        findOne: jest.fn(async () => bikeWithPhoto),
        save: jest.fn(async (d: any) => d),
      };
      const maintenanceService = new MaintenanceService(
        maintRepo as any,
        eqRepoForMaint as any,
        { findOne: jest.fn().mockResolvedValue(null) } as any,
        auditLogsService,
      );

      await maintenanceService.create({
        equipmentId: bikeWithPhoto.id,
        problemDescription: 'Ajuste de freio',
      });
      expect(bikeWithPhoto.photoUrl).toContain('b25.jpg');
      expect(bikeWithPhoto.photoPublicId).toBe('pedal-ufscar/equipments/b25');

      await maintenanceService.finish('m-1', {
        solutionDescription: 'Freio ajustado',
      });
      expect(bikeWithPhoto.photoUrl).toContain('b25.jpg');
      expect(bikeWithPhoto.photoPublicId).toBe('pedal-ufscar/equipments/b25');

      // 2. Empréstimo e devolução não alteram nem removem foto
      bikeWithPhoto.isPublished = true;
      const helmet: any = {
        id: 'h-1',
        type: EquipmentType.HELMET,
        code: 'C-01',
        name: 'Capacete 01',
        photoUrl: 'https://res.cloudinary.com/demo/image/upload/v1/pedal-ufscar/equipments/c01.jpg',
        photoPublicId: 'pedal-ufscar/equipments/c01',
        administrativeStatus: EquipmentAdministrativeStatus.ACTIVE,
        status: EquipmentStatus.AVAILABLE,
      };
      const lock: any = {
        id: 'l-1',
        type: EquipmentType.LOCK,
        code: 'T-01',
        name: 'Trava 01',
        photoUrl: 'https://res.cloudinary.com/demo/image/upload/v1/pedal-ufscar/equipments/t01.jpg',
        photoPublicId: 'pedal-ufscar/equipments/t01',
        administrativeStatus: EquipmentAdministrativeStatus.ACTIVE,
        status: EquipmentStatus.AVAILABLE,
      };
      const savedLoanObj: any = {
        id: 'loan-1',
        user: { id: 'u-1', fullName: 'Estudante', status: UserStatus.APPROVED, termsAccepted: true },
        equipment: bikeWithPhoto,
        helmet,
        lock,
        status: LoanStatus.ACTIVE,
      };
      const mockLoansRepo = {
        findOne: jest.fn(async ({ where }: any) => (where?.id === 'loan-1' ? savedLoanObj : null)),
        create: jest.fn((d: any) => ({ ...savedLoanObj, ...d })),
        save: jest.fn(async (d: any) => {
          Object.assign(savedLoanObj, d);
          return savedLoanObj;
        }),
      };
      const mockEqRepoLoans = {
        findOne: jest.fn(async ({ where }: any) =>
          [bikeWithPhoto, helmet, lock].find((e) => e.id === where.id) || null,
        ),
        save: jest.fn(async (d: any) => d),
      };
      const loansService = new LoansService(
        mockLoansRepo as any,
        {} as any,
        { findOne: jest.fn().mockResolvedValue(savedLoanObj.user) } as any,
        mockEqRepoLoans as any,
        { findOne: jest.fn().mockResolvedValue({ key: 'max_loan_hours', value: '24' }) } as any,
        auditLogsService,
        { createInfo: jest.fn(), createWarning: jest.fn(), createSuccess: jest.fn() } as any,
        { calculateValidReturnDate: jest.fn().mockResolvedValue(new Date(Date.now() + 86400000)) } as any,
        { emitToAdmins: jest.fn(), emitToUser: jest.fn(), emitToAll: jest.fn() } as any,
      );

      await loansService.create({
        userId: 'u-1',
        equipmentId: bikeWithPhoto.id,
        helmetId: helmet.id,
        lockId: lock.id,
        purpose: 'Aula no campus',
        responsibilityTermAccepted: true,
      });
      await loansService.returnLoan('loan-1', { returnNotes: 'OK' });

      expect(bikeWithPhoto.photoUrl).toContain('b25.jpg');
      expect(helmet.photoUrl).toContain('c01.jpg');
      expect(lock.photoUrl).toContain('t01.jpg');
      expect(cloudinaryService.deleteFile).not.toHaveBeenCalled();

      // 3. Visível tanto na área administrativa (findAll) quanto na área do estudante (findAvailable) sem vazar photoPublicId
      equipmentsRepository.find.mockResolvedValue([bikeWithPhoto]);
      const adminList = await service.findAll();
      const studentList = await service.findAvailable();
      expect(adminList[0].photoUrl).toContain('b25.jpg');
      expect(studentList[0].photoUrl).toContain('b25.jpg');
      expect((adminList[0] as any).photoPublicId).toBeUndefined();
      expect((studentList[0] as any).photoPublicId).toBeUndefined();
    });
  });

  describe('Gestão de estados administrativos (Ativo, Em depósito, Uso interno) e integridade', () => {
    it.each([
      EquipmentAdministrativeStatus.IN_STORAGE,
      EquipmentAdministrativeStatus.INTERNAL_USE,
      EquipmentAdministrativeStatus.INACTIVE,
    ])(
      'deve bloquear publicação de bicicleta no estado administrativo %s',
      async (adminStatus) => {
        equipmentsRepository.findOne.mockResolvedValue({
          id: 'bike-1',
          type: EquipmentType.BIKE,
          code: 'B-01',
          name: 'Bike Restrita',
          administrativeStatus: adminStatus,
          status: EquipmentStatus.AVAILABLE,
          isPublished: false,
        });

        await expect(service.publish('bike-1')).rejects.toThrow(
          BadRequestException,
        );
        expect(equipmentsRepository.save).not.toHaveBeenCalled();
      },
    );

    it('deve retirar automaticamente a publicação ao mudar bicicleta publicada para Em depósito ou Uso interno e registrar auditoria', async () => {
      const publishedBike: Partial<Equipment> = {
        id: 'bike-pub',
        type: EquipmentType.BIKE,
        code: 'B-05',
        name: 'Bike Publicada',
        administrativeStatus: EquipmentAdministrativeStatus.ACTIVE,
        status: EquipmentStatus.AVAILABLE,
        isPublished: true,
      };

      equipmentsRepository.findOne.mockResolvedValue(publishedBike);

      const result = await service.updateStates(
        'bike-pub',
        { administrativeStatus: EquipmentAdministrativeStatus.IN_STORAGE },
        { id: 'op-1', fullName: 'Operador PEDAL' },
      );

      expect(result.administrativeStatus).toBe(
        EquipmentAdministrativeStatus.IN_STORAGE,
      );
      expect(result.isPublished).toBe(false);
      expect(auditLogsService.register).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'op-1',
          userName: 'Operador PEDAL',
          description: expect.stringContaining(
            'Ativo -> Em depósito',
          ),
        }),
      );
      expect(auditLogsService.register).toHaveBeenCalledWith(
        expect.objectContaining({
          description: expect.stringContaining(
            'Publicação removida automaticamente',
          ),
        }),
      );
    });

    it('NÃO deve publicar automaticamente ao reativar bicicleta de Em depósito ou Uso interno para Ativo', async () => {
      const storageBike: Partial<Equipment> = {
        id: 'bike-dep',
        type: EquipmentType.BIKE,
        code: 'B-06',
        name: 'Bike Depósito',
        administrativeStatus: EquipmentAdministrativeStatus.IN_STORAGE,
        status: EquipmentStatus.AVAILABLE,
        isPublished: false,
      };

      equipmentsRepository.findOne.mockResolvedValue(storageBike);

      const reactivated = await service.updateStates('bike-dep', {
        administrativeStatus: EquipmentAdministrativeStatus.ACTIVE,
      });

      expect(reactivated.administrativeStatus).toBe(
        EquipmentAdministrativeStatus.ACTIVE,
      );
      expect(reactivated.isPublished).toBe(false);

      // Publicação manual posterior deve funcionar
      const published = await service.publish('bike-dep');
      expect(published.equipment.isPublished).toBe(true);
    });

    it('deve bloquear alteração para estado restritivo quando existe empréstimo ativo/atrasado', async () => {
      equipmentsRepository.findOne.mockResolvedValue({
        id: 'bike-loaned',
        type: EquipmentType.BIKE,
        code: 'B-07',
        name: 'Bike Emprestada',
        administrativeStatus: EquipmentAdministrativeStatus.ACTIVE,
        status: EquipmentStatus.LOANED,
        isPublished: false,
      });
      loansRepository.findOne.mockResolvedValue({
        id: 'loan-active-1',
        status: LoanStatus.ACTIVE,
      });

      await expect(
        service.updateStates('bike-loaned', {
          administrativeStatus: EquipmentAdministrativeStatus.INTERNAL_USE,
        }),
      ).rejects.toThrow('empréstimo ativo ou em atraso');
      expect(equipmentsRepository.save).not.toHaveBeenCalled();
    });

    it('deve bloquear alteração para estado restritivo quando existe solicitação pendente ou aprovada', async () => {
      equipmentsRepository.findOne.mockResolvedValue({
        id: 'bike-req',
        type: EquipmentType.BIKE,
        code: 'B-08',
        name: 'Bike Solicitada',
        administrativeStatus: EquipmentAdministrativeStatus.ACTIVE,
        status: EquipmentStatus.AVAILABLE,
        isPublished: true,
      });
      loanRequestsRepository.findOne.mockResolvedValue({
        id: 'req-pending-1',
        status: LoanRequestStatus.PENDING,
      });

      await expect(
        service.updateStates('bike-req', {
          administrativeStatus: EquipmentAdministrativeStatus.IN_STORAGE,
        }),
      ).rejects.toThrow('solicitações de empréstimo pendentes ou aprovadas');
      expect(equipmentsRepository.save).not.toHaveBeenCalled();
    });

    it('deve bloquear disponibilização direta quando há manutenção em andamento', async () => {
      equipmentsRepository.findOne.mockResolvedValue({
        id: 'bike-maint',
        type: EquipmentType.BIKE,
        code: 'B-09',
        name: 'Bike Manutenção',
        administrativeStatus: EquipmentAdministrativeStatus.ACTIVE,
        status: EquipmentStatus.MAINTENANCE,
        isPublished: false,
      });
      maintenanceRepository.findOne.mockResolvedValue({
        id: 'maint-1',
        status: 'in_progress',
      });

      await expect(
        service.updateStates('bike-maint', {
          status: EquipmentStatus.AVAILABLE,
        }),
      ).rejects.toThrow('manutenção em andamento');
    });

    it('deve bloquear tentativa direta pela API de solicitar ou emprestar equipamento Em depósito ou Uso interno', async () => {
      const mockUsersRepo = {
        findOne: jest.fn().mockResolvedValue({
          id: 'u-1',
          fullName: 'Estudante',
          status: UserStatus.APPROVED,
          termsAccepted: true,
        }),
      };
      const mockEquipRepo = {
        findOne: jest.fn().mockResolvedValue({
          id: 'bike-internal',
          type: EquipmentType.BIKE,
          code: 'B-01',
          name: 'Bike Uso Interno',
          administrativeStatus: EquipmentAdministrativeStatus.INTERNAL_USE,
          status: EquipmentStatus.AVAILABLE,
          isPublished: false,
        }),
      };
      const mockLoanReqRepo = {
        find: jest.fn().mockResolvedValue([]),
        findOne: jest.fn().mockResolvedValue(null),
      };
      const mockLoansRepo = {
        findOne: jest.fn().mockResolvedValue(null),
      };
      const mockSettingsRepo = {
        findOne: jest.fn().mockResolvedValue({ key: 'max_loan_hours', value: '24' }),
      };

      const loanRequestsService = new LoanRequestsService(
        mockLoanReqRepo as any,
        mockUsersRepo as any,
        mockEquipRepo as any,
        mockLoansRepo as any,
        mockSettingsRepo as any,
        { createInfo: jest.fn(), createWarning: jest.fn(), createSuccess: jest.fn() } as any,
        { getNextAvailablePickupWindow: jest.fn(), calculateValidReturnDate: jest.fn(), findAll: jest.fn() } as any,
        { emitToAdmins: jest.fn(), emitToUser: jest.fn(), emitToAll: jest.fn() } as any,
        auditLogsService,
      );

      await expect(
        loanRequestsService.create({
          userId: 'u-1',
          equipmentId: 'bike-internal',
          purpose: 'Ir para a aula',
        }),
      ).rejects.toThrow('Uso interno');

      const loansService = new LoansService(
        mockLoansRepo as any,
        {} as any,
        mockUsersRepo as any,
        mockEquipRepo as any,
        mockSettingsRepo as any,
        auditLogsService,
        { createInfo: jest.fn(), createWarning: jest.fn(), createSuccess: jest.fn() } as any,
        { calculateValidReturnDate: jest.fn().mockResolvedValue(new Date(Date.now() + 86400000)) } as any,
        { emitToAdmins: jest.fn(), emitToUser: jest.fn(), emitToAll: jest.fn() } as any,
      );

      await expect(
        loansService.create({
          userId: 'u-1',
          equipmentId: 'bike-internal',
          helmetId: 'helmet-1',
          lockId: 'lock-1',
          purpose: 'Teste direto',
          responsibilityTermAccepted: true,
        }),
      ).rejects.toThrow('Uso interno');
    });
  });
});
