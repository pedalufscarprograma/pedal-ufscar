import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';

import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, LessThan, Repository } from 'typeorm';

import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { AuditAction } from '../audit-logs/entities/audit-log.entity';

import { CreateLoanDto } from './dto/create-loan.dto';
import { ReturnLoanDto } from './dto/return-loan.dto';
import { SignLoanTermDto } from './dto/sign-loan-term.dto';

import { Loan, LoanStatus } from './entities/loan.entity';

import {
  LoanRenewal,
  LoanRenewalStatus,
} from './entities/loan-renewal.entity';

import { User, UserStatus, UserType } from '../users/entities/user.entity';

import {
  Equipment,
  EquipmentStatus,
  EquipmentType,
  getEquipmentIneligibilityReason,
  isEquipmentEligibleForLoan,
  isRestrictiveOperationalStatus,
} from '../equipments/entities/equipment.entity';

import { Setting } from '../settings/entities/setting.entity';
import { NotificationsService } from '../notifications/notifications.service';
import { OperatingHoursService } from '../operating-hours/operating-hours.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';

@Injectable()
export class LoansService {
  constructor(
    @InjectRepository(Loan)
    private readonly loansRepository: Repository<Loan>,

    @InjectRepository(LoanRenewal)
    private readonly loanRenewalsRepository: Repository<LoanRenewal>,

    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,

    @InjectRepository(Equipment)
    private readonly equipmentsRepository: Repository<Equipment>,

    @InjectRepository(Setting)
    private readonly settingsRepository: Repository<Setting>,

    private readonly auditLogsService: AuditLogsService,

    private readonly notificationsService: NotificationsService,

    private readonly operatingHoursService: OperatingHoursService,

    private readonly realtimeGateway: RealtimeGateway,

    @Optional()
    private readonly dataSource?: DataSource,
  ) {}

  private sanitizeNestedUser(user?: User | null) {
    if (!user) return user;
    const {
      passwordHash: _passwordHash,
      photoPublicId: _photoPublicId,
      pendingCpf: _pendingCpf,
      pendingRg: _pendingRg,
      pendingBirthDate: _pendingBirthDate,
      pendingUfscarNumber: _pendingUfscarNumber,
      ...safeUser
    } = user as any;
    return safeUser as User;
  }

  private sanitizeUserForLoanList(user?: User | null) {
    if (!user) return user;
    return {
      id: user.id,
      fullName: user.fullName,
      email: user.email,
      status: user.status,
      photoUrl: user.photoUrl ?? null,
      ufscarNumber: user.ufscarNumber ?? null,
      userType: user.userType,
      courseOrDepartment: user.courseOrDepartment ?? null,
      phone: user.phone ?? null,
    } as User;
  }

  private sanitizeStaffUser(user?: User | null) {
    if (!user) return user;
    return {
      id: user.id,
      fullName: user.fullName,
      email: user.email,
      userType: user.userType,
    } as User;
  }

  private sanitizeEquipmentForList(equipment?: Equipment | null) {
    if (!equipment) return equipment;
    return {
      id: equipment.id,
      code: equipment.code,
      name: equipment.name,
      type: equipment.type,
      status: equipment.status,
      photoUrl: equipment.photoUrl ?? null,
    } as Equipment;
  }

  private sanitizeLoanForList(loan: Loan): Loan {
    if (!loan) return loan;
    const {
      signatureImage: _signatureImage,
      responsibilityTermText: _responsibilityTermText,
      ...rest
    } = loan as any;

    if (rest.user) {
      rest.user = this.sanitizeUserForLoanList(rest.user);
    }
    if (rest.deliveredBy) {
      rest.deliveredBy = this.sanitizeStaffUser(rest.deliveredBy);
    }
    if (rest.returnedBy) {
      rest.returnedBy = this.sanitizeStaffUser(rest.returnedBy);
    }
    if (rest.equipment) {
      rest.equipment = this.sanitizeEquipmentForList(rest.equipment);
    }
    if (rest.helmet) {
      rest.helmet = this.sanitizeEquipmentForList(rest.helmet);
    }
    if (rest.lock) {
      rest.lock = this.sanitizeEquipmentForList(rest.lock);
    }

    return rest as Loan;
  }

  private sanitizeRenewalForList(renewal: LoanRenewal): LoanRenewal {
    if (!renewal) return renewal;
    const clone = { ...(renewal as any) };
    if (clone.loan) {
      clone.loan = this.sanitizeLoanForList(clone.loan);
    }
    if (clone.requestedBy) {
      clone.requestedBy = this.sanitizeUserForLoanList(clone.requestedBy);
    }
    if (clone.reviewedBy) {
      clone.reviewedBy = this.sanitizeStaffUser(clone.reviewedBy);
    }
    return clone as LoanRenewal;
  }

