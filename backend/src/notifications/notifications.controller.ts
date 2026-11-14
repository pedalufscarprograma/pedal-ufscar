import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';

import { CreateNotificationDto } from './dto/create-notification.dto';
import { NotificationsService } from './notifications.service';

import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import { User, UserType } from '../users/entities/user.entity';

@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('notifications')
export class NotificationsController {
  constructor(
    private readonly notificationsService: NotificationsService,
  ) {}

  private isStaff(user?: User): boolean {
    return (
      user?.userType === UserType.ADMIN ||
      user?.userType === UserType.OPERATOR
    );
  }

  @Roles(UserType.ADMIN, UserType.OPERATOR)
  @Post()
  create(@Body() dto: CreateNotificationDto) {
    return this.notificationsService.create(dto);
  }

  @Roles(UserType.ADMIN, UserType.OPERATOR)
  @Get()
  findAll() {
    return this.notificationsService.findAll();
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
        'Você não tem permissão para visualizar notificações de outro usuário.',
      );
    }

    return this.notificationsService.findByUser(userId);
  }

  @Roles(
    UserType.STUDENT,
    UserType.TEACHER,
    UserType.STAFF,
    UserType.OUTSOURCED_WORKER,
    UserType.ADMIN,
    UserType.OPERATOR,
  )
  @Patch(':id/read')
  markAsRead(@Param('id') id: string, @Req() req: any) {
    return this.notificationsService.markAsRead(id, req.user);
  }

  @Roles(
    UserType.STUDENT,
    UserType.TEACHER,
    UserType.STAFF,
    UserType.OUTSOURCED_WORKER,
    UserType.ADMIN,
    UserType.OPERATOR,
  )
  @Patch('user/:userId/read-all')
  markAllAsRead(@Param('userId') userId: string, @Req() req: any) {
    const currentUser = req.user as User | undefined;

    if (!this.isStaff(currentUser) && currentUser?.id !== userId) {
      throw new ForbiddenException(
        'Você não tem permissão para alterar notificações de outro usuário.',
      );
    }

    return this.notificationsService.markAllAsRead(userId);
  }
}
