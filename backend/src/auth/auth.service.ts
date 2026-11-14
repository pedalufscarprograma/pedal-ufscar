import {
  BadRequestException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';

import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';

import * as bcrypt from 'bcrypt';
import { Repository } from 'typeorm';

import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';

import { PasswordResetToken } from './entities/password-reset-token.entity';

import {
  User,
  UserStatus,
  UserType,
} from '../users/entities/user.entity';

import { UsersService } from '../users/users.service';

@Injectable()
export class AuthService {
  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,

    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,

    @InjectRepository(PasswordResetToken)
    private readonly passwordResetTokensRepository: Repository<PasswordResetToken>,
  ) {}

  private sanitizeUser(user: User) {
    const {
      passwordHash,
      photoPublicId: _photoPublicId,
      pendingCpf: _pendingCpf,
      pendingRg: _pendingRg,
      pendingBirthDate: _pendingBirthDate,
      pendingUfscarNumber: _pendingUfscarNumber,
      ...safeUser
    } = user as User & {
      photoPublicId?: string | null;
      pendingCpf?: string | null;
      pendingRg?: string | null;
      pendingBirthDate?: string | null;
      pendingUfscarNumber?: string | null;
    };
    return safeUser;
  }

  private generateToken(user: User) {
    return this.jwtService.sign({
      sub: user.id,
      email: user.email,
      userType: user.userType,
    });
  }

  private generateResetCode() {
    return Math.floor(100000 + Math.random() * 900000).toString();
  }

  private async sendPasswordResetEmail(
    email: string,
    code: string,
  ) {
    const brevoApiKey = process.env.BREVO_API_KEY;

    const senderEmail =
      process.env.BREVO_SENDER_EMAIL ||
      'pedalufscarprograma@gmail.com';

    const senderName =
      process.env.BREVO_SENDER_NAME ||
      'PEDAL UFSCar';

    if (!brevoApiKey) {
      throw new BadRequestException(
        'Serviço de e-mail não configurado.',
      );
    }

    const response = await fetch(
      'https://api.brevo.com/v3/smtp/email',
      {
        method: 'POST',

        headers: {
          accept: 'application/json',
          'api-key': brevoApiKey,
          'content-type': 'application/json',
        },

        body: JSON.stringify({
          sender: {
            name: senderName,
            email: senderEmail,
          },

          to: [
            {
              email,
            },
          ],

          replyTo: {
            name: senderName,
            email: senderEmail,
          },

          subject:
            'Código de recuperação de senha - PEDAL UFSCar',

          textContent: `
PEDAL - UFSCar

Recebemos uma solicitação para redefinir sua senha.

Seu código de recuperação é: ${code}

Este código expira em 15 minutos.

Se você não solicitou a alteração de senha, ignore este e-mail.
          `.trim(),

          htmlContent: `
<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Recuperação de Senha - PEDAL UFSCar</title>
</head>
<body style="margin:0; padding:0; background-color:#f1f5f9; font-family:Arial, Helvetica, sans-serif; color:#0f172a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f1f5f9; padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px; background-color:#ffffff; border-radius:24px; overflow:hidden; box-shadow:0 10px 30px rgba(15,23,42,0.08);">
          <tr>
            <td style="background:linear-gradient(135deg, #0f172a 0%, #1e293b 100%); padding:32px; text-align:center;">
              <div style="display:inline-block; background-color:#2563eb; color:#ffffff; font-size:13px; font-weight:bold; padding:8px 16px; border-radius:999px; letter-spacing:0.5px;">
                PEDAL - UFSCar
              </div>

              <h1 style="margin:18px 0 8px 0; color:#ffffff; font-size:26px; font-weight:800;">
                Recuperação de senha
              </h1>

              <p style="margin:0; color:#cbd5e1; font-size:14px;">
                Sistema de Empréstimo de Bicicletas da UFSCar
              </p>
            </td>
          </tr>

          <tr>
            <td style="padding:36px 32px;">
              <p style="margin:0 0 16px 0; font-size:16px; line-height:1.6; color:#334155;">
                Olá,
              </p>

              <p style="margin:0 0 24px 0; font-size:15px; line-height:1.7; color:#475569;">
                Recebemos uma solicitação para redefinir a senha da sua conta no
                <strong>PEDAL - UFSCar</strong>.
                Utilize o código abaixo para continuar o processo:
              </p>

              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:28px 0;">
                <tr>
                  <td align="center">
                    <div style="display:inline-block; background-color:#eff6ff; border:2px dashed #2563eb; border-radius:20px; padding:20px 36px;">
                      <span style="font-size:12px; font-weight:bold; text-transform:uppercase; letter-spacing:1.5px; color:#1d4ed8; display:block; margin-bottom:8px;">
                        Código de verificação
                      </span>

                      <span style="font-size:34px; font-weight:900; letter-spacing:8px; color:#0f172a;">
                        ${code}
                      </span>
                    </div>
                  </td>
                </tr>
              </table>

              <div style="background-color:#f8fafc; border-left:4px solid #2563eb; border-radius:12px; padding:16px 18px; margin:24px 0;">
                <p style="margin:0; font-size:14px; line-height:1.6; color:#334155;">
                  <strong>Validade:</strong> este código expira em <strong>15 minutos</strong>.
                </p>
              </div>

              <p style="margin:24px 0 0 0; font-size:14px; line-height:1.6; color:#64748b;">
                Se você não solicitou a redefinição de senha, pode ignorar este e-mail com segurança. Nenhuma alteração será feita na sua conta.
              </p>
            </td>
          </tr>

          <tr>
            <td style="background-color:#f8fafc; border-top:1px solid #e2e8f0; padding:24px 32px; text-align:center;">
              <p style="margin:0 0 6px 0; font-size:13px; font-weight:bold; color:#334155;">
                PEDAL - UFSCar
              </p>

              <p style="margin:0; font-size:12px; color:#94a3b8; line-height:1.5;">
                Universidade Federal de São Carlos<br />
                Este é um e-mail automático, por favor não responda.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
          `.trim(),
        }),
      },
    );

    const responseBody = await response
      .json()
      .catch(() => null);

    if (!response.ok) {
      console.error(
        'Erro da API da Brevo:',
        response.status,
        responseBody,
      );

      throw new BadRequestException(
        'Não foi possível enviar o código de recuperação por e-mail.',
      );
    }

    console.log(
      `E-mail de recuperação enviado para ${email}.`,
      responseBody,
    );

    return responseBody;
  }

  private validateUserStatus(user: User) {
    if (user.status === UserStatus.PENDING) {
      throw new UnauthorizedException(
        'Seu cadastro ainda está aguardando aprovação.',
      );
    }

    if (user.status === UserStatus.SUSPENDED) {
      throw new UnauthorizedException(
        'Seu cadastro está suspenso. Entre em contato com a administração.',
      );
    }

    if (user.status === UserStatus.BLOCKED) {
      throw new UnauthorizedException(
        'Seu cadastro está bloqueado. Entre em contato com a administração.',
      );
    }

    if (user.status === UserStatus.CANCELLED) {
      throw new UnauthorizedException(
        'Seu cadastro foi cancelado.',
      );
    }
  }

  async register(registerDto: RegisterDto) {
    const allowedPublicTypes = [
      UserType.STUDENT,
      UserType.TEACHER,
      UserType.STAFF,
      UserType.OUTSOURCED_WORKER,
    ];

    if (!allowedPublicTypes.includes(registerDto.userType)) {
      throw new BadRequestException(
        'Tipo de usuário não permitido para cadastro público.',
      );
    }

    const existingUser = await this.usersService.findByEmail(
      registerDto.email,
    );

    if (existingUser) {
      throw new BadRequestException('Este e-mail já está cadastrado.');
    }

    const passwordHash = await bcrypt.hash(registerDto.password, 10);

    const { birthDate, ...restDto } = registerDto;

    const user = await this.usersService.createWithPassword({
      ...restDto,
      birthDate: birthDate ? new Date(birthDate) : null,
      passwordHash,
      status: UserStatus.PENDING,
    });

    return {
      user: this.sanitizeUser(user),
      accessToken: this.generateToken(user),
      message:
        'Cadastro realizado com sucesso. Aguarde aprovação da administração.',
    };
  }

  async login(loginDto: LoginDto) {
    const user = this.usersService.findByEmailWithPassword
      ? await this.usersService.findByEmailWithPassword(loginDto.email)
      : await this.usersService.findByEmail(loginDto.email);

    if (!user || !user.passwordHash) {
      throw new UnauthorizedException('E-mail ou senha inválidos.');
    }

    const passwordIsValid = await bcrypt.compare(
      loginDto.password,
      user.passwordHash,
    );

    if (!passwordIsValid) {
      throw new UnauthorizedException('E-mail ou senha inválidos.');
    }

    this.validateUserStatus(user);

    return {
      user: this.sanitizeUser(user),
      accessToken: this.generateToken(user),
    };
  }

  async forgotPassword(dto: ForgotPasswordDto) {
    const user = await this.usersService.findByEmail(dto.email);

    if (!user) {
      return {
        message:
          'Se o e-mail estiver cadastrado, um código de recuperação será enviado.',
      };
    }

    const code = this.generateResetCode();

    const expiresAt = new Date();
    expiresAt.setMinutes(expiresAt.getMinutes() + 15);

    const token = this.passwordResetTokensRepository.create({
      user,
      code,
      expiresAt,
      used: false,
    });

    await this.passwordResetTokensRepository.save(token);

    await this.sendPasswordResetEmail(user.email, code);

    return {
      message:
        'Se o e-mail estiver cadastrado, um código de recuperação será enviado.',
    };
  }

  async resetPassword(dto: ResetPasswordDto) {
    const user = await this.usersService.findByEmail(dto.email);

    if (!user) {
      throw new BadRequestException('Código inválido ou expirado.');
    }

    const token = await this.passwordResetTokensRepository.findOne({
      where: {
        user: { id: user.id },
        code: dto.code,
        used: false,
      },
      order: {
        createdAt: 'DESC',
      },
    });

    if (!token) {
      throw new BadRequestException('Código inválido ou expirado.');
    }

    if (token.expiresAt < new Date()) {
      throw new BadRequestException('Código expirado.');
    }

    user.passwordHash = await bcrypt.hash(dto.newPassword, 10);

    await this.usersRepository.save(user);

    token.used = true;

    await this.passwordResetTokensRepository.save(token);

    return {
      message: 'Senha redefinida com sucesso. Você já pode fazer login.',
    };
  }
}
