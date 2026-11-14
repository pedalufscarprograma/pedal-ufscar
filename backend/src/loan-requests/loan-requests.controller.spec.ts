import { ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test, TestingModule } from '@nestjs/testing';
import { LoanRequestsController } from './loan-requests.controller';
import { LoanRequestsService } from './loan-requests.service';
import { UserType } from '../users/entities/user.entity';
import { ROLES_KEY } from '../common/decorators/roles.decorator';

describe('LoanRequestsController (Security & Authorization)', () => {
  let controller: LoanRequestsController;
  let service: Record<string, jest.Mock>;

  beforeEach(async () => {
    service = {
      create: jest.fn().mockResolvedValue({ id: 'req-1' }),
      findAll: jest.fn().mockResolvedValue([{ id: 'all-1' }]),
      findByUser: jest.fn().mockResolvedValue([{ id: 'own-1' }]),
      findPending: jest.fn().mockResolvedValue([]),
      findOne: jest.fn(),
      review: jest.fn(),
      convertToLoan: jest.fn(),
      cancel: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [LoanRequestsController],
      providers: [
        {
          provide: LoanRequestsService,
          useValue: service,
        },
      ],
    }).compile();

    controller = module.get<LoanRequestsController>(LoanRequestsController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('returns only own loan requests when findAll is called by a regular user', async () => {
    const req = {
      user: { id: 'student-1', userType: UserType.STUDENT },
    };

    const result = await controller.findAll(req);

    expect(service.findByUser).toHaveBeenCalledWith('student-1');
    expect(service.findAll).not.toHaveBeenCalled();
    expect(result).toEqual([{ id: 'own-1' }]);
  });

  it('returns all loan requests when findAll is called by admin or operator', async () => {
    const req = {
      user: { id: 'operator-1', userType: UserType.OPERATOR },
    };

    await controller.findAll(req);

    expect(service.findAll).toHaveBeenCalled();
    expect(service.findByUser).not.toHaveBeenCalled();
  });

  it('prevents a regular user from viewing another user loan request by ID', async () => {
    service.findOne.mockResolvedValue({
      id: 'req-other',
      user: { id: 'student-2' },
    });

    const req = {
      user: { id: 'student-1', userType: UserType.STUDENT },
    };

    await expect(
      controller.findOne('req-other', req),
    ).rejects.toThrow(ForbiddenException);
  });

  it('prevents a regular user from creating a loan request for another user', () => {
    const req = {
      user: { id: 'student-1', userType: UserType.STUDENT },
    };

    expect(() =>
      controller.create(
        {
          userId: 'student-2',
          equipmentId: 'bike-1',
          purpose: 'Deslocamento acadêmico',
        },
        req,
      ),
    ).toThrow(ForbiddenException);
    expect(service.create).not.toHaveBeenCalled();
  });

  it('enforces ADMIN and OPERATOR roles on findPending and convertToLoan endpoints', () => {
    const reflector = new Reflector();

    const pendingRoles = reflector.get<UserType[]>(
      ROLES_KEY,
      LoanRequestsController.prototype.findPending,
    );
    const convertRoles = reflector.get<UserType[]>(
      ROLES_KEY,
      LoanRequestsController.prototype.convertToLoan,
    );

    expect(pendingRoles).toEqual([UserType.ADMIN, UserType.OPERATOR]);
    expect(convertRoles).toEqual([UserType.ADMIN, UserType.OPERATOR]);
  });
});
