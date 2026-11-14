import {
  Injectable,
  NotFoundException,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';

import { Repository } from 'typeorm';

import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { AuditAction } from '../audit-logs/entities/audit-log.entity';
import { User } from '../users/entities/user.entity';

import { Setting } from './entities/setting.entity';
import { UpdateSettingDto } from './dto/update-setting.dto';

@Injectable()
export class SettingsService implements OnModuleInit {
  private defaultsInitialized = false;

  constructor(
    @InjectRepository(Setting)
    private readonly settingsRepository: Repository<Setting>,

    @Optional()
    private readonly auditLogsService?: AuditLogsService,
  ) {}

  private readonly defaultSettings = [
    {
      key: 'system_name',
      label: 'Nome do sistema',
      value: 'PEDAL-UFSCar',
      type: 'text',
    },
    {
      key: 'institution_name',
      label: 'Instituição',
      value: 'Universidade Federal de São Carlos',
      type: 'text',
    },
    {
      key: 'support_email',
      label: 'E-mail de suporte',
      value: 'suporte@pedal-ufscar.com',
      type: 'text',
    },
    {
      key: 'support_phone',
      label: 'Telefone de suporte',
      value: '',
      type: 'text',
    },
    {
      key: 'max_loan_hours',
      label: 'Tempo máximo de empréstimo em horas',
      value: '24',
      type: 'number',
    },
    {
      key: 'default_return_message',
      label: 'Mensagem padrão de devolução',
      value: 'Bicicleta devolvida em bom estado.',
      type: 'text',
    },
    {
      key: 'responsibility_term',
      label: 'Termo de responsabilidade',
      value:
        'Declaro que recebi o equipamento em boas condições e me comprometo a devolvê-lo no prazo previsto.',
      type: 'textarea',
    },
  ];

  async onModuleInit() {
    try {
      await this.ensureDefaults();
    } catch {
      // Ignora erro de inicialização caso o banco ainda não esteja acessível no boot
    }
  }

  async ensureDefaults() {
    if (this.defaultsInitialized) {
      return;
    }

    if (typeof this.settingsRepository.find === 'function') {
      const existing = await this.settingsRepository.find();
      const existingKeys = new Set((existing || []).map((item) => item.key));

      for (const item of this.defaultSettings) {
        if (!existingKeys.has(item.key)) {
          try {
            const setting = this.settingsRepository.create(item);
            await this.settingsRepository.save(setting);
          } catch {
            // Segurança idempotente para múltiplas instâncias concorrentes (unique key)
          }
        }
      }

      this.defaultsInitialized = true;
      return;
    }

    for (const item of this.defaultSettings) {
      const exists = await this.settingsRepository.findOne({
        where: { key: item.key },
      });

      if (!exists) {
        try {
          const setting = this.settingsRepository.create(item);
          await this.settingsRepository.save(setting);
        } catch {
          // Ignora conflito concorrente de chave única
        }
      }
    }

    this.defaultsInitialized = true;
  }

  async findAll() {
    let settings = await this.settingsRepository.find({
      order: {
        label: 'ASC',
      },
    });

    if (!settings || settings.length < this.defaultSettings.length) {
      this.defaultsInitialized = false;
      await this.ensureDefaults();
      settings = await this.settingsRepository.find({
        order: {
          label: 'ASC',
        },
      });
    }

    return settings;
  }

  async findByKey(key: string) {
    let setting = await this.settingsRepository.findOne({
      where: { key },
    });

    if (!setting) {
      const isDefaultKey = this.defaultSettings.some((item) => item.key === key);

      if (isDefaultKey) {
        this.defaultsInitialized = false;
        await this.ensureDefaults();
        setting = await this.settingsRepository.findOne({
          where: { key },
        });
      }
    }

    if (!setting) {
      throw new NotFoundException('Configuração não encontrada.');
    }

    return setting;
  }

  async update(key: string, dto: UpdateSettingDto, actor?: User) {
    const setting = await this.findByKey(key);

    setting.value = dto.value;

    const savedSetting = await this.settingsRepository.save(setting);

    await this.auditLogsService?.register({
      userId: actor?.id ?? null,
      userName: actor?.fullName ?? null,
      action: AuditAction.UPDATE_SETTING,
      entity: 'settings',
      entityId: savedSetting.id,
      description: `Configuração atualizada: ${savedSetting.label} (${savedSetting.key})`,
    });

    return savedSetting;
  }
}
