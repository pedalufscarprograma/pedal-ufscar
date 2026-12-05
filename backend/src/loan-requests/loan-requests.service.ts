import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';

import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, LessThan, Repository } from 'typeorm';

import {
  LoanRequest,
  LoanRequestStatus,
} from './entities/loan-request.entity';

import { CreateLoanRequestDto } from './dto/create-loan-request.dto';
import { ReviewLoanRequestDto } from './dto/review-loan-request.dto';
import { ConvertLoanRequestDto } from './dto/convert-loan-request.dto';

import { User, UserStatus, UserType } from '../users/entities/user.entity';

import {
  Equipment,
  EquipmentStatus,
  EquipmentType,
  getEquipmentIneligibilityReason,
  isEquipmentEligibleForLoan,
} from '../equipments/entities/equipment.entity';

import { Loan, LoanStatus } from '../loans/entities/loan.entity';
import { Setting } from '../settings/entities/setting.entity';

import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { AuditAction } from '../audit-logs/entities/audit-log.entity';
import { NotificationsService } from '../notifications/notifications.service';
import { OperatingHoursService } from '../operating-hours/operating-hours.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';

@Injectable()
export class LoanRequestsService {
  constructor(
    @InjectRepository(LoanRequest)
    private readonly loanRequestsRepository: Repository<LoanRequest>,

    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,

    @InjectRepository(Equipment)
    private readonly equipmentsRepository: Repository<Equipment>,

    @InjectRepository(Loan)
    private readonly loansRepository: Repository<Loan>,

    @InjectRepository(Setting)
    private readonly settingsRepository: Repository<Setting>,

    private readonly notificationsService: NotificationsService,

    private readonly operatingHoursService: OperatingHoursService,

    private readonly realtimeGateway: RealtimeGateway,

    @Optional()
    private readonly dataSource?: DataSource,

    @Optional()
    private readonly auditLogsService?: AuditLogsService,
  ) {}

  private sanitizeUserForRequestList(user?: User | null) {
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
      cpf: user.cpf ?? null,
      rg: user.rg ?? null,
      phone: user.phone ?? null,
      termsAccepted: user.termsAccepted,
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

  private sanitizeRequestForList(request: LoanRequest): LoanRequest {
    if (!request) return request;
    const clone = { ...(request as any) };
    if (clone.user) {
      clone.user = this.sanitizeUserForRequestList(clone.user);
    }
    if (clone.reviewedBy) {
      clone.reviewedBy = this.sanitizeStaffUser(clone.reviewedBy);
    }
    if (clone.equipment) {
      clone.equipment = this.sanitizeEquipmentForList(clone.equipment);
    }
    return clone as LoanRequest;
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
      'loan-requests.updated',
      payload || {},
    );

    this.realtimeGateway.emitToAdmins(
      'admin.notification.sound',
      payload || {
        type: 'loan_request_created',
        title: 'Nova solicitação recebida',
      },
    );
  }

  private notifyUserAboutAdminDecision(
    userId: string,
    payload?: any,
  ) {
    this.realtimeGateway.emitToUser(
      userId,
      'loan-requests.updated',
      payload || {},
    );

    this.realtimeGateway.emitToUser(
      userId,
      'user.notification.sound',
      payload || {},
    );
  }

  private buildPickupExpiredAt(
    pickupDate: string,
    pickupEndTime: string,
  ) {
    return OperatingHoursService.buildSaoPauloDateTime(
      pickupDate,
      pickupEndTime,
    );
  }

  private buildLocalDateFromDateString(dateText: string) {
    return OperatingHoursService.buildSaoPauloDateTime(dateText, '12:00');
  }

  private formatPickupMessage(
    pickupDate: Date | string | null,
    pickupStartTime: string | null,
    pickupEndTime: string | null,
  ) {
    if (!pickupDate || !pickupStartTime || !pickupEndTime) {
      return 'Horário de retirada não definido.';
    }

    const date =
      typeof pickupDate === 'string'
        ? this.buildLocalDateFromDateString(
            pickupDate.split('T')[0],
          )
        : pickupDate;

    const dateText = date.toLocaleDateString('pt-BR', {
      timeZone: 'America/Sao_Paulo',
      weekday: 'long',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });

    return `${dateText}, das ${pickupStartTime} às ${pickupEndTime}`;
  }

