import { DataSource, DataSourceOptions } from 'typeorm';
import { User } from '../users/entities/user.entity';
import { UserDocument } from '../users/entities/user-document.entity';
import { Equipment } from '../equipments/entities/equipment.entity';
import { LoanRequest } from '../loan-requests/entities/loan-request.entity';
import { Loan } from '../loans/entities/loan.entity';
import { LoanRenewal } from '../loans/entities/loan-renewal.entity';
import { Notification } from '../notifications/entities/notification.entity';
import { AuditLog } from '../audit-logs/entities/audit-log.entity';
import { MaintenanceRecord } from '../maintenance/entities/maintenance-record.entity';
import { LostReport } from '../lost-reports/entities/lost-report.entity';
import { Setting } from '../settings/entities/setting.entity';
import { OperatingHour } from '../operating-hours/entities/operating-hour.entity';
import { OperatingHourPeriod } from '../operating-hours/entities/operating-hour-period.entity';
import { PasswordResetToken } from '../auth/entities/password-reset-token.entity';
import { PedalUfscarImprovements1762099200000 } from './migrations/1762099200000-PedalUfscarImprovements';
import { PerformanceOptimizationIndexes1762185600000 } from './migrations/1762185600000-PerformanceOptimizationIndexes';
import { EquipmentStatesAndMultipleOperatingHours1764800000000 } from './migrations/1764800000000-EquipmentStatesAndMultipleOperatingHours';

const databaseUrl = process.env.DATABASE_URL;

const entities = [
  User,
  UserDocument,
  Equipment,
  LoanRequest,
  Loan,
  LoanRenewal,
  Notification,
  AuditLog,
  MaintenanceRecord,
  LostReport,
  Setting,
  OperatingHour,
  OperatingHourPeriod,
  PasswordResetToken,
];

const migrations = [
  PedalUfscarImprovements1762099200000,
  PerformanceOptimizationIndexes1762185600000,
  EquipmentStatesAndMultipleOperatingHours1764800000000,
];

export const dataSourceOptions: DataSourceOptions = databaseUrl
  ? {
      type: 'postgres',
      url: databaseUrl,
      entities,
      migrations,
      synchronize: false,
      ssl: {
        rejectUnauthorized: false,
      },
    }
  : {
      type: 'postgres',
      host: process.env.DB_HOST || 'localhost',
      port: Number(process.env.DB_PORT || 5432),
      username: process.env.DB_USERNAME || 'postgres',
      password: process.env.DB_PASSWORD || 'postgres',
      database: process.env.DB_NAME || 'pedal_ufscar',
      entities,
      migrations,
      synchronize: false,
    };

const AppDataSource = new DataSource(dataSourceOptions);

export default AppDataSource;
