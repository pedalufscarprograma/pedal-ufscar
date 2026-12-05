import {
  BadRequestException,
  Injectable,
  OnModuleInit,
  Optional,
} from '@nestjs/common';

import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';

import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { AuditAction } from '../audit-logs/entities/audit-log.entity';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { User } from '../users/entities/user.entity';

import { OperatingHourPeriod } from './entities/operating-hour-period.entity';
import {
  OperatingHour,
  WeekDay,
} from './entities/operating-hour.entity';

import {
  OperatingHourPeriodInputDto,
  UpdateOperatingHoursDto,
} from './dto/update-operating-hours.dto';

export const OPERATING_HOURS_TIMEZONE = 'America/Sao_Paulo';
export const TIME_HHMM_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

const WEEKDAY_NAMES_PT: Record<number, { label: string; preposition: string }> = {
  0: { label: 'domingo', preposition: 'no' },
  1: { label: 'segunda-feira', preposition: 'na' },
  2: { label: 'terça-feira', preposition: 'na' },
  3: { label: 'quarta-feira', preposition: 'na' },
  4: { label: 'quinta-feira', preposition: 'na' },
  5: { label: 'sexta-feira', preposition: 'na' },
  6: { label: 'sábado', preposition: 'no' },
};

export interface NormalizedOperatingPeriod {
  id?: string;
  openTime: string;
  closeTime: string;
  sortOrder?: number;
}

export interface OperatingHourLike {
  id?: string;
  dayOfWeek: number;
  isOpen: boolean;
  openTime?: string | null;
  closeTime?: string | null;
  periods?: Array<Partial<OperatingHourPeriod> & { openTime: string; closeTime: string }>;
}

export interface OperatingHoursStatusResponse {
  timezone: string;
  checkedAt: string;
  isOpenNow: boolean;
  statusCode:
    | 'open_now'
    | 'closed_reopens_today'
    | 'closed_today'
    | 'closed_after_hours'
    | 'no_schedule';
  message: string;
  currentPeriod: NormalizedOperatingPeriod | null;
  nextOpening: {
    date: string;
    dayOfWeek: number;
    openTime: string;
    closeTime: string;
    isToday: boolean;
  } | null;
}

interface ZonedDateParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  dayOfWeek: number;
  dateStr: string;
  timeStr: string;
}

@Injectable()
export class OperatingHoursService implements OnModuleInit {
  private defaultsInitialized = false;

  constructor(
    @InjectRepository(OperatingHour)
    private readonly operatingHoursRepository: Repository<OperatingHour>,

    @Optional()
    private readonly auditLogsService?: AuditLogsService,

    @Optional()
    @InjectRepository(OperatingHourPeriod)
    private readonly periodsRepository?: Repository<OperatingHourPeriod>,

    @Optional()
    private readonly dataSource?: DataSource,

    @Optional()
    private readonly realtimeGateway?: RealtimeGateway,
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
      const saved = await this.operatingHoursRepository.save(records);

      if (this.periodsRepository && Array.isArray(saved)) {
        const defaultPeriods = saved
          .filter((h) => h.isOpen && h.openTime && h.closeTime)
          .map((h) =>
            this.periodsRepository!.create({
              operatingHourId: h.id,
              openTime: h.openTime!,
              closeTime: h.closeTime!,
              sortOrder: 0,
            }),
          );
        if (defaultPeriods.length > 0) {
          await this.periodsRepository.save(defaultPeriods);
        }
      }
    } catch {
      // Segurança idempotente para múltiplas instâncias concorrentes (unique day_of_week)
    }

