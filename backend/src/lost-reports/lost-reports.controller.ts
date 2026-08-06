import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';

import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';

import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import { UserType } from '../users/entities/user.entity';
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

  @Roles(
    UserType.STUDENT, UserType.TEACHER, UserType.STAFF,
    UserType.OUTSOURCED_WORKER, UserType.ADMIN, UserType.OPERATOR,
  )
  @Post('upload')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: 10 * 1024 * 1024 },
      fileFilter: (_req, file, callback) => {
        const allowed = ['application/pdf', 'image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
        if (!allowed.includes(file.mimetype)) {
          callback(new BadRequestException('Formato inválido. Envie PDF, JPG, PNG ou WEBP.'), false);
          return;
        }
        callback(null, true);
      },
    }),
  )
  async uploadFile(@UploadedFile() file: Express.Multer.File) {
    if (!file) throw new BadRequestException('Nenhum documento foi enviado.');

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

  @Roles(UserType.STUDENT, UserType.TEACHER, UserType.STAFF, UserType.OUTSOURCED_WORKER, UserType.ADMIN, UserType.OPERATOR)
  @Post()
  create(@Body() dto: CreateLostReportDto) { return this.lostReportsService.create(dto); }

  @Roles(UserType.STUDENT, UserType.TEACHER, UserType.STAFF, UserType.OUTSOURCED_WORKER, UserType.ADMIN, UserType.OPERATOR)
  @Get()
  findAll() { return this.lostReportsService.findAll(); }

  @Roles(UserType.STUDENT, UserType.TEACHER, UserType.STAFF, UserType.OUTSOURCED_WORKER, UserType.ADMIN, UserType.OPERATOR)
  @Get('user/:userId')
  findByUser(@Param('userId') userId: string) { return this.lostReportsService.findByUser(userId); }

  @Roles(UserType.ADMIN, UserType.OPERATOR)
  @Patch(':id/review')
  markAsReviewed(@Param('id') id: string, @Body() body: { adminNotes?: string }) {
    return this.lostReportsService.markAsReviewed(id, body.adminNotes);
  }

  @Roles(UserType.ADMIN, UserType.OPERATOR)
  @Patch(':id/reject')
  reject(@Param('id') id: string, @Body() body: { adminNotes?: string }) {
    return this.lostReportsService.reject(id, body.adminNotes);
  }
}
