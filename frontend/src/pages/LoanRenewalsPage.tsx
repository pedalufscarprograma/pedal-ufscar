import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';

import {
  CalendarClock,
  CheckCircle2,
  RefreshCw,
  Search,
  User as UserIcon,
  X,
  XCircle,
} from 'lucide-react';

import { api } from '../api/api';
import { DashboardLayout } from '../layouts/DashboardLayout';
import { socket } from '../realtime/socket';
import { getThumbnailUrl } from '../utils/cloudinaryImage';

interface LoanRenewal {
  id: string;
  status: string;
  oldExpectedReturnDate: string;
  requestedReturnDate: string;
  approvedReturnDate: string | null;
  requestReason: string | null;
  reviewNotes: string | null;
  createdAt: string;

  loan: {
    id: string;
    expectedReturnDate: string;

    user: {
      id: string;
      fullName: string;
      email: string;
      photoUrl: string | null;
    };

    equipment: {
      id: string;
      code: string;
      name: string;
      photoUrl: string | null;
    };
  };
}

export default function LoanRenewalsPage() {
  const [renewals, setRenewals] = useState<LoanRenewal[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [processingId, setProcessingId] = useState<string | null>(null);

  const [rejectingRenewal, setRejectingRenewal] =
    useState<LoanRenewal | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const realtimeTimerRef = useRef<number | null>(null);

  async function loadRenewals() {
    try {
      setLoading(true);

      const response = await api.get('/loans/renewals/pending');

      setRenewals(response.data);
    } catch (error: any) {
      toast.error(
        error?.response?.data?.message ||
          'Erro ao carregar renovações.',
      );
    } finally {
      setLoading(false);
    }
  }

  const filteredRenewals = useMemo(() => {
    return renewals.filter((renewal) => {
      const text = `
        ${renewal.loan?.user?.fullName || ''}
        ${renewal.loan?.user?.email || ''}
        ${renewal.loan?.equipment?.code || ''}
        ${renewal.loan?.equipment?.name || ''}
        ${renewal.requestReason || ''}
      `.toLowerCase();

      return text.includes(search.toLowerCase());
    });
  }, [renewals, search]);

  async function approveRenewal(renewal: LoanRenewal) {
    const confirmed = window.confirm(
      `Deseja aprovar a renovação da bicicleta ${renewal.loan.equipment.code} para ${formatDate(renewal.requestedReturnDate)}?`,
    );

    if (!confirmed) return;

    try {
      setProcessingId(renewal.id);

      await api.patch(`/loans/renewals/${renewal.id}/approve`, {
        approvedReturnDate: renewal.requestedReturnDate,
        reviewNotes: 'Renovação aprovada pela administração.',
      });

      toast.success('Renovação aprovada com sucesso!');

      await loadRenewals();
    } catch (error: any) {
      toast.error(
        error?.response?.data?.message ||
          'Erro ao aprovar renovação.',
      );
    } finally {
      setProcessingId(null);
    }
  }

  function openRejectRenewalModal(renewal: LoanRenewal) {
    setRejectingRenewal(renewal);
    setRejectionReason('');
  }

  function closeRejectRenewalModal() {
    setRejectingRenewal(null);
    setRejectionReason('');
  }

  async function confirmRejectRenewal() {
    if (!rejectingRenewal) return;

    const trimmedReason = rejectionReason.trim();

    if (!trimmedReason) {
      toast.warning('Informe a justificativa da rejeição da renovação.');
      return;
    }

    try {
      setProcessingId(rejectingRenewal.id);

      await api.patch(`/loans/renewals/${rejectingRenewal.id}/reject`, {
        reviewNotes: trimmedReason,
      });

      toast.success('Renovação rejeitada com sucesso!');
      closeRejectRenewalModal();

      await loadRenewals();
    } catch (error: any) {
      toast.error(
        error?.response?.data?.message ||
          'Erro ao rejeitar renovação.',
      );
    } finally {
      setProcessingId(null);
    }
  }

  useEffect(() => {
    loadRenewals();

    function handleRealtimeUpdate() {
      if (realtimeTimerRef.current !== null) {
        window.clearTimeout(realtimeTimerRef.current);
      }
      realtimeTimerRef.current = window.setTimeout(() => {
        realtimeTimerRef.current = null;
        loadRenewals();
      }, 200);
    }

    socket.on('loan-renewals.updated', handleRealtimeUpdate);

    return () => {
      if (realtimeTimerRef.current !== null) {
        window.clearTimeout(realtimeTimerRef.current);
      }
      socket.off('loan-renewals.updated', handleRealtimeUpdate);
    };
  }, []);

  return (
    <DashboardLayout>
      <div>
        <div className="mb-8 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-600 text-white shadow-lg shadow-amber-950/20">
              <CalendarClock size={24} />
            </div>

            <div>
              <h1 className="text-3xl font-black text-slate-900">
                Renovações
              </h1>

              <p className="mt-1 text-slate-500">
                Analise solicitações de renovação de empréstimos.
              </p>
            </div>
          </div>

          <button
            onClick={loadRenewals}
            className="flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-3 font-bold text-white shadow-lg shadow-blue-950/20 transition hover:bg-blue-700"
          >
            <RefreshCw size={18} />
            Atualizar
          </button>
        </div>

        <div className="mb-6 rounded-3xl bg-white p-5 shadow-lg shadow-slate-200/60">
          <div className="relative">
            <Search
              size={18}
              className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
            />

            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar por usuário, e-mail, bicicleta ou motivo..."
              className="h-12 w-full rounded-xl border border-slate-200 pl-11 pr-4 text-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
            />
          </div>
        </div>

        <div className="overflow-hidden rounded-3xl bg-white shadow-lg shadow-slate-200/60">
          {loading ? (
            <div className="p-8 text-center font-semibold text-slate-500">
              Carregando renovações...
            </div>
          ) : filteredRenewals.length === 0 ? (
            <div className="p-8 text-center font-semibold text-slate-500">
              Nenhuma renovação pendente encontrada.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse">
                <thead className="bg-slate-50">
                  <tr>
                    <th className="px-6 py-4 text-left text-xs font-black uppercase tracking-wide text-slate-500">
                      Usuário
                    </th>

                    <th className="px-6 py-4 text-left text-xs font-black uppercase tracking-wide text-slate-500">
                      Bicicleta
                    </th>

                    <th className="px-6 py-4 text-left text-xs font-black uppercase tracking-wide text-slate-500">
                      Data atual
                    </th>

                    <th className="px-6 py-4 text-left text-xs font-black uppercase tracking-wide text-slate-500">
                      Nova data solicitada
                    </th>

                    <th className="px-6 py-4 text-left text-xs font-black uppercase tracking-wide text-slate-500">
                      Motivo
                    </th>

                    <th className="px-6 py-4 text-left text-xs font-black uppercase tracking-wide text-slate-500">
                      Solicitado em
                    </th>

                    <th className="px-6 py-4 text-left text-xs font-black uppercase tracking-wide text-slate-500">
                      Ações
                    </th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-100">
                  {filteredRenewals.map((renewal) => (
                    <tr
                      key={renewal.id}
                      className="transition hover:bg-slate-50"
                    >
                      <td className="px-6 py-5">
                        <div className="flex items-center gap-3">
                          {renewal.loan?.user?.photoUrl ? (
                            <img
                              src={getThumbnailUrl(
                                renewal.loan.user.photoUrl,
                                96,
                                96,
                              )}
                              alt={renewal.loan.user.fullName}
                              loading="lazy"
                              decoding="async"
                              className="h-12 w-12 rounded-2xl object-cover ring-2 ring-slate-100"
                            />
                          ) : (
                            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
                              <UserIcon size={22} />
                            </div>
                          )}

                          <div>
                            <p className="font-bold text-slate-900">
                              {renewal.loan?.user?.fullName}
                            </p>

                            <p className="text-xs text-slate-400">
                              {renewal.loan?.user?.email}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="px-6 py-5">
                        <p className="font-bold text-slate-900">
                          {renewal.loan?.equipment?.code} —{' '}
                          {renewal.loan?.equipment?.name}
                        </p>
                      </td>

                      <td className="px-6 py-5 text-sm text-slate-600">
                        {formatDate(renewal.oldExpectedReturnDate)}
                      </td>

                      <td className="px-6 py-5 text-sm font-bold text-amber-700">
                        {formatDate(renewal.requestedReturnDate)}
                      </td>

                      <td className="px-6 py-5 text-sm text-slate-600">
                        {renewal.requestReason || 'Não informado'}
                      </td>

                      <td className="px-6 py-5 text-sm text-slate-600">
                        {formatDate(renewal.createdAt)}
                      </td>

                      <td className="px-6 py-5">
                        <div className="flex flex-col gap-2">
                          <button
                            onClick={() => approveRenewal(renewal)}
                            disabled={processingId === renewal.id}
                            className="flex items-center justify-center gap-2 rounded-xl bg-green-600 px-4 py-2 text-sm font-bold text-white transition hover:bg-green-700 disabled:cursor-not-allowed disabled:opacity-60"
                          >
                            <CheckCircle2 size={16} />
                            Aprovar
                          </button>

                          <button
                            onClick={() => openRejectRenewalModal(renewal)}
                            disabled={processingId === renewal.id}
                            className="flex items-center justify-center gap-2 rounded-xl bg-red-600 px-4 py-2 text-sm font-bold text-white transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-60"
                          >
                            <XCircle size={16} />
                            Rejeitar
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {rejectingRenewal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
            <div className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl">
              <div className="mb-5 flex items-start justify-between">
                <div>
                  <h2 className="text-2xl font-black text-slate-900">
                    Rejeitar renovação
                  </h2>

                  <p className="mt-1 text-sm text-slate-500">
                    Informe a justificativa da rejeição. Ela será enviada ao usuário na notificação.
                  </p>
                </div>

                <button
                  onClick={closeRejectRenewalModal}
                  disabled={processingId === rejectingRenewal.id}
                  className="rounded-xl p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                >
                  <X size={22} />
                </button>
              </div>

              <div className="mb-4 rounded-2xl bg-slate-50 p-4">
                <p className="text-xs font-bold uppercase text-slate-400">
                  Usuário / Bicicleta
                </p>
                <p className="mt-1 font-bold text-slate-900">
                  {rejectingRenewal.loan?.user?.fullName} —{' '}
                  {rejectingRenewal.loan?.equipment?.code} (
                  {rejectingRenewal.loan?.equipment?.name})
                </p>
              </div>

              <label className="flex flex-col gap-2">
                <span className="text-sm font-bold text-slate-700">
                  Justificativa da rejeição *
                </span>

                <textarea
                  value={rejectionReason}
                  onChange={(event) => setRejectionReason(event.target.value)}
                  placeholder="Descreva o motivo pelo qual a renovação foi rejeitada..."
                  required
                  className="min-h-28 rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none transition focus:border-red-500 focus:ring-4 focus:ring-red-100"
                />
              </label>

              <div className="mt-6 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={closeRejectRenewalModal}
                  disabled={processingId === rejectingRenewal.id}
                  className="rounded-xl bg-slate-100 px-5 py-3 font-bold text-slate-700 transition hover:bg-slate-200"
                >
                  Cancelar
                </button>

                <button
                  type="button"
                  onClick={confirmRejectRenewal}
                  disabled={processingId === rejectingRenewal.id}
                  className="flex items-center gap-2 rounded-xl bg-red-600 px-5 py-3 font-black text-white shadow-lg shadow-red-950/20 transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <XCircle size={18} />
                  {processingId === rejectingRenewal.id
                    ? 'Rejeitando...'
                    : 'Confirmar rejeição'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}

function formatDate(value: string) {
  return new Date(value).toLocaleString('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    dateStyle: 'short',
    timeStyle: 'short',
  });
}