  private async formatReturnWindowMessage(
    returnDate: Date,
    existingHours?: any[],
  ) {
    const operatingHours =
      existingHours ?? (await this.operatingHoursService.findAll());

    if (typeof this.operatingHoursService.formatPeriodsSummaryForDate === 'function') {
      return this.operatingHoursService.formatPeriodsSummaryForDate(
        returnDate,
        operatingHours,
      );
    }

    const spParts = OperatingHoursService.getSaoPauloParts(returnDate);
    const operatingHour = operatingHours.find(
      (hour) => Number(hour.dayOfWeek) === spParts.dayOfWeek,
    );
    const periods = OperatingHoursService.extractSortedPeriods(operatingHour);

    const dateText = returnDate.toLocaleDateString('pt-BR', {
      timeZone: 'America/Sao_Paulo',
      weekday: 'long',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });

    if (periods.length === 0) {
      return `${dateText}, dentro do horário de funcionamento do PEDAL-UFSCar`;
    }

    const rangesText = periods
      .map((p) => `das ${p.openTime} às ${p.closeTime}`)
      .join(' e ');

    return `${dateText}, ${rangesText}`;
  }

  async expireApprovedRequests() {
    const now = new Date();

    const approvedRequests = await this.loanRequestsRepository.find({
      where: {
        status: LoanRequestStatus.APPROVED,
        pickupExpiredAt: LessThan(now),
      },
      loadEagerRelations: false,
      relations: {
        user: true,
        equipment: true,
      },
    });

    const expiredRequests = approvedRequests.filter((request) => {
      return (
        request.pickupExpiredAt !== null &&
        request.pickupExpiredAt < now
      );
    });

    for (const request of expiredRequests) {
      request.status = LoanRequestStatus.EXPIRED;
      request.adminNotes =
        request.adminNotes ||
        'Solicitação expirada automaticamente porque o usuário não compareceu no horário de retirada.';

      await this.loanRequestsRepository.save(request);

      await this.auditLogsService?.register({
        userId: null,
        userName: 'Sistema',
        action: AuditAction.EXPIRE_LOAN_REQUEST,
        entity: 'loan_requests',
        entityId: request.id,
        description: `Solicitação de empréstimo da bicicleta ${request.equipment.code} — ${request.equipment.name} para ${request.user.fullName} expirou automaticamente por ausência de retirada no prazo.`,
      });

      const expiredMessage = `Sua solicitação para a bicicleta ${request.equipment.code} — ${request.equipment.name} expirou porque você não compareceu no horário de retirada definido.`;

      await this.notificationsService.createWarning(
        request.user.id,
        'Solicitação expirada',
        expiredMessage,
      );

      this.notifyUserAboutAdminDecision(request.user.id, {
        type: 'loan_request_expired',
        title: 'Solicitação expirada',
        message: expiredMessage,
        equipmentCode: request.equipment.code,
        equipmentName: request.equipment.name,
      });
    }
  }

