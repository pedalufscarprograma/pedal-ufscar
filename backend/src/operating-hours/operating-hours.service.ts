import {
  BadRequestException,
  Injectable,
  OnModuleInit,
  Optional,
} from '@nestjs/common';

import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { AuditAction } from '../audit-logs/entities/audit-log.entity';
import { User } from '../users/entities/user.entity';

import {
  OperatingHour,
  WeekDay,
} from './entities/operating-hour.entity';

import { UpdateOperatingHoursDto } from './dto/update-operating-hours.dto';

@Injectable()
export class OperatingHoursService implements OnModuleInit {
  private defaultsInitialized = false;

  constructor(
    @InjectRepository(OperatingHour)
    private readonly operatingHoursRepository: Repository<OperatingHour>,

    @Optional()
    private readonly auditLogsService?: AuditLogsService,
  ) {}

  private getDefaultHours() {
    return [
      {
        dayOfWeek: WeekDay.SUNDAY,
        isOpen: false,
        openTime: null,
        closeTime: null,
      },
      {
        dayOfWeek: WeekDay.MONDAY,
        isOpen: true,
        openTime: '08:00',
        closeTime: '18:00',
      },
      {
        dayOfWeek: WeekDay.TUESDAY,
        isOpen: true,
        openTime: '08:00',
        closeTime: '18:00',
      },
      {
        dayOfWeek: WeekDay.WEDNESDAY,
        isOpen: true,
        openTime: '08:00',
        closeTime: '18:00',
      },
      {
        dayOfWeek: WeekDay.THURSDAY,
        isOpen: true,
        openTime: '08:00',
        closeTime: '18:00',
      },
      {
        dayOfWeek: WeekDay.FRIDAY,
        isOpen: true,
        openTime: '08:00',
        closeTime: '18:00',
      },
      {
        dayOfWeek: WeekDay.SATURDAY,
        isOpen: false,
        openTime: null,
        closeTime: null,
      },
    ];
  }

  async onModuleInit() {
    try {
      await this.ensureDefaultHours();
    } catch {
      // Ignora erro de inicialização caso o banco ainda não esteja acessível no boot
    }
  }

  private async ensureDefaultHours() {
    if (this.defaultsInitialized) {
      return;
    }

    const count = await this.operatingHoursRepository.count();

    if (count > 0) {
      this.defaultsInitialized = true;
      return;
    }

    const defaultHours = this.getDefaultHours();

    try {
      const records = this.operatingHoursRepository.create(defaultHours);
      await this.operatingHoursRepository.save(records);
    } catch {
      // Segurança idempotente para múltiplas instâncias concorrentes (unique day_of_week)
    }

    this.defaultsInitialized = true;
  }

  private buildLocalDateTime(
    date: Date,
    time: string,
  ) {
    const [hour, minute] = time.split(':').map(Number);

    const localDate = new Date(date);

    localDate.setHours(hour, minute, 0, 0);

    return localDate;
  }

