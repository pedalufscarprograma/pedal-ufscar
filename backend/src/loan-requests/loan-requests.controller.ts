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

import { CreateLoanRequestDto } from './dto/create-loan-request.dto';
import { ReviewLoanRequestDto } from './dto/review-loan-request.dto';
import { ConvertLoanRequestDto } from './dto/convert-loan-request.dto';

import { LoanRequestsService } from './loan-requests.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import { User, UserType } from '../users/entities/user.entity';

@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('loan-requests')
export class LoanRequestsController {
  constructor(
    private readonly loanRequestsService: LoanRequestsService,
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
  @Post()
  create(@Body() dto: CreateLoanRequestDto, @Req() req: any) {
    const currentUser = req.user as User | undefined;

    if (
      !this.isStaff(currentUser) &&
      dto.userId &&
      dto.userId !== currentUser?.id
    ) {
      throw new ForbiddenException(
        'Você só pode criar solicitações de empréstimo para sua própria conta.',
      );
    }

    return this.loanRequestsService.create(
      {
        ...dto,
        userId: this.isStaff(currentUser)
          ? dto.userId || currentUser?.id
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
      return this.loanRequestsService.findAll();
    }

    if (!currentUser?.id) {
      throw new ForbiddenException('Usuário não autenticado.');
    }

    return this.loanRequestsService.findByUser(currentUser.id);
  }

  @Roles(UserType.ADMIN, UserType.OPERATOR)
  @Get('pending')
  findPending() {
    return this.loanRequestsService.findPending();
  }

  @Roles(
    UserType.STUDENT,
    UserType.TEACHER,
    UserType.STAFF,
    UserType.OUTSOURCED_WORKER,
    UserType.ADMIN,
    UserType.OPERATOR,
  )
  @Get(':id')
  async findOne(@Param('id') id: string, @Req() req: any) {
    const currentUser = req.user as User | undefined;
    const request = await this.loanRequestsService.findOne(id);

    if (
      !this.isStaff(currentUser) &&
      request.user?.id !== currentUser?.id
    ) {
      throw new ForbiddenException(
        'Você não tem permissão para visualizar solicitações de outro usuário.',
      );
    }

    return request;
  }

  @Roles(UserType.ADMIN, UserType.OPERATOR)
  @Patch(':id/review')
  review(
    @Param('id') id: string,
    @Body() dto: ReviewLoanRequestDto,
    @Req() req: any,
  ) {
    return this.loanRequestsService.review(id, dto, req.user);
  }

  @Roles(UserType.ADMIN, UserType.OPERATOR)
  @Patch(':id/convert-to-loan')
  convertToLoan(
    @Param('id') id: string,
    @Body() dto: ConvertLoanRequestDto,
    @Req() req: any,
  ) {
    return this.loanRequestsService.convertToLoan(id, dto, req.user);
  }

  @Roles(
    UserType.STUDENT,
    UserType.TEACHER,
    UserType.STAFF,
    UserType.OUTSOURCED_WORKER,
    UserType.ADMIN,
    UserType.OPERATOR,
  )
  @Patch(':id/cancel')
  cancel(@Param('id') id: string, @Req() req: any) {
    return this.loanRequestsService.cancel(id, req.user);
  }
}
