import { Injectable, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';

import { LessThan, Repository } from 'typeorm';

import { User, UserStatus } from '../users/entities/user.entity';
import {
  Equipment,
  EquipmentAdministrativeStatus,
  EquipmentStatus,
  EquipmentType,
} from '../equipments/entities/equipment.entity';
import { Loan, LoanStatus } from '../loans/entities/loan.entity';
import {
  LoanRenewal,
  LoanRenewalStatus,
} from '../loans/entities/loan-renewal.entity';
import {
  LoanRequest,
  LoanRequestStatus,
} from '../loan-requests/entities/loan-request.entity';
import {
  MaintenanceRecord,
  MaintenanceStatus,
} from '../maintenance/entities/maintenance-record.entity';

@Injectable()
export class DashboardService {
  constructor(
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,

    @InjectRepository(Equipment)
    private readonly equipmentsRepository: Repository<Equipment>,

    @InjectRepository(Loan)
    private readonly loansRepository: Repository<Loan>,

    @InjectRepository(MaintenanceRecord)
    private readonly maintenanceRepository: Repository<MaintenanceRecord>,

    @Optional()
    @InjectRepository(LoanRequest)
    private readonly loanRequestsRepository?: Repository<LoanRequest>,

    @Optional()
    @InjectRepository(LoanRenewal)
    private readonly loanRenewalsRepository?: Repository<LoanRenewal>,
  ) {}

  async getAlerts() {
    if (typeof this.usersRepository.manager?.query === 'function') {
      const rows = await this.usersRepository.manager.query(`
        SELECT
          (SELECT COUNT(*)::int FROM loan_requests WHERE status = 'pending') AS "pendingLoanRequests",
          (SELECT COUNT(*)::int FROM users WHERE status = 'pending') AS "pendingUsers",
          (SELECT COUNT(*)::int FROM loan_renewals WHERE status = 'pending') AS "pendingRenewals"
      `);

      const row = rows?.[0] || {};
      return {
        pendingLoanRequests: Number(row.pendingLoanRequests || 0),
        pendingUsers: Number(row.pendingUsers || 0),
        pendingRenewals: Number(row.pendingRenewals || 0),
      };
    }

    const [pendingLoanRequests, pendingUsers, pendingRenewals] =
      await Promise.all([
        this.loanRequestsRepository
          ? this.loanRequestsRepository.count({
              where: { status: LoanRequestStatus.PENDING },
            })
          : Promise.resolve(0),
        this.usersRepository.count({
          where: { status: UserStatus.PENDING },
        }),
        this.loanRenewalsRepository
          ? this.loanRenewalsRepository.count({
              where: { status: LoanRenewalStatus.PENDING },
            })
          : Promise.resolve(0),
      ]);

    return {
      pendingLoanRequests,
      pendingUsers,
      pendingRenewals,
    };
  }

  async getStats() {
    if (typeof this.usersRepository.manager?.query === 'function') {
      const rows = await this.usersRepository.manager.query(`
        SELECT
          u.total_users AS "totalUsers",
          u.pending_users AS "pendingUsers",
          u.approved_users AS "approvedUsers",
          e.total_equipments AS "totalEquipments",
          e.total_bikes AS "totalBikes",
          e.available_bikes AS "availableBikes",
          e.loaned_bikes AS "loanedBikes",
          e.maintenance_bikes AS "maintenanceBikes",
          e.in_storage_equipments AS "inStorageEquipments",
          e.internal_use_equipments AS "internalUseEquipments",
          e.inactive_equipments AS "inactiveEquipments",
          e.in_storage_bikes AS "inStorageBikes",
          e.internal_use_bikes AS "internalUseBikes",
          e.inactive_bikes AS "inactiveBikes",
          l.total_loans AS "totalLoans",
          l.active_loans AS "activeLoans",
          l.returned_loans AS "returnedLoans",
          l.late_loans AS "lateLoans",
          m.total_maintenance AS "totalMaintenance",
          m.active_maintenance AS "activeMaintenance",
          m.finished_maintenance AS "finishedMaintenance"
        FROM
          (SELECT
            COUNT(*)::int AS total_users,
            COUNT(*) FILTER (WHERE status = 'pending')::int AS pending_users,
            COUNT(*) FILTER (WHERE status = 'approved')::int AS approved_users
           FROM users) u,
          (SELECT
            COUNT(*)::int AS total_equipments,
            COUNT(*) FILTER (WHERE type = 'bike')::int AS total_bikes,
            COUNT(*) FILTER (WHERE type = 'bike' AND administrative_status = 'active' AND status = 'available')::int AS available_bikes,
            COUNT(*) FILTER (WHERE type = 'bike' AND status = 'loaned')::int AS loaned_bikes,
            COUNT(*) FILTER (WHERE type = 'bike' AND status = 'maintenance')::int AS maintenance_bikes,
            COUNT(*) FILTER (WHERE administrative_status = 'in_storage')::int AS in_storage_equipments,
            COUNT(*) FILTER (WHERE administrative_status = 'internal_use')::int AS internal_use_equipments,
            COUNT(*) FILTER (WHERE administrative_status = 'inactive')::int AS inactive_equipments,
            COUNT(*) FILTER (WHERE type = 'bike' AND administrative_status = 'in_storage')::int AS in_storage_bikes,
            COUNT(*) FILTER (WHERE type = 'bike' AND administrative_status = 'internal_use')::int AS internal_use_bikes,
            COUNT(*) FILTER (WHERE type = 'bike' AND administrative_status = 'inactive')::int AS inactive_bikes
           FROM equipments) e,
          (SELECT
            COUNT(*)::int AS total_loans,
            COUNT(*) FILTER (WHERE status = 'active')::int AS active_loans,
            COUNT(*) FILTER (WHERE status = 'returned')::int AS returned_loans,
            COUNT(*) FILTER (WHERE status = 'late' OR (status = 'active' AND expected_return_date < NOW()))::int AS late_loans
           FROM loans) l,
          (SELECT
            COUNT(*)::int AS total_maintenance,
            COUNT(*) FILTER (WHERE status = 'in_progress')::int AS active_maintenance,
            COUNT(*) FILTER (WHERE status = 'finished')::int AS finished_maintenance
           FROM maintenance_records) m
      `);

      const row = rows?.[0] || {};

      return {
        users: {
          total: Number(row.totalUsers || 0),
          pending: Number(row.pendingUsers || 0),
          approved: Number(row.approvedUsers || 0),
        },
        equipments: {
          total: Number(row.totalEquipments || 0),
          bikes: Number(row.totalBikes || 0),
          availableBikes: Number(row.availableBikes || 0),
          loanedBikes: Number(row.loanedBikes || 0),
          maintenanceBikes: Number(row.maintenanceBikes || 0),
          inStorage: Number(row.inStorageEquipments || 0),
          internalUse: Number(row.internalUseEquipments || 0),
          inactive: Number(row.inactiveEquipments || 0),
          inStorageBikes: Number(row.inStorageBikes || 0),
          internalUseBikes: Number(row.internalUseBikes || 0),
          inactiveBikes: Number(row.inactiveBikes || 0),
        },
        loans: {
          total: Number(row.totalLoans || 0),
          active: Number(row.activeLoans || 0),
          returned: Number(row.returnedLoans || 0),
          late: Number(row.lateLoans || 0),
        },
        maintenance: {
          total: Number(row.totalMaintenance || 0),
          active: Number(row.activeMaintenance || 0),
          finished: Number(row.finishedMaintenance || 0),
        },
      };
    }

    const now = new Date();

    const [
      totalUsers,
      pendingUsers,
      approvedUsers,
      totalEquipments,
      totalBikes,
      availableBikes,
      loanedBikes,
      maintenanceBikes,
      activeLoans,
      returnedLoans,
      totalLoans,
      lateLoans,
      totalMaintenance,
      activeMaintenance,
      finishedMaintenance,
    ] = await Promise.all([
      this.usersRepository.count(),

      this.usersRepository.count({
        where: { status: UserStatus.PENDING },
      }),

      this.usersRepository.count({
        where: { status: UserStatus.APPROVED },
      }),

      this.equipmentsRepository.count(),

      this.equipmentsRepository.count({
        where: { type: EquipmentType.BIKE },
      }),

      this.equipmentsRepository.count({
        where: {
          type: EquipmentType.BIKE,
          administrativeStatus: EquipmentAdministrativeStatus.ACTIVE,
          status: EquipmentStatus.AVAILABLE,
        },
      }),

      this.equipmentsRepository.count({
        where: {
          type: EquipmentType.BIKE,
          status: EquipmentStatus.LOANED,
        },
      }),

      this.equipmentsRepository.count({
        where: {
          type: EquipmentType.BIKE,
          status: EquipmentStatus.MAINTENANCE,
        },
      }),

      this.loansRepository.count({
        where: { status: LoanStatus.ACTIVE },
      }),

      this.loansRepository.count({
        where: { status: LoanStatus.RETURNED },
      }),

      this.loansRepository.count(),

      this.loansRepository.count({
        where: [
          { status: LoanStatus.LATE },
          {
            status: LoanStatus.ACTIVE,
            expectedReturnDate: LessThan(now),
          },
        ],
      }),

      this.maintenanceRepository.count(),

      this.maintenanceRepository.count({
        where: { status: MaintenanceStatus.IN_PROGRESS },
      }),

      this.maintenanceRepository.count({
        where: { status: MaintenanceStatus.FINISHED },
      }),
    ]);

    return {
      users: {
        total: totalUsers,
        pending: pendingUsers,
        approved: approvedUsers,
      },

      equipments: {
        total: totalEquipments,
        bikes: totalBikes,
        availableBikes,
        loanedBikes,
        maintenanceBikes,
      },

      loans: {
        total: totalLoans,
        active: activeLoans,
        returned: returnedLoans,
        late: lateLoans,
      },

      maintenance: {
        total: totalMaintenance,
        active: activeMaintenance,
        finished: finishedMaintenance,
      },
    };
  }
}
