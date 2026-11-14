import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DashboardService } from './dashboard.service';
import { User } from '../users/entities/user.entity';
import { Equipment } from '../equipments/entities/equipment.entity';
import { Loan } from '../loans/entities/loan.entity';
import { LoanRequest } from '../loan-requests/entities/loan-request.entity';
import { LoanRenewal } from '../loans/entities/loan-renewal.entity';
import { MaintenanceRecord } from '../maintenance/entities/maintenance-record.entity';

describe('DashboardService', () => {
  let service: DashboardService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DashboardService,
        { provide: getRepositoryToken(User), useValue: {} },
        { provide: getRepositoryToken(Equipment), useValue: {} },
        { provide: getRepositoryToken(Loan), useValue: {} },
        { provide: getRepositoryToken(LoanRequest), useValue: {} },
        { provide: getRepositoryToken(LoanRenewal), useValue: {} },
        { provide: getRepositoryToken(MaintenanceRecord), useValue: {} },
      ],
    }).compile();

    service = module.get<DashboardService>(DashboardService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
