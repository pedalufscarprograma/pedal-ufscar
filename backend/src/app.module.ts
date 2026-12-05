import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ScheduleModule } from '@nestjs/schedule';

import { UsersModule } from './users/users.module';
import { EquipmentsModule } from './equipments/equipments.module';
import { LoansModule } from './loans/loans.module';
import { AuthModule } from './auth/auth.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { MaintenanceModule } from './maintenance/maintenance.module';
import { AuditLogsModule } from './audit-logs/audit-logs.module';
import { SettingsModule } from './settings/settings.module';
import { LoanRequestsModule } from './loan-requests/loan-requests.module';
import { NotificationsModule } from './notifications/notifications.module';
import { OperatingHoursModule } from './operating-hours/operating-hours.module';
import { LostReportsModule } from './lost-reports/lost-reports.module';
import { RealtimeModule } from './realtime/realtime.module';
import { CloudinaryModule } from './cloudinary/cloudinary.module';
import { PedalUfscarImprovements1762099200000 } from './database/migrations/1762099200000-PedalUfscarImprovements';
import { PerformanceOptimizationIndexes1762185600000 } from './database/migrations/1762185600000-PerformanceOptimizationIndexes';
import { EquipmentStatesAndMultipleOperatingHours1764800000000 } from './database/migrations/1764800000000-EquipmentStatesAndMultipleOperatingHours';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }),

    ScheduleModule.forRoot(),

    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],

      useFactory: (config: ConfigService) => {
        const databaseUrl = config.get<string>('DATABASE_URL');
        const nodeEnv =
          config.get<string>('NODE_ENV') ||
          process.env.NODE_ENV ||
          'development';
        const isProduction = nodeEnv === 'production';
        const synchronize =
          !isProduction &&
          config.get<string>('DB_SYNCHRONIZE', 'false') === 'true';
        const migrations = [
          PedalUfscarImprovements1762099200000,
          PerformanceOptimizationIndexes1762185600000,
          EquipmentStatesAndMultipleOperatingHours1764800000000,
        ];

        if (databaseUrl) {
          return {
            type: 'postgres',
            url: databaseUrl,
            autoLoadEntities: true,
            synchronize,
            migrations,
            migrationsRun: false,
            ssl: {
              rejectUnauthorized: false,
            },
          };
        }

        return {
          type: 'postgres',
          host: config.get<string>('DB_HOST'),
          port: Number(config.get<string>('DB_PORT')),
          username: config.get<string>('DB_USERNAME'),
          password: config.get<string>('DB_PASSWORD'),
          database: config.get<string>('DB_NAME'),
          autoLoadEntities: true,
          synchronize,
          migrations,
          migrationsRun: false,
        };
      },
    }),

    UsersModule,
    EquipmentsModule,
    LoansModule,
    AuthModule,
    DashboardModule,
    MaintenanceModule,
    AuditLogsModule,
    SettingsModule,
    LoanRequestsModule,
    NotificationsModule,
    OperatingHoursModule,
    LostReportsModule,
    RealtimeModule,
    CloudinaryModule,
  ],
})
export class AppModule {}
