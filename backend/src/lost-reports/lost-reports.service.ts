import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';

import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { AuditAction } from '../audit-logs/entities/audit-log.entity';
import { Loan, LoanStatus } from '../loans/entities/loan.entity';
import { User } from '../users/entities/user.entity';
import {
  Equipment,
  EquipmentStatus,
} from '../equipments/entities/equipment.entity';

import { NotificationsService } from '../notifications/notifications.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';

import { CreateLostReportDto } from './dto/create-lost-report.dto';
import {
  LostReport,
  LostReportStatus,
} from './entities/lost-report.entity';

@Injectable()
export class LostReportsService {
  constructor(
    @InjectRepository(LostReport)
    private readonly lostReportsRepository: Repository<LostReport>,

    @InjectRepository(Loan)
    private readonly loansRepository: Repository<Loan>,

    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,

    @InjectRepository(Equipment)
    private readonly equipmentsRepository: Repository<Equipment>,

    private readonly notificationsService: NotificationsService,

    private readonly realtimeGateway: RealtimeGateway,

    @Optional()
    private readonly auditLogsService?: AuditLogsService,
  ) {}

  private sanitizeReport(report: LostReport): LostReport {
    if (!report) return report;
    const {
      occurrenceDocumentPublicId: _occurrenceDocumentPublicId,
      ...rest
    } = report as any;

    if (rest.user) {
      rest.user = {
        id: rest.user.id,
        fullName: rest.user.fullName,
        email: rest.user.email,
        phone: rest.user.phone ?? null,
        cpf: rest.user.cpf ?? null,
        rg: rest.user.rg ?? null,
        ufscarNumber: rest.user.ufscarNumber ?? null,
        userType: rest.user.userType,
        status: rest.user.status,
        photoUrl: rest.user.photoUrl ?? null,
      };
    }

    if (rest.loan) {
      const {
        signatureImage: _sig,
        responsibilityTermText: _term,
        ...safeLoan
      } = rest.loan;

      if (safeLoan.user) {
        safeLoan.user = {
          id: safeLoan.user.id,
          fullName: safeLoan.user.fullName,
          email: safeLoan.user.email,
          userType: safeLoan.user.userType,
          status: safeLoan.user.status,
        };
      }
      if (safeLoan.deliveredBy) {
        safeLoan.deliveredBy = {
          id: safeLoan.deliveredBy.id,
          fullName: safeLoan.deliveredBy.fullName,
          email: safeLoan.deliveredBy.email,
          userType: safeLoan.deliveredBy.userType,
        };
      }
      if (safeLoan.returnedBy) {
        safeLoan.returnedBy = {
          id: safeLoan.returnedBy.id,
          fullName: safeLoan.returnedBy.fullName,
          email: safeLoan.returnedBy.email,
          userType: safeLoan.returnedBy.userType,
        };
      }
      rest.loan = safeLoan;
    }

    return rest as LostReport;
  }

  private notifyAdminsAboutUserReport(payload?: any) {
    this.realtimeGateway.emitToAdmins(
      'lost-reports.updated',
      payload || {},
    );

    this.realtimeGateway.emitToAdmins(
      'admin.notification.sound',
      payload || {
        type: 'lost_report_created',
        title: 'Nova ocorrência registrada',
      },
    );
  }

  private notifyUserAboutAdminDecision(
    userId: string,
    payload?: any,
  ) {
    this.realtimeGateway.emitToUser(
      userId,
      'user.notification.sound',
      payload || {},
    );
  }

