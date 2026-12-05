import { useEffect, useMemo, useState } from 'react';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Info,
  RotateCcw,
} from 'lucide-react';

import {
  buildWeeklyCalendarDays,
  computeOperatingHoursStatus,
  formatTimePtBr,
  type OperatingHourDay,
} from '../utils/operatingHours';

interface StudentOperatingHoursCalendarProps {
  hours: OperatingHourDay[];
  loading?: boolean;
  compactBannerOnly?: boolean;
  onOpenFullSchedule?: () => void;
}

export function StudentOperatingHoursCalendar({
  hours,
  loading = false,
  compactBannerOnly = false,
  onOpenFullSchedule,
}: StudentOperatingHoursCalendarProps) {
  const [weekOffset, setWeekOffset] = useState(0);
  const [nowTick, setNowTick] = useState(() => new Date());

  // Atualiza automaticamente a cada 60 segundos para refletir mudanças de período aberto/fechado
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowTick(new Date());
    }, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const liveStatus = useMemo(
    () => computeOperatingHoursStatus(hours, nowTick),
    [hours, nowTick],
  );

  const calendar = useMemo(
    () => buildWeeklyCalendarDays(hours, weekOffset, nowTick),
    [hours, weekOffset, nowTick],
  );

  const statusTone = liveStatus.isOpenNow
    ? {
        wrapper: 'border-emerald-200 bg-emerald-50 text-emerald-950',
        dot: 'bg-emerald-500',
        badge: 'bg-emerald-600 text-white',
        badgeLabel: 'Aberto agora',
      }
    : liveStatus.statusCode === 'closed_reopens_today'
      ? {
          wrapper: 'border-amber-200 bg-amber-50 text-amber-950',
          dot: 'bg-amber-500',
          badge: 'bg-amber-600 text-white',
          badgeLabel: 'Intervalo fechado',
        }
      : {
          wrapper: 'border-slate-200 bg-slate-50 text-slate-900',
          dot: 'bg-slate-400',
          badge: 'bg-slate-700 text-white',
          badgeLabel: 'Fechado',
        };

  if (compactBannerOnly) {
    return (
      <div
        className={`flex flex-col gap-3 rounded-3xl border p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between ${statusTone.wrapper}`}
      >
        <div className="flex items-start gap-3">
          <div className="mt-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-white/80 shadow-sm">
            <Clock3 size={20} />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-0.5 text-xs font-black ${statusTone.badge}`}
              >
                <span className={`h-2 w-2 rounded-full bg-white`} />
                {statusTone.badgeLabel}
              </span>
              <span className="text-xs font-bold opacity-75">
                Horário de Brasília (America/Sao_Paulo)
              </span>
            </div>
            <p className="mt-1.5 text-sm font-black sm:text-base">
              {loading ? 'Verificando horários de atendimento...' : liveStatus.message}
            </p>
          </div>
        </div>

        {onOpenFullSchedule && (
          <button
            type="button"
            onClick={onOpenFullSchedule}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-white px-4 py-2.5 text-xs font-black text-slate-900 shadow-sm transition hover:bg-slate-100"
          >
            <CalendarDays size={16} />
            Ver horários da semana
          </button>
        )}
      </div>
    );
  }

  return (
    <section className="space-y-5" aria-label="Horários de atendimento">
      {/* Banner dinâmico de estado atual */}
      <div
        className={`rounded-3xl border p-5 shadow-sm sm:p-6 ${statusTone.wrapper}`}
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white shadow-sm">
              <Clock3 size={24} />
            </div>

            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-black ${statusTone.badge}`}
                >
                  <span className="h-2 w-2 rounded-full bg-white" />
                  {statusTone.badgeLabel}
                </span>
                <span className="text-xs font-semibold opacity-75">
                  Fuso horário: America/Sao_Paulo
                </span>
              </div>

              <h2 className="mt-2 text-lg font-black sm:text-xl">
                {loading ? 'Carregando horários de atendimento...' : liveStatus.message}
              </h2>

              {liveStatus.isOpenNow && liveStatus.currentPeriod && (
                <p className="mt-1 text-xs font-semibold opacity-80 sm:text-sm">
                  Período em andamento:{' '}
                  <strong>
                    {formatTimePtBr(liveStatus.currentPeriod.openTime)} às{' '}
                    {formatTimePtBr(liveStatus.currentPeriod.closeTime)}
                  </strong>
                  {liveStatus.nextOpening?.isToday && (
                    <>
                      {' · '}Próximo período hoje:{' '}
                      <strong>
                        {formatTimePtBr(liveStatus.nextOpening.openTime)} às{' '}
                        {formatTimePtBr(liveStatus.nextOpening.closeTime)}
                      </strong>
                    </>
                  )}
                </p>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Cabeçalho e navegação semanal */}
      <div className="rounded-3xl bg-white p-5 shadow-lg shadow-slate-200/60 sm:p-6">
        <div className="mb-5 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex items-center gap-2 text-indigo-600">
              <CalendarDays size={20} />
              <span className="text-xs font-black uppercase tracking-wider">
                Horários de atendimento
              </span>
            </div>
            <h3 className="mt-1 text-xl font-black text-slate-900 sm:text-2xl">
              {weekOffset === 0
                ? 'Semana atual'
                : weekOffset > 0
                  ? `Próxima semana (+${weekOffset})`
                  : `Semana anterior (${weekOffset})`}
            </h3>
            <p className="mt-0.5 text-sm font-semibold text-slate-500">
              {calendar.rangeLabel}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setWeekOffset((w) => w - 1)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-bold text-slate-700 transition hover:bg-slate-50 sm:text-sm"
            >
              <ChevronLeft size={16} />
              Semana anterior
            </button>

            {weekOffset !== 0 && (
              <button
                type="button"
                onClick={() => setWeekOffset(0)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-50 px-3.5 py-2.5 text-xs font-bold text-indigo-700 transition hover:bg-indigo-100 sm:text-sm"
              >
                <RotateCcw size={15} />
                Semana atual
              </button>
            )}

            <button
              type="button"
              onClick={() => setWeekOffset((w) => w + 1)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-bold text-slate-700 transition hover:bg-slate-50 sm:text-sm"
            >
              Próxima semana
              <ChevronRight size={16} />
            </button>
          </div>
        </div>

        {/* Legenda visual */}
        <div className="mb-5 flex flex-wrap items-center gap-4 rounded-2xl bg-slate-50 px-4 py-3 text-xs font-bold text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
            Período aberto
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
            Intervalo fechado
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
            Dia fechado
          </span>
        </div>

        {loading ? (
          <div className="p-8 text-center text-sm font-semibold text-slate-500">
            Carregando calendário semanal...
          </div>
        ) : (
          /* Grade responsiva: 1 coluna no celular (sem rolagem horizontal) -> 2/4 em tablets -> 7 colunas em desktop */
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
            {calendar.days.map((day) => (
              <article
                key={day.dateStr}
                className={`flex flex-col rounded-2xl border p-4 transition ${
                  day.isToday
                    ? 'border-indigo-500 bg-indigo-50/40 ring-2 ring-indigo-100'
                    : day.isOpen
                      ? 'border-slate-200 bg-white'
                      : 'border-slate-200 bg-slate-50/80'
                }`}
              >
                <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-3">
                  <div>
                    <p
                      className={`text-sm font-black ${
                        day.isToday ? 'text-indigo-700' : 'text-slate-900'
                      }`}
                    >
                      {day.dayName}
                    </p>
                    <p className="mt-0.5 text-xs font-bold text-slate-500">
                      {day.shortDateBr}
                    </p>
                  </div>

                  {day.isToday && (
                    <span className="rounded-full bg-indigo-600 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wide text-white">
                      Hoje
                    </span>
                  )}
                </div>

                <div className="mt-3 flex flex-1 flex-col gap-2">
                  {!day.isOpen ? (
                    <div className="flex flex-1 items-center justify-center rounded-xl bg-slate-200/70 px-3 py-4 text-center text-xs font-bold text-slate-600">
                      Fechado
                    </div>
                  ) : (
                    day.periods.map((period, idx) => {
                      const nextPeriod = day.periods[idx + 1];
                      const hasGapAfter =
                        nextPeriod &&
                        nextPeriod.openTime > period.closeTime;

                      return (
                        <div key={`${day.dateStr}-${period.openTime}-${period.closeTime}`} className="space-y-2">
                          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-center">
                            <p className="text-[10px] font-black uppercase tracking-wide text-emerald-700">
                              Aberto
                            </p>
                            <p className="mt-0.5 text-xs font-black text-emerald-950">
                              {formatTimePtBr(period.openTime)} – {formatTimePtBr(period.closeTime)}
                            </p>
                          </div>

                          {hasGapAfter && (
                            <div className="rounded-xl border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-center">
                              <p className="text-[10px] font-bold text-amber-800">
                                Fechado: {formatTimePtBr(period.closeTime)} –{' '}
                                {formatTimePtBr(nextPeriod.openTime)}
                              </p>
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </article>
            ))}
          </div>
        )}

        <div className="mt-5 flex items-start gap-2.5 rounded-2xl bg-slate-50 p-3.5 text-xs text-slate-500">
          <Info size={16} className="mt-0.5 shrink-0 text-slate-400" />
          <p>
            Os horários exibidos correspondem à programação semanal recorrente
            configurada pela equipe do PEDAL-UFSCar e são atualizados
            automaticamente sempre que houver alterações administrativas.
          </p>
        </div>
      </div>
    </section>
  );
}