  private sanitizeLoanDetail(loan: Loan): Loan {
    if (!loan) return loan;
    const clone = { ...(loan as any) };
    if (clone.user) {
      clone.user = this.sanitizeNestedUser(clone.user);
    }
    if (clone.deliveredBy) {
      clone.deliveredBy = this.sanitizeStaffUser(clone.deliveredBy);
    }
    if (clone.returnedBy) {
      clone.returnedBy = this.sanitizeStaffUser(clone.returnedBy);
    }
    if (clone.equipment) {
      clone.equipment = this.sanitizeEquipmentForList(clone.equipment);
    }
    if (clone.helmet) {
      clone.helmet = this.sanitizeEquipmentForList(clone.helmet);
    }
    if (clone.lock) {
      clone.lock = this.sanitizeEquipmentForList(clone.lock);
    }
    return clone as Loan;
  }

  private async getMaxLoanHours() {
    const setting = await this.settingsRepository.findOne({
      where: {
        key: 'max_loan_hours',
      },
    });

    return Number(setting?.value || 24);
  }

  private notifyAdminsAboutUserRequest(payload?: any) {
    this.realtimeGateway.emitToAdmins(
      'loan-renewals.updated',
      payload || {},
    );

    this.realtimeGateway.emitToAdmins(
      'admin.notification.sound',
      payload || {
        type: 'renewal_requested',
        title: 'Nova solicitação de renovação',
      },
    );
  }

  private notifyUserAboutAdminDecision(
    userId: string,
    payload?: any,
  ) {
    this.realtimeGateway.emitToUser(
      userId,
      'loan-renewals.updated',
      payload || {},
    );

    this.realtimeGateway.emitToUser(
      userId,
      'user.notification.sound',
      payload || {},
    );
  }

