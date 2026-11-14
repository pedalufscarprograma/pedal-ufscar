import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { AuditAction } from '../audit-logs/entities/audit-log.entity';
import { CloudinaryService } from '../cloudinary/cloudinary.service';
import { User } from '../users/entities/user.entity';

import { CreateEquipmentDto } from './dto/create-equipment.dto';

import {
  Equipment,
  EquipmentStatus,
  EquipmentType,
} from './entities/equipment.entity';

export const BIKE_IDENTIFIER_REGEX = /^B-\d+$/;

@Injectable()
export class EquipmentsService {
  constructor(
    @InjectRepository(Equipment)
    private readonly equipmentsRepository: Repository<Equipment>,

    private readonly auditLogsService: AuditLogsService,

    private readonly cloudinaryService: CloudinaryService,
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
    return safe as Equipment;
  }

  private async findOneEntity(id: string) {
    const equipment =
      await this.equipmentsRepository.findOne({
        where: { id },
      });

    if (!equipment) {
      throw new NotFoundException(
        'Equipamento não encontrado.',
      );
    }

    return equipment;
  }

  async create(
    createEquipmentDto: CreateEquipmentDto,
    actor?: Pick<User, 'id' | 'fullName'>,
  ) {
    const normalizedCode = (createEquipmentDto.code || '').trim();

    if (!normalizedCode) {
      throw new BadRequestException(
        'O código do equipamento é obrigatório.',
      );
    }

    if (createEquipmentDto.type === EquipmentType.BIKE) {
      this.validateBikeCode(normalizedCode);
    }

    const existingEquipment =
      await this.equipmentsRepository.findOne({
        where: {
          code: normalizedCode,
        },
      });

    if (existingEquipment) {
      throw new BadRequestException(
        'Já existe um equipamento com este código.',
      );
    }

    const equipment = this.equipmentsRepository.create({
      type: createEquipmentDto.type,
      code: normalizedCode,
      name: createEquipmentDto.name,
      description: createEquipmentDto.description || null,
      photoUrl: createEquipmentDto.photoUrl || null,
      photoPublicId: createEquipmentDto.photoPublicId || null,
      notes: createEquipmentDto.notes || null,
      status: EquipmentStatus.AVAILABLE,
      isPublished: false,
    });

    const savedEquipment =
      await this.equipmentsRepository.save(equipment);

    await this.auditLogsService.register({
      userId: actor?.id ?? null,
      userName: actor?.fullName ?? null,
      action: AuditAction.CREATE_EQUIPMENT,
      entity: 'equipments',
      entityId: savedEquipment.id,
      description: `Equipamento cadastrado: ${savedEquipment.code} — ${savedEquipment.name}`,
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
      .filter(
        (bike) => !EquipmentsService.isValidBikeCode(bike.code),
      )
      .map((item) => this.sanitizeEquipment(item));
  }

  async findAvailable() {
    const list = await this.equipmentsRepository.find({
      where: {
        type: EquipmentType.BIKE,
        status: EquipmentStatus.AVAILABLE,
        isPublished: true,
      },
      order: {
        createdAt: 'DESC',
      },
    });
    return list.map((item) => this.sanitizeEquipment(item));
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
    const rawEquipment =
      await this.equipmentsRepository.findOne({
        where: { id },
      });
    const equipment = rawEquipment ?? (await this.findOne(id));

    const nextType = updateEquipmentDto.type ?? equipment.type;
    const nextCode =
      updateEquipmentDto.code !== undefined
        ? updateEquipmentDto.code.trim()
        : equipment.code;

    const isChangingCode =
      updateEquipmentDto.code !== undefined &&
      nextCode !== equipment.code;
    const isChangingTypeToBike =
      nextType === EquipmentType.BIKE &&
      equipment.type !== EquipmentType.BIKE;

    if (
      nextType === EquipmentType.BIKE &&
      (isChangingCode ||
        isChangingTypeToBike ||
        updateEquipmentDto.code !== undefined)
    ) {
      this.validateBikeCode(nextCode);
    }

    if (nextCode && nextCode !== equipment.code) {
      const existingEquipment =
        await this.equipmentsRepository.findOne({
          where: {
            code: nextCode,
          },
        });

      if (
        existingEquipment &&
        existingEquipment.id !== equipment.id
      ) {
        throw new BadRequestException(
          'Já existe outro equipamento com este código.',
        );
      }
    }

    const oldPhotoPublicId = equipment.photoPublicId;

    const isReplacingPhoto =
      updateEquipmentDto.photoPublicId !== undefined &&
      updateEquipmentDto.photoPublicId !==
        equipment.photoPublicId;

    Object.assign(equipment, {
      type: nextType,
      code: nextCode,
      name:
        updateEquipmentDto.name ??
        equipment.name,
      description:
        updateEquipmentDto.description !== undefined
          ? updateEquipmentDto.description || null
          : equipment.description,
      photoUrl:
        updateEquipmentDto.photoUrl !== undefined
          ? updateEquipmentDto.photoUrl || null
          : equipment.photoUrl,
      photoPublicId:
        updateEquipmentDto.photoPublicId !== undefined
          ? updateEquipmentDto.photoPublicId || null
          : equipment.photoPublicId,
      notes:
        updateEquipmentDto.notes !== undefined
          ? updateEquipmentDto.notes || null
          : equipment.notes,
    });

    const savedEquipment =
      await this.equipmentsRepository.save(equipment);

    if (
      isReplacingPhoto &&
      oldPhotoPublicId &&
      oldPhotoPublicId !== savedEquipment.photoPublicId
    ) {
      await this.cloudinaryService.deleteFile(
        oldPhotoPublicId,
        'image',
      );
    }

    await this.auditLogsService.register({
      userId: actor?.id ?? null,
      userName: actor?.fullName ?? null,
      action: AuditAction.UPDATE_EQUIPMENT,
      entity: 'equipments',
      entityId: savedEquipment.id,
      description: `Equipamento atualizado: ${savedEquipment.code} — ${savedEquipment.name}`,
    });

    return this.sanitizeEquipment(savedEquipment);
  }

  async updateStatus(
    id: string,
    status: EquipmentStatus,
    actor?: Pick<User, 'id' | 'fullName'>,
  ) {
    if (!Object.values(EquipmentStatus).includes(status)) {
      throw new BadRequestException(
        'Status de equipamento inválido.',
      );
    }

    const equipment = await this.findOneEntity(id);

    equipment.status = status;

    const savedEquipment =
      await this.equipmentsRepository.save(equipment);

    await this.auditLogsService.register({
      userId: actor?.id ?? null,
      userName: actor?.fullName ?? null,
      action: AuditAction.CHANGE_EQUIPMENT_STATUS,
      entity: 'equipments',
      entityId: savedEquipment.id,
      description: `Status do equipamento atualizado: ${savedEquipment.code} — ${savedEquipment.name} para ${status}`,
    });

    return this.sanitizeEquipment(savedEquipment);
  }

  async publish(
    id: string,
    actor?: Pick<User, 'id' | 'fullName'>,
  ) {
    const equipment = await this.findOneEntity(id);

    if (equipment.type !== EquipmentType.BIKE) {
      throw new BadRequestException(
        'Somente bicicletas podem ser publicadas para empréstimo.',
      );
    }

    if (
      equipment.status !==
      EquipmentStatus.AVAILABLE
    ) {
      throw new BadRequestException(
        'Somente bicicletas disponíveis podem ser publicadas.',
      );
    }

    equipment.isPublished = true;

    const savedEquipment =
      await this.equipmentsRepository.save(equipment);

    await this.auditLogsService.register({
      userId: actor?.id ?? null,
      userName: actor?.fullName ?? null,
      action: AuditAction.PUBLISH_EQUIPMENT,
      entity: 'equipments',
      entityId: savedEquipment.id,
      description: `Bicicleta publicada: ${savedEquipment.code} — ${savedEquipment.name}`,
    });

    return {
      message: 'Bicicleta publicada com sucesso.',
      equipment: this.sanitizeEquipment(savedEquipment),
    };
  }

  async unpublish(
    id: string,
    actor?: Pick<User, 'id' | 'fullName'>,
  ) {
    const equipment = await this.findOneEntity(id);

    equipment.isPublished = false;

    const savedEquipment =
      await this.equipmentsRepository.save(equipment);

    await this.auditLogsService.register({
      userId: actor?.id ?? null,
      userName: actor?.fullName ?? null,
      action: AuditAction.UNPUBLISH_EQUIPMENT,
      entity: 'equipments',
      entityId: savedEquipment.id,
      description: `Publicação cancelada: ${savedEquipment.code} — ${savedEquipment.name}`,
    });

    return {
      message: 'Publicação cancelada com sucesso.',
      equipment: this.sanitizeEquipment(savedEquipment),
    };
  }
}
