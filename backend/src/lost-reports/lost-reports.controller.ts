import {
  BadRequestException,
  Body,
  Controller,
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

import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import { User, UserType } from '../users/entities/user.entity';
import { CloudinaryService } from '../cloudinary/cloudinary.service';

import { CreateLostReportDto } from './dto/create-lost-report.dto';
import { LostReportsService } from './lost-reports.service';

@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('lost-reports')
export class LostReportsController {
  constructor(
    private readonly lostReportsService: LostReportsService,
    private readonly cloudinaryService: CloudinaryService,
  ) {}

  private isStaff(user?: User): boolean {
    return (
      user?.userType === UserType.ADMIN ||
      user?.userType === UserType.OPERATOR
    );
  }

  @Roles(
    UserType.STUDENT,
    UserType.TEACHER,
    UserType.STAFF,
    UserType.OUTSOURCED_WORKER,
    UserType.ADMIN,
    UserType.OPERATOR,
  )
  @Post('upload')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: 10 * 1024 * 1024 },
      fileFilter: (_req, file, callback) => {
        const allowed = [
          'application/pdf',
          'image/jpeg',
          'image/jpg',
          'image/png',
          'image/webp',
        ];
        if (!allowed.includes(file.mimetype)) {
          callback(
            new BadRequestException(
              'Formato inválido. Envie PDF, JPG, PNG ou WEBP.',
            ),
            false,
          );
          return;
        }
        callback(null, true);
      },
    }),
  )
  async uploadFile(@UploadedFile() file: Express.Multer.File) {
    if (!file)
      throw new BadRequestException('Nenhum documento foi enviado.');

    const result = await this.cloudinaryService.uploadFile(
      file,
      'pedal-ufscar/lost-reports',
    );

    return {
      success: true,
      documentUrl: result.secure_url,
      documentPublicId: result.public_id,
    };
  }

  @Roles(
    UserType.STUDENT,
    UserType.TEACHER,
    UserType.STAFF,
    UserType.OUTSOURCED_WORKER,
    UserType.ADMIN,
    UserType.OPERATOR,
  )
  @Post()
  create(@Body() dto: CreateLostReportDto, @Req() req: any) {
    const currentUser = req.user as User | undefined;

    if (
      !this.isStaff(currentUser) &&
      dto.userId &&
      dto.userId !== currentUser?.id
    ) {
      throw new ForbiddenException(
        'Você só pode registrar ocorrências para sua própria conta.',
      );
    }

    return this.lostReportsService.create(
      {
        ...dto,
        userId: this.isStaff(currentUser)
          ? dto.userId
          : currentUser?.id || dto.userId,
      },
      currentUser,
    );
  }

  @Roles(
    UserType.STUDENT,
    UserType.TEACHER,
    UserType.STAFF,
    UserType.OUTSOURCED_WORKER,
    UserType.ADMIN,
    UserType.OPERATOR,
  )
  @Get()
  findAll(@Req() req: any) {
    const currentUser = req.user as User | undefined;

    if (this.isStaff(currentUser)) {
      return this.lostReportsService.findAll();
    }

    if (!currentUser?.id) {
      throw new ForbiddenException('Usuário não autenticado.');
    }

    return this.lostReportsService.findByUser(currentUser.id);
  }

  @Roles(
    UserType.STUDENT,
    UserType.TEACHER,
    UserType.STAFF,
    UserType.OUTSOURCED_WORKER,
    UserType.ADMIN,
    UserType.OPERATOR,
  )
  @Get('user/:userId')
  findByUser(@Param('userId') userId: string, @Req() req: any) {
    const currentUser = req.user as User | undefined;

    if (!this.isStaff(currentUser) && currentUser?.id !== userId) {
      throw new ForbiddenException(
        'Você não tem permissão para visualizar ocorrências de outro usuário.',
      );
    }

    return this.lostReportsService.findByUser(userId);
  }

  @Roles(UserType.ADMIN, UserType.OPERATOR)
  @Patch(':id/review')
  markAsReviewed(
    @Param('id') id: string,
    @Body() body: { adminNotes?: string },
    @Req() req: any,
  ) {
    return this.lostReportsService.markAsReviewed(
      id,
      body.adminNotes,
      req?.user,
    );
  }

  @Roles(UserType.ADMIN, UserType.OPERATOR)
  @Patch(':id/reject')
  reject(
    @Param('id') id: string,
    @Body() body: { adminNotes?: string },
    @Req() req: any,
  ) {
    return this.lostReportsService.reject(
      id,
      body.adminNotes,
      req?.user,
    );
  }
}