  async create(dto: CreateLostReportDto, actor?: User) {
    const loan = await this.loansRepository.findOne({
      where: { id: dto.loanId },
    });

    if (!loan) {
      throw new NotFoundException('Empréstimo não encontrado.');
    }

    const user = await this.usersRepository.findOne({
      where: { id: dto.userId },
    });

    if (!user) {
      throw new NotFoundException('Usuário não encontrado.');
    }

    if (loan.user.id !== user.id) {
      throw new BadRequestException(
        'Este empréstimo não pertence ao usuário informado.',
      );
    }

    if (
      loan.status !== LoanStatus.ACTIVE &&
      loan.status !== LoanStatus.LATE
    ) {
      throw new BadRequestException(
        'Só é possível registrar ocorrência para empréstimos ativos ou atrasados.',
      );
    }

    const report = this.lostReportsRepository.create({
      loan,
      user,
      type: dto.type,
      description: dto.description,
      occurrenceDocumentUrl: dto.occurrenceDocumentUrl || null,
      occurrenceDocumentPublicId: dto.occurrenceDocumentPublicId || null,
      status: LostReportStatus.PENDING,
      adminNotes: null,
    });

    const savedReport =
      await this.lostReportsRepository.save(report);

    loan.status = LoanStatus.LOST;
    loan.returnDate = new Date();
    loan.returnNotes =
      'Ocorrência de roubo/furto/perda registrada pelo usuário. Aguardando análise administrativa.';

    loan.equipment.status = EquipmentStatus.LOST;

    await this.equipmentsRepository.save(loan.equipment);
    await this.loansRepository.save(loan);

    await this.auditLogsService?.register({
      userId: actor?.id ?? user.id,
      userName: actor?.fullName ?? user.fullName,
      action: AuditAction.CREATE_LOST_REPORT,
      entity: 'lost_reports',
      entityId: savedReport.id,
      description: `Ocorrência de perda/furto (${dto.type}) registrada para a bicicleta ${loan.equipment.code} — ${loan.equipment.name} por ${user.fullName}`,
    });

    await this.notificationsService.createWarning(
      user.id,
      'Ocorrência registrada',
      `Sua ocorrência referente à bicicleta ${loan.equipment.code} — ${loan.equipment.name} foi registrada e será analisada pela equipe responsável.`,
    );

    this.notifyAdminsAboutUserReport({
      type: 'lost_report_created',
      title: 'Nova ocorrência registrada',
      reportId: savedReport.id,
      userId: user.id,
      loanId: loan.id,
    });

    return this.sanitizeReport(savedReport);
  }

  async findAll() {
    const reports = await this.lostReportsRepository.find({
      order: {
        createdAt: 'DESC',
      },
    });
    return reports.map((r) => this.sanitizeReport(r));
  }

  async findByUser(userId: string) {
    const reports = await this.lostReportsRepository.find({
      where: {
        user: {
          id: userId,
        },
      },
      order: {
        createdAt: 'DESC',
      },
    });
    return reports.map((r) => this.sanitizeReport(r));
  }

  async findOne(id: string) {
    const report = await this.lostReportsRepository.findOne({
      where: { id },
    });

    if (!report) {
      throw new NotFoundException('Ocorrência não encontrada.');
    }

    return this.sanitizeReport(report);
  }

  async markAsReviewed(id: string, adminNotes?: string, actor?: User) {
    const report = await this.findOne(id);

    report.status = LostReportStatus.REVIEWED;
    report.adminNotes =
      adminNotes || 'Ocorrência analisada pela equipe responsável.';

    const savedReport =
      await this.lostReportsRepository.save(report);

    await this.auditLogsService?.register({
      userId: actor?.id ?? null,
      userName: actor?.fullName ?? null,
      action: AuditAction.REVIEW_LOST_REPORT,
      entity: 'lost_reports',
      entityId: savedReport.id,
      description: `Ocorrência analisada referente à bicicleta ${report.loan.equipment.code} do usuário ${report.user.fullName}. Notas: ${report.adminNotes}`,
    });

    await this.notificationsService.createInfo(
      report.user.id,
      'Ocorrência analisada',
      `Sua ocorrência referente à bicicleta ${report.loan.equipment.code} foi analisada pela equipe responsável.`,
    );

    this.realtimeGateway.emitToAdmins('lost-reports.updated', {
      type: 'lost_report_reviewed',
      reportId: savedReport.id,
      userId: report.user.id,
    });

    this.notifyUserAboutAdminDecision(report.user.id, {
      type: 'lost_report_reviewed',
      title: 'Ocorrência analisada',
    });

    return savedReport;
  }

  async reject(id: string, adminNotes?: string, actor?: User) {
    const report = await this.findOne(id);

    report.status = LostReportStatus.REJECTED;
    report.adminNotes =
      adminNotes || 'Ocorrência rejeitada pela equipe responsável.';

    const savedReport =
      await this.lostReportsRepository.save(report);

    await this.auditLogsService?.register({
      userId: actor?.id ?? null,
      userName: actor?.fullName ?? null,
      action: AuditAction.REJECT_LOST_REPORT,
      entity: 'lost_reports',
      entityId: savedReport.id,
      description: `Ocorrência rejeitada referente à bicicleta ${report.loan.equipment.code} do usuário ${report.user.fullName}. Motivo: ${report.adminNotes}`,
    });

    await this.notificationsService.createWarning(
      report.user.id,
      'Ocorrência rejeitada',
      report.adminNotes,
    );

    this.realtimeGateway.emitToAdmins('lost-reports.updated', {
      type: 'lost_report_rejected',
      reportId: savedReport.id,
      userId: report.user.id,
    });

    this.notifyUserAboutAdminDecision(report.user.id, {
      type: 'lost_report_rejected',
      title: 'Ocorrência rejeitada',
    });

    return savedReport;
  }
}