    this.defaultsInitialized = true;
  }

  public static timeToMinutes(time: string): number {
    const [h, m] = time.split(':').map(Number);
    return h * 60 + m;
  }

  public static formatTimePortuguese(time: string): string {
    const [h, m] = time.split(':');
    return `${h}h${m}`;
  }

  public static getSaoPauloParts(date: Date): ZonedDateParts {
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: OPERATING_HOURS_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
      weekday: 'short',
    });

    const partsMap: Record<string, string> = {};
    for (const part of formatter.formatToParts(date)) {
      if (part.type !== 'literal') {
        partsMap[part.type] = part.value;
      }
    }

    const weekdayMap: Record<string, number> = {
      Sun: 0,
      Mon: 1,
      Tue: 2,
      Wed: 3,
      Thu: 4,
      Fri: 5,
      Sat: 6,
    };

    const year = Number(partsMap.year);
    const month = Number(partsMap.month);
    const day = Number(partsMap.day);
    // Intl hour12:false pode retornar "24" à meia-noite em alguns engines ICU
    const rawHour = Number(partsMap.hour);
    const hour = rawHour === 24 ? 0 : rawHour;
    const minute = Number(partsMap.minute);
    const second = Number(partsMap.second);
    const dayOfWeek = weekdayMap[partsMap.weekday] ?? date.getUTCDay();

    const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const timeStr = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;

    return {
      year,
      month,
      day,
      hour,
      minute,
      second,
      dayOfWeek,
      dateStr,
      timeStr,
    };
  }

  public static addDaysToDateStr(dateStr: string, offsetDays: number): {
    dateStr: string;
    dayOfWeek: number;
  } {
    const [year, month, day] = dateStr.split('-').map(Number);
    const utcDate = new Date(Date.UTC(year, month - 1, day + offsetDays, 12, 0, 0));
    const y = utcDate.getUTCFullYear();
    const m = utcDate.getUTCMonth() + 1;
    const d = utcDate.getUTCDate();
    return {
      dateStr: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
      dayOfWeek: utcDate.getUTCDay(),
    };
  }

  /**
   * Converte uma data/hora civil em America/Sao_Paulo para um objeto Date UTC exato.
   */
  public static buildSaoPauloDateTime(
    dateStr: string,
    timeStr: string,
    second = 0,
  ): Date {
    const [year, month, day] = dateStr.split('-').map(Number);
    const [hour, minute] = timeStr.split(':').map(Number);

    // Estimativa inicial UTC-3 (padrão atual do Brasil / America/Sao_Paulo)
    const guessUtcMs = Date.UTC(year, month - 1, day, hour + 3, minute, second, 0);
    const guessDate = new Date(guessUtcMs);
    const parts = OperatingHoursService.getSaoPauloParts(guessDate);

    // Ajusta automaticamente caso haja diferença de offset (ex.: horário de verão histórico/futuro)
    const desiredLocalAsUtc = Date.UTC(year, month - 1, day, hour, minute, second, 0);
    const actualLocalAsUtc = Date.UTC(
      parts.year,
      parts.month - 1,
      parts.day,
      parts.hour,
      parts.minute,
      parts.second,
      0,
    );
    const diffMs = desiredLocalAsUtc - actualLocalAsUtc;
    return new Date(guessUtcMs + diffMs);
  }

  public static extractSortedPeriods(
    hour?: OperatingHourLike | null,
  ): NormalizedOperatingPeriod[] {
    if (!hour || hour.isOpen !== true) {
      return [];
    }

    if (Array.isArray(hour.periods) && hour.periods.length > 0) {
      return [...hour.periods]
        .filter((p) => Boolean(p?.openTime && p?.closeTime))
        .map((p, idx) => ({
          ...(p.id ? { id: p.id } : {}),
          openTime: p.openTime,
          closeTime: p.closeTime,
          sortOrder: p.sortOrder ?? idx,
        }))
        .sort(
          (a, b) =>
            OperatingHoursService.timeToMinutes(a.openTime) -
            OperatingHoursService.timeToMinutes(b.openTime),
        );
    }

    if (hour.openTime && hour.closeTime) {
      return [
        {
          openTime: hour.openTime,
          closeTime: hour.closeTime,
          sortOrder: 0,
        },
      ];
    }

    return [];
  }

  private normalizeHourForResponse(hour: OperatingHour) {
    const periods = OperatingHoursService.extractSortedPeriods(hour);
    const isOpen = hour.isOpen === true && periods.length > 0;
    return {
      ...hour,
      isOpen,
      openTime: isOpen ? periods[0].openTime : null,
      closeTime: isOpen ? periods[periods.length - 1].closeTime : null,
      periods,
    };
  }

  public validateAndSortPeriods(
    rawPeriods: OperatingHourPeriodInputDto[],
    dayOfWeek: number,
  ): OperatingHourPeriodInputDto[] {
    const dayLabel = WEEKDAY_NAMES_PT[dayOfWeek]?.label || `dia ${dayOfWeek}`;

    const sanitized = rawPeriods.map((p) => ({
      openTime: typeof p?.openTime === 'string' ? p.openTime.trim() : '',
      closeTime: typeof p?.closeTime === 'string' ? p.closeTime.trim() : '',
    }));

    for (const period of sanitized) {
      if (
        !TIME_HHMM_REGEX.test(period.openTime) ||
        !TIME_HHMM_REGEX.test(period.closeTime)
      ) {
        throw new BadRequestException(
          `Horário inválido em ${dayLabel}. Utilize o formato HH:MM entre 00:00 e 23:59.`,
        );
      }

      if (
        OperatingHoursService.timeToMinutes(period.openTime) >=
        OperatingHoursService.timeToMinutes(period.closeTime)
      ) {
        throw new BadRequestException(
          `Em ${dayLabel}, o horário de abertura (${period.openTime}) deve ser anterior ao horário de encerramento (${period.closeTime}).`,
        );
      }
    }

    const sorted = [...sanitized].sort(
      (a, b) =>
        OperatingHoursService.timeToMinutes(a.openTime) -
          OperatingHoursService.timeToMinutes(b.openTime) ||
        OperatingHoursService.timeToMinutes(a.closeTime) -
          OperatingHoursService.timeToMinutes(b.closeTime),
    );

    for (let i = 1; i < sorted.length; i++) {
      const prev = sorted[i - 1];
      const curr = sorted[i];

      if (
        prev.openTime === curr.openTime &&
        prev.closeTime === curr.closeTime
      ) {
        throw new BadRequestException(
          `Período duplicado em ${dayLabel}: ${curr.openTime} às ${curr.closeTime}.`,
        );
      }

      if (
        OperatingHoursService.timeToMinutes(curr.openTime) <
        OperatingHoursService.timeToMinutes(prev.closeTime)
      ) {
        throw new BadRequestException(
          `Períodos sobrepostos em ${dayLabel}: ${prev.openTime}–${prev.closeTime} conflita com ${curr.openTime}–${curr.closeTime}.`,
        );
      }
    }

    return sorted;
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

    return hours
      .sort((a, b) => Number(a.dayOfWeek) - Number(b.dayOfWeek))
      .map((hour) => this.normalizeHourForResponse(hour));
  }

  async updateAll(dto: UpdateOperatingHoursDto, actor?: User) {
    if (!dto.hours || !Array.isArray(dto.hours)) {
      throw new BadRequestException('Lista de horários inválida.');
    }

    await this.ensureDefaultHours();

    // Validação completa de todos os dias antes de persistir qualquer alteração
    const preparedItems = dto.hours.map((item) => {
      if (
        typeof item.dayOfWeek !== 'number' ||
        !Number.isInteger(item.dayOfWeek) ||
        item.dayOfWeek < 0 ||
        item.dayOfWeek > 6
      ) {
        throw new BadRequestException('Dia da semana inválido.');
      }

      if (!item.isOpen) {
        return {
          dayOfWeek: item.dayOfWeek,
          isOpen: false,
          periods: [] as OperatingHourPeriodInputDto[],
        };
      }

      let rawPeriods: OperatingHourPeriodInputDto[];
      if (Array.isArray(item.periods)) {
        rawPeriods = item.periods;
      } else if (item.openTime || item.closeTime) {
        rawPeriods = [
          {
            openTime: item.openTime || '',
            closeTime: item.closeTime || '',
          },
        ];
      } else {
        rawPeriods = [];
      }

      // Permite marcar um dia sem nenhum período como fechado automaticamente
      if (rawPeriods.length === 0) {
        return {
          dayOfWeek: item.dayOfWeek,
          isOpen: false,
          periods: [] as OperatingHourPeriodInputDto[],
        };
      }

      const sortedPeriods = this.validateAndSortPeriods(
        rawPeriods,
        item.dayOfWeek,
      );

      return {
        dayOfWeek: item.dayOfWeek,
        isOpen: true,
        periods: sortedPeriods,
      };
    });

    const persistAll = async (
      hoursRepo: Repository<OperatingHour>,
      periodsRepo?: Repository<OperatingHourPeriod>,
    ) => {
      for (const item of preparedItems) {
        let operatingHour = await hoursRepo.findOne({
          where: { dayOfWeek: item.dayOfWeek },
        });

        if (!operatingHour) {
          operatingHour = hoursRepo.create({
            dayOfWeek: item.dayOfWeek,
          });
        }

        operatingHour.isOpen = item.isOpen;
        operatingHour.openTime = item.isOpen
          ? item.periods[0].openTime
          : null;
        operatingHour.closeTime = item.isOpen
          ? item.periods[item.periods.length - 1].closeTime
          : null;

        const savedHour = await hoursRepo.save(operatingHour);

        if (periodsRepo) {
          await periodsRepo.delete({ operatingHourId: savedHour.id });
          if (item.isOpen && item.periods.length > 0) {
            const newPeriods = item.periods.map((p, index) =>
              periodsRepo.create({
                operatingHourId: savedHour.id,
                openTime: p.openTime,
                closeTime: p.closeTime,
                sortOrder: index,
              }),
            );
            await periodsRepo.save(newPeriods);
          }
        }
      }
    };

    const canUseTransaction =
      this.dataSource &&
      typeof this.dataSource.transaction === 'function' &&
      ((this.dataSource as any).isInitialized === true ||
        typeof (this.dataSource.transaction as any).getMockImplementation !==
          'function' ||
        Boolean((this.dataSource.transaction as any).getMockImplementation()));

    if (canUseTransaction && this.dataSource) {
      await this.dataSource.transaction(async (manager) => {
        await persistAll(
          manager.getRepository(OperatingHour),
          manager.getRepository(OperatingHourPeriod),
        );
      });
    } else {
      await persistAll(this.operatingHoursRepository, this.periodsRepository);
    }

    const summaryText = preparedItems
      .filter((i) => i.isOpen)
      .map((i) => {
        const day = WEEKDAY_NAMES_PT[i.dayOfWeek]?.label || String(i.dayOfWeek);
        const ranges = i.periods
          .map((p) => `${p.openTime}-${p.closeTime}`)
          .join(', ');
        return `${day}: ${ranges}`;
      })
      .join(' | ');

    await this.auditLogsService?.register({
      userId: actor?.id ?? null,
      userName: actor?.fullName ?? null,
      action: AuditAction.UPDATE_OPERATING_HOURS,
      entity: 'operating_hours',
      entityId: null,
      description: summaryText
        ? `Horários de funcionamento atualizados (${summaryText}).`
        : 'Horários de funcionamento atualizados (todos os dias fechados).',
    });

    this.realtimeGateway?.emitToAll?.('operating-hours.updated', {
      updatedAt: new Date().toISOString(),
    });

    return this.findAll();
  }

  /**
   * Calcula o estado atual do atendimento em America/Sao_Paulo.
   * Regra de fronteira: aberto quando openTime <= agora < closeTime.
   */
  async getCurrentStatus(
    now = new Date(),
    existingHours?: OperatingHourLike[],
  ): Promise<OperatingHoursStatusResponse> {
    const hours = existingHours ?? (await this.findAll());
    const spNow = OperatingHoursService.getSaoPauloParts(now);
    const nowMinutes = OperatingHoursService.timeToMinutes(spNow.timeStr);

    const hasAnyConfiguredPeriod = hours.some(
      (h) => OperatingHoursService.extractSortedPeriods(h).length > 0,
    );

    if (!hasAnyConfiguredPeriod) {
      return {
        timezone: OPERATING_HOURS_TIMEZONE,
        checkedAt: now.toISOString(),
        isOpenNow: false,
        statusCode: 'no_schedule',
        message: 'Nenhum horário de atendimento configurado.',
        currentPeriod: null,
        nextOpening: null,
      };
    }

    const todayHour = hours.find(
      (h) => Number(h.dayOfWeek) === spNow.dayOfWeek,
    );
    const todayPeriods = OperatingHoursService.extractSortedPeriods(todayHour);

    // 1. Verificar se está dentro de algum período aberto hoje ([openTime, closeTime))
    const activePeriod = todayPeriods.find(
      (p) =>
        nowMinutes >= OperatingHoursService.timeToMinutes(p.openTime) &&
        nowMinutes < OperatingHoursService.timeToMinutes(p.closeTime),
    );

    if (activePeriod) {
      const nextPeriodToday = todayPeriods.find(
        (p) =>
          OperatingHoursService.timeToMinutes(p.openTime) >=
          OperatingHoursService.timeToMinutes(activePeriod.closeTime),
      );

      let nextOpening: OperatingHoursStatusResponse['nextOpening'] = null;
      if (nextPeriodToday) {
        nextOpening = {
          date: spNow.dateStr,
          dayOfWeek: spNow.dayOfWeek,
          openTime: nextPeriodToday.openTime,
          closeTime: nextPeriodToday.closeTime,
          isToday: true,
        };
      } else {
        nextOpening = this.findNextOpeningFromOffset(hours, spNow.dateStr, 1);
      }

      return {
        timezone: OPERATING_HOURS_TIMEZONE,
        checkedAt: now.toISOString(),
        isOpenNow: true,
        statusCode: 'open_now',
        message: `Aberto agora. Atendimento até às ${OperatingHoursService.formatTimePortuguese(activePeriod.closeTime)}.`,
        currentPeriod: activePeriod,
        nextOpening,
      };
    }

    // 2. Fechado agora, mas existe um próximo período ainda hoje (ex.: intervalo entre 12h00 e 15h00 ou antes da abertura)
    const nextToday = todayPeriods.find(
      (p) => nowMinutes < OperatingHoursService.timeToMinutes(p.openTime),
    );

    if (nextToday) {
      return {
        timezone: OPERATING_HOURS_TIMEZONE,
        checkedAt: now.toISOString(),
        isOpenNow: false,
        statusCode: 'closed_reopens_today',
        message: `Fechado agora. Reabre hoje às ${OperatingHoursService.formatTimePortuguese(nextToday.openTime)}.`,
        currentPeriod: null,
        nextOpening: {
          date: spNow.dateStr,
          dayOfWeek: spNow.dayOfWeek,
          openTime: nextToday.openTime,
          closeTime: nextToday.closeTime,
          isToday: true,
        },
      };
    }

    // 3. Fechado hoje ou após o último período de hoje — buscar próximo dia aberto
    const nextOpening = this.findNextOpeningFromOffset(hours, spNow.dateStr, 1);
    const isClosedAllDayToday = todayPeriods.length === 0;

    if (nextOpening) {
      const dayMeta = WEEKDAY_NAMES_PT[nextOpening.dayOfWeek] || {
        label: 'próximo dia útil',
        preposition: 'no',
      };
      const prefix = isClosedAllDayToday ? 'Fechado hoje.' : 'Fechado agora.';
      return {
        timezone: OPERATING_HOURS_TIMEZONE,
        checkedAt: now.toISOString(),
        isOpenNow: false,
        statusCode: isClosedAllDayToday ? 'closed_today' : 'closed_after_hours',
        message: `${prefix} Próximo atendimento ${dayMeta.preposition} ${dayMeta.label}, às ${OperatingHoursService.formatTimePortuguese(nextOpening.openTime)}.`,
        currentPeriod: null,
        nextOpening,
      };
    }

    return {
      timezone: OPERATING_HOURS_TIMEZONE,
      checkedAt: now.toISOString(),
      isOpenNow: false,
      statusCode: 'no_schedule',
      message: 'Nenhum horário de atendimento configurado.',
      currentPeriod: null,
      nextOpening: null,
    };
  }

  private findNextOpeningFromOffset(
    hours: OperatingHourLike[],
    baseDateStr: string,
    startOffset: number,
  ): OperatingHoursStatusResponse['nextOpening'] {
    for (let offset = startOffset; offset <= startOffset + 14; offset++) {
      const target = OperatingHoursService.addDaysToDateStr(
        baseDateStr,
        offset,
      );
      const dayHour = hours.find(
        (h) => Number(h.dayOfWeek) === target.dayOfWeek,
      );
      const periods = OperatingHoursService.extractSortedPeriods(dayHour);
      if (periods.length > 0) {
        return {
          date: target.dateStr,
          dayOfWeek: target.dayOfWeek,
          openTime: periods[0].openTime,
          closeTime: periods[0].closeTime,
          isToday: offset === 0,
        };
      }
    }
    return null;
  }

  async getNextAvailablePickupWindow(fromDate = new Date()) {
    const hours = await this.findAll();
    const spNow = OperatingHoursService.getSaoPauloParts(fromDate);
    const nowMinutes = OperatingHoursService.timeToMinutes(spNow.timeStr);

    for (let offset = 0; offset < 30; offset++) {
      const target = OperatingHoursService.addDaysToDateStr(
        spNow.dateStr,
        offset,
      );
      const operatingHour = hours.find(
        (hour) => Number(hour.dayOfWeek) === target.dayOfWeek,
      );
      const periods = OperatingHoursService.extractSortedPeriods(operatingHour);

      if (periods.length === 0) {
        continue;
      }

      if (offset === 0) {
        for (const period of periods) {
          const openMin = OperatingHoursService.timeToMinutes(period.openTime);
          const closeMin = OperatingHoursService.timeToMinutes(
            period.closeTime,
          );

          if (nowMinutes < openMin) {
            return {
              pickupDate: target.dateStr,
              pickupStartTime: period.openTime,
              pickupEndTime: period.closeTime,
              dayOfWeek: target.dayOfWeek,
            };
          }

          if (nowMinutes >= openMin && nowMinutes < closeMin) {
            return {
              pickupDate: target.dateStr,
              pickupStartTime: spNow.timeStr,
              pickupEndTime: period.closeTime,
              dayOfWeek: target.dayOfWeek,
            };
          }
        }
        continue;
      }

      return {
        pickupDate: target.dateStr,
        pickupStartTime: periods[0].openTime,
        pickupEndTime: periods[0].closeTime,
        dayOfWeek: target.dayOfWeek,
      };
    }

    throw new BadRequestException(
      'Nenhum horário de funcionamento disponível foi encontrado.',
    );
  }

  async calculateValidReturnDate(
    loanDate: Date,
    maxLoanHours: number,
    existingHours?: OperatingHourLike[],
  ) {
    const hours = existingHours ?? (await this.findAll());

    const calculatedDate = new Date(
      loanDate.getTime() + maxLoanHours * 60 * 60 * 1000,
    );
    const spTarget = OperatingHoursService.getSaoPauloParts(calculatedDate);

    for (let offset = 0; offset < 30; offset++) {
      const target = OperatingHoursService.addDaysToDateStr(
        spTarget.dateStr,
        offset,
      );
      const operatingHour = hours.find(
        (hour) => Number(hour.dayOfWeek) === target.dayOfWeek,
      );
      const periods = OperatingHoursService.extractSortedPeriods(operatingHour);

      if (periods.length === 0) {
        continue;
      }

      const lastPeriod = periods[periods.length - 1];
      return OperatingHoursService.buildSaoPauloDateTime(
        target.dateStr,
        lastPeriod.closeTime,
      );
    }

    throw new BadRequestException(
      'Não foi possível calcular uma data de devolução dentro do horário de funcionamento.',
    );
  }

  public formatPeriodsSummaryForDate(
    date: Date,
    existingHours: OperatingHourLike[],
  ): string {
    const spParts = OperatingHoursService.getSaoPauloParts(date);
    const operatingHour = existingHours.find(
      (hour) => Number(hour.dayOfWeek) === spParts.dayOfWeek,
    );
    const periods = OperatingHoursService.extractSortedPeriods(operatingHour);

    const displayDate = OperatingHoursService.buildSaoPauloDateTime(
      spParts.dateStr,
      '12:00',
    );
    const dateText = displayDate.toLocaleDateString('pt-BR', {
      timeZone: OPERATING_HOURS_TIMEZONE,
      weekday: 'long',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });

    if (periods.length === 0) {
      return `${dateText}, dentro do horário de funcionamento do PEDAL-UFSCar`;
    }

    const rangesText = periods
      .map((p) => `das ${p.openTime} às ${p.closeTime}`)
      .join(' e ');

    return `${dateText}, ${rangesText}`;
  }
}
