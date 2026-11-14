import { BadRequestException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { AuthService } from './auth.service';
import { PasswordResetToken } from './entities/password-reset-token.entity';
import { User, UserType } from '../users/entities/user.entity';
import { UsersService } from '../users/users.service';

describe('AuthService (Public Registration Security)', () => {
  let service: AuthService;
  let usersService: Record<string, jest.Mock>;

  beforeEach(async () => {
    usersService = {
      findByEmail: jest.fn().mockResolvedValue(null),
      createWithPassword: jest.fn().mockImplementation(async (data) => ({
        id: 'user-1',
        ...data,
      })),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        {
          provide: UsersService,
          useValue: usersService,
        },
        {
          provide: JwtService,
          useValue: {
            sign: jest.fn().mockReturnValue('signed-jwt-token'),
          },
        },
        {
          provide: getRepositoryToken(User),
          useValue: {},
        },
        {
          provide: getRepositoryToken(PasswordResetToken),
          useValue: {},
        },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('rejects public registration with ADMIN, OPERATOR, or MECHANIC role', async () => {
    await expect(
      service.register({
        fullName: 'Fake Admin',
        email: 'admin@ufscar.br',
        password: 'password123',
        userType: UserType.ADMIN,
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.register({
        fullName: 'Fake Operator',
        email: 'operator@ufscar.br',
        password: 'password123',
        userType: UserType.OPERATOR,
      }),
    ).rejects.toThrow(BadRequestException);

    expect(usersService.createWithPassword).not.toHaveBeenCalled();
  });

  it('allows public registration for valid external user types (e.g. STUDENT)', async () => {
    const result = await service.register({
      fullName: 'Estudante UFSCar',
      email: 'estudante@estudante.ufscar.br',
      password: 'password123',
      ufscarNumber: '800123',
      userType: UserType.STUDENT,
    });

    expect(usersService.createWithPassword).toHaveBeenCalled();
    expect(result.accessToken).toBe('signed-jwt-token');
    expect(result.user.email).toBe('estudante@estudante.ufscar.br');
  });
});