  private async executeInTransaction<T>(
    callback: (repos: {
      loansRepo: Repository<Loan>;
      equipmentsRepo: Repository<Equipment>;
      usersRepo: Repository<User>;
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
      return this.dataSource.transaction(
        async (manager: EntityManager) => {
          return callback({
            loansRepo: manager.getRepository(Loan),
            equipmentsRepo: manager.getRepository(Equipment),
            usersRepo: manager.getRepository(User),
            usePessimisticLock: true,
            manager,
          });
        },
      );
    }

    return callback({
      loansRepo: this.loansRepository,
      equipmentsRepo: this.equipmentsRepository,
      usersRepo: this.usersRepository,
      usePessimisticLock: false,
      manager: undefined,
    });
  }

  async monitorLoans() {
    const now = new Date();

    const loans = await this.loansRepository.find({
      where: [
        { status: LoanStatus.ACTIVE },
        { status: LoanStatus.LATE },
      ],
    });

    for (const loan of loans) {
      const diffMs =
        loan.expectedReturnDate.getTime() - now.getTime();

      const diffHours = diffMs / (1000 * 60 * 60);

      if (
        loan.status === LoanStatus.ACTIVE &&
        diffHours <= 24 &&
        diffHours > 23
      ) {
        await this.notificationsService.createWarning(
          loan.user.id,
          'Prazo de devolução próximo',
          `A bicicleta ${loan.equipment.code} deverá ser devolvida nas próximas 24 horas.`,
        );
      }

      if (
        loan.status === LoanStatus.ACTIVE &&
        loan.expectedReturnDate < now
      ) {
        loan.status = LoanStatus.LATE;

        await this.loansRepository.save(loan);

        await this.auditLogsService.register({
          userId: null,
          userName: 'Sistema',
          action: AuditAction.EXPIRE_LOAN,
          entity: 'loans',
          entityId: loan.id,
          description: `Empréstimo da bicicleta ${loan.equipment.code} — ${loan.equipment.name} para ${loan.user.fullName} marcado automaticamente como atrasado após expiração do prazo.`,
        });

        const lateMessage = `O prazo de devolução da bicicleta ${loan.equipment.code} expirou.`;

        await this.notificationsService.createWarning(
          loan.user.id,
          'Empréstimo atrasado',
          lateMessage,
        );

        this.notifyUserAboutAdminDecision(loan.user.id, {
          type: 'loan_late',
          title: 'Empréstimo atrasado',
          message: lateMessage,
        });
      }

      if (
        loan.status === LoanStatus.LATE &&
        loan.user.status !== UserStatus.SUSPENDED &&
        now.getTime() -
          loan.expectedReturnDate.getTime() >
          3 * 24 * 60 * 60 * 1000
      ) {
        loan.user.status = UserStatus.SUSPENDED;

        await this.usersRepository.save(loan.user);

        await this.auditLogsService.register({
          userId: null,
          userName: 'Sistema',
          action: AuditAction.SUSPEND_USER,
          entity: 'users',
          entityId: loan.user.id,
          description: `Usuário suspenso automaticamente por atraso superior a 3 dias na devolução da bicicleta ${loan.equipment.code}: ${loan.user.fullName} (${loan.user.email})`,
        });

        const suspendedMessage =
          'Seu cadastro foi suspenso devido a atraso superior a 3 dias na devolução da bicicleta.';

        await this.notificationsService.createWarning(
          loan.user.id,
          'Cadastro suspenso',
          suspendedMessage,
        );

        this.notifyUserAboutAdminDecision(loan.user.id, {
          type: 'user_suspended_late_loan',
          title: 'Cadastro suspenso por atraso',
          message: suspendedMessage,
        });
      }
    }
  }

  private async updateLateLoans() {
    const now = new Date();

    const activeLoans = await this.loansRepository.find({
      where: {
        status: LoanStatus.ACTIVE,
        expectedReturnDate: LessThan(now),
      },
      loadEagerRelations: false,
      relations: {
        user: true,
        equipment: true,
      },
    });

    const lateLoans = activeLoans.filter(
      (loan) => loan.expectedReturnDate < now,
    );

    for (const loan of lateLoans) {
      loan.status = LoanStatus.LATE;
      await this.loansRepository.save(loan);

      await this.auditLogsService.register({
        userId: null,
        userName: 'Sistema',
        action: AuditAction.EXPIRE_LOAN,
        entity: 'loans',
        entityId: loan.id,
        description: `Empréstimo da bicicleta ${loan.equipment?.code || ''} — ${loan.equipment?.name || ''} para ${loan.user?.fullName || ''} marcado automaticamente como atrasado.`,
      });
    }
  }

  async create(createLoanDto: CreateLoanDto, actor?: User) {
    const trimmedPurpose = createLoanDto.purpose?.trim();

    if (!trimmedPurpose) {
      throw new BadRequestException(
        'Informe a finalidade do empréstimo.',
      );
    }

    const helmetId = createLoanDto.helmetId?.trim();
    const lockId = createLoanDto.lockId?.trim();

    if (!helmetId) {
      throw new BadRequestException(
        'É obrigatório selecionar um capacete disponível para o empréstimo.',
      );
    }

    if (!lockId) {
      throw new BadRequestException(
        'É obrigatório selecionar uma trava disponível para o empréstimo.',
      );
    }

    if (
      createLoanDto.equipmentId === helmetId ||
      createLoanDto.equipmentId === lockId ||
      helmetId === lockId
    ) {
      throw new BadRequestException(
        'A bicicleta, o capacete e a trava devem ser equipamentos distintos.',
      );
    }

    if (!createLoanDto.responsibilityTermAccepted) {
      throw new BadRequestException(
        'É necessário confirmar o termo de responsabilidade.',
      );
    }

    const loanDate = new Date();
    const maxLoanHours = await this.getMaxLoanHours();

    const expectedReturnDate =
      await this.operatingHoursService.calculateValidReturnDate(
        loanDate,
        maxLoanHours,
      );

    const { savedLoan, user, equipment, helmet, lock } =
      await this.executeInTransaction(
        async ({
          loansRepo,
          equipmentsRepo,
          usersRepo,
          usePessimisticLock,
          manager,
        }) => {
          const lockOption = usePessimisticLock
            ? ({ mode: 'pessimistic_write' } as const)
            : undefined;

          const foundUser = await usersRepo.findOne({
            where: { id: createLoanDto.userId },
          });

          if (!foundUser) {
            throw new NotFoundException('Usuário não encontrado.');
          }

          if (foundUser.status !== UserStatus.APPROVED) {
            throw new BadRequestException(
              'Usuário ainda não está aprovado para realizar empréstimos.',
            );
          }

          const activeLoan = await loansRepo.findOne({
            where: {
              user: { id: foundUser.id },
              status: In([LoanStatus.ACTIVE, LoanStatus.LATE]),
            },
          });

          if (activeLoan) {
            throw new BadRequestException(
              'Este usuário já possui empréstimo ativo ou atrasado.',
            );
          }

          const sortedIds = [
            createLoanDto.equipmentId,
            helmetId,
            lockId,
          ].sort();

          const lockedMap = new Map<string, Equipment>();

          for (const eqId of sortedIds) {
            const eq = await equipmentsRepo.findOne({
              where: { id: eqId },
              ...(lockOption ? { lock: lockOption } : {}),
            });
            if (eq) {
              lockedMap.set(eqId, eq);
            }
          }

          const lockedBike = lockedMap.get(createLoanDto.equipmentId);
          const lockedHelmet = lockedMap.get(helmetId);
          const lockedLock = lockedMap.get(lockId);

          if (!lockedBike) {
            throw new NotFoundException('Bicicleta não encontrada.');
          }

          if (lockedBike.type !== EquipmentType.BIKE) {
            throw new BadRequestException(
              'O equipamento principal selecionado não é do tipo bicicleta.',
            );
          }

          if (!isEquipmentEligibleForLoan(lockedBike)) {
            if (lockedBike.status !== EquipmentStatus.AVAILABLE) {
              throw new BadRequestException(
                'Esta bicicleta não está disponível.',
              );
            }
            throw new BadRequestException(
              getEquipmentIneligibilityReason(lockedBike, 'emprestado'),
            );
          }

          if (!lockedHelmet) {
            throw new NotFoundException('Capacete não encontrado.');
          }

          if (lockedHelmet.type !== EquipmentType.HELMET) {
            throw new BadRequestException(
              'O equipamento selecionado para capacete não é do tipo capacete.',
            );
          }

          if (!isEquipmentEligibleForLoan(lockedHelmet)) {
            if (lockedHelmet.status !== EquipmentStatus.AVAILABLE) {
              throw new BadRequestException('Capacete não disponível.');
            }
            throw new BadRequestException(
              `Capacete não disponível. ${getEquipmentIneligibilityReason(lockedHelmet, 'emprestado')}`,
            );
          }

          if (!lockedLock) {
            throw new NotFoundException('Trava não encontrada.');
          }

          if (lockedLock.type !== EquipmentType.LOCK) {
            throw new BadRequestException(
              'O equipamento selecionado para trava não é do tipo trava.',
            );
          }

          if (!isEquipmentEligibleForLoan(lockedLock)) {
            if (lockedLock.status !== EquipmentStatus.AVAILABLE) {
              throw new BadRequestException('Trava não disponível.');
            }
            throw new BadRequestException(
              `Trava não disponível. ${getEquipmentIneligibilityReason(lockedLock, 'emprestado')}`,
            );
          }

          lockedBike.status = EquipmentStatus.LOANED;
          lockedHelmet.status = EquipmentStatus.LOANED;
          lockedLock.status = EquipmentStatus.LOANED;

          await equipmentsRepo.save(lockedBike);
          await equipmentsRepo.save(lockedHelmet);
          await equipmentsRepo.save(lockedLock);

          const loan = loansRepo.create({
            user: foundUser,
            equipment: lockedBike,
            helmet: lockedHelmet,
            lock: lockedLock,
            deliveredBy: actor || null,
            returnedBy: null,
            loanDate,
            expectedReturnDate,
            status: LoanStatus.ACTIVE,
            purpose: trimmedPurpose,
            notes: createLoanDto.notes?.trim() || null,
            responsibilityTermAccepted:
              createLoanDto.responsibilityTermAccepted,
            responsibilityTermAcceptedAt: loanDate,
            responsibilityTermText:
              createLoanDto.responsibilityTermText || null,
            signatureImage: createLoanDto.signatureImage || null,
          });

          const createdLoan = await loansRepo.save(loan);

          await this.auditLogsService.register(
            {
              userId: actor?.id || null,
              userName: actor?.fullName || null,
              action: AuditAction.CREATE_LOAN,
              entity: 'loans',
              entityId: createdLoan.id,
              description: `Empréstimo criado: ${lockedBike.code} — ${lockedBike.name} (Capacete: ${lockedHelmet.code}, Trava: ${lockedLock.code}) para ${foundUser.fullName}. Prazo calculado conforme horário de funcionamento do PEDAL-UFSCar.`,
            },
            ...(manager ? [manager] : []),
          );

          return {
            savedLoan: createdLoan,
            user: foundUser,
            equipment: lockedBike,
            helmet: lockedHelmet,
            lock: lockedLock,
          };
        },
      );

    const createdMessage = `O empréstimo da bicicleta ${equipment.code} — ${equipment.name} (Capacete: ${helmet.code} — ${helmet.name}; Trava: ${lock.code} — ${lock.name}) foi criado. A devolução está prevista para ${expectedReturnDate.toLocaleString('pt-BR')}.`;

    await this.notificationsService.createSuccess(
      user.id,
      'Empréstimo criado',
      createdMessage,
    );

    this.notifyUserAboutAdminDecision(user.id, {
      type: 'loan_created',
      title: 'Empréstimo criado',
      message: createdMessage,
      loanId: savedLoan.id,
      equipmentCode: equipment.code,
      equipmentName: equipment.name,
    });

    this.realtimeGateway.emitToAll?.('dashboard.updated', {
      source: 'loans',
      type: 'loan_created',
      loanId: savedLoan.id,
      equipmentId: equipment.id,
    });

    return this.sanitizeLoanDetail(savedLoan);
  }

  async findAll() {
    await this.updateLateLoans();

    const loans = await this.loansRepository.find({
      order: {
        createdAt: 'DESC',
      },
    });

    return loans.map((loan) => this.sanitizeLoanForList(loan));
  }

  async findByUser(userId: string) {
    await this.updateLateLoans();

    const loans = await this.loansRepository.find({
      where: {
        user: {
          id: userId,
        },
      },
      order: {
        createdAt: 'DESC',
      },
    });

    return loans.map((loan) => this.sanitizeLoanForList(loan));
  }

  async findActive() {
    await this.updateLateLoans();

    const loans = await this.loansRepository.find({
      where: {
        status: LoanStatus.ACTIVE,
      },
      order: {
        createdAt: 'DESC',
      },
    });

    return loans.map((loan) => this.sanitizeLoanForList(loan));
  }

  async findLate() {
    await this.updateLateLoans();

    const loans = await this.loansRepository.find({
      where: {
        status: LoanStatus.LATE,
      },
      order: {
        createdAt: 'DESC',
      },
    });

    return loans.map((loan) => this.sanitizeLoanForList(loan));
  }

  async findOne(id: string, actor?: User) {
    let loan: Loan | null = null;

    if (typeof this.loansRepository.createQueryBuilder === 'function') {
      loan = await this.loansRepository
        .createQueryBuilder('loan')
        .addSelect(['loan.responsibilityTermText', 'loan.signatureImage'])
        .leftJoinAndSelect('loan.user', 'user')
        .leftJoinAndSelect('loan.equipment', 'equipment')
        .leftJoinAndSelect('loan.helmet', 'helmet')
        .leftJoinAndSelect('loan.lock', 'lock')
        .leftJoinAndSelect('loan.deliveredBy', 'deliveredBy')
        .leftJoinAndSelect('loan.returnedBy', 'returnedBy')
        .where('loan.id = :id', { id })
        .getOne();
    } else {
      loan = await this.loansRepository.findOne({
        where: { id },
      });
    }

    if (!loan) {
      throw new NotFoundException('Empréstimo não encontrado.');
    }

    if (
      loan.status === LoanStatus.ACTIVE &&
      loan.expectedReturnDate < new Date()
    ) {
      loan.status = LoanStatus.LATE;
      await this.loansRepository.save(loan);
    }

    const isStaff =
      actor?.userType === UserType.ADMIN ||
      actor?.userType === UserType.OPERATOR;

    if (actor && !isStaff && loan.user?.id !== actor.id) {
      throw new ForbiddenException(
        'Você só pode consultar os detalhes e o termo do seu próprio empréstimo.',
      );
    }

    return this.sanitizeLoanDetail(loan);
  }

  async signTerm(id: string, dto: SignLoanTermDto, actor?: User) {
    const loan = await this.loansRepository.findOne({
      where: { id },
    });

    if (!loan) {
      throw new NotFoundException('Empréstimo não encontrado.');
    }

    const isStaff =
      actor?.userType === UserType.ADMIN ||
      actor?.userType === UserType.OPERATOR;

    if (actor && !isStaff && loan.user?.id !== actor.id) {
      throw new ForbiddenException(
        'Você só pode assinar o termo do seu próprio empréstimo.',
      );
    }

    if (
      loan.status !== LoanStatus.ACTIVE &&
      loan.status !== LoanStatus.LATE
    ) {
      throw new BadRequestException(
        'Não é possível assinar termo de um empréstimo finalizado.',
      );
    }

    if (!dto.responsibilityTermAccepted) {
      throw new BadRequestException(
        'É necessário confirmar o aceite do termo.',
      );
    }

    if (!dto.signatureImage) {
      throw new BadRequestException(
        'É necessário informar a assinatura digital.',
      );
    }

    loan.responsibilityTermAccepted = true;
    loan.responsibilityTermAcceptedAt = new Date();
    loan.responsibilityTermText =
      dto.responsibilityTermText || null;
    loan.signatureImage = dto.signatureImage;

    const savedLoan = await this.loansRepository.save(loan);

    await this.auditLogsService.register({
      userId: actor?.id || loan.user?.id || null,
      userName: actor?.fullName || loan.user?.fullName || null,
      action: AuditAction.SIGN_LOAN_TERM,
      entity: 'loans',
      entityId: savedLoan.id,
      description: `Termo de responsabilidade assinado: ${loan.equipment.code} — ${loan.equipment.name} por ${loan.user.fullName}`,
    });

    return savedLoan;
  }

  private async finalizeLoanTransactionally(
    id: string,
    returnLoanDto: ReturnLoanDto,
    actor: User | undefined,
    options: {
      targetLoanStatus: LoanStatus;
      targetEquipmentStatus: EquipmentStatus;
      defaultNotes: string;
      invalidStatusMessage: string;
      auditAction: AuditAction;
      buildAuditDescription: (loan: Loan) => string;
    },
  ) {
    return this.executeInTransaction(
      async ({
        loansRepo,
        equipmentsRepo,
        usePessimisticLock,
        manager,
      }) => {
        const lockOption = usePessimisticLock
          ? ({ mode: 'pessimistic_write' } as const)
          : undefined;

        let loan = await loansRepo.findOne({
          where: { id },
          ...(lockOption
            ? {
                loadEagerRelations: false,
                lock: lockOption,
              }
            : {}),
        });

        if (loan && (!loan.user || !loan.equipment)) {
          loan = await loansRepo.findOne({
            where: { id },
          });
        }

        if (!loan) {
          throw new NotFoundException('Empréstimo não encontrado.');
        }

        if (
          loan.status !== LoanStatus.ACTIVE &&
          loan.status !== LoanStatus.LATE
        ) {
          throw new BadRequestException(options.invalidStatusMessage);
        }

        const equipmentIds = [
          loan.equipment?.id,
          loan.helmet?.id,
          loan.lock?.id,
        ]
          .filter((eqId): eqId is string => Boolean(eqId))
          .sort();

        if (lockOption && equipmentIds.length > 0) {
          for (const eqId of equipmentIds) {
            await equipmentsRepo.findOne({
              where: { id: eqId },
              lock: lockOption,
            });
          }
        }

        loan.status = options.targetLoanStatus;
        loan.returnDate = new Date();
        loan.returnedBy = actor || null;
        loan.returnNotes =
          returnLoanDto.returnNotes || options.defaultNotes;

        const shouldUnpublish = isRestrictiveOperationalStatus(
          options.targetEquipmentStatus,
        );

        loan.equipment.status = options.targetEquipmentStatus;
        if (shouldUnpublish) {
          loan.equipment.isPublished = false;
        }
        await equipmentsRepo.save(loan.equipment);

        if (loan.helmet) {
          loan.helmet.status = options.targetEquipmentStatus;
          if (shouldUnpublish) {
            loan.helmet.isPublished = false;
          }
          await equipmentsRepo.save(loan.helmet);
        }

        if (loan.lock) {
          loan.lock.status = options.targetEquipmentStatus;
          if (shouldUnpublish) {
            loan.lock.isPublished = false;
          }
          await equipmentsRepo.save(loan.lock);
        }

        const savedLoan = await loansRepo.save(loan);

        await this.auditLogsService.register(
          {
            userId: actor?.id || null,
            userName: actor?.fullName || null,
            action: options.auditAction,
            entity: 'loans',
            entityId: savedLoan.id,
            description: options.buildAuditDescription(loan),
          },
          ...(manager ? [manager] : []),
        );

        return { loan, savedLoan };
      },
    );
  }

  async returnLoan(
    id: string,
    returnLoanDto: ReturnLoanDto,
    actor?: User,
  ) {
    const { loan, savedLoan } =
      await this.finalizeLoanTransactionally(id, returnLoanDto, actor, {
        targetLoanStatus: LoanStatus.RETURNED,
        targetEquipmentStatus: EquipmentStatus.AVAILABLE,
        defaultNotes: 'Bicicleta devolvida em bom estado.',
        invalidStatusMessage: 'Este empréstimo já foi finalizado.',
        auditAction: AuditAction.RETURN_LOAN,
        buildAuditDescription: (l) =>
          `Bicicleta devolvida: ${l.equipment.code} — ${l.equipment.name} por ${l.user.fullName}`,
      });

    await this.notificationsService.createSuccess(
      loan.user.id,
      'Devolução registrada',
      `A devolução da bicicleta ${loan.equipment.code} — ${loan.equipment.name} foi registrada com sucesso.`,
    );

    this.realtimeGateway.emitToAll?.('dashboard.updated', {
      source: 'loans',
      type: 'loan_returned',
      loanId: savedLoan.id,
      equipmentId: loan.equipment.id,
    });

    return this.sanitizeLoanForList(savedLoan);
  }

  async markAsLost(
    id: string,
    returnLoanDto: ReturnLoanDto,
    actor?: User,
  ) {
    const { loan, savedLoan } =
      await this.finalizeLoanTransactionally(id, returnLoanDto, actor, {
        targetLoanStatus: LoanStatus.LOST,
        targetEquipmentStatus: EquipmentStatus.LOST,
        defaultNotes:
          'Equipamento registrado como perdido durante o empréstimo.',
        invalidStatusMessage:
          'Somente empréstimos ativos ou atrasados podem ser marcados como perdidos.',
        auditAction: AuditAction.MARK_LOAN_LOST,
        buildAuditDescription: (l) =>
          `Equipamento perdido: ${l.equipment.code} — ${l.equipment.name} por ${l.user.fullName}`,
      });

    await this.notificationsService.createWarning(
      loan.user.id,
      'Bicicleta registrada como perdida',
      `A bicicleta ${loan.equipment.code} — ${loan.equipment.name} foi registrada como perdida.`,
    );

    this.realtimeGateway.emitToAll?.('dashboard.updated', {
      source: 'loans',
      type: 'loan_lost',
      loanId: savedLoan.id,
      equipmentId: loan.equipment.id,
    });

    return this.sanitizeLoanForList(savedLoan);
  }

  async markAsDamaged(
    id: string,
    returnLoanDto: ReturnLoanDto,
    actor?: User,
  ) {
    const { loan, savedLoan } =
      await this.finalizeLoanTransactionally(id, returnLoanDto, actor, {
        targetLoanStatus: LoanStatus.RETURNED,
        targetEquipmentStatus: EquipmentStatus.DAMAGED,
        defaultNotes: 'Equipamento devolvido com dano registrado.',
        invalidStatusMessage:
          'Somente empréstimos ativos ou atrasados podem ser marcados como danificados.',
        auditAction: AuditAction.MARK_LOAN_DAMAGED,
        buildAuditDescription: (l) =>
          `Equipamento danificado: ${l.equipment.code} — ${l.equipment.name} por ${l.user.fullName}`,
      });

    await this.notificationsService.createWarning(
      loan.user.id,
      'Bicicleta devolvida com dano',
      `A bicicleta ${loan.equipment.code} — ${loan.equipment.name} foi registrada como devolvida com dano.`,
    );

    this.realtimeGateway.emitToAll?.('dashboard.updated', {
      source: 'loans',
      type: 'loan_damaged',
      loanId: savedLoan.id,
      equipmentId: loan.equipment.id,
    });

    return this.sanitizeLoanForList(savedLoan);
  }

  async requestRenewal(
    loanId: string,
    userId: string,
    requestReason?: string,
  ) {
    await this.updateLateLoans();

    const loan = await this.loansRepository.findOne({
      where: { id: loanId },
    });

    if (!loan) {
      throw new NotFoundException('Empréstimo não encontrado.');
    }

    if (loan.user.id !== userId) {
      throw new BadRequestException(
        'Você só pode solicitar renovação do seu próprio empréstimo.',
      );
    }

    if (loan.status !== LoanStatus.ACTIVE) {
      throw new BadRequestException(
        'Somente empréstimos ativos podem ser renovados.',
      );
    }

    const existingPending =
      await this.loanRenewalsRepository.findOne({
        where: {
          loan: { id: loan.id },
          status: LoanRenewalStatus.PENDING,
        },
      });

    if (existingPending) {
      throw new BadRequestException(
        'Já existe uma solicitação de renovação pendente para este empréstimo.',
      );
    }

    const maxLoanHours = await this.getMaxLoanHours();

    const calculatedReturnDate =
      await this.operatingHoursService.calculateValidReturnDate(
        loan.expectedReturnDate,
        maxLoanHours,
      );

    const renewal = this.loanRenewalsRepository.create({
      loan,
      requestedBy: loan.user,
      reviewedBy: null,
      oldExpectedReturnDate: loan.expectedReturnDate,
      requestedReturnDate: calculatedReturnDate,
      approvedReturnDate: null,
      status: LoanRenewalStatus.PENDING,
      requestReason: requestReason || null,
      reviewNotes: null,
      reviewedAt: null,
    });

    const savedRenewal =
      await this.loanRenewalsRepository.save(renewal);

    await this.auditLogsService.register({
      userId: loan.user.id,
      userName: loan.user.fullName,
      action: AuditAction.REQUEST_LOAN_RENEWAL,
      entity: 'loan_renewals',
      entityId: savedRenewal.id,
      description: `Solicitação de renovação criada para a bicicleta ${loan.equipment.code} — ${loan.equipment.name} por ${loan.user.fullName}`,
    });

    await this.notificationsService.createSuccess(
      loan.user.id,
      'Solicitação de renovação enviada',
      `Sua solicitação de renovação da bicicleta ${loan.equipment.code} — ${loan.equipment.name} foi enviada para análise. Se aprovada, a nova devolução prevista será ${calculatedReturnDate.toLocaleString('pt-BR')}.`,
    );

    this.notifyAdminsAboutUserRequest({
      type: 'renewal_requested',
      title: 'Nova solicitação de renovação',
      renewalId: savedRenewal.id,
      loanId: loan.id,
      userId: loan.user.id,
    });

    return savedRenewal;
  }

  async findRenewalRequests() {
    const renewals = await this.loanRenewalsRepository.find({
      order: {
        createdAt: 'DESC',
      },
    });
    return renewals.map((r) => this.sanitizeRenewalForList(r));
  }

  async findPendingRenewalRequests() {
    const renewals = await this.loanRenewalsRepository.find({
      where: {
        status: LoanRenewalStatus.PENDING,
      },
      order: {
        createdAt: 'DESC',
      },
    });
    return renewals.map((r) => this.sanitizeRenewalForList(r));
  }

  async findRenewalsByLoan(loanId: string, actor?: User) {
    const loan = await this.loansRepository.findOne({
      where: { id: loanId },
    });

    if (!loan) {
      throw new NotFoundException('Empréstimo não encontrado.');
    }

    const isStaff =
      actor?.userType === UserType.ADMIN ||
      actor?.userType === UserType.OPERATOR;

    if (actor && !isStaff && loan.user?.id !== actor.id) {
      throw new ForbiddenException(
        'Você só pode consultar renovações dos seus próprios empréstimos.',
      );
    }

    const renewals = await this.loanRenewalsRepository.find({
      where: {
        loan: { id: loan.id },
      },
      order: {
        createdAt: 'DESC',
      },
    });
    return renewals.map((r) => this.sanitizeRenewalForList(r));
  }

  async approveRenewal(
    renewalId: string,
    reviewerId: string,
    _approvedReturnDate?: string,
    reviewNotes?: string,
  ) {
    const renewal = await this.loanRenewalsRepository.findOne({
      where: { id: renewalId },
    });

    if (!renewal) {
      throw new NotFoundException(
        'Solicitação de renovação não encontrada.',
      );
    }

    if (renewal.status !== LoanRenewalStatus.PENDING) {
      throw new BadRequestException(
        'Esta solicitação de renovação já foi analisada.',
      );
    }

    const reviewer = await this.usersRepository.findOne({
      where: { id: reviewerId },
    });

    if (!reviewer) {
      throw new NotFoundException(
        'Usuário avaliador não encontrado.',
      );
    }

    const loan = await this.loansRepository.findOne({
      where: { id: renewal.loan.id },
    });

    if (!loan) {
      throw new NotFoundException('Empréstimo não encontrado.');
    }

    if (loan.status !== LoanStatus.ACTIVE) {
      throw new BadRequestException(
        'Somente empréstimos ativos podem ter renovação aprovada.',
      );
    }

    const maxLoanHours = await this.getMaxLoanHours();

    const finalReturnDate =
      await this.operatingHoursService.calculateValidReturnDate(
        loan.expectedReturnDate,
        maxLoanHours,
      );

    if (finalReturnDate <= loan.expectedReturnDate) {
      throw new BadRequestException(
        'Não foi possível calcular uma nova data posterior à data atual de devolução.',
      );
    }

    renewal.status = LoanRenewalStatus.APPROVED;
    renewal.reviewedBy = reviewer;
    renewal.approvedReturnDate = finalReturnDate;
    renewal.requestedReturnDate = finalReturnDate;
    renewal.reviewNotes =
      reviewNotes ||
      'Renovação aprovada. Nova data calculada automaticamente pelo sistema.';
    renewal.reviewedAt = new Date();

    loan.expectedReturnDate = finalReturnDate;

    await this.loansRepository.save(loan);

    const savedRenewal =
      await this.loanRenewalsRepository.save(renewal);

    await this.auditLogsService.register({
      userId: reviewer.id,
      userName: reviewer.fullName,
      action: AuditAction.APPROVE_LOAN_RENEWAL,
      entity: 'loan_renewals',
      entityId: savedRenewal.id,
      description: `Solicitação de renovação aprovada para a bicicleta ${loan.equipment.code} — ${loan.equipment.name} do usuário ${loan.user.fullName}`,
    });

    const approvedMessage = `Sua solicitação de renovação para a bicicleta ${loan.equipment.code} — ${loan.equipment.name} foi aprovada. A nova data de devolução é ${finalReturnDate.toLocaleString('pt-BR')}.`;

    await this.notificationsService.createSuccess(
      loan.user.id,
      'Renovação aprovada',
      approvedMessage,
    );

    this.realtimeGateway.emitToAdmins('loan-renewals.updated', {
      type: 'renewal_approved',
      renewalId: savedRenewal.id,
      loanId: loan.id,
      userId: loan.user.id,
    });

    this.notifyUserAboutAdminDecision(loan.user.id, {
      type: 'renewal_approved',
      title: 'Renovação aprovada',
      message: approvedMessage,
      renewalId: savedRenewal.id,
      loanId: loan.id,
      equipmentCode: loan.equipment.code,
      equipmentName: loan.equipment.name,
    });

    return savedRenewal;
  }

  async rejectRenewal(
    renewalId: string,
    reviewerId: string,
    reviewNotes?: string,
  ) {
    const renewal = await this.loanRenewalsRepository.findOne({
      where: { id: renewalId },
    });

    if (!renewal) {
      throw new NotFoundException(
        'Solicitação de renovação não encontrada.',
      );
    }

    if (renewal.status !== LoanRenewalStatus.PENDING) {
      throw new BadRequestException(
        'Esta solicitação de renovação já foi analisada.',
      );
    }

    const reviewer = await this.usersRepository.findOne({
      where: { id: reviewerId },
    });

    if (!reviewer) {
      throw new NotFoundException(
        'Usuário avaliador não encontrado.',
      );
    }

    const trimmedNotes = reviewNotes?.trim() || null;

    renewal.status = LoanRenewalStatus.REJECTED;
    renewal.reviewedBy = reviewer;
    renewal.reviewNotes = trimmedNotes;
    renewal.reviewedAt = new Date();

    const savedRenewal =
      await this.loanRenewalsRepository.save(renewal);

    const targetUserId =
      renewal.requestedBy?.id || renewal.loan?.user?.id;
    const targetUserName =
      renewal.requestedBy?.fullName || renewal.loan?.user?.fullName || 'usuário';

    const bike = renewal.loan?.equipment;
    const bikeDescription = bike
      ? `${bike.code} — ${bike.name}`
      : 'do seu empréstimo';

    await this.auditLogsService.register({
      userId: reviewer.id,
      userName: reviewer.fullName,
      action: AuditAction.REJECT_LOAN_RENEWAL,
      entity: 'loan_renewals',
      entityId: savedRenewal.id,
      description: `Solicitação de renovação rejeitada para a bicicleta ${bikeDescription} de ${targetUserName}.${trimmedNotes ? ` Motivo: ${trimmedNotes}` : ''}`,
    });

    const justificationSegment = trimmedNotes
      ? ` Motivo: ${trimmedNotes}.`
      : '';

    const rejectedMessage = `Sua solicitação de renovação para a bicicleta ${bikeDescription} foi rejeitada.${justificationSegment} A devolução deve ocorrer na data originalmente prevista.`;

    if (targetUserId) {
      await this.notificationsService.createWarning(
        targetUserId,
        'Renovação rejeitada',
        rejectedMessage,
      );
    }

    this.realtimeGateway.emitToAdmins('loan-renewals.updated', {
      type: 'renewal_rejected',
      renewalId: savedRenewal.id,
      loanId: renewal.loan?.id,
      userId: targetUserId,
    });

    if (targetUserId) {
      this.notifyUserAboutAdminDecision(targetUserId, {
        type: 'renewal_rejected',
        title: 'Renovação rejeitada',
        message: rejectedMessage,
        renewalId: savedRenewal.id,
        loanId: renewal.loan?.id,
        equipmentCode: bike?.code || null,
        equipmentName: bike?.name || null,
        reason: trimmedNotes,
      });
    }

    return savedRenewal;
  }
}
