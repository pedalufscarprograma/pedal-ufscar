import {
  IsBoolean,
  IsDateString,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
} from 'class-validator';

export class CreateLoanDto {
  @IsUUID()
  userId!: string;

  @IsUUID()
  equipmentId!: string;

  @IsNotEmpty({
    message: 'É obrigatório selecionar um capacete disponível para o empréstimo.',
  })
  @IsString()
  helmetId!: string;

  @IsNotEmpty({
    message: 'É obrigatório selecionar uma trava disponível para o empréstimo.',
  })
  @IsString()
  lockId!: string;

  @IsOptional()
  @IsDateString()
  expectedReturnDate?: string;

  @IsNotEmpty({ message: 'Informe a finalidade do empréstimo.' })
  @IsString()
  purpose!: string;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsBoolean()
  responsibilityTermAccepted?: boolean;

  @IsOptional()
  @IsString()
  responsibilityTermText?: string;

  @IsOptional()
  @IsString()
  signatureImage?: string;
}
