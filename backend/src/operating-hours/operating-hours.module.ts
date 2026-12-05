import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuditLogsModule } from '../audit-logs/audit-logs.module';
import { RealtimeModule } from '../realtime/realtime.module';
import { OperatingHourPeriod } from './entities/operating-hour-period.entity';
import { OperatingHour } from './entities/operating-hour.entity';
import { OperatingHoursController } from './operating-hours.controller';
import { OperatingHoursService } from './operating-hours.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([OperatingHour, OperatingHourPeriod]),
    AuditLogsModule,
    RealtimeModule,
  ],
  controllers: [OperatingHoursController],
  providers: [OperatingHoursService],
  exports: [OperatingHoursService],
})
export class OperatingHoursModule {}
