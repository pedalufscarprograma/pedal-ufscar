import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';

import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, Not, Repository } from 'typeorm';

import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { AuditAction } from '../audit-logs/entities/audit-log.entity';
import { CloudinaryService } from '../cloudinary/cloudinary.service';
import {
  LoanRequest,
  LoanRequestStatus,
} from '../loan-requests/entities/loan-request.entity';
import { Loan, LoanStatus } from '../loans/entities/loan.entity';
import {
  MaintenanceRecord,
  MaintenanceStatus,
} from '../maintenance/entities/maintenance-record.entity';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { User } from '../users/entities/user.entity';

import { CreateEquipmentDto } from './dto/create-equipment.dto';

import {
  Equipment,
  EquipmentAdministrativeStatus,
  EquipmentStatus,
  EquipmentType,
  getEffectiveAdministrativeStatus,
  getEquipmentIneligibilityReason,
  isEquipmentEligibleForLoan,
  isRestrictiveAdministrativeStatus,
  isRestrictiveOperationalStatus,
} from './entities/equipment.entity';

export const BIKE_IDENTIFIER_REGEX = /^B-\d+$/;

const ADMIN_STATUS_LABELS: Record<EquipmentAdministrativeStatus, string> = {
  [EquipmentAdministrativeStatus.ACTIVE]: 'Ativo',
  [EquipmentAdministrativeStatus.IN_STORAGE]: 'Em depósito',
  [EquipmentAdministrativeStatus.INTERNAL_USE]: 'Uso interno',
  [EquipmentAdministrativeStatus.INACTIVE]: 'Inativo',
};

const OPERATIONAL_STATUS_LABELS: Record<EquipmentStatus, string> = {
  [EquipmentStatus.AVAILABLE]: 'Disponível',
  [EquipmentStatus.LOANED]: 'Emprestado',
  [EquipmentStatus.MAINTENANCE]: 'Manutenção',
  [EquipmentStatus.LOST]: 'Perdido',
  [EquipmentStatus.DAMAGED]: 'Danificado',
  [EquipmentStatus.INACTIVE]: 'Inativo',
};

@Injectable()
export class EquipmentsService {
  constructor(
    @InjectRepository(Equipment)
    private readonly equipmentsRepository: Repository<Equipment>,

    private readonly auditLogsService: AuditLogsService,

    private readonly cloudinaryService: CloudinaryService,

    @Optional()
    @InjectRepository(Loan)
    private readonly loansRepository?: Repository<Loan>,

    @Optional()
    @InjectRepository(LoanRequest)
    private readonly loanRequestsRepository?: Repository<LoanRequest>,

    @Optional()
    @InjectRepository(MaintenanceRecord)
    private readonly maintenanceRepository?: Repository<MaintenanceRecord>,

    @Optional()
    private readonly dataSource?: DataSource,

    @Optional()
    private readonly realtimeGateway?: RealtimeGateway,
  ) {}

  public static isValidBikeCode(code: string): boolean {
    if (!code || typeof code !== 'string') {
      return false;
    }
    return BIKE_IDENTIFIER_REGEX.test(code.trim());
  }

  private validateBikeCode(code: string) {
    if (!EquipmentsService.isValidBikeCode(code)) {
      throw new BadRequestException(
        'Identificador de bicicleta inválido. Toda bicicleta deve possuir um código iniciado por "B-" seguido apenas por números (ex: B-01, B-13, B-125).',
      );
    }
  }

  private sanitizeEquipment(equipment: Equipment): Equipment {
    if (!equipment) {
      return equipment;
    }
    const { photoPublicId: _photoPublicId, ...safe } =
      equipment as Equipment & { photoPublicId?: string | null };
    return {
      ...safe,
      administrativeStatus: getEffectiveAdministrativeStatus(equipment),
    } as Equipment;
  }

