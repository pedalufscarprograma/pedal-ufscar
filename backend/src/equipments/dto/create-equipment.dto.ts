import { IsBoolean, IsEnum, IsOptional, IsString } from 'class-validator';

import {
  EquipmentAdministrativeStatus,
  EquipmentStatus,
  EquipmentType,
} from '../entities/equipment.entity';

export class CreateEquipmentDto {
  @IsEnum(EquipmentType)
  type!: EquipmentType;

  @IsString()
  code!: string;

  @IsString()
  name!: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsString()
  photoUrl?: string | null;

  @IsOptional()
  @IsString()
  photoPublicId?: string | null;

  @IsOptional()
  @IsBoolean()
  removePhoto?: boolean;

  @IsOptional()
  @IsEnum(EquipmentAdministrativeStatus)
  administrativeStatus?: EquipmentAdministrativeStatus;

  @IsOptional()
  @IsEnum(EquipmentStatus)
  status?: EquipmentStatus;

  @IsOptional()
  @IsString()
  notes?: string;
}
