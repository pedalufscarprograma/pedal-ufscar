import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';

import { QRCodeCanvas } from 'qrcode.react';
import { toast } from 'sonner';

import {
  AlertTriangle,
  Bike,
  Download,
  Edit,
  PlusCircle,
  QrCode,
  RefreshCw,
  Save,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';

import { api } from '../api/api';
import { EquipmentImage } from '../components/EquipmentImage';
import { DashboardLayout } from '../layouts/DashboardLayout';
import { socket } from '../realtime/socket';
import { exportToCsv } from '../utils/exportCsv';

type AdministrativeStatus = 'active' | 'in_storage' | 'internal_use' | 'inactive';

interface Equipment {
  id: string;
  type: string;
  code: string;
  name: string;
  description: string | null;
  photoUrl: string | null;
  administrativeStatus?: AdministrativeStatus;
  status: string;
  notes: string | null;
  isPublished: boolean;
}

const BIKE_IDENTIFIER_REGEX = /^B-\d+$/;

function isValidBikeCode(code: string): boolean {
  return BIKE_IDENTIFIER_REGEX.test((code || '').trim());
}

function getEffectiveAdminStatus(equipment: Equipment): AdministrativeStatus {
  if (equipment.administrativeStatus) {
    return equipment.administrativeStatus;
  }
  if (equipment.status === 'inactive') {
    return 'inactive';
  }
  return 'active';
}

export default function EquipmentsPage() {
  const [equipments, setEquipments] = useState<Equipment[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);

  const [selectedEquipment, setSelectedEquipment] =
    useState<Equipment | null>(null);

  const [selectedPhotoUrl, setSelectedPhotoUrl] =
    useState<string | null>(null);

  const [editingEquipment, setEditingEquipment] =
    useState<Equipment | null>(null);

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [adminStatusFilter, setAdminStatusFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');

  const [type, setType] = useState('bike');
  const [administrativeStatus, setAdministrativeStatus] =
    useState<AdministrativeStatus>('active');
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');
  const [photoPublicId, setPhotoPublicId] = useState('');
  const [description, setDescription] = useState('');
  const [notes, setNotes] = useState('');

  const [editType, setEditType] = useState('bike');
  const [editCode, setEditCode] = useState('');
  const [editName, setEditName] = useState('');
  const [editPhotoUrl, setEditPhotoUrl] = useState('');
  const [editPhotoPublicId, setEditPhotoPublicId] = useState('');
  const [editPhotoReplaced, setEditPhotoReplaced] = useState(false);
  const [editPhotoRemoved, setEditPhotoRemoved] = useState(false);
  const [editDescription, setEditDescription] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editAdminStatus, setEditAdminStatus] =
    useState<AdministrativeStatus>('active');
  const [editStatus, setEditStatus] = useState('available');
  const realtimeTimerRef = useRef<number | null>(null);

  async function loadEquipments() {
    try {
      setLoading(true);

      const response = await api.get('/equipments');

      setEquipments(response.data);
    } catch (error: any) {
      toast.error(
        error?.response?.data?.message ||
          'Erro ao carregar equipamentos.',
      );
    } finally {
      setLoading(false);
    }
  }

  interface EquipmentUploadResult {
    photoUrl: string;
    photoPublicId: string;
  }

  async function uploadEquipmentImage(
    file: File,
  ): Promise<EquipmentUploadResult | null> {
    if (!file.type.startsWith('image/')) {
      toast.warning('Selecione apenas arquivos de imagem.');
      return null;
    }

    const formData = new FormData();
    formData.append('file', file);

    const response = await api.post(
      '/equipments/upload',
      formData,
      {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
      },
    );

    return {
      photoUrl: response.data.photoUrl,
      photoPublicId: response.data.photoPublicId,
    };
  }

  async function handleUploadImage(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];

    if (!file) return;

    try {
      setUploadingImage(true);

      const uploadedImage = await uploadEquipmentImage(file);

      if (uploadedImage) {
        setPhotoUrl(uploadedImage.photoUrl);
        setPhotoPublicId(uploadedImage.photoPublicId);

        toast.success('Imagem carregada com sucesso!');
      }
    } catch (error: any) {
      toast.error(
        error?.response?.data?.message ||
          'Erro ao carregar imagem.',
      );
    } finally {
      setUploadingImage(false);
      event.target.value = '';
    }
  }

  async function handleUploadEditImage(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];

    if (!file) return;

    try {
      setUploadingImage(true);

      const uploadedImage = await uploadEquipmentImage(file);

      if (uploadedImage) {
        setEditPhotoUrl(uploadedImage.photoUrl);
        setEditPhotoPublicId(uploadedImage.photoPublicId);
        setEditPhotoReplaced(true);
        setEditPhotoRemoved(false);

        toast.success('Nova imagem carregada! Clique em "Salvar alterações" para aplicar.');
      }
    } catch (error: any) {
      toast.error(
        error?.response?.data?.message ||
          'Erro ao carregar imagem.',
      );
    } finally {
      setUploadingImage(false);
      event.target.value = '';
    }
  }

  function handleRemoveEditImage() {
    setEditPhotoUrl('');
    setEditPhotoPublicId('');
    setEditPhotoReplaced(false);
    setEditPhotoRemoved(true);
  }

  async function handleCreateEquipment(event: FormEvent) {
    event.preventDefault();

    const trimmedCode = code.trim();

    if (type === 'bike' && !isValidBikeCode(trimmedCode)) {
      toast.warning(
        'Identificador inválido para bicicleta. Use o formato iniciado por "B-" seguido apenas por números (ex: B-01, B-13, B-125).',
      );
      return;
    }

    try {
      await api.post('/equipments', {
        type,
        code: trimmedCode,
        name,
        administrativeStatus,
        ...(photoUrl ? { photoUrl, photoPublicId } : {}),
        description,
        notes,
      });

      setCode('');
      setName('');
      setPhotoUrl('');
      setPhotoPublicId('');
      setDescription('');
      setNotes('');
      setType('bike');
      setAdministrativeStatus('active');

      await loadEquipments();

      toast.success('Equipamento cadastrado com sucesso!');
    } catch (error: any) {
      toast.error(
        error?.response?.data?.message ||
          'Erro ao cadastrar equipamento.',
      );
    }
  }

  function openEditModal(equipment: Equipment) {
    const effectiveAdminStatus = getEffectiveAdminStatus(equipment);
    setEditingEquipment(equipment);
    setEditType(equipment.type);
    setEditCode(equipment.code);
    setEditName(equipment.name);
    setEditPhotoUrl(equipment.photoUrl || '');
    setEditPhotoPublicId('');
    setEditPhotoReplaced(false);
    setEditPhotoRemoved(false);
    setEditDescription(equipment.description || '');
    setEditNotes(equipment.notes || '');
    setEditAdminStatus(effectiveAdminStatus);
    setEditStatus(equipment.status);
  }

  function closeEditModal() {
    setEditingEquipment(null);
    setEditType('bike');
    setEditCode('');
    setEditName('');
    setEditPhotoUrl('');
    setEditPhotoPublicId('');
    setEditPhotoReplaced(false);
    setEditPhotoRemoved(false);
    setEditDescription('');
    setEditNotes('');
    setEditAdminStatus('active');
    setEditStatus('available');
  }

  async function handleUpdateEquipment(event: FormEvent) {
    event.preventDefault();

    if (!editingEquipment) return;

    const trimmedEditCode = editCode.trim();

    if (editType === 'bike' && !isValidBikeCode(trimmedEditCode)) {
      toast.warning(
        'Identificador inválido para bicicleta. Use o formato iniciado por "B-" seguido apenas por números (ex: B-01, B-13, B-125).',
      );
      return;
    }

    try {
      setSavingEdit(true);

      const updatePayload: Record<string, any> = {
        type: editType,
        code: trimmedEditCode,
        name: editName,
        description: editDescription,
        notes: editNotes,
      };

      // Só envia campos de imagem quando houve substituição real ou remoção explícita
      if (editPhotoRemoved) {
        updatePayload.removePhoto = true;
      } else if (editPhotoReplaced && editPhotoUrl && editPhotoPublicId) {
        updatePayload.photoUrl = editPhotoUrl;
        updatePayload.photoPublicId = editPhotoPublicId;
      }

      await api.patch(`/equipments/${editingEquipment.id}`, updatePayload);

      const prevAdminStatus = getEffectiveAdminStatus(editingEquipment);
      const adminChanged = editAdminStatus !== prevAdminStatus;
      const opChanged = editStatus !== editingEquipment.status;

      if (adminChanged || opChanged) {
        const statusPayload: Record<string, string> = {};
        if (adminChanged) {
          statusPayload.administrativeStatus = editAdminStatus;
        }
        if (opChanged) {
          statusPayload.status = editStatus;
        }
        await api.patch(
          `/equipments/${editingEquipment.id}/status`,
          statusPayload,
        );
      }

      await loadEquipments();

      closeEditModal();

      toast.success('Equipamento atualizado com sucesso!');
    } catch (error: any) {
      toast.error(
        error?.response?.data?.message ||
          'Erro ao atualizar equipamento.',
      );
    } finally {
      setSavingEdit(false);
    }
  }

  async function publishEquipment(id: string) {
    try {
      await api.patch(`/equipments/${id}/publish`);

      toast.success('Bicicleta publicada com sucesso!');

      await loadEquipments();
    } catch (error: any) {
      toast.error(
        error?.response?.data?.message ||
          'Erro ao publicar bicicleta.',
      );
    }
  }

  async function unpublishEquipment(id: string) {
    try {
      await api.patch(`/equipments/${id}/unpublish`);

      toast.success('Publicação cancelada com sucesso!');

      await loadEquipments();
    } catch (error: any) {
      toast.error(
        error?.response?.data?.message ||
          'Erro ao cancelar publicação.',
      );
    }
  }

  const incompatibleBikes = useMemo(() => {
    return equipments.filter(
      (equipment) =>
        equipment.type === 'bike' && !isValidBikeCode(equipment.code),
    );
  }, [equipments]);

  const inventorySummary = useMemo(() => {
    const active = equipments.filter(
      (e) => getEffectiveAdminStatus(e) === 'active',
    ).length;
    const inStorage = equipments.filter(
      (e) => getEffectiveAdminStatus(e) === 'in_storage',
    ).length;
    const internalUse = equipments.filter(
      (e) => getEffectiveAdminStatus(e) === 'internal_use',
    ).length;
    const inactive = equipments.filter(
      (e) => getEffectiveAdminStatus(e) === 'inactive',
    ).length;

    return { active, inStorage, internalUse, inactive };
  }, [equipments]);

  const filteredEquipments = useMemo(() => {
    return equipments.filter((equipment) => {
      const searchText = `${equipment.code} ${equipment.name} ${
        equipment.description || ''
      } ${equipment.notes || ''}`.toLowerCase();

      const matchesSearch = searchText.includes(search.toLowerCase());

      const matchesType =
        typeFilter === 'all' || equipment.type === typeFilter;

      const matchesAdminStatus =
        adminStatusFilter === 'all' ||
        getEffectiveAdminStatus(equipment) === adminStatusFilter;

      const matchesStatus =
        statusFilter === 'all' || equipment.status === statusFilter;

      return (
        matchesSearch &&
        matchesType &&
        matchesAdminStatus &&
        matchesStatus
      );
    });
  }, [equipments, search, typeFilter, adminStatusFilter, statusFilter]);

  function getQrValue(equipment: Equipment) {
    return `${window.location.origin}/public/equipment/${equipment.id}`;
  }

  function openQrModal(equipment: Equipment) {
    setSelectedEquipment(equipment);
  }

  function closeQrModal() {
    setSelectedEquipment(null);
  }

  function handleDownloadQrCode() {
    if (!selectedEquipment) return;

    const canvas = document.getElementById(
      'equipment-qr-code',
    ) as HTMLCanvasElement | null;

    if (!canvas) {
      toast.error('QR Code não encontrado.');
      return;
    }

    const image = canvas.toDataURL('image/png');

    const link = document.createElement('a');
    link.href = image;
    link.download = `qr-${selectedEquipment.code}.png`;
    link.click();
  }

  function handleExportEquipments() {
    exportToCsv(
      'equipamentos-pedal-ufscar.csv',
      filteredEquipments.map((equipment) => ({
        Código: equipment.code,
        Nome: equipment.name,
        Tipo: translateType(equipment.type),
        EstadoAdministrativo: translateAdminStatus(
          getEffectiveAdminStatus(equipment),
        ),
        CondicaoOperacional: translateStatus(equipment.status),
        Publicado: equipment.isPublished ? 'Sim' : 'Não',
        Foto: equipment.photoUrl || '',
        Descrição: equipment.description || '',
        Observações: equipment.notes || '',
        QRCode: getQrValue(equipment),
      })),
    );
  }

  useEffect(() => {
    loadEquipments();

    function handleRealtimeUpdate() {
      if (realtimeTimerRef.current !== null) {
        window.clearTimeout(realtimeTimerRef.current);
      }
      realtimeTimerRef.current = window.setTimeout(() => {
        realtimeTimerRef.current = null;
        loadEquipments();
      }, 200);
    }

    socket.on('dashboard.updated', handleRealtimeUpdate);
    socket.on('loan-requests.updated', handleRealtimeUpdate);

    return () => {
      if (realtimeTimerRef.current !== null) {
        window.clearTimeout(realtimeTimerRef.current);
      }
      socket.off('dashboard.updated', handleRealtimeUpdate);
      socket.off('loan-requests.updated', handleRealtimeUpdate);
    };
  }, []);

  return (
    <DashboardLayout>
      <div>
        <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-green-600 text-white shadow-lg shadow-green-950/20">
              <Bike size={24} />
            </div>

            <div>
              <h1 className="text-3xl font-black text-slate-900">
                Equipamentos
              </h1>

              <p className="mt-1 text-slate-500">
                Cadastre, edite e gerencie estados administrativos, publicação e condição operacional.
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row">
            <button
              onClick={handleExportEquipments}
              className="flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 py-3 font-bold text-white shadow-lg shadow-slate-950/20 transition hover:bg-slate-800"
            >
              <Download size={18} />
              Exportar CSV
            </button>

            <button
              onClick={loadEquipments}
              className="flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-3 font-bold text-white shadow-lg shadow-blue-950/20 transition hover:bg-blue-700"
            >
              <RefreshCw size={18} />
              Atualizar
            </button>
          </div>
        </div>

        {/* Resumo rápido de estados administrativos */}
        <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <button
            type="button"
            onClick={() =>
              setAdminStatusFilter(
                adminStatusFilter === 'active' ? 'all' : 'active',
              )
            }
            className={`rounded-2xl border p-4 text-left transition ${
              adminStatusFilter === 'active'
                ? 'border-emerald-500 bg-emerald-50'
                : 'border-slate-200 bg-white hover:bg-slate-50'
            }`}
          >
            <p className="text-xs font-black uppercase text-emerald-700">
              Ativos
            </p>
            <p className="mt-1 text-2xl font-black text-slate-900">
              {inventorySummary.active}
            </p>
          </button>

          <button
            type="button"
            onClick={() =>
              setAdminStatusFilter(
                adminStatusFilter === 'in_storage' ? 'all' : 'in_storage',
              )
            }
            className={`rounded-2xl border p-4 text-left transition ${
              adminStatusFilter === 'in_storage'
                ? 'border-amber-500 bg-amber-50'
                : 'border-slate-200 bg-white hover:bg-slate-50'
            }`}
          >
            <p className="text-xs font-black uppercase text-amber-700">
              Em depósito
            </p>
            <p className="mt-1 text-2xl font-black text-slate-900">
              {inventorySummary.inStorage}
            </p>
          </button>

          <button
            type="button"
            onClick={() =>
              setAdminStatusFilter(
                adminStatusFilter === 'internal_use' ? 'all' : 'internal_use',
              )
            }
            className={`rounded-2xl border p-4 text-left transition ${
              adminStatusFilter === 'internal_use'
                ? 'border-purple-500 bg-purple-50'
                : 'border-slate-200 bg-white hover:bg-slate-50'
            }`}
          >
            <p className="text-xs font-black uppercase text-purple-700">
              Uso interno
            </p>
            <p className="mt-1 text-2xl font-black text-slate-900">
              {inventorySummary.internalUse}
            </p>
          </button>

          <button
            type="button"
            onClick={() =>
              setAdminStatusFilter(
                adminStatusFilter === 'inactive' ? 'all' : 'inactive',
              )
            }
            className={`rounded-2xl border p-4 text-left transition ${
              adminStatusFilter === 'inactive'
                ? 'border-slate-500 bg-slate-100'
                : 'border-slate-200 bg-white hover:bg-slate-50'
            }`}
          >
            <p className="text-xs font-black uppercase text-slate-600">
              Inativos (legado)
            </p>
            <p className="mt-1 text-2xl font-black text-slate-900">
              {inventorySummary.inactive}
            </p>
          </button>
        </div>

        {incompatibleBikes.length > 0 && (
          <div className="mb-6 flex items-start gap-3 rounded-3xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900 shadow-sm">
            <AlertTriangle
              size={20}
              className="mt-0.5 shrink-0 text-amber-600"
            />
            <div>
              <p className="font-black">
                Bicicletas com identificador fora do padrão &quot;B-&quot; detectadas ({incompatibleBikes.length}):
              </p>
              <p className="mt-1 text-xs leading-relaxed text-amber-800">
                Os seguintes registros antigos foram preservados no banco de dados sem modificação automática:{' '}
                <strong>
                  {incompatibleBikes.map((b) => b.code).join(', ')}
                </strong>
                . Quando desejar padronizá-los, utilize o botão &quot;Editar&quot; informando um código iniciado por <strong>B-</strong> (ex: B-01, B-13).
              </p>
            </div>
          </div>
        )}

        <form
          onSubmit={handleCreateEquipment}
          className="mb-8 rounded-3xl bg-white p-6 shadow-lg shadow-slate-200/60"
        >
          <div className="mb-6 flex items-center gap-3">
            <PlusCircle className="text-green-600" size={24} />

            <h2 className="text-xl font-black text-slate-900">
              Novo equipamento
            </h2>
          </div>

          <div className="grid gap-5 lg:grid-cols-4">
            <label className="flex flex-col gap-2">
              <span className="text-sm font-bold text-slate-700">
                Tipo
              </span>

              <select
                value={type}
                onChange={(e) => setType(e.target.value)}
                className="h-12 rounded-xl border border-slate-200 bg-white px-4 text-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
              >
                <option value="bike">Bicicleta</option>
                <option value="helmet">Capacete</option>
                <option value="lock">Trava</option>
                <option value="key">Chave</option>
              </select>
            </label>

            <label className="flex flex-col gap-2">
              <span className="text-sm font-bold text-slate-700">
                Estado administrativo
              </span>

              <select
                value={administrativeStatus}
                onChange={(e) =>
                  setAdministrativeStatus(e.target.value as AdministrativeStatus)
                }
                className="h-12 rounded-xl border border-slate-200 bg-white px-4 text-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
              >
                <option value="active">Ativo (para empréstimo)</option>
                <option value="in_storage">Em depósito (armazenado)</option>
                <option value="internal_use">Uso interno (equipe PEDAL)</option>
              </select>
            </label>

            <label className="flex flex-col gap-2">
              <span className="text-sm font-bold text-slate-700">
                Código {type === 'bike' ? '(Padrão B-01, B-13...)' : ''}
              </span>

              <input
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder={type === 'bike' ? 'Ex: B-01' : 'Ex: CAP-01'}
                required
                className="h-12 rounded-xl border border-slate-200 px-4 text-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
              />
              {type === 'bike' && (
                <span className="text-xs font-semibold text-slate-500">
                  Obrigatório iniciar por <strong>B-</strong> seguido de números.
                </span>
              )}
            </label>

            <label className="flex flex-col gap-2">
              <span className="text-sm font-bold text-slate-700">
                Nome
              </span>

              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex: Bicicleta 001"
                required
                className="h-12 rounded-xl border border-slate-200 px-4 text-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
              />
            </label>
          </div>

          <div className="mt-5 grid gap-5 lg:grid-cols-2">
            <div className="flex flex-col gap-2">
              <span className="text-sm font-bold text-slate-700">
                Foto do equipamento
              </span>

              <div className="flex gap-2">
                <label className="flex h-12 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-bold text-slate-700 transition hover:bg-slate-50">
                  <Upload size={18} />

                  {uploadingImage ? 'Carregando imagem...' : 'Escolher imagem'}

                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleUploadImage}
                    disabled={uploadingImage}
                    className="hidden"
                  />
                </label>

                {photoUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      setPhotoUrl('');
                      setPhotoPublicId('');
                    }}
                    className="inline-flex h-12 items-center gap-1.5 rounded-xl bg-red-50 px-4 text-sm font-bold text-red-700 transition hover:bg-red-100"
                  >
                    <Trash2 size={16} />
                    Remover
                  </button>
                )}
              </div>

              {photoUrl && (
                <p className="break-all text-xs font-semibold text-green-700">
                  Imagem carregada com sucesso.
                </p>
              )}
            </div>

            <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-4">
              {photoUrl ? (
                <button
                  type="button"
                  onClick={() => setSelectedPhotoUrl(photoUrl)}
                  className="block w-full"
                >
                  <EquipmentImage
                    photoUrl={photoUrl}
                    alt="Pré-visualização"
                    equipmentType={type}
                    useOriginal
                    containerClassName="h-36 w-full rounded-xl"
                    showAdminRetryHint
                  />
                </button>
              ) : (
                <EquipmentImage
                  photoUrl={null}
                  alt="Sem foto"
                  equipmentType={type}
                  containerClassName="h-36 w-full rounded-xl"
                />
              )}
            </div>
          </div>

          <div className="mt-5 grid gap-5 lg:grid-cols-2">
            <label className="flex flex-col gap-2">
              <span className="text-sm font-bold text-slate-700">
                Descrição
              </span>

              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Descrição do equipamento"
                className="min-h-24 rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
              />
            </label>

            <label className="flex flex-col gap-2">
              <span className="text-sm font-bold text-slate-700">
                Observações
              </span>

              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Observações internas"
                className="min-h-24 rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
              />
            </label>
          </div>

          <button
            type="submit"
            disabled={uploadingImage}
            className="mt-6 rounded-xl bg-green-600 px-6 py-3 font-black text-white shadow-lg shadow-green-950/20 transition hover:bg-green-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            Cadastrar equipamento
          </button>
        </form>

        <div className="mb-6 grid gap-4 rounded-3xl bg-white p-5 shadow-lg shadow-slate-200/60 lg:grid-cols-5">
          <div className="relative lg:col-span-2">
            <Search
              size={18}
              className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
            />

            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por código, nome ou descrição..."
              className="h-12 w-full rounded-xl border border-slate-200 pl-11 pr-4 text-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
            />
          </div>

          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="h-12 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
          >
            <option value="all">Todos os tipos</option>
            <option value="bike">Bicicletas</option>
            <option value="helmet">Capacetes</option>
            <option value="lock">Travas</option>
            <option value="key">Chaves</option>
          </select>

          <select
            value={adminStatusFilter}
            onChange={(e) => setAdminStatusFilter(e.target.value)}
            className="h-12 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
          >
            <option value="all">Todos os estados adm.</option>
            <option value="active">Ativo</option>
            <option value="in_storage">Em depósito</option>
            <option value="internal_use">Uso interno</option>
            <option value="inactive">Inativo (legado)</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-12 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
          >
            <option value="all">Todas as condições</option>
            <option value="available">Disponíveis</option>
            <option value="loaned">Emprestados</option>
            <option value="maintenance">Manutenção</option>
            <option value="lost">Perdidos</option>
            <option value="damaged">Danificados</option>
            <option value="inactive">Inativos</option>
          </select>
        </div>

        <div className="overflow-hidden rounded-3xl bg-white shadow-lg shadow-slate-200/60">
          {loading ? (
            <div className="p-8 text-center font-semibold text-slate-500">
              Carregando equipamentos...
            </div>
          ) : filteredEquipments.length === 0 ? (
            <div className="p-8 text-center font-semibold text-slate-500">
              Nenhum equipamento encontrado.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse">
                <thead className="bg-slate-50">
                  <tr>
                    <th className="px-6 py-4 text-left text-xs font-black uppercase tracking-wide text-slate-500">
                      Foto
                    </th>

                    <th className="px-6 py-4 text-left text-xs font-black uppercase tracking-wide text-slate-500">
                      Código
                    </th>

                    <th className="px-6 py-4 text-left text-xs font-black uppercase tracking-wide text-slate-500">
                      Nome
                    </th>

                    <th className="px-6 py-4 text-left text-xs font-black uppercase tracking-wide text-slate-500">
                      Tipo
                    </th>

                    <th className="px-6 py-4 text-left text-xs font-black uppercase tracking-wide text-slate-500">
                      Estado adm.
                    </th>

                    <th className="px-6 py-4 text-left text-xs font-black uppercase tracking-wide text-slate-500">
                      Condição
                    </th>

                    <th className="px-6 py-4 text-left text-xs font-black uppercase tracking-wide text-slate-500">
                      Publicação
                    </th>

                    <th className="px-6 py-4 text-left text-xs font-black uppercase tracking-wide text-slate-500">
                      Ações
                    </th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-100">
                  {filteredEquipments.map((equipment) => {
                    const effAdminStatus = getEffectiveAdminStatus(equipment);
                    const canPublish =
                      equipment.type === 'bike' &&
                      effAdminStatus === 'active' &&
                      equipment.status === 'available';

                    return (
                      <tr
                        key={equipment.id}
                        className="transition hover:bg-slate-50"
                      >
                        <td className="px-6 py-5">
                          {equipment.photoUrl ? (
                            <button
                              type="button"
                              onClick={() =>
                                setSelectedPhotoUrl(equipment.photoUrl)
                              }
                            >
                              <EquipmentImage
                                photoUrl={equipment.photoUrl}
                                alt={equipment.name}
                                equipmentType={equipment.type}
                                thumbnailWidth={160}
                                thumbnailHeight={112}
                                containerClassName="h-14 w-20 rounded-xl transition hover:scale-105"
                                compact
                                showAdminRetryHint
                              />
                            </button>
                          ) : (
                            <EquipmentImage
                              photoUrl={null}
                              alt={equipment.name}
                              equipmentType={equipment.type}
                              containerClassName="h-14 w-20 rounded-xl"
                              compact
                            />
                          )}
                        </td>

                        <td className="px-6 py-5">
                          <div className="flex flex-col items-start gap-1">
                            <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-black text-slate-700">
                              {equipment.code}
                            </span>
                            {equipment.type === 'bike' &&
                              !isValidBikeCode(equipment.code) && (
                                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                                  Fora do padrão B-
                                </span>
                              )}
                          </div>
                        </td>

                        <td className="px-6 py-5">
                          <p className="font-bold text-slate-900">
                            {equipment.name}
                          </p>
                          {equipment.description && (
                            <p className="mt-0.5 line-clamp-1 max-w-xs text-xs text-slate-500">
                              {equipment.description}
                            </p>
                          )}
                        </td>

                        <td className="px-6 py-5 text-sm text-slate-600">
                          {translateType(equipment.type)}
                        </td>

                        <td className="px-6 py-5">
                          <AdminStatusBadge status={effAdminStatus} />
                        </td>

                        <td className="px-6 py-5">
                          <StatusBadge status={equipment.status} />
                        </td>

                        <td className="px-6 py-5">
                          {equipment.type === 'bike' ? (
                            equipment.isPublished ? (
                              <span className="rounded-full bg-green-100 px-3 py-1 text-xs font-black text-green-700">
                                Publicada
                              </span>
                            ) : (
                              <span className="rounded-full bg-slate-200 px-3 py-1 text-xs font-black text-slate-700">
                                Não publicada
                              </span>
                            )
                          ) : (
                            '-'
                          )}
                        </td>

                        <td className="px-6 py-5">
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() => openEditModal(equipment)}
                              className="flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-bold text-white transition hover:bg-blue-700"
                            >
                              <Edit size={16} />
                              Editar
                            </button>

                            {canPublish &&
                              (equipment.isPublished ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    unpublishEquipment(equipment.id)
                                  }
                                  className="flex items-center gap-2 rounded-xl bg-orange-600 px-4 py-2 text-sm font-bold text-white transition hover:bg-orange-700"
                                >
                                  Cancelar publicação
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() =>
                                    publishEquipment(equipment.id)
                                  }
                                  className="flex items-center gap-2 rounded-xl bg-green-600 px-4 py-2 text-sm font-bold text-white transition hover:bg-green-700"
                                >
                                  Publicar
                                </button>
                              ))}

                            <button
                              type="button"
                              onClick={() => openQrModal(equipment)}
                              className="flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-sm font-bold text-white transition hover:bg-slate-800"
                            >
                              <QrCode size={16} />
                              Ver QR
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {editingEquipment && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
            <form
              onSubmit={handleUpdateEquipment}
              className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl"
            >
              <div className="mb-5 flex items-start justify-between">
                <div>
                  <h2 className="text-2xl font-black text-slate-900">
                    Editar equipamento
                  </h2>

                  <p className="mt-1 text-sm text-slate-500">
                    Atualize os dados, foto, estado administrativo e condição operacional.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={closeEditModal}
                  className="rounded-xl p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                >
                  <X size={22} />
                </button>
              </div>

              <div className="grid gap-5 md:grid-cols-2">
                <label className="flex flex-col gap-2">
                  <span className="text-sm font-bold text-slate-700">
                    Tipo
                  </span>

                  <select
                    value={editType}
                    onChange={(e) => setEditType(e.target.value)}
                    className="h-12 rounded-xl border border-slate-200 bg-white px-4 text-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                  >
                    <option value="bike">Bicicleta</option>
                    <option value="helmet">Capacete</option>
                    <option value="lock">Trava</option>
                    <option value="key">Chave</option>
                  </select>
                </label>

                <label className="flex flex-col gap-2">
                  <span className="text-sm font-bold text-slate-700">
                    Estado administrativo
                  </span>

                  <select
                    value={editAdminStatus}
                    onChange={(e) =>
                      setEditAdminStatus(
                        e.target.value as AdministrativeStatus,
                      )
                    }
                    className="h-12 rounded-xl border border-slate-200 bg-white px-4 text-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                  >
                    <option value="active">Ativo (elegível para empréstimo)</option>
                    <option value="in_storage">Em depósito (armazenado)</option>
                    <option value="internal_use">Uso interno (equipe PEDAL)</option>
                    {getEffectiveAdminStatus(editingEquipment) === 'inactive' && (
                      <option value="inactive">Inativo (legado / desativado)</option>
                    )}
                  </select>
                </label>

                <label className="flex flex-col gap-2">
                  <span className="text-sm font-bold text-slate-700">
                    Condição operacional
                  </span>

                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value)}
                    className="h-12 rounded-xl border border-slate-200 bg-white px-4 text-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                  >
                    <option value="available">Disponível</option>
                    <option value="loaned">Emprestado</option>
                    <option value="maintenance">Manutenção</option>
                    <option value="lost">Perdido</option>
                    <option value="damaged">Danificado</option>
                    {editingEquipment.status === 'inactive' && (
                      <option value="inactive">Inativo (legado)</option>
                    )}
                  </select>
                </label>

                <label className="flex flex-col gap-2">
                  <span className="text-sm font-bold text-slate-700">
                    Código {editType === 'bike' ? '(Padrão B-01, B-13...)' : ''}
                  </span>

                  <input
                    value={editCode}
                    onChange={(e) => setEditCode(e.target.value)}
                    placeholder={editType === 'bike' ? 'Ex: B-01' : 'Ex: CAP-01'}
                    required
                    className="h-12 rounded-xl border border-slate-200 px-4 text-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                  />
                </label>

                <label className="flex flex-col gap-2 md:col-span-2">
                  <span className="text-sm font-bold text-slate-700">
                    Nome
                  </span>

                  <input
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    required
                    className="h-12 rounded-xl border border-slate-200 px-4 text-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                  />
                </label>
              </div>

              {(editAdminStatus !== 'active' ||
                ['maintenance', 'lost', 'damaged', 'inactive'].includes(
                  editStatus,
                )) &&
                editingEquipment.isPublished && (
                  <div className="mt-4 flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-xs font-semibold text-amber-900">
                    <AlertTriangle
                      size={16}
                      className="mt-0.5 shrink-0 text-amber-600"
                    />
                    <p>
                      Ao salvar este estado restritivo, a publicação da bicicleta no
                      catálogo dos estudantes será removida automaticamente.
                    </p>
                  </div>
                )}

              <div className="mt-5 grid gap-5 md:grid-cols-2">
                <div className="flex flex-col gap-2">
                  <span className="text-sm font-bold text-slate-700">
                    Foto do equipamento
                  </span>

                  <div className="flex gap-2">
                    <label className="flex h-12 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-bold text-slate-700 transition hover:bg-slate-50">
                      <Upload size={18} />

                      {uploadingImage ? 'Carregando...' : 'Trocar imagem'}

                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleUploadEditImage}
                        disabled={uploadingImage}
                        className="hidden"
                      />
                    </label>

                    {editPhotoUrl && (
                      <button
                        type="button"
                        onClick={handleRemoveEditImage}
                        className="inline-flex h-12 items-center gap-1.5 rounded-xl bg-red-50 px-4 text-sm font-bold text-red-700 transition hover:bg-red-100"
                      >
                        <Trash2 size={16} />
                        Remover
                      </button>
                    )}
                  </div>

                  {editPhotoReplaced ? (
                    <p className="text-xs font-semibold text-green-700">
                      Nova imagem pronta para substituir a anterior ao salvar.
                    </p>
                  ) : editPhotoRemoved ? (
                    <p className="text-xs font-semibold text-amber-700">
                      A imagem atual será removida ao salvar.
                    </p>
                  ) : editPhotoUrl ? (
                    <p className="text-xs font-semibold text-slate-500">
                      A imagem atual será preservada automaticamente ao salvar outros campos.
                    </p>
                  ) : null}
                </div>

                <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-4">
                  {editPhotoUrl ? (
                    <button
                      type="button"
                      onClick={() => setSelectedPhotoUrl(editPhotoUrl)}
                      className="block w-full"
                    >
                      <EquipmentImage
                        photoUrl={editPhotoUrl}
                        alt="Pré-visualização"
                        equipmentType={editType}
                        useOriginal
                        containerClassName="h-40 w-full rounded-xl"
                        showAdminRetryHint
                      />
                    </button>
                  ) : (
                    <EquipmentImage
                      photoUrl={null}
                      alt="Sem foto"
                      equipmentType={editType}
                      containerClassName="h-40 w-full rounded-xl"
                    />
                  )}
                </div>
              </div>

              <div className="mt-5 grid gap-5 md:grid-cols-2">
                <label className="flex flex-col gap-2">
                  <span className="text-sm font-bold text-slate-700">
                    Descrição
                  </span>

                  <textarea
                    value={editDescription}
                    onChange={(e) => setEditDescription(e.target.value)}
                    className="min-h-28 rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                  />
                </label>

                <label className="flex flex-col gap-2">
                  <span className="text-sm font-bold text-slate-700">
                    Observações
                  </span>

                  <textarea
                    value={editNotes}
                    onChange={(e) => setEditNotes(e.target.value)}
                    className="min-h-28 rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                  />
                </label>
              </div>

              <div className="mt-6 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={closeEditModal}
                  className="rounded-xl bg-slate-100 px-5 py-3 font-bold text-slate-700 transition hover:bg-slate-200"
                >
                  Cancelar
                </button>

                <button
                  type="submit"
                  disabled={savingEdit || uploadingImage}
                  className="flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-3 font-black text-white shadow-lg shadow-blue-950/20 transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <Save size={18} />
                  {savingEdit ? 'Salvando...' : 'Salvar alterações'}
                </button>
              </div>
            </form>
          </div>
        )}

        {selectedEquipment && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
            <div className="w-full max-w-md rounded-3xl bg-white p-6 text-center shadow-2xl">
              <div className="mb-5 flex items-start justify-between text-left">
                <div>
                  <h2 className="text-2xl font-black text-slate-900">
                    QR Code
                  </h2>

                  <p className="mt-1 text-sm text-slate-500">
                    Cole este QR Code na bicicleta/equipamento.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={closeQrModal}
                  className="rounded-xl p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                >
                  <X size={22} />
                </button>
              </div>

              <div className="mb-5 rounded-2xl bg-slate-50 p-4">
                <p className="font-black text-slate-900">
                  {selectedEquipment.code}
                </p>

                <p className="text-sm text-slate-500">
                  {selectedEquipment.name}
                </p>
              </div>

              <div className="mx-auto inline-block rounded-2xl border border-slate-200 bg-white p-4">
                <QRCodeCanvas
                  id="equipment-qr-code"
                  value={getQrValue(selectedEquipment)}
                  size={220}
                  level="H"
                  includeMargin
                />
              </div>

              <button
                type="button"
                onClick={handleDownloadQrCode}
                className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-green-600 px-5 py-3 font-black text-white transition hover:bg-green-700"
              >
                <Download size={18} />
                Baixar QR Code
              </button>
            </div>
          </div>
        )}

        {selectedPhotoUrl && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/80 p-4">
            <div className="relative max-h-[90vh] max-w-5xl">
              <button
                type="button"
                onClick={() => setSelectedPhotoUrl(null)}
                className="absolute -right-3 -top-3 z-10 rounded-full bg-white p-2 text-slate-700 shadow-lg transition hover:bg-slate-100"
              >
                <X size={22} />
              </button>

              <EquipmentImage
                photoUrl={selectedPhotoUrl}
                alt="Foto ampliada"
                useOriginal
                containerClassName="min-h-[280px] min-w-[320px] max-h-[90vh] max-w-full rounded-3xl bg-white shadow-2xl"
                className="max-h-[90vh] max-w-full rounded-3xl object-contain"
                showAdminRetryHint
              />
            </div>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}

