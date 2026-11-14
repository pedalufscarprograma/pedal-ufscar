import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';

import * as bcrypt from 'bcrypt';
import { Repository } from 'typeorm';

import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { AuditAction } from '../audit-logs/entities/audit-log.entity';

import { NotificationsService } from '../notifications/notifications.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { CloudinaryService } from '../cloudinary/cloudinary.service';
import { Loan } from '../loans/entities/loan.entity';
import { LoanRenewal } from '../loans/entities/loan-renewal.entity';
import { LoanRequest } from '../loan-requests/entities/loan-request.entity';
import { LostReport } from '../lost-reports/entities/lost-report.entity';
import { MaintenanceRecord } from '../maintenance/entities/maintenance-record.entity';
import { Notification } from '../notifications/entities/notification.entity';
import { PasswordResetToken } from '../auth/entities/password-reset-token.entity';

import { CreateUserDto } from './dto/create-user.dto';
import { User, UserStatus, UserType } from './entities/user.entity';
import { CreateInternalUserDto } from './dto/create-internal-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';

import {
  UserDocument,
  UserDocumentType,
} from './entities/user-document.entity';

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,

    @InjectRepository(UserDocument)
    private readonly userDocumentsRepository: Repository<UserDocument>,

    private readonly auditLogsService: AuditLogsService,

    private readonly notificationsService: NotificationsService,

    private readonly realtimeGateway: RealtimeGateway,

    private readonly cloudinaryService: CloudinaryService,
  ) {}

  private sanitizeUser<T extends Partial<User>>(user: T): T {
    if (!user) return user;
    const {
      passwordHash: _passwordHash,
      photoPublicId: _photoPublicId,
      pendingCpf: _pendingCpf,
      pendingRg: _pendingRg,
      pendingBirthDate: _pendingBirthDate,
      pendingUfscarNumber: _pendingUfscarNumber,
      ...safeUser
    } = user as any;
    return safeUser as T;
  }

  private notifyAdminsAboutUserRequest(payload?: any) {
    this.realtimeGateway.emitToAdmins('users.updated', payload || {});

    this.realtimeGateway.emitToAdmins('admin.notification.sound', {
      type: 'user_registered',
      title: 'Novo cadastro recebido',
    });
  }

  private notifyUserAboutAdminDecision(userId: string, payload?: any) {
    this.realtimeGateway.emitToUser(
      userId,
      'user.notification.sound',
      payload || {},
    );
  }

  async create(createUserDto: CreateUserDto, actor?: User) {
    const existingUser = await this.usersRepository.findOne({
      where: { email: createUserDto.email },
    });

    if (existingUser) {
      throw new BadRequestException('Já existe um usuário com este e-mail.');
    }

    const passwordHash = await bcrypt.hash(createUserDto.password, 10);

    const user = this.usersRepository.create({
      fullName: createUserDto.fullName,
      email: createUserDto.email,
      phone: createUserDto.phone || null,
      cpf: createUserDto.cpf || null,
      rg: createUserDto.rg || null,

      birthDate: createUserDto.birthDate
        ? new Date(createUserDto.birthDate)
        : null,

      birthPlace: createUserDto.birthPlace || null,
      nationality: createUserDto.nationality || null,

      ufscarNumber: createUserDto.ufscarNumber || null,
      courseOrDepartment: createUserDto.courseOrDepartment || null,
      address: createUserDto.address || null,
      residenceProofInOwnName:
        createUserDto.residenceProofInOwnName ?? true,

      racialIdentity: createUserDto.racialIdentity || null,
      indigenousPeople:
        createUserDto.racialIdentity === 'Indígena'
          ? createUserDto.indigenousPeople || null
          : null,
      genderIdentity: createUserDto.genderIdentity || null,
      socialClass: createUserDto.socialClass || null,

      photoUrl: null,
      photoPublicId: null,
      userType: createUserDto.userType,
      passwordHash,
      status: UserStatus.PENDING,
      termsAccepted: false,
      termsAcceptedAt: null,
      termsVersion: null,
    });

    const savedUser = await this.usersRepository.save(user);

    await this.auditLogsService.register({
      userId: actor?.id ?? savedUser.id,
      userName: actor?.fullName ?? savedUser.fullName,
      action: AuditAction.CREATE_USER,
      entity: 'users',
      entityId: savedUser.id,
      description: `Usuário cadastrado: ${savedUser.fullName} (${savedUser.email})`,
    });

    this.notifyAdminsAboutUserRequest({
      source: 'users',
      userId: savedUser.id,
      title: 'Novo cadastro recebido',
    });

    return this.sanitizeUser(savedUser);
  }

  async createInternalUser(dto: CreateInternalUserDto, actor?: User) {
    const allowedTypes = [
      UserType.ADMIN,
      UserType.OPERATOR,
      UserType.MECHANIC,
    ];

    if (!allowedTypes.includes(dto.userType)) {
      throw new BadRequestException(
        'Somente usuários internos podem ser criados por esta rota.',
      );
    }

    const existingUser = await this.usersRepository.findOne({
      where: { email: dto.email },
    });

    if (existingUser) {
      throw new BadRequestException('Já existe um usuário com este e-mail.');
    }

    const passwordHash = await bcrypt.hash(dto.password, 10);

    const user = this.usersRepository.create({
      fullName: dto.fullName,
      email: dto.email,
      phone: dto.phone || null,
      cpf: dto.cpf || null,
      rg: dto.rg || null,

      birthDate: null,
      birthPlace: null,
      nationality: null,

      ufscarNumber: null,
      courseOrDepartment: 'Usuário interno do sistema',
      address: null,
      residenceProofInOwnName: true,

      racialIdentity: null,
      indigenousPeople: null,
      genderIdentity: null,
      socialClass: null,

      photoUrl: null,
      photoPublicId: null,
      userType: dto.userType,
      passwordHash,
      status: UserStatus.APPROVED,
      termsAccepted: true,
      termsAcceptedAt: new Date(),
      termsVersion: '1.0',
    });

    const savedUser = await this.usersRepository.save(user);

    await this.auditLogsService.register({
      userId: actor?.id || null,
      userName: actor?.fullName || null,
      action: AuditAction.CREATE_USER,
      entity: 'users',
      entityId: savedUser.id,
      description: `Usuário interno criado: ${savedUser.fullName} (${savedUser.email})`,
    });

    return this.sanitizeUser(savedUser);
  }

  async createWithPassword(data: Partial<User>) {
    const user = this.usersRepository.create({
      ...data,
      residenceProofInOwnName:
        data.residenceProofInOwnName ?? true,
    });

    const savedUser = await this.usersRepository.save(user);

    await this.auditLogsService.register({
      userId: savedUser.id,
      userName: savedUser.fullName,
      action: AuditAction.CREATE_USER,
      entity: 'users',
      entityId: savedUser.id,
      description: `Usuário criado com senha: ${savedUser.fullName} (${savedUser.email})`,
    });

    this.notifyAdminsAboutUserRequest({
      source: 'users',
      userId: savedUser.id,
      title: 'Novo cadastro recebido',
    });

    return this.sanitizeUser(savedUser);
  }

  async findByEmail(email: string) {
    return this.usersRepository.findOne({
      where: { email },
    });
  }

  async findByEmailWithPassword(email: string) {
    if (typeof this.usersRepository.createQueryBuilder === 'function') {
      return this.usersRepository
        .createQueryBuilder('user')
        .addSelect('user.passwordHash')
        .where('user.email = :email', { email })
        .getOne();
    }

    return this.usersRepository.findOne({
      where: { email },
    });
  }

  async findAll() {
    const users = await this.usersRepository.find({
      order: {
        createdAt: 'DESC',
      },
    });

    return users.map((user) => this.sanitizeUser(user));
  }

  async findOneForAuth(id: string) {
    const user = await this.usersRepository.findOne({
      where: { id },
      select: {
        id: true,
        fullName: true,
        email: true,
        userType: true,
        status: true,
        termsAccepted: true,
      },
    });

    if (!user) {
      throw new NotFoundException('Usuário não encontrado.');
    }

    return this.sanitizeUser(user);
  }

  async findOne(id: string) {
    const user = await this.usersRepository.findOne({
      where: { id },
      relations: {
        documents: true,
      },
    });

    if (!user) {
      throw new NotFoundException('Usuário não encontrado.');
    }

    return this.sanitizeUser(user);
  }

  async update(id: string, dto: UpdateUserDto, actor?: User) {
    const user = await this.findOne(id);

    if (dto.email && dto.email !== user.email) {
      const existing = await this.usersRepository.findOne({
        where: { email: dto.email.trim().toLowerCase() },
      });

      if (existing && existing.id !== user.id) {
        throw new BadRequestException('Já existe um usuário com este e-mail.');
      }
    }

    Object.assign(user, {
      fullName: dto.fullName?.trim() || user.fullName,
      email: dto.email?.trim().toLowerCase() || user.email,
      phone: dto.phone !== undefined ? dto.phone?.trim() || null : user.phone,
      cpf: dto.cpf !== undefined ? dto.cpf?.trim() || null : user.cpf,
      rg: dto.rg !== undefined ? dto.rg?.trim() || null : user.rg,
      birthDate: dto.birthDate !== undefined
        ? dto.birthDate ? new Date(dto.birthDate) : null
        : user.birthDate,
      birthPlace: dto.birthPlace !== undefined ? dto.birthPlace?.trim() || null : user.birthPlace,
      nationality: dto.nationality !== undefined ? dto.nationality?.trim() || null : user.nationality,
      ufscarNumber: dto.ufscarNumber !== undefined ? dto.ufscarNumber?.trim() || null : user.ufscarNumber,
      courseOrDepartment: dto.courseOrDepartment !== undefined ? dto.courseOrDepartment?.trim() || null : user.courseOrDepartment,
      address: dto.address !== undefined ? dto.address?.trim() || null : user.address,
      residenceProofInOwnName:
        dto.residenceProofInOwnName !== undefined
          ? dto.residenceProofInOwnName
          : user.residenceProofInOwnName,
      userType: dto.userType ?? user.userType,
      status: dto.status ?? user.status,
    });

    const savedUser = await this.usersRepository.save(user);

    await this.auditLogsService.register({
      userId: actor?.id || null,
      userName: actor?.fullName || null,
      action: AuditAction.UPDATE_USER,
      entity: 'users',
      entityId: savedUser.id,
      description: `Usuário editado: ${savedUser.fullName} (${savedUser.email})`,
    });

    return this.sanitizeUser(savedUser);
  }

  async remove(id: string, actor?: User) {
    if (actor?.id === id) {
      throw new BadRequestException('Você não pode excluir a própria conta administrativa.');
    }

    const user = await this.findOne(id);
    const manager = this.usersRepository.manager;

    const linkedRecords =
      (await manager.getRepository(Loan).count({ where: { user: { id } } })) +
      (await manager.getRepository(LoanRequest).count({ where: [{ user: { id } }, { reviewedBy: { id } }] })) +
      (await manager.getRepository(LostReport).count({ where: { user: { id } } })) +
      (await manager.getRepository(LoanRenewal).count({ where: [{ requestedBy: { id } }, { reviewedBy: { id } }] })) +
      (await manager.getRepository(MaintenanceRecord).count({ where: [{ reportedBy: { id } }, { mechanic: { id } }] }));

    if (linkedRecords > 0) {
      throw new BadRequestException(
        'Este usuário possui histórico operacional. Para preservar os registros, cancele ou bloqueie a conta em vez de excluí-la.',
      );
    }

    const profilePublicId = user.photoPublicId;
    const documentPublicIds = user.documents
      .map((document) => document.filePublicId)
      .filter((value): value is string => Boolean(value));

    await manager.transaction(async (transactionManager) => {
      await transactionManager.getRepository(Notification).delete({ user: { id } });
      await transactionManager.getRepository(PasswordResetToken).delete({ user: { id } });
      await transactionManager.getRepository(UserDocument).delete({ user: { id } });
      await transactionManager.getRepository(User).delete(id);
    });

    if (profilePublicId) {
      await this.cloudinaryService.deleteFile(profilePublicId, 'image');
    }

    for (const publicId of documentPublicIds) {
      await this.cloudinaryService.deleteFile(publicId, 'image');
    }

    await this.auditLogsService.register({
      userId: actor?.id || null,
      userName: actor?.fullName || null,
      action: AuditAction.DELETE_USER,
      entity: 'users',
      entityId: id,
      description: `Usuário excluído permanentemente: ${user.fullName} (${user.email})`,
    });

    return { message: 'Usuário excluído permanentemente com sucesso.' };
  }

  async updatePhoto(
    id: string,
    file: Express.Multer.File,
    actor?: User,
  ) {
    if (!file) {
      throw new BadRequestException(
        'A foto de perfil é obrigatória.',
      );
    }

    const allowedMimeTypes = [
      'image/jpeg',
      'image/jpg',
      'image/png',
      'image/webp',
    ];

    if (!allowedMimeTypes.includes(file.mimetype)) {
      throw new BadRequestException(
        'Formato inválido. Envie uma imagem JPG, JPEG, PNG ou WEBP.',
      );
    }

    const user = await this.findOne(id);

    const oldPhotoPublicId = user.photoPublicId;

    const uploadResult =
      await this.cloudinaryService.uploadFile(
        file,
        'pedal-ufscar/users/profile-photos',
      );

    user.photoUrl = uploadResult.secure_url;
    user.photoPublicId = uploadResult.public_id;

    let savedUser: User;

    try {
      savedUser = await this.usersRepository.save(user);
    } catch (error) {
      await this.cloudinaryService.deleteFile(
        uploadResult.public_id,
        'image',
      );

      throw error;
    }

    if (
      oldPhotoPublicId &&
      oldPhotoPublicId !== savedUser.photoPublicId
    ) {
      await this.cloudinaryService.deleteFile(
        oldPhotoPublicId,
        'image',
      );
    }

    await this.auditLogsService.register({
      userId: actor?.id || null,
      userName: actor?.fullName || null,
      action: AuditAction.UPDATE_USER,
      entity: 'users',
      entityId: savedUser.id,
      description: `Foto de perfil atualizada: ${savedUser.fullName} (${savedUser.email})`,
    });

    return {
      message: 'Foto de perfil atualizada com sucesso.',
      photoUrl: savedUser.photoUrl,
      photoPublicId: savedUser.photoPublicId,
      user: this.sanitizeUser(savedUser),
    };
  }

  async acceptTerms(id: string, termsVersion: string, actor?: User) {
    const user = await this.findOne(id);

    if (user.status !== UserStatus.APPROVED) {
      throw new BadRequestException(
        'Somente usuários aprovados podem aceitar os termos de uso.',
      );
    }

    if (user.termsAccepted) {
      throw new BadRequestException(
        'Os termos de uso já foram aceitos por este usuário.',
      );
    }

    user.termsAccepted = true;
    user.termsAcceptedAt = new Date();
    user.termsVersion = termsVersion || '1.0';

    const savedUser = await this.usersRepository.save(user);

    await this.auditLogsService.register({
      userId: actor?.id ?? savedUser.id,
      userName: actor?.fullName ?? savedUser.fullName,
      action: AuditAction.ACCEPT_TERMS,
      entity: 'users',
      entityId: savedUser.id,
      description: `Termos gerais de uso aceitos por ${savedUser.fullName} (${savedUser.email}) - versão ${savedUser.termsVersion}`,
    });

    await this.notificationsService.createSuccess(
      savedUser.id,
      'Termos aceitos',
      'Você aceitou os termos gerais de uso do PEDAL-UFSCar e já pode solicitar bicicletas.',
    );

    return this.sanitizeUser(savedUser);
  }

  async approve(id: string, actor?: User) {
    const user = await this.findOne(id);

    user.status = UserStatus.APPROVED;

    const savedUser = await this.usersRepository.save(user);

    await this.auditLogsService.register({
      userId: actor?.id || null,
      userName: actor?.fullName || null,
      action: AuditAction.APPROVE_USER,
      entity: 'users',
      entityId: savedUser.id,
      description: `Usuário aprovado: ${savedUser.fullName} (${savedUser.email})`,
    });

    await this.notificationsService.createSuccess(
      savedUser.id,
      'Cadastro aprovado',
      'Seu cadastro foi aprovado. Para solicitar bicicletas, leia e aceite os termos gerais de uso do PEDAL-UFSCar.',
    );

    this.realtimeGateway.emitToAdmins('users.updated', {
      source: 'users',
      userId: savedUser.id,
    });

    this.notifyUserAboutAdminDecision(savedUser.id, {
      type: 'user_approved',
      title: 'Cadastro aprovado',
    });

    return this.sanitizeUser(savedUser);
  }

  async suspend(id: string, actor?: User) {
    const user = await this.findOne(id);

    user.status = UserStatus.SUSPENDED;

    const savedUser = await this.usersRepository.save(user);

    await this.auditLogsService.register({
      userId: actor?.id || null,
      userName: actor?.fullName || null,
      action: AuditAction.SUSPEND_USER,
      entity: 'users',
      entityId: savedUser.id,
      description: `Usuário suspenso: ${savedUser.fullName} (${savedUser.email})`,
    });

    await this.notificationsService.createWarning(
      savedUser.id,
      'Cadastro suspenso',
      'Seu cadastro foi suspenso. Entre em contato com a equipe responsável.',
    );

    this.realtimeGateway.emitToAdmins('users.updated', {
      source: 'users',
      userId: savedUser.id,
    });

    this.notifyUserAboutAdminDecision(savedUser.id, {
      type: 'user_suspended',
      title: 'Cadastro suspenso',
    });

    return this.sanitizeUser(savedUser);
  }

  async suspendForLateLoan(id: string) {
    const user = await this.findOne(id);

    user.status = UserStatus.SUSPENDED;

    const savedUser = await this.usersRepository.save(user);

    await this.auditLogsService.register({
      userId: null,
      userName: 'Sistema',
      action: AuditAction.SUSPEND_USER,
      entity: 'users',
      entityId: savedUser.id,
      description: `Usuário suspenso automaticamente por atraso na devolução: ${savedUser.fullName} (${savedUser.email})`,
    });

    await this.notificationsService.createWarning(
      savedUser.id,
      'Cadastro suspenso por atraso',
      'Seu cadastro foi suspenso automaticamente porque a bicicleta não foi devolvida dentro do prazo. Procure a equipe responsável do PEDAL-UFSCar.',
    );

    this.realtimeGateway.emitToAdmins('users.updated', {
      source: 'users',
      userId: savedUser.id,
    });

    this.notifyUserAboutAdminDecision(savedUser.id, {
      type: 'user_suspended_late_loan',
      title: 'Cadastro suspenso por atraso',
    });

    return this.sanitizeUser(savedUser);
  }

  async block(id: string, actor?: User) {
    const user = await this.findOne(id);

    user.status = UserStatus.BLOCKED;

    const savedUser = await this.usersRepository.save(user);

    await this.auditLogsService.register({
      userId: actor?.id || null,
      userName: actor?.fullName || null,
      action: AuditAction.BLOCK_USER,
      entity: 'users',
      entityId: savedUser.id,
      description: `Usuário bloqueado: ${savedUser.fullName} (${savedUser.email})`,
    });

    await this.notificationsService.createWarning(
      savedUser.id,
      'Cadastro bloqueado',
      'Seu cadastro foi bloqueado. Entre em contato com a equipe responsável.',
    );

    this.realtimeGateway.emitToAdmins('users.updated', {
      source: 'users',
      userId: savedUser.id,
    });

    this.notifyUserAboutAdminDecision(savedUser.id, {
      type: 'user_blocked',
      title: 'Cadastro bloqueado',
    });

    return this.sanitizeUser(savedUser);
  }

  async cancel(id: string, actor?: User) {
    const user = await this.findOne(id);

    user.status = UserStatus.CANCELLED;

    const savedUser = await this.usersRepository.save(user);

    await this.auditLogsService.register({
      userId: actor?.id || null,
      userName: actor?.fullName || null,
      action: AuditAction.CANCEL_USER,
      entity: 'users',
      entityId: savedUser.id,
      description: `Usuário cancelado: ${savedUser.fullName} (${savedUser.email})`,
    });

    await this.notificationsService.createWarning(
      savedUser.id,
      'Cadastro cancelado',
      'Seu cadastro foi cancelado. Entre em contato com a equipe responsável.',
    );

    this.realtimeGateway.emitToAdmins('users.updated', {
      source: 'users',
      userId: savedUser.id,
    });

    this.notifyUserAboutAdminDecision(savedUser.id, {
      type: 'user_cancelled',
      title: 'Cadastro cancelado',
    });

    return this.sanitizeUser(savedUser);
  }

  async uploadDocument(
    id: string,
    file: Express.Multer.File,
    type: UserDocumentType,
    actor?: User,
  ) {
    if (!file) {
      throw new BadRequestException(
        'O arquivo do documento é obrigatório.',
      );
    }

    if (!type) {
      throw new BadRequestException(
        'O tipo do documento é obrigatório.',
      );
    }

    const allowedTypes = Object.values(
      UserDocumentType,
    );

    if (!allowedTypes.includes(type)) {
      throw new BadRequestException(
        'Tipo de documento inválido.',
      );
    }

    const allowedMimeTypes = [
      'application/pdf',
      'image/jpeg',
      'image/png',
      'image/jpg',
    ];

    if (!allowedMimeTypes.includes(file.mimetype)) {
      throw new BadRequestException(
        'Formato inválido. Envie PDF, JPG, JPEG ou PNG.',
      );
    }

    const user = await this.findOne(id);

    let document =
      await this.userDocumentsRepository.findOne({
        where: {
          user: {
            id: user.id,
          },
          type,
        },

        relations: {
          user: true,
        },
      });

    const oldFilePublicId =
      document?.filePublicId || null;

    const uploadResult =
      await this.cloudinaryService.uploadFile(
        file,
        `pedal-ufscar/users/documents/${user.id}`,
      );

    if (document) {
      document.fileUrl = uploadResult.secure_url;
      document.filePublicId = uploadResult.public_id;
      document.originalName = file.originalname;
      document.mimeType = file.mimetype;
    } else {
      document =
        this.userDocumentsRepository.create({
          type,
          fileUrl: uploadResult.secure_url,
          filePublicId: uploadResult.public_id,
          originalName: file.originalname,
          mimeType: file.mimetype,
          user,
        });
    }

    let savedDocument: UserDocument;

    try {
      savedDocument =
        await this.userDocumentsRepository.save(
          document,
        );
    } catch (error) {
      await this.cloudinaryService.deleteFile(
        uploadResult.public_id,
        'image',
      );

      throw error;
    }

    if (
      oldFilePublicId &&
      oldFilePublicId !==
        savedDocument.filePublicId
    ) {
      await this.cloudinaryService.deleteFile(
        oldFilePublicId,
        'image',
      );
    }

    await this.auditLogsService.register({
      userId: actor?.id ?? user.id,
      userName: actor?.fullName ?? user.fullName,
      action: AuditAction.UPDATE_USER,
      entity: 'user_documents',
      entityId: savedDocument.id,
      description: `Documento enviado/atualizado para o usuário ${user.fullName} (${user.email}): ${type}`,
    });

    return {
      message: 'Documento enviado com sucesso.',
      document: savedDocument,
    };
  }

  async getDocuments(id: string) {
    const user = await this.findOne(id);

    return this.userDocumentsRepository.find({
      where: {
        user: {
          id: user.id,
        },
      },
      order: {
        createdAt: 'DESC',
      },
    });
  }
}