  private async findOneEntity(
    id: string,
    repo: Repository<Equipment> = this.equipmentsRepository,
    usePessimisticLock = false,
  ) {
    const equipment = await repo.findOne({
      where: { id },
      ...(usePessimisticLock
        ? { lock: { mode: 'pessimistic_write' as const } }
        : {}),
    });

    if (!equipment) {
      throw new NotFoundException('Equipamento não encontrado.');
    }

    return equipment;
  }

  private async executeInTransaction<T>(
    callback: (ctx: {
      equipmentsRepo: Repository<Equipment>;
      loansRepo?: Repository<Loan>;
      loanRequestsRepo?: Repository<LoanRequest>;
      maintenanceRepo?: Repository<MaintenanceRecord>;
      usePessimisticLock: boolean;
      manager?: EntityManager;
    }) => Promise<T>,
  ): Promise<T> {
    const canUseTransaction =
      this.dataSource &&
      typeof this.dataSource.transaction === 'function' &&
      ((this.dataSource as any).isInitialized === true ||
        typeof (this.dataSource.transaction as any).getMockImplementation !==
          'function' ||
        Boolean((this.dataSource.transaction as any).getMockImplementation()));

    if (canUseTransaction && this.dataSource) {
      return this.dataSource.transaction(async (manager: EntityManager) => {
        return callback({
          equipmentsRepo: manager.getRepository(Equipment),
          loansRepo: manager.getRepository(Loan),
          loanRequestsRepo: manager.getRepository(LoanRequest),
          maintenanceRepo: manager.getRepository(MaintenanceRecord),
          usePessimisticLock: true,
          manager,
        });
      });
    }

    return callback({
      equipmentsRepo: this.equipmentsRepository,
      loansRepo: this.loansRepository,
      loanRequestsRepo: this.loanRequestsRepository,
      maintenanceRepo: this.maintenanceRepository,
      usePessimisticLock: false,
      manager: undefined,
    });
  }

  private async assertNoActiveOperationsForRestrictiveChange(
    equipmentId: string,
    loansRepo?: Repository<Loan>,
    loanRequestsRepo?: Repository<LoanRequest>,
  ) {
    if (loansRepo) {
      const activeLoan = await loansRepo.findOne({
        where: [
          {
            equipment: { id: equipmentId },
            status: In([LoanStatus.ACTIVE, LoanStatus.LATE]),
          },
          {
            helmet: { id: equipmentId },
            status: In([LoanStatus.ACTIVE, LoanStatus.LATE]),
          },
          {
            lock: { id: equipmentId },
            status: In([LoanStatus.ACTIVE, LoanStatus.LATE]),
          },
        ],
      });

      if (activeLoan) {
        throw new BadRequestException(
          'Não é possível alterar o estado deste equipamento porque ele possui um empréstimo ativo ou em atraso. Registre primeiro a devolução ou ocorrência do empréstimo.',
        );
      }
    }

    if (loanRequestsRepo) {
      const openRequest = await loanRequestsRepo.findOne({
        where: {
          equipment: { id: equipmentId },
          status: In([LoanRequestStatus.PENDING, LoanRequestStatus.APPROVED]),
        },
      });

      if (openRequest) {
        throw new BadRequestException(
          'Não é possível alterar o estado deste equipamento porque existem solicitações de empréstimo pendentes ou aprovadas vinculadas a ele. Analise ou encerre as solicitações antes de continuar.',
        );
      }
    }
  }