function AdminStatusBadge({ status }: { status: AdministrativeStatus }) {
  const classes: Record<AdministrativeStatus, string> = {
    active: 'bg-emerald-100 text-emerald-700',
    in_storage: 'bg-amber-100 text-amber-800',
    internal_use: 'bg-purple-100 text-purple-700',
    inactive: 'bg-slate-200 text-slate-700',
  };

  return (
    <span
      className={`rounded-full px-3 py-1 text-xs font-black ${
        classes[status] || 'bg-slate-100 text-slate-700'
      }`}
    >
      {translateAdminStatus(status)}
    </span>
  );
}

function StatusBadge({ status }: { status: string }) {
  const classes: Record<string, string> = {
    available: 'bg-green-100 text-green-700',
    loaned: 'bg-blue-100 text-blue-700',
    maintenance: 'bg-amber-100 text-amber-700',
    lost: 'bg-red-100 text-red-700',
    damaged: 'bg-orange-100 text-orange-700',
    inactive: 'bg-slate-200 text-slate-700',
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

function translateType(type: string) {
  const map: Record<string, string> = {
    bike: 'Bicicleta',
    helmet: 'Capacete',
    lock: 'Trava',
    key: 'Chave',
  };

  return map[type] || type;
}

function translateAdminStatus(status: AdministrativeStatus) {
  const map: Record<AdministrativeStatus, string> = {
    active: 'Ativo',
    in_storage: 'Em depósito',
    internal_use: 'Uso interno',
    inactive: 'Inativo',
  };

  return map[status] || status;
}

function translateStatus(status: string) {
  const map: Record<string, string> = {
    available: 'Disponível',
    loaned: 'Emprestado',
    maintenance: 'Manutenção',
    lost: 'Perdido',
    damaged: 'Danificado',
    inactive: 'Inativo',
  };

  return map[status] || status;
}
