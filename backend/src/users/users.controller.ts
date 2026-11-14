import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  Patch,
  Post,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';

import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';

import { CreateUserDto } from './dto/create-user.dto';
import { CreateInternalUserDto } from './dto/create-internal-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UsersService } from './users.service';

import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { RolesGuard } from '../common/guards/roles.guard';

import { User, UserType } from './entities/user.entity';
import { UserDocumentType } from './entities/user-document.entity';

@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  private isStaff(user?: User): boolean {
    return (
      user?.userType === UserType.ADMIN ||
      user?.userType === UserType.OPERATOR
    );
  }

  private assertSelfOrStaff(
    user: User | undefined,
    targetUserId: string,
    message = 'Você não tem permissão para acessar ou alterar dados de outro usuário.',
  ) {
    if (!user) {
      throw new ForbiddenException('Usuário não autenticado.');
    }

    if (!this.isStaff(user) && user.id !== targetUserId) {
      throw new ForbiddenException(message);
    }
  }

  @Roles(UserType.ADMIN, UserType.OPERATOR)
  @Post()
  create(@Body() createUserDto: CreateUserDto, @Req() req: any) {
    return this.usersService.create(createUserDto, req?.user);
  }

  @Roles(UserType.ADMIN)
  @Post('internal')
  createInternalUser(@Body() dto: CreateInternalUserDto, @Req() req: any) {
    return this.usersService.createInternalUser(dto, req.user);
  }

  @Roles(UserType.ADMIN, UserType.OPERATOR)
  @Get()
  findAll() {
    return this.usersService.findAll();
  }

  @Roles(UserType.ADMIN)
  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() dto: UpdateUserDto,
    @Req() req: any,
  ) {
    return this.usersService.update(id, dto, req.user);
  }

  @Roles(UserType.ADMIN)
  @Delete(':id')
  remove(@Param('id') id: string, @Req() req: any) {
    return this.usersService.remove(id, req.user);
  }

  @Roles(UserType.ADMIN, UserType.OPERATOR)
  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.usersService.findOne(id);
  }

  // ==========================================
  // FOTO DE PERFIL NO CLOUDINARY
  // ==========================================

  @Roles(
    UserType.ADMIN,
    UserType.OPERATOR,
    UserType.MECHANIC,
    UserType.STUDENT,
    UserType.TEACHER,
    UserType.STAFF,
    UserType.OUTSOURCED_WORKER,
  )
  @Patch(':id/photo')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),

      limits: {
        fileSize: 5 * 1024 * 1024,
      },

      fileFilter: (_req, file, callback) => {
        const allowedMimeTypes = [
          'image/jpeg',
          'image/jpg',
          'image/png',
          'image/webp',
        ];

        if (!allowedMimeTypes.includes(file.mimetype)) {
          callback(
            new BadRequestException(
              'Formato inválido. Envie uma imagem JPG, JPEG, PNG ou WEBP.',
            ),
            false,
          );
          return;
        }

        callback(null, true);
      },
    }),
  )
  updatePhoto(
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File,
    @Req() req: any,
  ) {
    this.assertSelfOrStaff(
      req.user,
      id,
      'Você só pode atualizar a sua própria foto de perfil.',
    );

    if (!file) {
      throw new BadRequestException(
        'Nenhuma foto de perfil foi enviada.',
      );
    }

    return this.usersService.updatePhoto(id, file, req.user);
  }

  @Roles(
    UserType.STUDENT,
    UserType.TEACHER,
    UserType.STAFF,
    UserType.OUTSOURCED_WORKER,
    UserType.ADMIN,
    UserType.OPERATOR,
  )
  @Patch(':id/accept-terms')
  acceptTerms(
    @Param('id') id: string,
    @Body() body: { termsVersion: string },
    @Req() req: any,
  ) {
    this.assertSelfOrStaff(
      req.user,
      id,
      'Você só pode aceitar os termos de uso da sua própria conta.',
    );

    return this.usersService.acceptTerms(
      id,
      body.termsVersion,
      req?.user,
    );
  }

  @Roles(UserType.ADMIN)
  @Patch(':id/approve')
  approve(@Param('id') id: string, @Req() req: any) {
    return this.usersService.approve(id, req.user);
  }

  @Roles(UserType.ADMIN)
  @Patch(':id/suspend')
  suspend(@Param('id') id: string, @Req() req: any) {
    return this.usersService.suspend(id, req.user);
  }

  @Roles(UserType.ADMIN)
  @Patch(':id/block')
  block(@Param('id') id: string, @Req() req: any) {
    return this.usersService.block(id, req.user);
  }

  @Roles(UserType.ADMIN)
  @Patch(':id/cancel')
  cancel(@Param('id') id: string, @Req() req: any) {
    return this.usersService.cancel(id, req.user);
  }

  // ==========================================
  // DOCUMENTOS NO CLOUDINARY
  // ==========================================

  @Roles(
    UserType.STUDENT,
    UserType.TEACHER,
    UserType.STAFF,
    UserType.OUTSOURCED_WORKER,
    UserType.ADMIN,
    UserType.OPERATOR,
  )
  @Post(':id/documents')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),

      limits: {
        fileSize: 10 * 1024 * 1024,
      },

      fileFilter: (_req, file, callback) => {
        const allowedMimeTypes = [
          'application/pdf',
          'image/jpeg',
          'image/png',
          'image/jpg',
        ];

        if (!allowedMimeTypes.includes(file.mimetype)) {
          callback(
            new BadRequestException(
              'Formato inválido. Envie PDF, JPG, JPEG ou PNG.',
            ),
            false,
          );
          return;
        }

        callback(null, true);
      },
    }),
  )
  uploadDocument(
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File,
    @Body() body: { type: UserDocumentType },
    @Req() req: any,
  ) {
    this.assertSelfOrStaff(
      req.user,
      id,
      'Você só pode enviar documentos para o seu próprio cadastro.',
    );

    if (!file) {
      throw new BadRequestException(
        'Nenhum documento foi enviado.',
      );
    }

    return this.usersService.uploadDocument(
      id,
      file,
      body.type,
      req?.user,
    );
  }

  @Roles(
    UserType.ADMIN,
    UserType.OPERATOR,
    UserType.STUDENT,
    UserType.TEACHER,
    UserType.STAFF,
    UserType.OUTSOURCED_WORKER,
  )
  @Get(':id/documents')
  getDocuments(@Param('id') id: string, @Req() req: any) {
    this.assertSelfOrStaff(
      req.user,
      id,
      'Você não tem permissão para visualizar documentos de outro usuário.',
    );

    return this.usersService.getDocuments(id);
  }
}