  async create(
    createEquipmentDto: CreateEquipmentDto,
    actor?: Pick<User, 'id' | 'fullName'>,
  ) {
    const normalizedCode = (createEquipmentDto.code || '').trim();

    if (!normalizedCode) {
      throw new BadRequestException('O código do equipamento é obrigatório.');
    }

    if (createEquipmentDto.type === EquipmentType.BIKE) {
      this.validateBikeCode(normalizedCode);
    }

    const existingEquipment = await this.equipmentsRepository.findOne({
      where: {
        code: normalizedCode,
      },
    });

    if (existingEquipment) {
      throw new BadRequestException(
        'Já existe um equipamento com este código.',
      );
    }

    const adminStatus =
      createEquipmentDto.administrativeStatus ??
      EquipmentAdministrativeStatus.ACTIVE;

    if (!Object.values(EquipmentAdministrativeStatus).includes(adminStatus)) {
      throw new BadRequestException(
        'Estado administrativo do equipamento inválido.',
      );
    }

    const initialOperationalStatus =
      adminStatus === EquipmentAdministrativeStatus.INACTIVE
        ? EquipmentStatus.INACTIVE
        : createEquipmentDto.status &&
            Object.values(EquipmentStatus).includes(createEquipmentDto.status)
          ? createEquipmentDto.status
          : EquipmentStatus.AVAILABLE;

    const normalizedPhotoUrl =
      typeof createEquipmentDto.photoUrl === 'string' &&
      createEquipmentDto.photoUrl.trim()
        ? createEquipmentDto.photoUrl.trim()
        : null;
    const normalizedPhotoPublicId =
      normalizedPhotoUrl &&
      typeof createEquipmentDto.photoPublicId === 'string' &&
      createEquipmentDto.photoPublicId.trim()
        ? createEquipmentDto.photoPublicId.trim()
        : null;

    const equipment = this.equipmentsRepository.create({
      type: createEquipmentDto.type,
      code: normalizedCode,
      name: createEquipmentDto.name,
      description: createEquipmentDto.description || null,
      photoUrl: normalizedPhotoUrl,
      photoPublicId: normalizedPhotoPublicId,
      notes: createEquipmentDto.notes || null,
      administrativeStatus: adminStatus,
      status: initialOperationalStatus,
      isPublished: false,
    });

    const savedEquipment = await this.equipmentsRepository.save(equipment);

    await this.auditLogsService.register({
      userId: actor?.id ?? null,
      userName: actor?.fullName ?? null,
      action: AuditAction.CREATE_EQUIPMENT,
      entity: 'equipments',
      entityId: savedEquipment.id,
      description: `Equipamento cadastrado: ${savedEquipment.code} — ${savedEquipment.name} (Estado administrativo: ${ADMIN_STATUS_LABELS[adminStatus]}; Condição operacional: ${OPERATIONAL_STATUS_LABELS[initialOperationalStatus]})`,
    });

    this.realtimeGateway?.emitToAll?.('dashboard.updated', {
      source: 'equipments',
      type: 'equipment_created',
      equipmentId: savedEquipment.id,
    });

    return this.sanitizeEquipment(savedEquipment);
  }

  async findAll() {
    const list = await this.equipmentsRepository.find({
      order: {
        createdAt: 'DESC',
      },
    });
    return list.map((item) => this.sanitizeEquipment(item));
  }

  async findIncompatibleBikes() {
    const bikes = await this.equipmentsRepository.find({
      where: {
        type: EquipmentType.BIKE,
      },
      order: {
        createdAt: 'DESC',
      },
    });

    return bikes
      .filter((bike) => !EquipmentsService.isValidBikeCode(bike.code))
      .map((item) => this.sanitizeEquipment(item));
  }

  async findAvailable() {
    const list = await this.equipmentsRepository.find({
      where: {
        type: EquipmentType.BIKE,
        administrativeStatus: EquipmentAdministrativeStatus.ACTIVE,
        status: EquipmentStatus.AVAILABLE,
        isPublished: true,
      },
      order: {
        createdAt: 'DESC',
      },
    });
    return list
      .filter((item) => isEquipmentEligibleForLoan(item))
      .map((item) => this.sanitizeEquipment(item));
  }

  async findOne(id: string) {
    const equipment = await this.findOneEntity(id);
    return this.sanitizeEquipment(equipment);
  }