  private formatDateOnly(date: Date) {
    return `${date.getFullYear()}-${String(
      date.getMonth() + 1,
    ).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  }

  private formatTimeOnly(date: Date) {
    return `${String(date.getHours()).padStart(2, '0')}:${String(
      date.getMinutes(),
    ).padStart(2, '0')}`;
  }

  async findAll() {
    let hours = await this.operatingHoursRepository.find({
      order: {
        dayOfWeek: 'ASC',
      },
    });

    if (!hours || hours.length === 0) {
      this.defaultsInitialized = false;
      await this.ensureDefaultHours();
      hours = await this.operatingHoursRepository.find({
        order: {
          dayOfWeek: 'ASC',
        },
      });
    }

    return hours;
  }

  async updateAll(dto: UpdateOperatingHoursDto, actor?: User) {
    if (!dto.hours || !Array.isArray(dto.hours)) {
      throw new BadRequestException(
        'Lista de horários inválida.',
      );
    }

    await this.ensureDefaultHours();

    for (const item of dto.hours) {
      if (item.dayOfWeek < 0 || item.dayOfWeek > 6) {
        throw new BadRequestException(
          'Dia da semana inválido.',
        );
      }

      if (item.isOpen) {
        if (!item.openTime || !item.closeTime) {
          throw new BadRequestException(
            'Informe horário de abertura e fechamento para dias abertos.',
          );
        }

        if (item.openTime >= item.closeTime) {
          throw new BadRequestException(
            'O horário de abertura deve ser menor que o horário de fechamento.',
          );
        }
      }

      let operatingHour =
        await this.operatingHoursRepository.findOne({
          where: {
            dayOfWeek: item.dayOfWeek,
          },
        });

      if (!operatingHour) {
        operatingHour = this.operatingHoursRepository.create({
          dayOfWeek: item.dayOfWeek,
        });
      }

      operatingHour.isOpen = item.isOpen;
      operatingHour.openTime = item.isOpen
        ? item.openTime || null
        : null;
      operatingHour.closeTime = item.isOpen
        ? item.closeTime || null
        : null;

      await this.operatingHoursRepository.save(operatingHour);
    }

    await this.auditLogsService?.register({
      userId: actor?.id ?? null,
      userName: actor?.fullName ?? null,
      action: AuditAction.UPDATE_OPERATING_HOURS,
      entity: 'operating_hours',
      entityId: null,
      description: 'Horários de funcionamento do sistema atualizados.',
    });

    return this.findAll();
  }

  async getNextAvailablePickupWindow(fromDate = new Date()) {
    const hours = await this.findAll();

    for (let offset = 0; offset < 30; offset++) {
      const date = new Date(fromDate);

      date.setDate(fromDate.getDate() + offset);

      const dayOfWeek = date.getDay();

      const operatingHour = hours.find(
        (hour) => Number(hour.dayOfWeek) === dayOfWeek,
      );

      if (
        !operatingHour ||
        operatingHour.isOpen !== true ||
        !operatingHour.openTime ||
        !operatingHour.closeTime
      ) {
        continue;
      }

      const openDateTime = this.buildLocalDateTime(
        date,
        operatingHour.openTime,
      );

      const closeDateTime = this.buildLocalDateTime(
        date,
        operatingHour.closeTime,
      );

      if (offset === 0) {
        if (fromDate < openDateTime) {
          return {
            pickupDate: this.formatDateOnly(date),
            pickupStartTime: operatingHour.openTime,
            pickupEndTime: operatingHour.closeTime,
            dayOfWeek,
          };
        }

        if (fromDate >= openDateTime && fromDate <= closeDateTime) {
          return {
            pickupDate: this.formatDateOnly(date),
            pickupStartTime: this.formatTimeOnly(fromDate),
            pickupEndTime: operatingHour.closeTime,
            dayOfWeek,
          };
        }

        continue;
      }

      return {
        pickupDate: this.formatDateOnly(date),
        pickupStartTime: operatingHour.openTime,
        pickupEndTime: operatingHour.closeTime,
        dayOfWeek,
      };
    }

    throw new BadRequestException(
      'Nenhum horário de funcionamento disponível foi encontrado.',
    );
  }

  async calculateValidReturnDate(
    loanDate: Date,
    maxLoanHours: number,
    existingHours?: OperatingHour[],
  ) {
    const hours = existingHours ?? (await this.findAll());

    const calculatedDate = new Date(loanDate);

    calculatedDate.setHours(
      calculatedDate.getHours() + maxLoanHours,
    );

    for (let offset = 0; offset < 30; offset++) {
      const date = new Date(calculatedDate);

      date.setDate(calculatedDate.getDate() + offset);

      const dayOfWeek = date.getDay();

      const operatingHour = hours.find(
        (hour) => Number(hour.dayOfWeek) === dayOfWeek,
      );

      if (
        !operatingHour ||
        operatingHour.isOpen !== true ||
        !operatingHour.openTime ||
        !operatingHour.closeTime
      ) {
        continue;
      }

      const closeDateTime = this.buildLocalDateTime(
        date,
        operatingHour.closeTime,
      );

      return closeDateTime;
    }

    throw new BadRequestException(
      'Não foi possível calcular uma data de devolução dentro do horário de funcionamento.',
    );
  }
}
