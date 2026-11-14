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

import { CreateLoanDto } from './dto/create-loan.dto';
import { ReturnLoanDto } from './dto/return-loan.dto';
import { SignLoanTermDto } from './dto/sign-loan-term.dto';

import { LoansService } from './loans.service';

import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { RolesGuard } from '../common/guards/roles.guard';

import { User, UserType } from '../users/entities/user.entity';

@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('loans')
export class LoansController {
  constructor(
    private readonly loansService: LoansService,
  ) {}

  private getRequestUserId(req: any) {
    return (
      req.user?.sub ||
      req.user?.userId ||
      req.user?.id ||
      req.user?.user?.id
    );
  }

  private isStaff(user?: User): boolean {
    return (
      user?.userType === UserType.ADMIN ||
      user?.userType === UserType.OPERATOR
    );
  }

  @Roles(UserType.ADMIN, UserType.OPERATOR)
  @Post()
  create(
    @Body()
    createLoanDto: CreateLoanDto,
    @Req() req: any,
  ) {
    return this.loansService.create(createLoanDto, req.user);
  }

  @Roles(
    UserType.ADMIN,
    UserType.OPERATOR,
    UserType.STUDENT,
    UserType.TEACHER,
    UserType.STAFF,
    UserType.OUTSOURCED_WORKER,
  )
  @Patch(':id/sign-term')
  signTerm(
    @Param('id') id: string,
    @Body() dto: SignLoanTermDto,
    @Req() req: any,
  ) {
    return this.loansService.signTerm(id, dto, req.user);
  }

  @Roles(
    UserType.ADMIN,
    UserType.OPERATOR,
    UserType.STUDENT,
    UserType.TEACHER,
    UserType.STAFF,
    UserType.OUTSOURCED_WORKER,
  )
  @Get()
  findAll(@Req() req: any) {
    const currentUser = req.user as User | undefined;

    if (this.isStaff(currentUser)) {
      return this.loansService.findAll();
    }

    const userId = this.getRequestUserId(req);

    if (!userId) {
      throw new ForbiddenException('Usuário não autenticado.');
    }

    return this.loansService.findByUser(userId);
  }

  @Roles(UserType.ADMIN, UserType.OPERATOR)
  @Get('active')
  findActive() {
    return this.loansService.findActive();
  }

  @Roles(UserType.ADMIN, UserType.OPERATOR)
  @Get('late')
  findLate() {
    return this.loansService.findLate();
  }

  // ===============================
  // RENOVAÇÕES DE EMPRÉSTIMO
  // ===============================

  @Roles(
    UserType.STUDENT,
    UserType.TEACHER,
    UserType.STAFF,
    UserType.OUTSOURCED_WORKER,
  )
  @Post(':id/request-renewal')
  requestRenewal(
    @Param('id') loanId: string,

    @Req()
    req: any,

    @Body()
    body: {
      requestedReturnDate?: string;
      requestReason?: string;
    },
  ) {
    return this.loansService.requestRenewal(
      loanId,
      this.getRequestUserId(req),
      body.requestReason,
    );
  }

  @Roles(UserType.ADMIN, UserType.OPERATOR)
  @Get('renewals')
  findRenewalRequests() {
    return this.loansService.findRenewalRequests();
  }

  @Roles(UserType.ADMIN, UserType.OPERATOR)
  @Get('renewals/pending')
  findPendingRenewalRequests() {
    return this.loansService.findPendingRenewalRequests();
  }

  @Roles(
    UserType.ADMIN,
    UserType.OPERATOR,
    UserType.STUDENT,
    UserType.TEACHER,
    UserType.STAFF,
    UserType.OUTSOURCED_WORKER,
  )
  @Get(':id/renewals')
  findRenewalsByLoan(
    @Param('id') loanId: string,
    @Req() req: any,
  ) {
    return this.loansService.findRenewalsByLoan(
      loanId,
      req.user,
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
  @Get(':id')
  findOne(
    @Param('id') id: string,
    @Req() req: any,
  ) {
    return this.loansService.findOne(id, req.user);
  }

  @Roles(UserType.ADMIN, UserType.OPERATOR)
  @Patch('renewals/:id/approve')
  approveRenewal(
    @Param('id') renewalId: string,

    @Req()
    req: any,

    @Body()
    body: {
      approvedReturnDate?: string;
      reviewNotes?: string;
    },
  ) {
    return this.loansService.approveRenewal(
      renewalId,
      this.getRequestUserId(req),
      body.approvedReturnDate,
      body.reviewNotes,
    );
  }

  @Roles(UserType.ADMIN, UserType.OPERATOR)
  @Patch('renewals/:id/reject')
  rejectRenewal(
    @Param('id') renewalId: string,

    @Req()
    req: any,

    @Body()
    body: {
      reviewNotes?: string;
    },
  ) {
    return this.loansService.rejectRenewal(
      renewalId,
      this.getRequestUserId(req),
      body.reviewNotes,
    );
  }

  // ===============================
  // FINALIZAÇÃO DE EMPRÉSTIMO
  // ===============================

  @Roles(UserType.ADMIN, UserType.OPERATOR)
  @Patch(':id/return')
  returnLoan(
    @Param('id') id: string,
    @Body() returnLoanDto: ReturnLoanDto,
    @Req() req: any,
  ) {
    return this.loansService.returnLoan(
      id,
      returnLoanDto,
      req.user,
    );
  }

  @Roles(UserType.ADMIN, UserType.OPERATOR)
  @Patch(':id/lost')
  markAsLost(
    @Param('id') id: string,
    @Body() returnLoanDto: ReturnLoanDto,
    @Req() req: any,
  ) {
    return this.loansService.markAsLost(
      id,
      returnLoanDto,
      req.user,
    );
  }

  @Roles(UserType.ADMIN, UserType.OPERATOR)
  @Patch(':id/damaged')
  markAsDamaged(
    @Param('id') id: string,
    @Body() returnLoanDto: ReturnLoanDto,
    @Req() req: any,
  ) {
    return this.loansService.markAsDamaged(
      id,
      returnLoanDto,
      req.user,
    );
  }
}