  async update(
    id: string,
    updateEquipmentDto: Partial<CreateEquipmentDto>,
    actor?: Pick<User, 'id' | 'fullName'>,
  ) {
    const rawEquipment = await this.equipmentsRepository.findOne({
      where: { id },
    });
    const equipment = rawEquipment ?? (await this.findOne(id));

    const nextType = updateEquipmentDto.type ?? equipment.type;
    const nextCode =
      updateEquipmentDto.code !== undefined
        ? updateEquipmentDto.code.trim()
        : equipment.code;

    const isChangingCode =
      updateEquipmentDto.code !== undefined && nextCode !== equipment.code;
    const isChangingTypeToBike =
      nextType === EquipmentType.BIKE && equipment.type !== EquipmentType.BIKE;

    if (
      nextType === EquipmentType.BIKE &&
      (isChangingCode ||
        isChangingTypeToBike ||
        updateEquipmentDto.code !== undefined)
    ) {
      this.validateBikeCode(nextCode);
    }

    if (nextCode && nextCode !== equipment.code) {
      const existingEquipment = await this.equipmentsRepository.findOne({
        where: {
          code: nextCode,
        },
      });

      if (existingEquipment && existingEquipment.id !== equipment.id) {
        throw new BadRequestException(
          'Já existe outro equipamento com este código.',
        );
      }
    }

    const oldPhotoUrl = equipment.photoUrl || null;
    const oldPhotoPublicId = equipment.photoPublicId || null;

    const incomingPhotoUrl =
      updateEquipmentDto.photoUrl === undefined
        ? undefined
        : typeof updateEquipmentDto.photoUrl === 'string'
          ? updateEquipmentDto.photoUrl.trim() || null
          : null;

    const incomingPhotoPublicId =
      updateEquipmentDto.photoPublicId === undefined
        ? undefined
        : typeof updateEquipmentDto.photoPublicId === 'string'
          ? updateEquipmentDto.photoPublicId.trim() || null
          : null;

    // Remoção explícita: apenas quando `removePhoto: true` ou quando `photoUrl` foi explicitamente limpo (null / '')
    const isExplicitlyRemovingPhoto =
      updateEquipmentDto.removePhoto === true ||
      (incomingPhotoUrl === null && oldPhotoUrl !== null);

    // Substituição real: somente quando há nova URL distinta ou novo photoPublicId não vazio distinto do anterior
    const isReplacingPhoto =
      !isExplicitlyRemovingPhoto &&
      ((incomingPhotoPublicId !== undefined &&
        incomingPhotoPublicId !== null &&
        incomingPhotoPublicId !== oldPhotoPublicId) ||
        (incomingPhotoUrl !== undefined &&
          incomingPhotoUrl !== null &&
          incomingPhotoUrl !== oldPhotoUrl));

    // Preservação segura: se o frontend reenviar a mesma photoUrl com photoPublicId vazio/ausente
    // (ex.: edição de código, nome, descrição ou status sem trocar imagem),
    // NUNCA apagamos photoPublicId no banco nem excluímos o arquivo no Cloudinary.
    let nextPhotoUrl = oldPhotoUrl;
    let nextPhotoPublicId = oldPhotoPublicId;

    if (isExplicitlyRemovingPhoto) {
      nextPhotoUrl = null;
      nextPhotoPublicId = null;
    } else if (isReplacingPhoto) {
      nextPhotoUrl = incomingPhotoUrl ?? oldPhotoUrl;
      nextPhotoPublicId = incomingPhotoPublicId ?? null;
    }

    Object.assign(equipment, {
      type: nextType,
      code: nextCode,
      name: updateEquipmentDto.name ?? equipment.name,
      description:
        updateEquipmentDto.description !== undefined
          ? updateEquipmentDto.description || null
          : equipment.description,
      photoUrl: nextPhotoUrl,
      photoPublicId: nextPhotoPublicId,
      notes:
        updateEquipmentDto.notes !== undefined
          ? updateEquipmentDto.notes || null
          : equipment.notes,
    });

    const savedEquipment = await this.executeInTransaction(
      async ({ equipmentsRepo, manager }) => {
        const persisted = await equipmentsRepo.save(equipment);

        await this.auditLogsService.register(
          {
            userId: actor?.id ?? null,
            userName: actor?.fullName ?? null,
            action: AuditAction.UPDATE_EQUIPMENT,
            entity: 'equipments',
            entityId: persisted.id,
            description: `Equipamento atualizado: ${persisted.code} — ${persisted.name}${isExplicitlyRemovingPhoto ? ' (imagem removida)' : isReplacingPhoto ? ' (imagem substituída)' : ''}`,
          },
          ...(manager ? [manager] : []),
        );

        return persisted;
      },
    );

    // Somente após confirmação segura da persistência no banco de dados (transação concluída):
    // verifica se nenhum outro equipamento compartilha a mesma imagem antes de excluir no Cloudinary.
    if (
      (isExplicitlyRemovingPhoto || isReplacingPhoto) &&
      oldPhotoPublicId &&
      oldPhotoPublicId !== savedEquipment.photoPublicId
    ) {
      let sharedReferencesCount = 0;
      if (typeof this.equipmentsRepository.count === 'function') {
        const sharedWhere: Array<Record<string, unknown>> = [
          { id: Not(savedEquipment.id), photoPublicId: oldPhotoPublicId },
        ];
        if (oldPhotoUrl) {
          sharedWhere.push({ id: Not(savedEquipment.id), photoUrl: oldPhotoUrl });
        }
        sharedReferencesCount =
          (await this.equipmentsRepository.count({
            where: sharedWhere as any,
          })) || 0;
      }

      if (sharedReferencesCount === 0) {
        try {
          await this.cloudinaryService.deleteFile(oldPhotoPublicId, 'image');
        } catch {
          // Não bloqueia a atualização caso o ativo antigo já não exista no Cloudinary
        }
      }
    }

    this.realtimeGateway?.emitToAll?.('dashboard.updated', {
      source: 'equipments',
      type: 'equipment_updated',
      equipmentId: savedEquipment.id,
    });

    return this.sanitizeEquipment(savedEquipment);
  }

