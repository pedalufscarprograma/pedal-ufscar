import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';

import {
  AlertTriangle,
  Clock3,
  Plus,
  RefreshCw,
  Save,
  Trash2,
} from 'lucide-react';

import { api } from '../api/api';
import { DashboardLayout } from '../layouts/DashboardLayout';
import {
  computeClosedIntervals,
  computeOperatingHoursStatus,
  extractSortedPeriods,
  formatTimePtBr,
  timeToMinutes,
  WEEKDAY_INFO,
  type OperatingHourDay,
  type OperatingHourPeriod,
} from '../utils/operatingHours';

const DISPLAY_DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

interface EditableOperatingHourDay {
  id?: string;
  dayOfWeek: number;
  isOpen: boolean;
  periods: OperatingHourPeriod[];
}

function suggestNextPeriod(existing: OperatingHourPeriod[]): OperatingHourPeriod {
  if (existing.length === 0) {
    return { openTime: '08:00', closeTime: '12:00' };
  }

  const sorted = [...existing].sort(
    (a, b) => timeToMinutes(a.openTime) - timeToMinutes(b.openTime),
  );
  const last = sorted[sorted.length - 1];
  const lastCloseMin = timeToMinutes(last.closeTime);

  if (lastCloseMin <= 13 * 60) {
    return { openTime: '15:00', closeTime: '18:00' };
  }
  if (lastCloseMin <= 17 * 60) {
    const startH = Math.min(22, Math.floor((lastCloseMin + 60) / 60));
    const endH = Math.min(23, startH + 2);
    return {
      openTime: `${String(startH).padStart(2, '0')}:00`,
      closeTime: `${String(endH).padStart(2, '0')}:00`,
    };
  }
  return { openTime: '19:00', closeTime: '21:00' };
}

function validateDayPeriods(day: EditableOperatingHourDay): string | null {
  if (!day.isOpen || day.periods.length === 0) {
    return null;
  }

  const label = WEEKDAY_INFO[day.dayOfWeek]?.full || `Dia ${day.dayOfWeek}`;

  for (const p of day.periods) {
    if (!p.openTime || !p.closeTime) {
      return `Preencha abertura e encerramento em todos os períodos de ${label}.`;
    }
    if (timeToMinutes(p.openTime) >= timeToMinutes(p.closeTime)) {
      return `Em ${label}, a abertura (${p.openTime}) deve ser anterior ao encerramento (${p.closeTime}).`;
    }
  }

  const sorted = [...day.periods].sort(
    (a, b) =>
      timeToMinutes(a.openTime) - timeToMinutes(b.openTime) ||
      timeToMinutes(a.closeTime) - timeToMinutes(b.closeTime),
  );

  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1];
    const curr = sorted[i];
    if (prev.openTime === curr.openTime && prev.closeTime === curr.closeTime) {
      return `Período duplicado em ${label}: ${curr.openTime} às ${curr.closeTime}.`;
    }
    if (timeToMinutes(curr.openTime) < timeToMinutes(prev.closeTime)) {
      return `Períodos sobrepostos em ${label}: ${prev.openTime}–${prev.closeTime} conflita com ${curr.openTime}–${curr.closeTime}.`;
    }
  }

  return null;
}

