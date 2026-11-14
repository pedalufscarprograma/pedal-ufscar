import { ForbiddenException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';
import { UserType } from './entities/user.entity';
import { UserDocumentType } from './entities/user-document.entity';

describe('UsersController (Security & Authorization)', () => {
  let controller: UsersController;
  let usersService: Record<string, jest.Mock>;

  beforeEach(async () => {
    usersService = {
      getDocuments: jest.fn().mockResolvedValue([]),
      uploadDocument: jest.fn().mockResolvedValue({ message: 'ok' }),
      updatePhoto: jest.fn().mockResolvedValue({ photoUrl: 'url' }),
      acceptTerms: jest.fn().mockResolvedValue({ termsAccepted: true }),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [UsersController],
      providers: [
        {
          provide: UsersService,
          useValue: usersService,
        },
      ],
    }).compile();

    controller = module.get<UsersController>(UsersController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('blocks a regular user from viewing another user documents', () => {
    const req = {
      user: { id: 'student-1', userType: UserType.STUDENT },
    };

    expect(() =>
      controller.getDocuments('student-2', req),
    ).toThrow(ForbiddenException);
    expect(usersService.getDocuments).not.toHaveBeenCalled();
  });

  it('allows a regular user to view their own documents', async () => {
    const req = {
      user: { id: 'student-1', userType: UserType.STUDENT },
    };

    await controller.getDocuments('student-1', req);
    expect(usersService.getDocuments).toHaveBeenCalledWith('student-1');
  });

  it('allows an admin or operator to view any user documents', async () => {
    const adminReq = {
      user: { id: 'admin-1', userType: UserType.ADMIN },
    };

    await controller.getDocuments('student-2', adminReq);
    expect(usersService.getDocuments).toHaveBeenCalledWith('student-2');
  });

  it('blocks a regular user from uploading a document to another user profile', () => {
    const req = {
      user: { id: 'student-1', userType: UserType.STUDENT },
    };
    const fakeFile = {
      originalname: 'doc.pdf',
      mimetype: 'application/pdf',
    } as Express.Multer.File;

    expect(() =>
      controller.uploadDocument(
        'student-2',
        fakeFile,
        { type: UserDocumentType.RG_CIN },
        req,
      ),
    ).toThrow(ForbiddenException);
    expect(usersService.uploadDocument).not.toHaveBeenCalled();
  });

  it('blocks a regular user from updating photo or accepting terms for another user', () => {
    const req = {
      user: { id: 'student-1', userType: UserType.STUDENT },
    };
    const fakeFile = {
      originalname: 'photo.jpg',
      mimetype: 'image/jpeg',
    } as Express.Multer.File;

    expect(() =>
      controller.updatePhoto('student-2', fakeFile, req),
    ).toThrow(ForbiddenException);

    expect(() =>
      controller.acceptTerms('student-2', { termsVersion: '1.0' }, req),
    ).toThrow(ForbiddenException);
  });
});
