import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { DashboardController } from './dashboard.controller';
import { DashboardService } from './dashboard.service';

import { User } from '../users/entities/user.entity';
import { Equipment } from '../equipments/entities/equipment.entity';
import { Loan } from '../loans/entities/loan.entity';
import { LoanRenewal } from '../loans/entities/loan-renewal.entity';
import { LoanRequest } from '../loan-requests/entities/loan-request.entity';
import { MaintenanceRecord } from '../maintenance/entities/maintenance-record.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      User,
      Equipment,
      Loan,
      LoanRenewal,
      LoanRequest,
      MaintenanceRecord,
    ]),
  ],
  controllers: [DashboardController],
  providers: [DashboardService],
})
export class DashboardModule {}
