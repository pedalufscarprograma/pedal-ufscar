import {
  IsDateString,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
} from 'class-validator';

export class CreateLoanRequestDto {
  @IsOptional()
  @IsUUID()
  userId?: string;

  @IsUUID()
  equipmentId!: string;

  @IsOptional()
  @IsDateString()
  expectedReturnDate?: string;

  @IsNotEmpty({ message: 'Informe a finalidade do empréstimo.' })
  @IsString({ message: 'A finalidade do empréstimo deve ser um texto válido.' })
  purpose!: string;

  @IsOptional()
  @IsString()
  notes?: string;
}