  async create(dto: CreateLoanRequestDto, actor?: User) {
    await this.expireApprovedRequests();

    const trimmedPurpose = dto.purpose?.trim();

    if (!trimmedPurpose) {
      throw new BadRequestException(
        'Informe a finalidade do empréstimo.',
      );
    }

    if (!dto.userId) {
      throw new BadRequestException('Usuário não informado.');
    }

    const user = await this.usersRepository.findOne({
      where: { id: dto.userId },
    });

    if (!user) {
      throw new NotFoundException('Usuário não encontrado.');
    }

    if (user.status !== UserStatus.APPROVED) {
      throw new BadRequestException(
        'Usuário não está aprovado para solicitar empréstimos.',
      );
    }

    if (!user.termsAccepted) {
      throw new BadRequestException(
        'Você precisa aceitar os termos gerais de uso antes de solicitar bicicleta.',
      );
    }

    const activeRequest = await this.loanRequestsRepository.findOne({
      where: {
        user: { id: user.id },
        status: In([
          LoanRequestStatus.PENDING,
          LoanRequestStatus.APPROVED,
        ]),
      },
    });

    if (activeRequest) {
      throw new BadRequestException(
        'Você já possui uma solicitação pendente ou aprovada. Cancele ou aguarde a finalização antes de solicitar outra bicicleta.',
      );
    }

    const activeLoan = await this.loansRepository.findOne({
      where: {
        user: { id: user.id },
        status: In([LoanStatus.ACTIVE, LoanStatus.LATE]),
      },
    });

    if (activeLoan) {
      throw new BadRequestException(
        'Você já possui um empréstimo ativo ou atrasado. Devolva a bicicleta antes de solicitar outra.',
      );
    }

    const equipment = await this.equipmentsRepository.findOne({
      where: { id: dto.equipmentId },
    });

    if (!equipment) {
      throw new NotFoundException('Bicicleta não encontrada.');
    }

    if (equipment.type && equipment.type !== EquipmentType.BIKE) {
      throw new BadRequestException(
        'Somente bicicletas podem ser solicitadas.',
      );
    }

    if (!isEquipmentEligibleForLoan(equipment)) {
      throw new BadRequestException(
        getEquipmentIneligibilityReason(equipment, 'solicitado'),
      );
    }

    if (equipment.isPublished === false) {
      throw new BadRequestException(
        'Esta bicicleta não está publicada para empréstimo no momento.',
      );
    }

    const request = this.loanRequestsRepository.create({
      user,
      equipment,
      expectedReturnDate: new Date(),
      purpose: trimmedPurpose,
      notes: dto.notes?.trim() || null,
      status: LoanRequestStatus.PENDING,
    });

    const savedRequest = await this.loanRequestsRepository.save(request);

    await this.auditLogsService?.register({
      userId: actor?.id ?? user.id,
      userName: actor?.fullName ?? user.fullName,
      action: AuditAction.CREATE_LOAN_REQUEST,
      entity: 'loan_requests',
      entityId: savedRequest.id,
      description: `Solicitação de empréstimo criada para a bicicleta ${equipment.code} — ${equipment.name} por ${user.fullName}. Finalidade: ${trimmedPurpose}`,
    });

    await this.notificationsService.createInfo(
      user.id,
      'Solicitação enviada',
      `Sua solicitação para a bicicleta ${equipment.code} — ${equipment.name} foi enviada e está aguardando análise.`,
    );

    this.notifyAdminsAboutUserRequest({
      type: 'loan_request_created',
      title: 'Nova solicitação de bicicleta',
      requestId: savedRequest.id,
      userId: user.id,
      equipmentId: equipment.id,
    });

    return savedRequest;
  }

  async findAll() {
    await this.expireApprovedRequests();

    const requests = await this.loanRequestsRepository.find({
      order: { createdAt: 'DESC' },
    });
    return requests.map((r) => this.sanitizeRequestForList(r));
  }

  async findByUser(userId: string) {
    await this.expireApprovedRequests();

    const requests = await this.loanRequestsRepository.find({
      where: {
        user: { id: userId },
      },
      order: { createdAt: 'DESC' },
    });
    return requests.map((r) => this.sanitizeRequestForList(r));
  }

  async findPending() {
    await this.expireApprovedRequests();

    const requests = await this.loanRequestsRepository.find({
      where: { status: LoanRequestStatus.PENDING },
      order: { createdAt: 'DESC' },
    });
    return requests.map((r) => this.sanitizeRequestForList(r));
  }

  async findOne(id: string) {
    await this.expireApprovedRequests();

    const request = await this.loanRequestsRepository.findOne({
      where: { id },
    });

    if (!request) {
      throw new NotFoundException('Solicitação não encontrada.');
    }

    return request;
  }