export default function OperatingHoursPage() {
  const [hours, setHours] = useState<EditableOperatingHourDay[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  async function loadHours() {
    try {
      setLoading(true);
      const response = await api.get<OperatingHourDay[]>('/operating-hours');
      const incoming = response.data || [];

      const normalized: EditableOperatingHourDay[] = DISPLAY_DAY_ORDER.map(
        (dayOfWeek) => {
          const found = incoming.find(
            (h) => Number(h.dayOfWeek) === dayOfWeek,
          );
          const periods = extractSortedPeriods(found);
          return {
            id: found?.id,
            dayOfWeek,
            isOpen: Boolean(found?.isOpen && periods.length > 0),
            periods,
          };
        },
      );

      setHours(normalized);
    } catch (error: any) {
      toast.error(
        error?.response?.data?.message ||
          'Erro ao carregar horários de funcionamento.',
      );
    } finally {
      setLoading(false);
    }
  }

  function toggleDayOpen(dayOfWeek: number, isOpen: boolean) {
    setHours((current) =>
      current.map((day) => {
        if (day.dayOfWeek !== dayOfWeek) return day;
        if (!isOpen) {
          return { ...day, isOpen: false, periods: [] };
        }
        return {
          ...day,
          isOpen: true,
          periods:
            day.periods.length > 0
              ? day.periods
              : [{ openTime: '08:00', closeTime: '12:00' }],
        };
      }),
    );
  }

  function addPeriod(dayOfWeek: number) {
    setHours((current) =>
      current.map((day) => {
        if (day.dayOfWeek !== dayOfWeek) return day;
        const nextPeriod = suggestNextPeriod(day.periods);
        return {
          ...day,
          isOpen: true,
          periods: [...day.periods, nextPeriod],
        };
      }),
    );
  }

  function updatePeriod(
    dayOfWeek: number,
    index: number,
    field: 'openTime' | 'closeTime',
    value: string,
  ) {
    setHours((current) =>
      current.map((day) => {
        if (day.dayOfWeek !== dayOfWeek) return day;
        const updatedPeriods = day.periods.map((period, i) =>
          i === index ? { ...period, [field]: value } : period,
        );
        return {
          ...day,
          periods: updatedPeriods,
        };
      }),
    );
  }

  function removePeriod(dayOfWeek: number, index: number) {
    setHours((current) =>
      current.map((day) => {
        if (day.dayOfWeek !== dayOfWeek) return day;
        const remaining = day.periods.filter((_, i) => i !== index);
        return {
          ...day,
          isOpen: remaining.length > 0,
          periods: remaining,
        };
      }),
    );
  }

  async function saveHours() {
    for (const day of hours) {
      const errorMsg = validateDayPeriods(day);
      if (errorMsg) {
        toast.warning(errorMsg);
        return;
      }
    }

    try {
      setSaving(true);

      await api.patch('/operating-hours', {
        hours: hours.map((day) => {
          const sortedPeriods = day.isOpen
            ? [...day.periods].sort(
                (a, b) =>
                  timeToMinutes(a.openTime) - timeToMinutes(b.openTime),
              )
            : [];

          return {
            dayOfWeek: day.dayOfWeek,
            isOpen: day.isOpen && sortedPeriods.length > 0,
            periods: sortedPeriods.map((p) => ({
              openTime: p.openTime,
              closeTime: p.closeTime,
            })),
          };
        }),
      });

      toast.success('Horários de funcionamento salvos com sucesso!');
      await loadHours();
    } catch (error: any) {
      toast.error(
        error?.response?.data?.message ||
          'Erro ao salvar horários de funcionamento.',
      );
    } finally {
      setSaving(false);
    }
  }

  const livePreviewStatus = useMemo(() => {
    const asDays: OperatingHourDay[] = hours.map((d) => ({
      id: d.id,
      dayOfWeek: d.dayOfWeek,
      isOpen: d.isOpen && d.periods.length > 0,
      openTime: d.periods[0]?.openTime || null,
      closeTime: d.periods[d.periods.length - 1]?.closeTime || null,
      periods: d.periods,
    }));
    return computeOperatingHoursStatus(asDays);
  }, [hours]);

  useEffect(() => {
    loadHours();
  }, []);

  return (
    <DashboardLayout>
      <div>
        <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-600 text-white shadow-lg shadow-indigo-950/20">
              <Clock3 size={24} />
            </div>

            <div>
              <h1 className="text-3xl font-black text-slate-900">
                Horários de funcionamento
              </h1>

              <p className="mt-1 text-slate-500">
                Configure um ou mais períodos de atendimento por dia da semana (fuso America/Sao_Paulo).
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row">
            <button
              type="button"
              onClick={loadHours}
              className="flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 py-3 font-bold text-white shadow-lg shadow-slate-950/20 transition hover:bg-slate-800"
            >
              <RefreshCw size={18} />
              Atualizar
            </button>

            <button
              type="button"
              onClick={saveHours}
              disabled={saving || loading}
              className="flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 font-bold text-white shadow-lg shadow-indigo-950/20 transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Save size={18} />
              {saving ? 'Salvando...' : 'Salvar horários'}
            </button>
          </div>
        </div>

        {/* Prévia ao vivo do estado exibido aos estudantes */}
        {!loading && (
          <div
            className={`mb-6 flex flex-col gap-2 rounded-2xl border p-4 sm:flex-row sm:items-center sm:justify-between ${
              livePreviewStatus.isOpenNow
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : 'border-slate-200 bg-white text-slate-800'
            }`}
          >
            <div>
              <p className="text-xs font-black uppercase tracking-wider opacity-70">
                Prévia do status atual para estudantes (America/Sao_Paulo)
              </p>
              <p className="mt-1 text-sm font-black">
                {livePreviewStatus.message}
              </p>
            </div>
            <span className="text-xs font-semibold text-slate-500">
              Os períodos são ordenados automaticamente ao salvar.
            </span>
          </div>
        )}

        <div className="rounded-3xl bg-white p-5 shadow-lg shadow-slate-200/60 sm:p-6">
          {loading ? (
            <div className="p-8 text-center font-semibold text-slate-500">
              Carregando horários...
            </div>
          ) : (
            <div className="space-y-4">
              {hours.map((day) => {
                const dayValidationError = validateDayPeriods(day);
                const sortedValidPeriods =
                  day.isOpen && !dayValidationError
                    ? [...day.periods].sort(
                        (a, b) =>
                          timeToMinutes(a.openTime) - timeToMinutes(b.openTime),
                      )
                    : [];
                const closedIntervals =
                  computeClosedIntervals(sortedValidPeriods);

                return (
                  <div
                    key={day.dayOfWeek}
                    className={`rounded-2xl border p-4 transition sm:p-5 ${
                      dayValidationError
                        ? 'border-red-300 bg-red-50/40'
                        : day.isOpen
                          ? 'border-slate-200 bg-white'
                          : 'border-slate-200 bg-slate-50/80'
                    }`}
                  >
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex items-center gap-3">
                        <label className="flex cursor-pointer items-center gap-2.5">
                          <input
                            type="checkbox"
                            checked={day.isOpen}
                            onChange={(event) =>
                              toggleDayOpen(day.dayOfWeek, event.target.checked)
                            }
                            className="h-5 w-5 rounded accent-indigo-600"
                          />
                          <span className="text-base font-black text-slate-900">
                            {WEEKDAY_INFO[day.dayOfWeek]?.full}
                          </span>
                        </label>

                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-black ${
                            day.isOpen
                              ? 'bg-emerald-100 text-emerald-700'
                              : 'bg-slate-200 text-slate-600'
                          }`}
                        >
                          {day.isOpen
                            ? `${day.periods.length} ${
                                day.periods.length === 1
                                  ? 'período'
                                  : 'períodos'
                              }`
                            : 'Fechado'}
                        </span>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        {day.isOpen && (
                          <button
                            type="button"
                            onClick={() => toggleDayOpen(day.dayOfWeek, false)}
                            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-600 transition hover:bg-slate-100"
                          >
                            Marcar dia fechado
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => addPeriod(day.dayOfWeek)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-50 px-3.5 py-2 text-xs font-black text-indigo-700 transition hover:bg-indigo-100"
                        >
                          <Plus size={15} />
                          Adicionar período
                        </button>
                      </div>
                    </div>

                    {day.isOpen && day.periods.length > 0 && (
                      <div className="mt-4 space-y-3">
                        {day.periods.map((period, index) => (
                          <div
                            key={`${day.dayOfWeek}-period-${index}`}
                            className="grid items-end gap-3 rounded-xl border border-slate-100 bg-slate-50/70 p-3 sm:grid-cols-[auto_1fr_1fr_auto]"
                          >
                            <span className="text-xs font-black uppercase tracking-wide text-slate-500 sm:pb-3">
                              Período {index + 1}
                            </span>

                            <label className="flex flex-col gap-1.5">
                              <span className="text-[11px] font-black uppercase text-slate-400">
                                Abertura
                              </span>
                              <input
                                type="time"
                                value={period.openTime}
                                onChange={(e) =>
                                  updatePeriod(
                                    day.dayOfWeek,
                                    index,
                                    'openTime',
                                    e.target.value,
                                  )
                                }
                                className="h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold outline-none transition focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100"
                              />
                            </label>

                            <label className="flex flex-col gap-1.5">
                              <span className="text-[11px] font-black uppercase text-slate-400">
                                Encerramento
                              </span>
                              <input
                                type="time"
                                value={period.closeTime}
                                onChange={(e) =>
                                  updatePeriod(
                                    day.dayOfWeek,
                                    index,
                                    'closeTime',
                                    e.target.value,
                                  )
                                }
                                className="h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold outline-none transition focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100"
                              />
                            </label>

                            <button
                              type="button"
                              onClick={() => removePeriod(day.dayOfWeek, index)}
                              title="Remover período"
                              className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl bg-red-50 px-3 text-xs font-bold text-red-700 transition hover:bg-red-100"
                            >
                              <Trash2 size={16} />
                              <span className="sm:hidden">Remover</span>
                            </button>
                          </div>
                        ))}
                      </div>
                    )}

                    {closedIntervals.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-2">
                        {closedIntervals.map((gap) => (
                          <span
                            key={`${gap.startTime}-${gap.endTime}`}
                            className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-xs font-bold text-amber-800"
                          >
                            Intervalo fechado:{' '}
                            {formatTimePtBr(gap.startTime)} às{' '}
                            {formatTimePtBr(gap.endTime)}
                          </span>
                        ))}
                      </div>
                    )}

                    {dayValidationError && (
                      <div className="mt-3 flex items-center gap-2 rounded-xl bg-red-100 px-3.5 py-2 text-xs font-bold text-red-800">
                        <AlertTriangle size={15} className="shrink-0" />
                        <span>{dayValidationError}</span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </DashboardLayout>
  );
}
