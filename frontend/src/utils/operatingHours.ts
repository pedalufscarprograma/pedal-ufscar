export const OPERATING_HOURS_TIMEZONE = 'America/Sao_Paulo';

export interface OperatingHourPeriod {
  id?: string;
  openTime: string;
  closeTime: string;
  sortOrder?: number;
}

export interface OperatingHourDay {
  id?: string;
  dayOfWeek: number;
  isOpen: boolean;
  openTime: string | null;
  closeTime: string | null;
  periods?: OperatingHourPeriod[];
}

export interface ClosedInterval {
  startTime: string;
  endTime: string;
}

export interface OperatingHoursLiveStatus {
  isOpenNow: boolean;
  statusCode:
    | 'open_now'
    | 'closed_reopens_today'
    | 'closed_today'
    | 'closed_after_hours'
    | 'no_schedule';
  message: string;
  currentPeriod: OperatingHourPeriod | null;
  nextOpening: {
    date: string;
    dayOfWeek: number;
    openTime: string;
    closeTime: string;
    isToday: boolean;
  } | null;
}

export const WEEKDAY_INFO: Record<
  number,
  { full: string; short: string; lower: string; preposition: string }
> = {
  0: { full: 'Domingo', short: 'Dom', lower: 'domingo', preposition: 'no' },
  1: { full: 'Segunda-feira', short: 'Seg', lower: 'segunda-feira', preposition: 'na' },
  2: { full: 'Terça-feira', short: 'Ter', lower: 'terça-feira', preposition: 'na' },
  3: { full: 'Quarta-feira', short: 'Qua', lower: 'quarta-feira', preposition: 'na' },
  4: { full: 'Quinta-feira', short: 'Qui', lower: 'quinta-feira', preposition: 'na' },
  5: { full: 'Sexta-feira', short: 'Sex', lower: 'sexta-feira', preposition: 'na' },
  6: { full: 'Sábado', short: 'Sáb', lower: 'sábado', preposition: 'no' },
};

// Ordem da semana acadêmica/operacional: Segunda a Domingo
export const CALENDAR_WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

export function timeToMinutes(time: string): number {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
}

export function formatTimePtBr(time: string): string {
  if (!time || !time.includes(':')) return time;
  const [h, m] = time.split(':');
  return `${h}h${m}`;
}

export function extractSortedPeriods(
  day?: OperatingHourDay | null,
): OperatingHourPeriod[] {
  if (!day || !day.isOpen) {
    return [];
  }

  if (Array.isArray(day.periods) && day.periods.length > 0) {
    return [...day.periods]
      .filter((p) => Boolean(p?.openTime && p?.closeTime))
      .sort((a, b) => timeToMinutes(a.openTime) - timeToMinutes(b.openTime));
  }

  if (day.openTime && day.closeTime) {
    return [{ openTime: day.openTime, closeTime: day.closeTime }];
  }

  return [];
}

export function computeClosedIntervals(
  periods: OperatingHourPeriod[],
): ClosedInterval[] {
  if (periods.length < 2) {
    return [];
  }

  const sorted = [...periods].sort(
    (a, b) => timeToMinutes(a.openTime) - timeToMinutes(b.openTime),
  );

  const intervals: ClosedInterval[] = [];
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1];
    const curr = sorted[i];
    if (timeToMinutes(curr.openTime) > timeToMinutes(prev.closeTime)) {
      intervals.push({
        startTime: prev.closeTime,
        endTime: curr.openTime,
      });
    }
  }
  return intervals;
}