  async review(id: string, dto: ReviewLoanRequestDto, actor?: User) {
    await this.expireApprovedRequests();

    const request = await this.findOne(id);

    if (request.status !== LoanRequestStatus.PENDING) {
      throw new BadRequestException('Esta solicitação já foi analisada.');
    }

    const reviewer = actor || null;

    if (dto.status === LoanRequestStatus.APPROVED) {
      if (request.equipment?.id) {
        const freshEquipment = await this.equipmentsRepository.findOne({
          where: { id: request.equipment.id },
        });
        if (freshEquipment && !isEquipmentEligibleForLoan(freshEquipment)) {
          throw new BadRequestException(
            getEquipmentIneligibilityReason(freshEquipment, 'emprestado'),
          );
        }
      }

      const pickupWindow =
        await this.operatingHoursService.getNextAvailablePickupWindow(
          new Date(),
        );

      const pickupExpiredAt = this.buildPickupExpiredAt(
        pickupWindow.pickupDate,
        pickupWindow.pickupEndTime,
      );

      request.status = LoanRequestStatus.APPROVED;
      request.reviewedBy = reviewer;
      request.reviewedAt = new Date();
      request.pickupDate = this.buildLocalDateFromDateString(
        pickupWindow.pickupDate,
      );
      request.pickupStartTime = pickupWindow.pickupStartTime;
      request.pickupEndTime = pickupWindow.pickupEndTime;
      request.pickupExpiredAt = pickupExpiredAt;
      request.adminNotes =
        dto.adminNotes ||
        'Solicitação aprovada. Aguardando retirada dentro do horário de funcionamento.';

      const savedRequest = await this.loanRequestsRepository.save(request);

      await this.auditLogsService?.register({
        userId: reviewer?.id ?? null,
        userName: reviewer?.fullName ?? null,
        action: AuditAction.APPROVE_LOAN_REQUEST,
        entity: 'loan_requests',
        entityId: savedRequest.id,
        description: `Solicitação de empréstimo aprovada para a bicicleta ${request.equipment.code} — ${request.equipment.name} do usuário ${request.user.fullName}`,
      });

      const pickupText = this.formatPickupMessage(
        request.pickupDate,
        request.pickupStartTime,
        request.pickupEndTime,
      );

      const approvedMessage = `Sua solicitação para a bicicleta ${request.equipment.code} — ${request.equipment.name} foi aprovada. Você pode retirar a bicicleta em ${pickupText}.`;

      await this.notificationsService.createSuccess(
        request.user.id,
        'Solicitação aprovada',
        approvedMessage,
      );

      this.realtimeGateway.emitToAdmins(
        'loan-requests.updated',
        {
          type: 'loan_request_approved',
          requestId: savedRequest.id,
          userId: request.user.id,
        },
      );

      this.notifyUserAboutAdminDecision(request.user.id, {
        type: 'loan_request_approved',
        title: 'Solicitação aprovada',
        message: approvedMessage,
        requestId: savedRequest.id,
        equipmentCode: request.equipment.code,
        equipmentName: request.equipment.name,
      });

      return savedRequest;
    }

    const rejectionReason = dto.adminNotes?.trim();

    if (!rejectionReason) {
      throw new BadRequestException('Informe o motivo da rejeição.');
    }

    request.status = LoanRequestStatus.REJECTED;
    request.reviewedBy = reviewer;
    request.reviewedAt = new Date();
    request.adminNotes = rejectionReason;

    const savedRequest = await this.loanRequestsRepository.save(request);

    await this.auditLogsService?.register({
      userId: reviewer?.id ?? null,
      userName: reviewer?.fullName ?? null,
      action: AuditAction.REJECT_LOAN_REQUEST,
      entity: 'loan_requests',
      entityId: savedRequest.id,
      description: `Solicitação de empréstimo rejeitada para a bicicleta ${request.equipment.code} — ${request.equipment.name} do usuário ${request.user.fullName}. Motivo: ${rejectionReason}`,
    });

    const rejectedMessage = `Sua solicitação para a bicicleta ${request.equipment.code} — ${request.equipment.name} foi rejeitada. Motivo: ${rejectionReason}`;

    await this.notificationsService.createWarning(
      request.user.id,
      'Solicitação rejeitada',
      rejectedMessage,
    );

    this.realtimeGateway.emitToAdmins(
      'loan-requests.updated',
      {
        type: 'loan_request_rejected',
        requestId: savedRequest.id,
        userId: request.user.id,
      },
    );

    this.notifyUserAboutAdminDecision(request.user.id, {
      type: 'loan_request_rejected',
      title: 'Solicitação rejeitada',
      message: rejectedMessage,
      requestId: savedRequest.id,
      equipmentCode: request.equipment.code,
      equipmentName: request.equipment.name,
      reason: rejectionReason,
    });

    return savedRequest;
  }

