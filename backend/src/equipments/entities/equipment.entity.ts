import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

export enum EquipmentType {
  BIKE = 'bike',
  HELMET = 'helmet',
  LOCK = 'lock',
  KEY = 'key',
}

export enum EquipmentStatus {
  AVAILABLE = 'available',
  LOANED = 'loaned',
  MAINTENANCE = 'maintenance',
  LOST = 'lost',
  DAMAGED = 'damaged',
  INACTIVE = 'inactive',
}

export enum EquipmentAdministrativeStatus {
  ACTIVE = 'active',
  IN_STORAGE = 'in_storage',
  INTERNAL_USE = 'internal_use',
  INACTIVE = 'inactive',
}

export function getEffectiveAdministrativeStatus(
  equipment?: Partial<Equipment> | null,
): EquipmentAdministrativeStatus {
  if (!equipment) {
    return EquipmentAdministrativeStatus.ACTIVE;
  }
  if (equipment.administrativeStatus) {
    return equipment.administrativeStatus;
  }
  if (equipment.status === EquipmentStatus.INACTIVE) {
    return EquipmentAdministrativeStatus.INACTIVE;
  }
  return EquipmentAdministrativeStatus.ACTIVE;
}

export function isRestrictiveAdministrativeStatus(
  status?: EquipmentAdministrativeStatus | null,
): boolean {
  return (
    status === EquipmentAdministrativeStatus.IN_STORAGE ||
    status === EquipmentAdministrativeStatus.INTERNAL_USE ||
    status === EquipmentAdministrativeStatus.INACTIVE
  );
}

export function isRestrictiveOperationalStatus(
  status?: EquipmentStatus | null,
): boolean {
  return (
    status === EquipmentStatus.MAINTENANCE ||
    status === EquipmentStatus.LOST ||
    status === EquipmentStatus.DAMAGED ||
    status === EquipmentStatus.INACTIVE
  );
}

export function isEquipmentEligibleForLoan(
  equipment?: Partial<Equipment> | null,
): boolean {
  if (!equipment) {
    return false;
  }
  const adminStatus = getEffectiveAdministrativeStatus(equipment);
  return (
    adminStatus === EquipmentAdministrativeStatus.ACTIVE &&
    equipment.status === EquipmentStatus.AVAILABLE
  );
}

export function getEquipmentIneligibilityReason(
  equipment?: Partial<Equipment> | null,
  actionLabel = 'emprestado',
): string {
  if (!equipment) {
    return 'Equipamento não encontrado.';
  }

  const adminStatus = getEffectiveAdministrativeStatus(equipment);

  if (adminStatus === EquipmentAdministrativeStatus.IN_STORAGE) {
    return `Este equipamento está Em depósito e não pode ser ${actionLabel}.`;
  }

  if (adminStatus === EquipmentAdministrativeStatus.INTERNAL_USE) {
    return `Este equipamento está reservado para Uso interno da equipe e não pode ser ${actionLabel}.`;
  }

  if (
    adminStatus === EquipmentAdministrativeStatus.INACTIVE ||
    equipment.status === EquipmentStatus.INACTIVE
  ) {
    return `Este equipamento está Inativo e não pode ser ${actionLabel}.`;
  }

  if (equipment.status === EquipmentStatus.LOANED) {
    return `Este equipamento já está emprestado e não pode ser ${actionLabel}.`;
  }

  if (equipment.status === EquipmentStatus.MAINTENANCE) {
    return `Este equipamento está em manutenção e não pode ser ${actionLabel}.`;
  }

  if (equipment.status === EquipmentStatus.DAMAGED) {
    return `Este equipamento está danificado e não pode ser ${actionLabel}.`;
  }

  if (equipment.status === EquipmentStatus.LOST) {
    return `Este equipamento está registrado como perdido e não pode ser ${actionLabel}.`;
  }

  return `Este equipamento não está elegível para ser ${actionLabel}.`;
}

@Entity('equipments')
export class Equipment {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({
    type: 'enum',
    enum: EquipmentType,
  })
  type!: EquipmentType;

  @Column({
    type: 'varchar',
    length: 50,
    unique: true,
  })
  code!: string;

  @Column({
    type: 'varchar',
    length: 150,
  })
  name!: string;

  @Column({
    type: 'text',
    nullable: true,
  })
  description!: string | null;

  @Column({
    name: 'photo_url',
    type: 'text',
    nullable: true,
  })
  photoUrl!: string | null;

  @Column({
    name: 'photo_public_id',
    type: 'text',
    nullable: true,
  })
  photoPublicId!: string | null;

  @Column({
    name: 'administrative_status',
    type: 'enum',
    enum: EquipmentAdministrativeStatus,
    default: EquipmentAdministrativeStatus.ACTIVE,
  })
  administrativeStatus!: EquipmentAdministrativeStatus;

  @Column({
    type: 'enum',
    enum: EquipmentStatus,
    default: EquipmentStatus.AVAILABLE,
  })
  status!: EquipmentStatus;

  @Column({
    name: 'is_published',
    type: 'boolean',
    default: false,
  })
  isPublished!: boolean;

  @Column({
    type: 'text',
    nullable: true,
  })
  notes!: string | null;

  @CreateDateColumn({
    name: 'created_at',
    type: 'timestamptz',
  })
  createdAt!: Date;

  @UpdateDateColumn({
    name: 'updated_at',
    type: 'timestamptz',
  })
  updatedAt!: Date;
}