export function getSaoPauloParts(date = new Date()) {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: OPERATING_HOURS_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    weekday: 'short',
  });

  const map: Record<string, string> = {};
  for (const part of formatter.formatToParts(date)) {
    if (part.type !== 'literal') {
      map[part.type] = part.value;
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

  const year = Number(map.year);
  const month = Number(map.month);
  const day = Number(map.day);
  const rawHour = Number(map.hour);
  const hour = rawHour === 24 ? 0 : rawHour;
  const minute = Number(map.minute);
  const dayOfWeek = weekdayMap[map.weekday] ?? date.getUTCDay();

  return {
    year,
    month,
    day,
    hour,
    minute,
    dayOfWeek,
    dateStr: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
    timeStr: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
  };
}

export function addDaysToDateStr(dateStr: string, offsetDays: number) {
  const [year, month, day] = dateStr.split('-').map(Number);
  const d = new Date(Date.UTC(year, month - 1, day + offsetDays, 12, 0, 0));
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth() + 1;
  const dt = d.getUTCDate();
  return {
    year: y,
    month: m,
    day: dt,
    dayOfWeek: d.getUTCDay(),
    dateStr: `${y}-${String(m).padStart(2, '0')}-${String(dt).padStart(2, '0')}`,
    shortDateBr: `${String(dt).padStart(2, '0')}/${String(m).padStart(2, '0')}`,
    fullDateBr: `${String(dt).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`,
  };
}

export function computeOperatingHoursStatus(
  hours: OperatingHourDay[],
  now = new Date(),
): OperatingHoursLiveStatus {
  const spNow = getSaoPauloParts(now);
  const nowMinutes = timeToMinutes(spNow.timeStr);

  const hasAny = hours.some((h) => extractSortedPeriods(h).length > 0);
  if (!hasAny) {
    return {
      isOpenNow: false,
      statusCode: 'no_schedule',
      message: 'Nenhum horário de atendimento configurado.',
      currentPeriod: null,
      nextOpening: null,
    };
  }

  const todayHour = hours.find((h) => Number(h.dayOfWeek) === spNow.dayOfWeek);
  const todayPeriods = extractSortedPeriods(todayHour);

  const findNextFromOffset = (startOffset: number) => {
    for (let offset = startOffset; offset <= startOffset + 14; offset++) {
      const target = addDaysToDateStr(spNow.dateStr, offset);
      const dayHour = hours.find((h) => Number(h.dayOfWeek) === target.dayOfWeek);
      const periods = extractSortedPeriods(dayHour);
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
  };

  // Aberto agora: openTime <= agora < closeTime
  const activePeriod = todayPeriods.find(
    (p) =>
      nowMinutes >= timeToMinutes(p.openTime) &&
      nowMinutes < timeToMinutes(p.closeTime),
  );

  if (activePeriod) {
    const nextToday = todayPeriods.find(
      (p) => timeToMinutes(p.openTime) >= timeToMinutes(activePeriod.closeTime),
    );
    return {
      isOpenNow: true,
      statusCode: 'open_now',
      message: `Aberto agora. Atendimento até às ${formatTimePtBr(activePeriod.closeTime)}.`,
      currentPeriod: activePeriod,
      nextOpening: nextToday
        ? {
            date: spNow.dateStr,
            dayOfWeek: spNow.dayOfWeek,
            openTime: nextToday.openTime,
            closeTime: nextToday.closeTime,
            isToday: true,
          }
        : findNextFromOffset(1),
    };
  }

  // Fechado agora, mas reabre hoje
  const nextToday = todayPeriods.find(
    (p) => nowMinutes < timeToMinutes(p.openTime),
  );
  if (nextToday) {
    return {
      isOpenNow: false,
      statusCode: 'closed_reopens_today',
      message: `Fechado agora. Reabre hoje às ${formatTimePtBr(nextToday.openTime)}.`,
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

  const nextOpening = findNextFromOffset(1);
  const closedAllDayToday = todayPeriods.length === 0;
  if (nextOpening) {
    const info = WEEKDAY_INFO[nextOpening.dayOfWeek];
    const prefix = closedAllDayToday ? 'Fechado hoje.' : 'Fechado agora.';
    return {
      isOpenNow: false,
      statusCode: closedAllDayToday ? 'closed_today' : 'closed_after_hours',
      message: `${prefix} Próximo atendimento ${info.preposition} ${info.lower}, às ${formatTimePtBr(nextOpening.openTime)}.`,
      currentPeriod: null,
      nextOpening,
    };
  }

  return {
    isOpenNow: false,
    statusCode: 'no_schedule',
    message: 'Nenhum horário de atendimento configurado.',
    currentPeriod: null,
    nextOpening: null,
  };
}

export interface WeeklyCalendarDayItem {
  dayOfWeek: number;
  dayName: string;
  dayShort: string;
  dateStr: string;
  shortDateBr: string;
  fullDateBr: string;
  isToday: boolean;
  isOpen: boolean;
  periods: OperatingHourPeriod[];
  closedIntervals: ClosedInterval[];
}

export function buildWeeklyCalendarDays(
  hours: OperatingHourDay[],
  weekOffset = 0,
  now = new Date(),
): {
  days: WeeklyCalendarDayItem[];
  rangeLabel: string;
  todayDateStr: string;
} {
  const spNow = getSaoPauloParts(now);
  // Segunda-feira como início da semana: se domingo (0), volta 6 dias; senão volta (dayOfWeek - 1) dias
  const daysSinceMonday = spNow.dayOfWeek === 0 ? 6 : spNow.dayOfWeek - 1;
  const mondayOffset = -daysSinceMonday + weekOffset * 7;

  const days: WeeklyCalendarDayItem[] = [];
  for (let i = 0; i < 7; i++) {
    const dateInfo = addDaysToDateStr(spNow.dateStr, mondayOffset + i);
    const dayConfig = hours.find(
      (h) => Number(h.dayOfWeek) === dateInfo.dayOfWeek,
    );
    const periods = extractSortedPeriods(dayConfig);
    const closedIntervals = computeClosedIntervals(periods);
    const meta = WEEKDAY_INFO[dateInfo.dayOfWeek];

    days.push({
      dayOfWeek: dateInfo.dayOfWeek,
      dayName: meta.full,
      dayShort: meta.short,
      dateStr: dateInfo.dateStr,
      shortDateBr: dateInfo.shortDateBr,
      fullDateBr: dateInfo.fullDateBr,
      isToday: dateInfo.dateStr === spNow.dateStr,
      isOpen: periods.length > 0,
      periods,
      closedIntervals,
    });
  }

  const rangeLabel = `${days[0].fullDateBr} a ${days[6].fullDateBr}`;
  return {
    days,
    rangeLabel,
    todayDateStr: spNow.dateStr,
  };
}