  private async executeInTransaction<T>(
    callback: (repos: {
      loanRequestsRepo: Repository<LoanRequest>;
      equipmentsRepo: Repository<Equipment>;
      loansRepo: Repository<Loan>;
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
            loanRequestsRepo: manager.getRepository(LoanRequest),
            equipmentsRepo: manager.getRepository(Equipment),
            loansRepo: manager.getRepository(Loan),
            usePessimisticLock: true,
            manager,
          });
        },
      );
    }

    return callback({
      loanRequestsRepo: this.loanRequestsRepository,
      equipmentsRepo: this.equipmentsRepository,
      loansRepo: this.loansRepository,
      usePessimisticLock: false,
      manager: undefined,
    });
  }

  async convertToLoan(
    id: string,
    dto: ConvertLoanRequestDto,
    actor?: User,
  ) {
    await this.expireApprovedRequests();

    if (!dto.responsibilityTermAccepted) {
      throw new BadRequestException(
        'É necessário confirmar o aceite do termo de responsabilidade.',
      );
    }

    if (!dto.signatureImage) {
      throw new BadRequestException(
        'É necessário informar a assinatura digital.',
      );
    }

    const helmetId = dto.helmetId?.trim();
    const lockId = dto.lockId?.trim();

    if (!helmetId) {
      throw new BadRequestException(
        'É obrigatório selecionar um capacete disponível para a retirada.',
      );
    }

    if (!lockId) {
      throw new BadRequestException(
        'É obrigatório selecionar uma trava disponível para a retirada.',
      );
    }

    if (helmetId === lockId) {
      throw new BadRequestException(
        'O capacete e a trava devem ser equipamentos distintos.',
      );
    }

    const loanDate = new Date();
    const maxLoanHours = await this.getMaxLoanHours();
    const operatingHours = await this.operatingHoursService.findAll();

    const expectedReturnDate =
      await this.operatingHoursService.calculateValidReturnDate(
        loanDate,
        maxLoanHours,
        operatingHours,
      );

    const returnWindowText = await this.formatReturnWindowMessage(
      expectedReturnDate,
      operatingHours,
    );

    const { savedRequest, equipment, helmet, lock } =
      await this.executeInTransaction(
        async ({
          loanRequestsRepo,
          equipmentsRepo,
          loansRepo,
          usePessimisticLock,
          manager,
        }) => {
          const lockOption = usePessimisticLock
            ? ({ mode: 'pessimistic_write' } as const)
            : undefined;

          let request = await loanRequestsRepo.findOne({
            where: { id },
            ...(lockOption
              ? {
                  loadEagerRelations: false,
                  lock: lockOption,
                }
              : {}),
          });

          if (request && (!request.user || !request.equipment)) {
            request = await loanRequestsRepo.findOne({
              where: { id },
            });
          }

          if (!request) {
            throw new NotFoundException('Solicitação não encontrada.');
          }

          if (request.status !== LoanRequestStatus.APPROVED) {
            throw new BadRequestException(
              'Somente solicitações aprovadas podem ser convertidas em empréstimo.',
            );
          }

          if (
            request.pickupExpiredAt &&
            request.pickupExpiredAt < new Date()
          ) {
            request.status = LoanRequestStatus.EXPIRED;
            await loanRequestsRepo.save(request);

            throw new BadRequestException(
              'O prazo de retirada desta solicitação expirou.',
            );
          }

          const activeLoan = await loansRepo.findOne({
            where: {
              user: { id: request.user.id },
              status: In([LoanStatus.ACTIVE, LoanStatus.LATE]),
            },
          });

          if (activeLoan) {
            throw new BadRequestException(
              'Este usuário já possui empréstimo ativo ou atrasado.',
            );
          }

          const bikeId = request.equipment.id;

          if (bikeId === helmetId || bikeId === lockId) {
            throw new BadRequestException(
              'A bicicleta, o capacete e a trava devem ser equipamentos distintos.',
            );
          }

          // Bloqueia os 3 equipamentos em ordem determinística para evitar deadlocks no PostgreSQL
          const sortedIds = [bikeId, helmetId, lockId].sort();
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

          const lockedBike = lockedMap.get(bikeId);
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
                'Esta bicicleta não está mais disponível.',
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
            user: request.user,
            equipment: lockedBike,
            helmet: lockedHelmet,
            lock: lockedLock,
            deliveredBy: actor || null,
            returnedBy: null,
            loanDate,
            expectedReturnDate,
            status: LoanStatus.ACTIVE,
            purpose: request.purpose,
            notes: request.notes,
            responsibilityTermAccepted: true,
            responsibilityTermAcceptedAt: loanDate,
            responsibilityTermText: dto.responsibilityTermText || null,
            signatureImage: dto.signatureImage,
          });

          const createdLoan = await loansRepo.save(loan);

          request.status = LoanRequestStatus.CONVERTED_TO_LOAN;
          request.adminNotes =
            request.adminNotes ||
            'Solicitação convertida em empréstimo após assinatura do termo. Prazo calculado conforme horário de funcionamento do PEDAL-UFSCar.';

          const updatedRequest = await loanRequestsRepo.save(request);

          await this.auditLogsService?.register(
            {
              userId: actor?.id ?? null,
              userName: actor?.fullName ?? null,
              action: AuditAction.CONVERT_LOAN_REQUEST,
              entity: 'loans',
              entityId: createdLoan?.id ?? updatedRequest.id,
              description: `Bicicleta retirada (solicitação convertida em empréstimo): ${lockedBike.code} — ${lockedBike.name} (Capacete: ${lockedHelmet.code}, Trava: ${lockedLock.code}) para ${updatedRequest.user.fullName}`,
            },
            ...(manager ? [manager] : []),
          );

          return {
            savedRequest: updatedRequest,
            createdLoan,
            equipment: lockedBike,
            helmet: lockedHelmet,
            lock: lockedLock,
          };
        },
      );

    const accessoriesText = [
      helmet ? `Capacete: ${helmet.code} — ${helmet.name}` : null,
      lock ? `Trava: ${lock.code} — ${lock.name}` : null,
    ]
      .filter(Boolean)
      .join('. ');

    const pickupMessage = `A bicicleta ${equipment.code} — ${equipment.name} foi retirada e o empréstimo está ativo. ${
      accessoriesText ? accessoriesText + '. ' : ''
    }A devolução deve ser feita em ${returnWindowText}.`;

    await this.notificationsService.createSuccess(
      savedRequest.user.id,
      'Bicicleta retirada',
      pickupMessage,
    );

    this.realtimeGateway.emitToAdmins(
      'loan-requests.updated',
      {
        type: 'loan_request_converted',
        requestId: savedRequest.id,
        userId: savedRequest.user.id,
      },
    );

    this.notifyUserAboutAdminDecision(savedRequest.user.id, {
      type: 'loan_request_converted',
      title: 'Bicicleta retirada',
      message: pickupMessage,
      requestId: savedRequest.id,
      equipmentCode: equipment.code,
      equipmentName: equipment.name,
    });

    this.realtimeGateway.emitToAll?.('dashboard.updated', {
      source: 'loan-requests',
      type: 'loan_request_converted',
      requestId: savedRequest.id,
      equipmentId: equipment.id,
    });

    return savedRequest;
  }

  async cancel(id: string, actor?: User) {
    await this.expireApprovedRequests();

    const request = await this.findOne(id);

    const isStaff =
      actor?.userType === UserType.ADMIN ||
      actor?.userType === UserType.OPERATOR;

    if (actor && !isStaff && request.user?.id !== actor.id) {
      throw new ForbiddenException(
        'Você só pode cancelar suas próprias solicitações.',
      );
    }

    if (
      request.status !== LoanRequestStatus.PENDING &&
      request.status !== LoanRequestStatus.APPROVED
    ) {
      throw new BadRequestException(
        'Somente solicitações pendentes ou aprovadas podem ser canceladas.',
      );
    }

    request.status = LoanRequestStatus.CANCELLED;

    const savedRequest = await this.loanRequestsRepository.save(request);

    await this.auditLogsService?.register({
      userId: actor?.id ?? request.user?.id ?? null,
      userName: actor?.fullName ?? request.user?.fullName ?? null,
      action: AuditAction.CANCEL_LOAN_REQUEST,
      entity: 'loan_requests',
      entityId: savedRequest.id,
      description: `Solicitação de empréstimo cancelada para a bicicleta ${request.equipment.code} — ${request.equipment.name} do usuário ${request.user.fullName}`,
    });

    await this.notificationsService.createWarning(
      request.user.id,
      'Solicitação cancelada',
      `Sua solicitação para a bicicleta ${request.equipment.code} — ${request.equipment.name} foi cancelada.`,
    );

    this.realtimeGateway.emitToAdmins(
      'loan-requests.updated',
      {
        type: 'loan_request_cancelled',
        requestId: savedRequest.id,
        userId: request.user.id,
      },
    );

    return savedRequest;
  }
}
