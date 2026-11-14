import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from 'typeorm';

export enum AuditAction {
  CREATE_USER = 'CREATE_USER',
  UPDATE_USER = 'UPDATE_USER',
  APPROVE_USER = 'APPROVE_USER',
  SUSPEND_USER = 'SUSPEND_USER',
  BLOCK_USER = 'BLOCK_USER',
  CANCEL_USER = 'CANCEL_USER',
  DELETE_USER = 'DELETE_USER',

  ACCEPT_TERMS = 'ACCEPT_TERMS',

  CREATE_EQUIPMENT = 'CREATE_EQUIPMENT',
  UPDATE_EQUIPMENT = 'UPDATE_EQUIPMENT',
  CHANGE_EQUIPMENT_STATUS = 'CHANGE_EQUIPMENT_STATUS',
  PUBLISH_EQUIPMENT = 'PUBLISH_EQUIPMENT',
  UNPUBLISH_EQUIPMENT = 'UNPUBLISH_EQUIPMENT',

  CREATE_LOAN_REQUEST = 'CREATE_LOAN_REQUEST',
  APPROVE_LOAN_REQUEST = 'APPROVE_LOAN_REQUEST',
  REJECT_LOAN_REQUEST = 'REJECT_LOAN_REQUEST',
  CANCEL_LOAN_REQUEST = 'CANCEL_LOAN_REQUEST',
  EXPIRE_LOAN_REQUEST = 'EXPIRE_LOAN_REQUEST',
  CONVERT_LOAN_REQUEST = 'CONVERT_LOAN_REQUEST',

  CREATE_LOAN = 'CREATE_LOAN',
  RETURN_LOAN = 'RETURN_LOAN',
  SIGN_LOAN_TERM = 'SIGN_LOAN_TERM',
  MARK_LOAN_LOST = 'MARK_LOAN_LOST',
  MARK_LOAN_DAMAGED = 'MARK_LOAN_DAMAGED',
  EXPIRE_LOAN = 'EXPIRE_LOAN',

  REQUEST_LOAN_RENEWAL = 'REQUEST_LOAN_RENEWAL',
  APPROVE_LOAN_RENEWAL = 'APPROVE_LOAN_RENEWAL',
  REJECT_LOAN_RENEWAL = 'REJECT_LOAN_RENEWAL',

  CREATE_MAINTENANCE = 'CREATE_MAINTENANCE',
  UPDATE_MAINTENANCE = 'UPDATE_MAINTENANCE',
  FINISH_MAINTENANCE = 'FINISH_MAINTENANCE',

  CREATE_LOST_REPORT = 'CREATE_LOST_REPORT',
  REVIEW_LOST_REPORT = 'REVIEW_LOST_REPORT',
  REJECT_LOST_REPORT = 'REJECT_LOST_REPORT',

  UPDATE_SETTING = 'UPDATE_SETTING',
  UPDATE_OPERATING_HOURS = 'UPDATE_OPERATING_HOURS',
}

@Entity('audit_logs')
export class AuditLog {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({
    name: 'user_id',
    type: 'uuid',
    nullable: true,
  })
  userId!: string | null;

  @Column({
    name: 'user_name',
    type: 'varchar',
    length: 150,
    nullable: true,
  })
  userName!: string | null;

  @Column({
    type: 'enum',
    enum: AuditAction,
  })
  action!: AuditAction;

  @Column({
    type: 'varchar',
    length: 80,
  })
  entity!: string;

  @Column({
    name: 'entity_id',
    type: 'uuid',
    nullable: true,
  })
  entityId!: string | null;

  @Column({
    type: 'text',
  })
  description!: string;

  @Column({
    type: 'varchar',
    length: 30,
    default: 'SUCCESS',
  })
  result!: string;

  @CreateDateColumn({
    name: 'created_at',
    type: 'timestamptz',
  })
  createdAt!: Date;
}
