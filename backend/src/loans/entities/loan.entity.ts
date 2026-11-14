import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

import { Equipment } from '../../equipments/entities/equipment.entity';
import { User } from '../../users/entities/user.entity';

export enum LoanStatus {
  ACTIVE = 'active',
  RETURNED = 'returned',
  LATE = 'late',
  LOST = 'lost',
  DAMAGED = 'damaged',
  CANCELLED = 'cancelled',
}

@Entity('loans')
export class Loan {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @ManyToOne(() => User, { eager: true, nullable: false })
  user!: User;

  // Bicicleta principal
  @ManyToOne(() => Equipment, {
    eager: true,
    nullable: false,
  })
  equipment!: Equipment;

  // Capacete entregue junto (nullable para compatibilidade com empréstimos antigos)
  @ManyToOne(() => Equipment, {
    eager: true,
    nullable: true,
  })
  helmet!: Equipment | null;

  // Trava entregue junto (nullable para compatibilidade com empréstimos antigos)
  @ManyToOne(() => Equipment, {
    eager: true,
    nullable: true,
  })
  lock!: Equipment | null;

  // Operador/administrador responsável pela entrega na retirada
  @ManyToOne(() => User, {
    eager: true,
    nullable: true,
    onDelete: 'SET NULL',
  })
  @JoinColumn({
    name: 'delivered_by_id',
    foreignKeyConstraintName: 'FK_loans_delivered_by_user',
  })
  deliveredBy!: User | null;

  // Operador/administrador responsável pelo recebimento na devolução
  @ManyToOne(() => User, {
    eager: true,
    nullable: true,
    onDelete: 'SET NULL',
  })
  @JoinColumn({
    name: 'returned_by_id',
    foreignKeyConstraintName: 'FK_loans_returned_by_user',
  })
  returnedBy!: User | null;

  @Column({
    name: 'loan_date',
    type: 'timestamp',
  })
  loanDate!: Date;

  @Column({
    name: 'expected_return_date',
    type: 'timestamp',
  })
  expectedReturnDate!: Date;

  @Column({
    name: 'return_date',
    type: 'timestamp',
    nullable: true,
  })
  returnDate!: Date | null;

  @Column({
    type: 'enum',
    enum: LoanStatus,
    default: LoanStatus.ACTIVE,
  })
  status!: LoanStatus;

  @Column({
    type: 'text',
    nullable: true,
  })
  purpose!: string | null;

  @Column({
    type: 'text',
    nullable: true,
  })
  notes!: string | null;

  @Column({
    name: 'return_notes',
    type: 'text',
    nullable: true,
  })
  returnNotes!: string | null;

  @Column({
    name: 'responsibility_term_accepted',
    type: 'boolean',
    default: false,
  })
  responsibilityTermAccepted!: boolean;

  @Column({
    name: 'responsibility_term_accepted_at',
    type: 'timestamp',
    nullable: true,
  })
  responsibilityTermAcceptedAt!: Date | null;

  @Column({
    name: 'responsibility_term_text',
    type: 'text',
    nullable: true,
    select: false,
  })
  responsibilityTermText!: string | null;

  @Column({
    name: 'signature_image',
    type: 'text',
    nullable: true,
    select: false,
  })
  signatureImage!: string | null;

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
