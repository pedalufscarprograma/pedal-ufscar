import { IsEnum, IsOptional, IsString } from 'class-validator';

import { LoanRequestStatus } from '../entities/loan-request.entity';

export class ReviewLoanRequestDto {
  @IsEnum([
    LoanRequestStatus.APPROVED,
    LoanRequestStatus.REJECTED,
  ])
  status!: LoanRequestStatus;

  @IsOptional()
  @IsString()
  adminNotes?: string;
}
