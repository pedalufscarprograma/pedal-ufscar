import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuditLogsModule } from '../audit-logs/audit-logs.module';
import { LoanRequest } from '../loan-requests/entities/loan-request.entity';
import { Loan } from '../loans/entities/loan.entity';
import { MaintenanceRecord } from '../maintenance/entities/maintenance-record.entity';
import { RealtimeModule } from '../realtime/realtime.module';

import { EquipmentsController } from './equipments.controller';
import { EquipmentsService } from './equipments.service';
import { Equipment } from './entities/equipment.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([Equipment, Loan, LoanRequest, MaintenanceRecord]),
    AuditLogsModule,
    RealtimeModule,
  ],
  controllers: [EquipmentsController],
  providers: [EquipmentsService],
  exports: [EquipmentsService],
})
export class EquipmentsModule {}
