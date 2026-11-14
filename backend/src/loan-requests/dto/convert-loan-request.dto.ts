import {
  IsBoolean,
  IsNotEmpty,
  IsOptional,
  IsString,
} from 'class-validator';

export class ConvertLoanRequestDto {
  @IsBoolean()
  responsibilityTermAccepted!: boolean;

  @IsOptional()
  @IsString()
  responsibilityTermText?: string;

  @IsString()
  signatureImage!: string;

  @IsNotEmpty({
    message: 'É obrigatório selecionar um capacete disponível para a retirada.',
  })
  @IsString()
  helmetId!: string;

  @IsNotEmpty({
    message: 'É obrigatório selecionar uma trava disponível para a retirada.',
  })
  @IsString()
  lockId!: string;
}