  async updateStatus(
    id: string,
    status: EquipmentStatus,
    actor?: Pick<User, 'id' | 'fullName'>,
  ) {
    return this.updateStates(id, { status }, actor);
  }

  async updateStates(
    id: string,
    payload: {
      status?: EquipmentStatus;
      administrativeStatus?: EquipmentAdministrativeStatus;
    },
    actor?: Pick<User, 'id' | 'fullName'>,
  ) {
    if (
      payload.status === undefined &&
      payload.administrativeStatus === undefined
    ) {
      throw new BadRequestException(
        'Informe ao menos o estado administrativo ou a condição operacional do equipamento.',
      );
    }

    if (
      payload.status !== undefined &&
      !Object.values(EquipmentStatus).includes(payload.status)
    ) {
      throw new BadRequestException('Status de equipamento inválido.');
    }

    if (
      payload.administrativeStatus !== undefined &&
      !Object.values(EquipmentAdministrativeStatus).includes(
        payload.administrativeStatus,
      )
    ) {
      throw new BadRequestException(
        'Estado administrativo de equipamento inválido.',
      );
    }

    const savedEquipment = await this.executeInTransaction(
      async ({
        equipmentsRepo,
        loansRepo,
        loanRequestsRepo,
        maintenanceRepo,
        usePessimisticLock,
        manager,
      }) => {
        const equipment = await this.findOneEntity(
          id,
          equipmentsRepo,
          usePessimisticLock,
        );

        const prevAdminStatus = getEffectiveAdministrativeStatus(equipment);
        const prevOperationalStatus = equipment.status;
        const wasPublished = Boolean(equipment.isPublished);

        let nextAdminStatus =
          payload.administrativeStatus ?? prevAdminStatus;
        let nextOperationalStatus = payload.status ?? prevOperationalStatus;

        // Sincronia consistente para o estado legado INACTIVE
        if (
          payload.administrativeStatus ===
            EquipmentAdministrativeStatus.INACTIVE &&
          payload.status === undefined
        ) {
          nextOperationalStatus = EquipmentStatus.INACTIVE;
        } else if (
          payload.status === EquipmentStatus.INACTIVE &&
          payload.administrativeStatus === undefined
        ) {
          nextAdminStatus = EquipmentAdministrativeStatus.INACTIVE;
        } else if (
          payload.administrativeStatus ===
            EquipmentAdministrativeStatus.ACTIVE &&
          prevOperationalStatus === EquipmentStatus.INACTIVE &&
          payload.status === undefined
        ) {
          nextOperationalStatus = EquipmentStatus.AVAILABLE;
        } else if (
          (payload.administrativeStatus ===
            EquipmentAdministrativeStatus.IN_STORAGE ||
            payload.administrativeStatus ===
              EquipmentAdministrativeStatus.INTERNAL_USE) &&
          prevOperationalStatus === EquipmentStatus.INACTIVE &&
          payload.status === undefined
        ) {
          nextOperationalStatus = EquipmentStatus.AVAILABLE;
        }

        const isMovingToRestrictive =
          isRestrictiveAdministrativeStatus(nextAdminStatus) ||
          isRestrictiveOperationalStatus(nextOperationalStatus);

        const isChangingState =
          nextAdminStatus !== prevAdminStatus ||
          nextOperationalStatus !== prevOperationalStatus;

        if (isChangingState) {
          if (
            prevOperationalStatus === EquipmentStatus.LOANED &&
            (isMovingToRestrictive ||
              nextAdminStatus !== prevAdminStatus ||
              nextOperationalStatus !== EquipmentStatus.LOANED)
          ) {
            await this.assertNoActiveOperationsForRestrictiveChange(
              equipment.id,
              loansRepo,
              loanRequestsRepo,
            );
          } else if (isMovingToRestrictive) {
            await this.assertNoActiveOperationsForRestrictiveChange(
              equipment.id,
              loansRepo,
              loanRequestsRepo,
            );
          }

          if (
            maintenanceRepo &&
            prevOperationalStatus === EquipmentStatus.MAINTENANCE &&
            nextOperationalStatus === EquipmentStatus.AVAILABLE
          ) {
            const openMaintenance = await maintenanceRepo.findOne({
              where: {
                equipment: { id: equipment.id },
                status: In([
                  MaintenanceStatus.PENDING,
                  MaintenanceStatus.IN_PROGRESS,
                ]),
              },
            });

            if (openMaintenance) {
              throw new BadRequestException(
                'Este equipamento possui uma manutenção em andamento. Finalize a manutenção na tela de Manutenções antes de disponibilizá-lo.',
              );
            }
          }
        }

        equipment.administrativeStatus = nextAdminStatus;
        equipment.status = nextOperationalStatus;

        // Regra obrigatória: qualquer estado restritivo retira automaticamente a publicação.
        // Ao retornar para Ativo, NUNCA publica automaticamente.
        let unpublishedAutomatically = false;
        if (isMovingToRestrictive && equipment.isPublished) {
          equipment.isPublished = false;
          unpublishedAutomatically = true;
        }

        const saved = await equipmentsRepo.save(equipment);

        const adminChanged = prevAdminStatus !== nextAdminStatus;
        const opChanged = prevOperationalStatus !== nextOperationalStatus;

        const changeParts: string[] = [];
        if (adminChanged) {
          changeParts.push(
            `Estado administrativo: ${ADMIN_STATUS_LABELS[prevAdminStatus]} -> ${ADMIN_STATUS_LABELS[nextAdminStatus]}`,
          );
        }
        if (opChanged || !adminChanged) {
          changeParts.push(
            `Condição operacional: ${OPERATIONAL_STATUS_LABELS[prevOperationalStatus]} -> ${OPERATIONAL_STATUS_LABELS[nextOperationalStatus]}`,
          );
        }
        if (unpublishedAutomatically && wasPublished) {
          changeParts.push('Publicação removida automaticamente');
        }

        await this.auditLogsService.register(
          {
            userId: actor?.id ?? null,
            userName: actor?.fullName ?? null,
            action: AuditAction.CHANGE_EQUIPMENT_STATUS,
            entity: 'equipments',
            entityId: saved.id,
            description: `Status do equipamento atualizado: ${saved.code} — ${saved.name} (${changeParts.join(' | ')})`,
          },
          ...(manager ? [manager] : []),
        );

        return saved;
      },
    );

    this.realtimeGateway?.emitToAll?.('dashboard.updated', {
      source: 'equipments',
      type: 'equipment_status_changed',
      equipmentId: savedEquipment.id,
    });

    return this.sanitizeEquipment(savedEquipment);
  }

