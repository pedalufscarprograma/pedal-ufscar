import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

import { OperatingHour } from './operating-hour.entity';

@Entity('operating_hour_periods')
@Index('idx_operating_hour_periods_hour_order', [
  'operatingHourId',
  'sortOrder',
  'openTime',
])
@Check('CHK_operating_hour_periods_range', '"open_time" < "close_time"')
export class OperatingHourPeriod {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @ManyToOne(() => OperatingHour, (hour) => hour.periods, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({
    name: 'operating_hour_id',
    foreignKeyConstraintName: 'FK_operating_hour_periods_operating_hour',
  })
  operatingHour!: OperatingHour;

  @Column({
    name: 'operating_hour_id',
    type: 'uuid',
  })
  operatingHourId!: string;

  @Column({
    name: 'open_time',
    type: 'varchar',
    length: 5,
  })
  openTime!: string;

  @Column({
    name: 'close_time',
    type: 'varchar',
    length: 5,
  })
  closeTime!: string;

  @Column({
    name: 'sort_order',
    type: 'int',
    default: 0,
  })
  sortOrder!: number;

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
