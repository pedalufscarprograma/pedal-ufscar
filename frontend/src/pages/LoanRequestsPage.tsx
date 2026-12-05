import { useEffect, useMemo, useRef, useState } from 'react';

import SignatureCanvas from 'react-signature-canvas';
import { toast } from 'sonner';

import {
  AlertTriangle,
  CheckCircle2,
  Clock3,
  FileSignature,
  User as UserIcon,
  ZoomIn,
  RefreshCw,
  Search,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';

import { api } from '../api/api';
import { EquipmentImage } from '../components/EquipmentImage';
import { DashboardLayout } from '../layouts/DashboardLayout';
import { socket } from '../realtime/socket';
import { getThumbnailUrl } from '../utils/cloudinaryImage';

interface User {
  id: string;
  fullName: string;
  email: string;
  photoUrl: string | null;
  ufscarNumber?: string | null;
  userType?: string | null;
  courseOrDepartment?: string | null;
  cpf?: string | null;
  rg?: string | null;
  phone?: string | null;
}

interface Equipment {
  id: string;
  code: string;
  name: string;
  type: string;
  status: string;
  administrativeStatus?: string;
  photoUrl: string | null;
}

interface LoanRequest {
  id: string;
  user: User;
  equipment: Equipment;
  expectedReturnDate: string;
  status: string;
  purpose: string | null;
  notes: string | null;
  adminNotes: string | null;
  reviewedAt: string | null;
  createdAt: string;
  pickupDate: string | null;
  pickupStartTime: string | null;
  pickupEndTime: string | null;
  pickupExpiredAt: string | null;
}

const DEFAULT_TERM = `Declaro que recebi a bicicleta em condições de uso e assumo a responsabilidade pelo seu cuidado durante o período de empréstimo.

Comprometo-me a devolver a bicicleta no prazo previsto e em bom estado de conservação.

Estou ciente de que danos, perda ou atraso na devolução poderão ser analisados pela equipe responsável pelo PEDAL-UFSCar.`;

export default function LoanRequestsPage() {
  const signatureRef = useRef<SignatureCanvas | null>(null);

  const [requests, setRequests] = useState<LoanRequest[]>([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  const [selectedRequest, setSelectedRequest] =
    useState<LoanRequest | null>(null);

  const [acceptedTerm, setAcceptedTerm] = useState(false);
  const [converting, setConverting] = useState(false);
  const [equipments, setEquipments] = useState<Equipment[]>([]);
  const [helmetId, setHelmetId] = useState('');
  const [lockId, setLockId] = useState('');

  const [rejectingRequest, setRejectingRequest] =
    useState<LoanRequest | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [submittingRejection, setSubmittingRejection] = useState(false);
  const [zoomPhotoUrl, setZoomPhotoUrl] = useState<string | null>(null);
  const realtimeTimerRef = useRef<number | null>(null);

  async function loadRequests() {
    try {
      setLoading(true);

      const [requestsResponse, equipmentsResponse] = await Promise.all([
        api.get('/loan-requests'),
        api.get('/equipments'),
      ]);

      setRequests(requestsResponse.data);
      setEquipments(equipmentsResponse.data);
    } catch (error: any) {
      toast.error(
        error?.response?.data?.message ||
          'Erro ao carregar solicitações.',
      );
    } finally {
      setLoading(false);
    }
  }

  const filteredRequests = useMemo(() => {
    return requests.filter((request) => {
      const text = `
        ${request.user?.fullName || ''}
        ${request.user?.email || ''}
        ${request.equipment?.code || ''}
        ${request.equipment?.name || ''}
        ${request.purpose || ''}
        ${request.notes || ''}
      `.toLowerCase();

      const matchesSearch = text.includes(search.toLowerCase());

      const matchesStatus =
        statusFilter === 'all' || request.status === statusFilter;

      return matchesSearch && matchesStatus;
    });
  }, [requests, search, statusFilter]);

  const availableHelmets = useMemo(
    () =>
      equipments.filter(
        (equipment) =>
          equipment.type === 'helmet' &&
          (equipment.administrativeStatus || 'active') === 'active' &&
          equipment.status === 'available',
      ),
    [equipments],
  );

  const availableLocks = useMemo(
    () =>
      equipments.filter(
        (equipment) =>
          equipment.type === 'lock' &&
          (equipment.administrativeStatus || 'active') === 'active' &&
          equipment.status === 'available',
      ),
    [equipments],
  );

  async function reviewRequest(
    request: LoanRequest,
    status: 'approved' | 'rejected',
  ) {
    if (status === 'rejected') {
      setRejectingRequest(request);
      setRejectionReason('');
      return;
    }

    const adminNotes =
      'Solicitação aprovada. Aguardando retirada dentro do horário de funcionamento.';

    try {
      await api.patch(`/loan-requests/${request.id}/review`, {
        status,
        adminNotes,
      });

      await loadRequests();

      toast.success(
        'Solicitação aprovada! O horário de retirada foi definido automaticamente.',
      );
    } catch (error: any) {
      toast.error(
        error?.response?.data?.message ||
          'Erro ao analisar solicitação.',
      );
    }
  }

  function closeRejectModal() {
    setRejectingRequest(null);
    setRejectionReason('');
  }

  async function confirmRejectRequest() {
    if (!rejectingRequest) return;

    const trimmedReason = rejectionReason.trim();

    if (!trimmedReason) {
      toast.warning('Informe a justificativa da rejeição.');
      return;
    }

    try {
      setSubmittingRejection(true);

      await api.patch(`/loan-requests/${rejectingRequest.id}/review`, {
        status: 'rejected',
        adminNotes: trimmedReason,
      });

      await loadRequests();
      closeRejectModal();

      toast.success('Solicitação rejeitada com sucesso!');
    } catch (error: any) {
      toast.error(
        error?.response?.data?.message ||
          'Erro ao rejeitar solicitação.',
      );
    } finally {
      setSubmittingRejection(false);
    }
  }

  function openWithdrawModal(request: LoanRequest) {
    setSelectedRequest(request);
    setAcceptedTerm(false);
    setHelmetId('');
    setLockId('');

    setTimeout(() => {
      signatureRef.current?.clear();
    }, 100);
  }

  function closeWithdrawModal() {
    setSelectedRequest(null);
    setAcceptedTerm(false);
    setHelmetId('');
    setLockId('');
  }

  function clearSignature() {
    signatureRef.current?.clear();
  }

  async function confirmWithdraw() {
    if (!selectedRequest) return;

    if (!helmetId) {
      toast.warning(
        'É obrigatório selecionar um capacete disponível para a retirada.',
      );
      return;
    }

    if (!lockId) {
      toast.warning(
        'É obrigatório selecionar uma trava disponível para a retirada.',
      );
      return;
    }

    if (!acceptedTerm) {
      toast.warning('É necessário aceitar o termo de responsabilidade.');
      return;
    }

    if (!signatureRef.current || signatureRef.current.isEmpty()) {
      toast.warning('É necessário coletar a assinatura do usuário.');
      return;
    }

    const signatureImage = signatureRef.current
      .getCanvas()
      .toDataURL('image/png');

    try {
      setConverting(true);

      await api.patch(
        `/loan-requests/${selectedRequest.id}/convert-to-loan`,
        {
          responsibilityTermAccepted: true,
          responsibilityTermText: DEFAULT_TERM,
          signatureImage,
          helmetId,
          lockId,
        },
      );

      await loadRequests();

      closeWithdrawModal();

      toast.success('Retirada registrada e empréstimo criado com sucesso!');
    } catch (error: any) {
      toast.error(
        error?.response?.data?.message ||
          'Erro ao registrar retirada.',
      );
    } finally {
      setConverting(false);
    }
  }

  useEffect(() => {
    loadRequests();

    function handleRealtimeUpdate() {
      if (realtimeTimerRef.current !== null) {
        window.clearTimeout(realtimeTimerRef.current);
      }
      realtimeTimerRef.current = window.setTimeout(() => {
        realtimeTimerRef.current = null;
        loadRequests();
      }, 200);
    }

    socket.on('loan-requests.updated', handleRealtimeUpdate);
    socket.on('dashboard.updated', handleRealtimeUpdate);

    return () => {
      if (realtimeTimerRef.current !== null) {
        window.clearTimeout(realtimeTimerRef.current);
      }
      socket.off('loan-requests.updated', handleRealtimeUpdate);
      socket.off('dashboard.updated', handleRealtimeUpdate);
    };
  }, []);

  return (
    <DashboardLayout>
      <div>
        <div className="mb-8 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-cyan-600 text-white shadow-lg shadow-cyan-950/20">
              <Clock3 size={24} />
            </div>

            <div>
              <h1 className="text-3xl font-black text-slate-900">
                Solicitações
              </h1>

              <p className="mt-1 text-slate-500">
                Analise pedidos, aprove solicitações e registre a retirada somente após assinatura do termo.
              </p>
            </div>
          </div>

          <button
            onClick={loadRequests}
            className="flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-3 font-bold text-white shadow-lg shadow-blue-950/20 transition hover:bg-blue-700"
          >
            <RefreshCw size={18} />
            Atualizar
          </button>
        </div>

        <div className="mb-6 grid gap-4 rounded-3xl bg-white p-5 shadow-lg shadow-slate-200/60 lg:grid-cols-3">
          <div className="relative lg:col-span-2">
            <Search
              size={18}
              className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
            />

            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por usuário, e-mail, bicicleta ou finalidade..."
              className="h-12 w-full rounded-xl border border-slate-200 pl-11 pr-4 text-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-12 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
          >
            <option value="all">Todos os status</option>
            <option value="pending">Pendentes</option>
            <option value="approved">Aprovadas</option>
            <option value="rejected">Rejeitadas</option>
            <option value="cancelled">Canceladas</option>
            <option value="expired">Expiradas</option>
            <option value="converted_to_loan">Convertidas</option>
          </select>
        </div>

        <div className="overflow-hidden rounded-3xl bg-white shadow-lg shadow-slate-200/60">
          {loading ? (
            <div className="p-8 text-center font-semibold text-slate-500">
              Carregando solicitações...
            </div>
          ) : filteredRequests.length === 0 ? (
            <div className="p-8 text-center font-semibold text-slate-500">
              Nenhuma solicitação encontrada.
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
                      Solicitado em
                    </th>
                    <th className="px-6 py-4 text-left text-xs font-black uppercase tracking-wide text-slate-500">
                      Retirada
                    </th>
                    <th className="px-6 py-4 text-left text-xs font-black uppercase tracking-wide text-slate-500">
                      Finalidade
                    </th>
                    <th className="px-6 py-4 text-left text-xs font-black uppercase tracking-wide text-slate-500">
                      Status
                    </th>
                    <th className="px-6 py-4 text-left text-xs font-black uppercase tracking-wide text-slate-500">
                      Ações
                    </th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-100">
                  {filteredRequests.map((request) => (
                    <tr
                      key={request.id}
                      className="transition hover:bg-slate-50"
                    >
                      <td className="px-6 py-5">
                        <div className="flex items-center gap-3">
                          {request.user?.photoUrl ? (
                            <img
                              src={getThumbnailUrl(
                                request.user.photoUrl,
                                96,
                                96,
                              )}
                              alt={request.user.fullName}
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
                              {request.user?.fullName}
                            </p>

                            <p className="text-xs text-slate-400">
                              {request.user?.email}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="px-6 py-5">
                        <div className="flex items-center gap-3">
                          <EquipmentImage
                            photoUrl={request.equipment?.photoUrl}
                            alt={request.equipment?.name || 'Bicicleta'}
                            equipmentType={request.equipment?.type || 'bike'}
                            thumbnailWidth={128}
                            thumbnailHeight={96}
                            compact
                            containerClassName="h-12 w-16 rounded-2xl ring-2 ring-slate-100"
                          />

                          <div>
                            <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-black text-slate-700">
                              {request.equipment?.code}
                            </span>

                            <p className="mt-2 text-sm font-semibold text-slate-700">
                              {request.equipment?.name}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="px-6 py-5 text-sm text-slate-600">
                        {formatDate(request.createdAt)}
                      </td>

                      <td className="px-6 py-5 text-sm text-slate-600">
                        {formatPickupWindow(request)}
                      </td>

                      <td className="px-6 py-5 text-sm text-slate-600">
                        {request.purpose || 'Não informado'}
                      </td>

                      <td className="px-6 py-5">
                        <StatusBadge status={request.status} />
                      </td>

                      <td className="px-6 py-5">
                        <div className="flex flex-col gap-2">
                          {request.status === 'pending' && (
                            <>
                              <button
                                onClick={() =>
                                  reviewRequest(request, 'approved')
                                }
                                className="flex items-center justify-center gap-2 rounded-xl bg-green-600 px-4 py-2 text-sm font-bold text-white transition hover:bg-green-700"
                              >
                                <CheckCircle2 size={16} />
                                Aprovar
                              </button>

                              <button
                                onClick={() =>
                                  reviewRequest(request, 'rejected')
                                }
                                className="flex items-center justify-center gap-2 rounded-xl bg-red-600 px-4 py-2 text-sm font-bold text-white transition hover:bg-red-700"
                              >
                                <XCircle size={16} />
                                Rejeitar
                              </button>
                            </>
                          )}

                          {request.status === 'approved' && (
                            <button
                              onClick={() => openWithdrawModal(request)}
                              className="flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-bold text-white transition hover:bg-indigo-700"
                            >
                              <FileSignature size={16} />
                              Registrar retirada
                            </button>
                          )}

                          {request.status !== 'pending' &&
                            request.status !== 'approved' && (
                              <span className="text-slate-300">—</span>
                            )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {selectedRequest && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
            <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl">
              <div className="mb-5 flex items-start justify-between">
                <div>
                  <h2 className="text-2xl font-black text-slate-900">
                    Registrar retirada
                  </h2>

                  <p className="mt-1 text-sm text-slate-500">
                    Confira os dados de identificação do usuário, selecione o capacete e a trava obrigatórios e colete a assinatura do termo.
                  </p>
                </div>

                <button
                  onClick={closeWithdrawModal}
                  className="rounded-xl p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                >
                  <X size={22} />
                </button>
              </div>

              <div className="mb-5 rounded-2xl border border-slate-200 bg-slate-50 p-5">
                <h3 className="mb-4 text-sm font-black uppercase tracking-wide text-slate-700">
                  Identificação visual do usuário para conferência presencial
                </h3>

                {!selectedRequest.user?.photoUrl && (
                  <div className="mb-4 flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-amber-900">
                    <AlertTriangle size={22} className="mt-0.5 shrink-0 text-amber-700" />
                    <div>
                      <p className="text-sm font-black">
                        Atenção: Usuário sem fotografia de perfil cadastrada
                      </p>
                      <p className="mt-1 text-xs font-semibold leading-relaxed text-amber-800">
                        Solicite e confira obrigatoriamente um documento oficial com foto (RG, CIN, CNH ou CRNM) antes de autorizar a retirada da bicicleta.
                      </p>
                    </div>
                  </div>
                )}

                <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
                  <div className="flex flex-col items-center gap-2 shrink-0">
                    {selectedRequest.user?.photoUrl ? (
                      <div className="relative group">
                        <img
                          src={selectedRequest.user.photoUrl}
                          alt={selectedRequest.user.fullName}
                          onClick={() =>
                            setZoomPhotoUrl(selectedRequest.user.photoUrl)
                          }
                          className="h-28 w-28 cursor-pointer rounded-2xl object-cover ring-4 ring-white shadow-md transition hover:scale-105"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setZoomPhotoUrl(selectedRequest.user.photoUrl)
                          }
                          className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-slate-800"
                        >
                          <ZoomIn size={14} />
                          Ampliar foto
                        </button>
                      </div>
                    ) : (
                      <div className="flex h-28 w-28 flex-col items-center justify-center rounded-2xl border-2 border-dashed border-amber-300 bg-amber-100/60 text-amber-700">
                        <UserIcon size={36} />
                        <span className="mt-1 text-[11px] font-bold">
                          Sem foto
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="grid flex-1 gap-3 sm:grid-cols-2">
                    <div>
                      <p className="text-xs font-bold uppercase text-slate-400">
                        Nome completo
                      </p>
                      <p className="font-black text-slate-900">
                        {selectedRequest.user?.fullName || 'Não informado'}
                      </p>
                    </div>

                    <div>
                      <p className="text-xs font-bold uppercase text-slate-400">
                        RA / Matrícula
                      </p>
                      <p className="font-bold text-slate-900">
                        {selectedRequest.user?.ufscarNumber || 'Não aplicável / Não informado'}
                      </p>
                    </div>

                    <div>
                      <p className="text-xs font-bold uppercase text-slate-400">
                        Tipo de vínculo com a UFSCar
                      </p>
                      <p className="font-bold text-slate-900">
                        {translateUserType(selectedRequest.user?.userType)}
                      </p>
                    </div>

                    <div>
                      <p className="text-xs font-bold uppercase text-slate-400">
                        Curso ou Departamento
                      </p>
                      <p className="font-bold text-slate-900">
                        {selectedRequest.user?.courseOrDepartment || 'Não informado'}
                      </p>
                    </div>

                    <div>
                      <p className="text-xs font-bold uppercase text-slate-400">
                        CPF / RG
                      </p>
                      <p className="text-sm font-semibold text-slate-700">
                        CPF: {selectedRequest.user?.cpf || '—'} · RG:{' '}
                        {selectedRequest.user?.rg || '—'}
                      </p>
                    </div>

                    <div>
                      <p className="text-xs font-bold uppercase text-slate-400">
                        Contato
                      </p>
                      <p className="text-sm font-semibold text-slate-700">
                        {selectedRequest.user?.phone || selectedRequest.user?.email}
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              <div className="mb-5 grid gap-4 rounded-2xl bg-slate-50 p-4 sm:grid-cols-2">
                <div className="flex items-center gap-3">
                  <div
                    onClick={() =>
                      selectedRequest.equipment?.photoUrl &&
                      setZoomPhotoUrl(selectedRequest.equipment.photoUrl)
                    }
                    className={
                      selectedRequest.equipment?.photoUrl ? 'cursor-pointer' : ''
                    }
                  >
                    <EquipmentImage
                      photoUrl={selectedRequest.equipment?.photoUrl}
                      alt={selectedRequest.equipment?.name || 'Bicicleta'}
                      equipmentType={selectedRequest.equipment?.type || 'bike'}
                      useOriginal
                      compact
                      containerClassName="h-16 w-24 rounded-2xl"
                    />
                  </div>

                  <div>
                    <p className="text-xs font-bold uppercase text-slate-400">
                      Bicicleta solicitada
                    </p>
                    <p className="font-bold text-slate-900">
                      {selectedRequest.equipment?.code} —{' '}
                      {selectedRequest.equipment?.name}
                    </p>
                  </div>
                </div>

                <div>
                  <p className="text-xs font-bold uppercase text-slate-400">
                    Janela de retirada
                  </p>
                  <p className="font-bold text-slate-900">
                    {formatPickupWindow(selectedRequest)}
                  </p>
                </div>

                <div className="sm:col-span-2">
                  <p className="text-xs font-bold uppercase text-slate-400">
                    Finalidade do empréstimo informada pelo solicitante
                  </p>
                  <p className="mt-1 font-semibold text-slate-800">
                    {selectedRequest.purpose || 'Não informada'}
                  </p>
                </div>
              </div>

              <div className="mb-5 grid gap-4 sm:grid-cols-2">
                <label className="flex flex-col gap-2">
                  <span className="text-sm font-bold text-slate-700">
                    Capacete entregue (obrigatório) *
                  </span>

                  <select
                    value={helmetId}
                    onChange={(event) => setHelmetId(event.target.value)}
                    required
                    className="h-12 rounded-xl border border-slate-200 bg-white px-4 text-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                  >
                    <option value="">Selecione um capacete disponível *</option>

                    {availableHelmets.map((helmet) => (
                      <option key={helmet.id} value={helmet.id}>
                        {helmet.code} — {helmet.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-2">
                  <span className="text-sm font-bold text-slate-700">
                    Trava entregue (obrigatória) *
                  </span>

                  <select
                    value={lockId}
                    onChange={(event) => setLockId(event.target.value)}
                    required
                    className="h-12 rounded-xl border border-slate-200 bg-white px-4 text-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                  >
                    <option value="">Selecione uma trava disponível *</option>

                    {availableLocks.map((lock) => (
                      <option key={lock.id} value={lock.id}>
                        {lock.code} — {lock.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5">
                <h3 className="font-black text-amber-900">
                  Termo de responsabilidade
                </h3>

                <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-amber-900">
                  {DEFAULT_TERM}
                </p>

                <label className="mt-4 flex items-start gap-3">
                  <input
                    type="checkbox"
                    checked={acceptedTerm}
                    onChange={(event) =>
                      setAcceptedTerm(event.target.checked)
                    }
                    className="mt-1 h-4 w-4"
                  />

                  <span className="text-sm font-semibold text-amber-900">
                    Confirmo que o usuário leu e aceitou o termo de responsabilidade.
                  </span>
                </label>
              </div>

              <div className="mt-5">
                <div className="mb-2 flex items-center justify-between gap-3">
                  <span className="text-sm font-black text-slate-700">
                    Assinatura digital
                  </span>

                  <button
                    type="button"
                    onClick={clearSignature}
                    className="flex items-center gap-2 rounded-xl bg-slate-100 px-3 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-200"
                  >
                    <Trash2 size={14} />
                    Limpar
                  </button>
                </div>

                <div className="overflow-hidden rounded-xl border-2 border-dashed border-slate-300 bg-white">
                  <SignatureCanvas
                    ref={signatureRef}
                    penColor="black"
                    canvasProps={{
                      width: 900,
                      height: 240,
                      className: 'h-48 w-full bg-white',
                    }}
                  />
                </div>

                <p className="mt-2 text-xs font-semibold text-slate-500">
                  Peça para o usuário assinar acima usando mouse, touchpad ou dedo no celular.
                </p>
              </div>

              <button
                onClick={confirmWithdraw}
                disabled={converting}
                className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 font-black text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <FileSignature size={18} />
                {converting ? 'Registrando...' : 'Confirmar retirada e criar empréstimo'}
              </button>
            </div>
          </div>
        )}

        {rejectingRequest && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
            <div className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl">
              <div className="mb-5 flex items-start justify-between">
                <div>
                  <h2 className="text-2xl font-black text-slate-900">
                    Rejeitar solicitação
                  </h2>

                  <p className="mt-1 text-sm text-slate-500">
                    Informe a justificativa da rejeição. Ela será enviada e exibida ao usuário.
                  </p>
                </div>

                <button
                  onClick={closeRejectModal}
                  disabled={submittingRejection}
                  className="rounded-xl p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                >
                  <X size={22} />
                </button>
              </div>

              <div className="mb-4 rounded-2xl bg-slate-50 p-4">
                <p className="text-xs font-bold uppercase text-slate-400">
                  Solicitante / Bicicleta
                </p>
                <p className="mt-1 font-bold text-slate-900">
                  {rejectingRequest.user?.fullName} —{' '}
                  {rejectingRequest.equipment?.code} (
                  {rejectingRequest.equipment?.name})
                </p>
              </div>

              <label className="flex flex-col gap-2">
                <span className="text-sm font-bold text-slate-700">
                  Justificativa da rejeição *
                </span>

                <textarea
                  value={rejectionReason}
                  onChange={(event) => setRejectionReason(event.target.value)}
                  placeholder="Descreva o motivo pelo qual a solicitação foi rejeitada..."
                  required
                  className="min-h-28 rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none transition focus:border-red-500 focus:ring-4 focus:ring-red-100"
                />
              </label>

              <div className="mt-6 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={closeRejectModal}
                  disabled={submittingRejection}
                  className="rounded-xl bg-slate-100 px-5 py-3 font-bold text-slate-700 transition hover:bg-slate-200"
                >
                  Cancelar
                </button>

                <button
                  type="button"
                  onClick={confirmRejectRequest}
                  disabled={submittingRejection}
                  className="flex items-center gap-2 rounded-xl bg-red-600 px-5 py-3 font-black text-white shadow-lg shadow-red-950/20 transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <XCircle size={18} />
                  {submittingRejection ? 'Rejeitando...' : 'Confirmar rejeição'}
                </button>
              </div>
            </div>
          </div>
        )}

        {zoomPhotoUrl && (
          <div
            className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/85 p-4"
            onClick={() => setZoomPhotoUrl(null)}
          >
            <div
              className="relative max-h-[90vh] max-w-3xl"
              onClick={(event) => event.stopPropagation()}
            >
              <button
                onClick={() => setZoomPhotoUrl(null)}
                className="absolute -right-3 -top-3 rounded-full bg-white p-2 text-slate-800 shadow-lg transition hover:bg-slate-100"
              >
                <X size={22} />
              </button>

              <img
                src={zoomPhotoUrl}
                alt="Fotografia ampliada para conferência"
                className="max-h-[85vh] max-w-full rounded-3xl object-contain shadow-2xl"
              />
            </div>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}

function translateUserType(userType?: string | null) {
  const map: Record<string, string> = {
    student: 'Estudante',
    professor: 'Docente',
    staff: 'Servidor Técnico-Administrativo (TA)',
    external: 'Comunidade Externa / Visitante',
  };

  return (userType && map[userType]) || userType || 'Não informado';
}

function StatusBadge({ status }: { status: string }) {
  const classes: Record<string, string> = {
    pending: 'bg-amber-100 text-amber-700',
    approved: 'bg-green-100 text-green-700',
    rejected: 'bg-red-100 text-red-700',
    cancelled: 'bg-slate-200 text-slate-700',
    expired: 'bg-red-100 text-red-700',
    converted_to_loan: 'bg-blue-100 text-blue-700',
  };

  return (
    <span
      className={`rounded-full px-3 py-1 text-xs font-black ${
        classes[status] || 'bg-slate-100 text-slate-700'
      }`}
    >
      {translateStatus(status)}
    </span>
  );
}

function translateStatus(status: string) {
  const map: Record<string, string> = {
    pending: 'Pendente',
    approved: 'Aprovada',
    rejected: 'Rejeitada',
    cancelled: 'Cancelada',
    expired: 'Expirada',
    converted_to_loan: 'Convertida',
  };

  return map[status] || status;
}

function formatDate(value: string) {
  return new Date(value).toLocaleString('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    dateStyle: 'short',
    timeStyle: 'short',
  });
}

function formatDateOnly(value: string) {
  const [year, month, day] = value
    .split('T')[0]
    .split('-')
    .map(Number);

  const date = new Date(year, month - 1, day, 12, 0, 0);

  return date.toLocaleDateString('pt-BR', {
    weekday: 'long',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

function formatPickupWindow(request: LoanRequest) {
  if (
    !request.pickupDate ||
    !request.pickupStartTime ||
    !request.pickupEndTime
  ) {
    return 'Ainda não definido';
  }

  return `${formatDateOnly(request.pickupDate)} · ${request.pickupStartTime} às ${request.pickupEndTime}`;
}