import { BadRequestException } from '@nestjs/common';
import { UsersService } from './users.service';
import { User, UserStatus, UserType } from './entities/user.entity';
import { UserDocumentType } from './entities/user-document.entity';

describe('UsersService — Grupo 2 (Atestado de Matrícula e Declaração de Residência)', () => {
  let service: UsersService;
  let usersRepository: any;
  let userDocumentsRepository: any;
  let auditLogsService: any;
  let notificationsService: any;
  let realtimeGateway: any;
  let cloudinaryService: any;

  beforeEach(() => {
    usersRepository = {
      findOne: jest.fn(),
      create: jest.fn((data) => ({ id: 'user-1', ...data })),
      save: jest.fn(async (data) => ({ id: 'user-1', ...data })),
      find: jest.fn(),
    };

    userDocumentsRepository = {
      findOne: jest.fn(),
      create: jest.fn((data) => ({ id: 'doc-1', ...data })),
      save: jest.fn(async (data) => ({ id: 'doc-1', ...data })),
      find: jest.fn(),
    };

    auditLogsService = {
      register: jest.fn().mockResolvedValue(undefined),
    };

    notificationsService = {
      createSuccess: jest.fn().mockResolvedValue(undefined),
      createWarning: jest.fn().mockResolvedValue(undefined),
      createError: jest.fn().mockResolvedValue(undefined),
    };

    realtimeGateway = {
      emitToAdmins: jest.fn(),
      emitToUser: jest.fn(),
    };

    cloudinaryService = {
      uploadFile: jest.fn().mockResolvedValue({
        secure_url: 'https://res.cloudinary.com/demo/doc.pdf',
        public_id: 'pedal-ufscar/users/documents/user-1/doc',
      }),
      deleteFile: jest.fn().mockResolvedValue(undefined),
    };

    service = new UsersService(
      usersRepository,
      userDocumentsRepository,
      auditLogsService,
      notificationsService,
      realtimeGateway,
      cloudinaryService,
    );
  });

  describe('Melhoria 1 — Atestado de Matrícula', () => {
    it('deve manter o RA (ufscarNumber e documento ra_identidade_funcional) e permitir anexar atestado_matricula separadamente', async () => {
      const studentUser = {
        id: 'student-1',
        fullName: 'Aluna UFSCar',
        email: 'aluna@estudante.ufscar.br',
        ufscarNumber: '800123',
        userType: UserType.STUDENT,
        status: UserStatus.PENDING,
      } as User;

      jest.spyOn(service, 'findOne').mockResolvedValue(studentUser);
      userDocumentsRepository.findOne.mockResolvedValue(null);

      const raUpload = await service.uploadDocument(
        'student-1',
        {
          originalname: 'ra.pdf',
          mimetype: 'application/pdf',
          buffer: Buffer.from('ra'),
        } as Express.Multer.File,
        UserDocumentType.RA_IDENTIDADE_FUNCIONAL,
      );

      const atestadoUpload = await service.uploadDocument(
        'student-1',
        {
          originalname: 'atestado_matricula.pdf',
          mimetype: 'application/pdf',
          buffer: Buffer.from('atestado'),
        } as Express.Multer.File,
        UserDocumentType.ATESTADO_MATRICULA,
      );

      expect(raUpload.document.type).toBe(
        UserDocumentType.RA_IDENTIDADE_FUNCIONAL,
      );
      expect(atestadoUpload.document.type).toBe(
        UserDocumentType.ATESTADO_MATRICULA,
      );
      expect(atestadoUpload.document.user.id).toBe('student-1');
    });

    it.each(['application/pdf', 'image/jpeg', 'image/jpg', 'image/png'])(
      'deve permitir o formato %s para o atestado de matrícula',
      async (mimetype) => {
        jest.spyOn(service, 'findOne').mockResolvedValue({
          id: 'student-1',
          fullName: 'Aluna UFSCar',
          email: 'aluna@estudante.ufscar.br',
        } as User);
        userDocumentsRepository.findOne.mockResolvedValue(null);

        const result = await service.uploadDocument(
          'student-1',
          {
            originalname: 'atestado',
            mimetype,
            buffer: Buffer.from('file'),
          } as Express.Multer.File,
          UserDocumentType.ATESTADO_MATRICULA,
        );

        expect(result.document.mimeType).toBe(mimetype);
      },
    );

    it('deve rejeitar formatos não permitidos (ex: text/plain)', async () => {
      await expect(
        service.uploadDocument(
          'student-1',
          {
            originalname: 'malicious.txt',
            mimetype: 'text/plain',
            buffer: Buffer.from('txt'),
          } as Express.Multer.File,
          UserDocumentType.ATESTADO_MATRICULA,
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('Melhoria 2 — Comprovante e Declaração de Residência', () => {
    it('deve persistir residenceProofInOwnName = false quando o comprovante não estiver em nome do próprio usuário', async () => {
      usersRepository.findOne.mockResolvedValue(null);

      const created = await service.createWithPassword({
        fullName: 'Estudante República',
        email: 'rep@estudante.ufscar.br',
        ufscarNumber: '800999',
        address: 'Rua São Carlos, 100',
        residenceProofInOwnName: false,
        userType: UserType.STUDENT,
        passwordHash: 'hashed-pw',
      });

      expect(created.residenceProofInOwnName).toBe(false);
    });

    it('deve preservar compatibilidade com usuários existentes assumindo residenceProofInOwnName = true por padrão', async () => {
      usersRepository.findOne.mockResolvedValue(null);

      const created = await service.createWithPassword({
        fullName: 'Usuário Padrão',
        email: 'padrao@ufscar.br',
        userType: UserType.STUDENT,
        passwordHash: 'hashed-pw',
      });

      expect(created.residenceProofInOwnName).toBe(true);
    });

    it('deve permitir anexar declaracao_residencia e disponibilizar tanto o comprovante quanto a declaração para visualização administrativa', async () => {
      const user = {
        id: 'user-rep',
        fullName: 'Estudante República',
        email: 'rep@estudante.ufscar.br',
        residenceProofInOwnName: false,
      } as User;

      jest.spyOn(service, 'findOne').mockResolvedValue(user);
      userDocumentsRepository.findOne.mockResolvedValue(null);

      const uploadDecl = await service.uploadDocument(
        'user-rep',
        {
          originalname: 'declaracao_assinada.jpg',
          mimetype: 'image/jpeg',
          buffer: Buffer.from('img'),
        } as Express.Multer.File,
        UserDocumentType.DECLARACAO_RESIDENCIA,
      );

      expect(uploadDecl.document.type).toBe(
        UserDocumentType.DECLARACAO_RESIDENCIA,
      );

      userDocumentsRepository.find.mockResolvedValue([
        {
          id: 'doc-comp',
          type: UserDocumentType.COMPROVANTE_ENDERECO,
          originalName: 'conta_luz.pdf',
        },
        {
          id: 'doc-decl',
          type: UserDocumentType.DECLARACAO_RESIDENCIA,
          originalName: 'declaracao_assinada.jpg',
        },
      ]);

      const docs = await service.getDocuments('user-rep');
      expect(docs).toHaveLength(2);
      expect(docs.map((d: any) => d.type)).toEqual([
        UserDocumentType.COMPROVANTE_ENDERECO,
        UserDocumentType.DECLARACAO_RESIDENCIA,
      ]);
    });
  });
});
