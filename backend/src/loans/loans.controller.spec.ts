import { Test, TestingModule } from '@nestjs/testing';
import { LoansController } from './loans.controller';
import { LoansService } from './loans.service';
import { UserType } from '../users/entities/user.entity';

describe('LoansController (Security & Authorization)', () => {
  let controller: LoansController;
  let service: Record<string, jest.Mock>;

  beforeEach(async () => {
    service = {
      findAll: jest.fn().mockResolvedValue([{ id: 'all-loan' }]),
      findByUser: jest.fn().mockResolvedValue([{ id: 'own-loan' }]),
      signTerm: jest.fn().mockResolvedValue({ id: 'loan-1' }),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [LoansController],
      providers: [
        {
          provide: LoansService,
          useValue: service,
        },
      ],
    }).compile();

    controller = module.get<LoansController>(LoansController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('returns only own loans when findAll is called by a regular user', async () => {
    const req = {
      user: { id: 'student-1', userType: UserType.STUDENT },
    };

    const result = await controller.findAll(req);

    expect(service.findByUser).toHaveBeenCalledWith('student-1');
    expect(service.findAll).not.toHaveBeenCalled();
    expect(result).toEqual([{ id: 'own-loan' }]);
  });

  it('returns all loans when findAll is called by admin or operator', async () => {
    const req = {
      user: { id: 'admin-1', userType: UserType.ADMIN },
    };

    await controller.findAll(req);

    expect(service.findAll).toHaveBeenCalled();
    expect(service.findByUser).not.toHaveBeenCalled();
  });

  it('passes authenticated user to signTerm for ownership verification', async () => {
    const req = {
      user: { id: 'student-1', userType: UserType.STUDENT },
    };

    await controller.signTerm(
      'loan-1',
      {
        responsibilityTermAccepted: true,
        signatureImage: 'data:image/png;base64,abc',
      },
      req,
    );

    expect(service.signTerm).toHaveBeenCalledWith(
      'loan-1',
      expect.any(Object),
      req.user,
    );
  });
});