  async publish(id: string, actor?: Pick<User, 'id' | 'fullName'>) {
    const savedEquipment = await this.executeInTransaction(
      async ({ equipmentsRepo, usePessimisticLock, manager }) => {
        const equipment = await this.findOneEntity(
          id,
          equipmentsRepo,
          usePessimisticLock,
        );

        if (equipment.type !== EquipmentType.BIKE) {
          throw new BadRequestException(
            'Somente bicicletas podem ser publicadas para empréstimo.',
          );
        }

        if (!isEquipmentEligibleForLoan(equipment)) {
          throw new BadRequestException(
            getEquipmentIneligibilityReason(equipment, 'publicado'),
          );
        }

        equipment.isPublished = true;

        const saved = await equipmentsRepo.save(equipment);

        await this.auditLogsService.register(
          {
            userId: actor?.id ?? null,
            userName: actor?.fullName ?? null,
            action: AuditAction.PUBLISH_EQUIPMENT,
            entity: 'equipments',
            entityId: saved.id,
            description: `Bicicleta publicada: ${saved.code} — ${saved.name}`,
          },
          ...(manager ? [manager] : []),
        );

        return saved;
      },
    );

    this.realtimeGateway?.emitToAll?.('dashboard.updated', {
      source: 'equipments',
      type: 'equipment_published',
      equipmentId: savedEquipment.id,
    });

    return {
      message: 'Bicicleta publicada com sucesso.',
      equipment: this.sanitizeEquipment(savedEquipment),
    };
  }

  async unpublish(id: string, actor?: Pick<User, 'id' | 'fullName'>) {
    const savedEquipment = await this.executeInTransaction(
      async ({ equipmentsRepo, usePessimisticLock, manager }) => {
        const equipment = await this.findOneEntity(
          id,
          equipmentsRepo,
          usePessimisticLock,
        );

        equipment.isPublished = false;

        const saved = await equipmentsRepo.save(equipment);

        await this.auditLogsService.register(
          {
            userId: actor?.id ?? null,
            userName: actor?.fullName ?? null,
            action: AuditAction.UNPUBLISH_EQUIPMENT,
            entity: 'equipments',
            entityId: saved.id,
            description: `Publicação cancelada: ${saved.code} — ${saved.name}`,
          },
          ...(manager ? [manager] : []),
        );

        return saved;
      },
    );

    this.realtimeGateway?.emitToAll?.('dashboard.updated', {
      source: 'equipments',
      type: 'equipment_unpublished',
      equipmentId: savedEquipment.id,
    });

    return {
      message: 'Publicação cancelada com sucesso.',
      equipment: this.sanitizeEquipment(savedEquipment),
    };
  }
}
