import { useEffect, useMemo, useState } from 'react';

import { toast } from 'sonner';

import {
  AlertTriangle,
  Ban,
  Bike,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  Clock,
  Download,
  Eye,
  EyeOff,
  FileCheck2,
  FileSignature,
  History,
  Pencil,
  Printer,
  RefreshCw,
  Search,
  Settings,
  ShieldX,
  Trash2,
  UserPlus,
  Users,
  Wrench,
  XCircle,
} from 'lucide-react';

import { api } from '../api/api';
import { DashboardLayout } from '../layouts/DashboardLayout';
import { exportToCsv } from '../utils/exportCsv';

interface AuditLog {
  id: string;
  userId: string | null;
  userName: string | null;
  action: string;
  entity: string;
  entityId: string | null;
  description: string;
  result?: string | null;
  createdAt: string;
}

const AUTOMATIC_SYSTEM_ACTIONS = new Set([
  'EXPIRE_LOAN_REQUEST',
  'EXPIRE_LOAN',
]);

export function formatResponsibleName(log: Pick<AuditLog, 'userName' | 'userId' | 'action'>): string {
  const trimmedName = log.userName?.trim();

  if (trimmedName) {
    return trimmedName;
  }

  if (AUTOMATIC_SYSTEM_ACTIONS.has(log.action)) {
    return 'Sistema';
  }

  return 'Não identificado (registro anterior)';
}

export function isAutomaticSystemLog(log: Pick<AuditLog, 'userName' | 'userId' | 'action'>): boolean {
  return (
    log.userName?.trim() === 'Sistema' ||
    (!log.userName && AUTOMATIC_SYSTEM_ACTIONS.has(log.action))
  );
}

export default function AuditLogsPage() {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState('all');
  const [entityFilter, setEntityFilter] = useState('all');

  async function loadLogs() {
    try {
      setLoading(true);

      const response = await api.get('/audit-logs');

      setLogs(response.data);
    } catch (error: any) {
      toast.error(
        error?.response?.data?.message ||
          'Erro ao carregar histórico.',
      );
    } finally {
      setLoading(false);
    }
  }

  const actionOptions = useMemo(() => {
    const uniqueActions = Array.from(
      new Set(logs.map((log) => log.action)),
    );

    return uniqueActions.sort();
  }, [logs]);

  const entityOptions = useMemo(() => {
    const uniqueEntities = Array.from(
      new Set(logs.map((log) => log.entity)),
    );

    return uniqueEntities.sort();
  }, [logs]);

  const filteredLogs = useMemo(() => {
    return logs.filter((log) => {
      const responsibleLabel = formatResponsibleName(log);

      const text = `
        ${responsibleLabel}
        ${log.userId || ''}
        ${log.action || ''}
        ${translateAction(log.action)}
        ${log.entity || ''}
        ${translateEntity(log.entity)}
        ${log.entityId || ''}
        ${log.description || ''}
        ${log.result || 'SUCCESS'}
      `.toLowerCase();

      const matchesSearch = text.includes(search.toLowerCase());

      const matchesAction =
        actionFilter === 'all' || log.action === actionFilter;

      const matchesEntity =
        entityFilter === 'all' || log.entity === entityFilter;

      return matchesSearch && matchesAction && matchesEntity;
    });
  }, [logs, search, actionFilter, entityFilter]);

  const stats = useMemo(() => {
    return {
      total: logs.length,
      users: logs.filter(
        (log) =>
          log.entity === 'users' || log.entity === 'user_documents',
      ).length,
      loans: logs.filter((log) =>
        ['loans', 'loan_requests', 'loan_renewals'].includes(
          log.entity,
        ),
      ).length,
      maintenance: logs.filter(
        (log) =>
          log.entity === 'maintenance' ||
          log.entity === 'equipments' ||
          log.entity === 'lost_reports',
      ).length,
    };
  }, [logs]);

  function handleExportCsv() {
    exportToCsv(
      'historico-auditoria-pedal-ufscar.csv',
      filteredLogs.map((log) => ({
        Data: formatDate(log.createdAt),
        Responsavel: formatResponsibleName(log),
        Identificador_Usuario: log.userId || (isAutomaticSystemLog(log) ? 'AUTOMATICO' : 'N/A'),
        Acao: translateAction(log.action),
        Codigo_Acao: log.action,
        Modulo: translateEntity(log.entity),
        Identificador_Registro: log.entityId || 'N/A',
        Descricao: log.description,
        Resultado: translateResult(log.result),
      })),
    );
  }

  function handlePrint() {
    window.print();
  }

  useEffect(() => {
    loadLogs();
  }, []);

  return (
    <DashboardLayout>
      <div className="print-area">
        <div className="print-only hidden">
          <h1>Histórico de Auditoria - PEDAL UFSCar</h1>
          <p>Emitido em: {new Date().toLocaleString('pt-BR')}</p>
          <hr />
        </div>

        <div className="no-print mb-8 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-900 text-white shadow-lg shadow-slate-950/20">
              <History size={24} />
            </div>

            <div>
              <h1 className="text-3xl font-black text-slate-900">
                Histórico de Auditoria
              </h1>

              <p className="mt-1 text-slate-500">
                Rastreabilidade completa de ações humanas e operações automáticas do sistema.
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row">
            <button
              onClick={handleExportCsv}
              className="flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 py-3 font-bold text-white shadow-lg shadow-slate-950/20 transition hover:bg-slate-800"
            >
              <Download size={18} />
              Exportar CSV
            </button>

            <button
              onClick={handlePrint}
              className="flex items-center justify-center gap-2 rounded-xl bg-green-600 px-5 py-3 font-bold text-white shadow-lg shadow-green-950/20 transition hover:bg-green-700"
            >
              <Printer size={18} />
              Imprimir / PDF
            </button>

            <button
              onClick={loadLogs}
              className="flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-3 font-bold text-white shadow-lg shadow-blue-950/20 transition hover:bg-blue-700"
            >
              <RefreshCw size={18} />
              Atualizar
            </button>
          </div>
        </div>

        <div className="mb-8 grid gap-5 md:grid-cols-2 xl:grid-cols-4">
          <StatsCard
            title="Total de registros"
            value={stats.total}
            icon={<History size={24} />}
            color="bg-slate-900"
          />

          <StatsCard
            title="Usuários e documentos"
            value={stats.users}
            icon={<Users size={24} />}
            color="bg-blue-600"
          />

          <StatsCard
            title="Empréstimos e solicitações"
            value={stats.loans}
            icon={<ClipboardList size={24} />}
            color="bg-indigo-600"
          />

          <StatsCard
            title="Equipamentos e manutenção"
            value={stats.maintenance}
            icon={<Wrench size={24} />}
            color="bg-orange-500"
          />
        </div>

        <div className="no-print mb-6 grid gap-4 rounded-3xl bg-white p-5 shadow-lg shadow-slate-200/60 lg:grid-cols-4">
          <div className="relative lg:col-span-2">
            <Search
              size={18}
              className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
            />

            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por responsável, ID, ação, módulo ou descrição..."
              className="h-12 w-full rounded-xl border border-slate-200 pl-11 pr-4 text-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
            />
          </div>

          <select
            value={entityFilter}
            onChange={(e) => setEntityFilter(e.target.value)}
            className="h-12 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
          >
            <option value="all">Todos os módulos</option>

            {entityOptions.map((entity) => (
              <option key={entity} value={entity}>
                {translateEntity(entity)}
              </option>
            ))}
          </select>

          <select
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            className="h-12 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
          >
            <option value="all">Todas as ações</option>

            {actionOptions.map((action) => (
              <option key={action} value={action}>
                {translateAction(action)}
              </option>
            ))}
          </select>
        </div>

        <div className="overflow-hidden rounded-3xl bg-white shadow-lg shadow-slate-200/60 print-card">
          {loading ? (
            <div className="p-8 text-center font-semibold text-slate-500">
              Carregando histórico...
            </div>
          ) : filteredLogs.length === 0 ? (
            <div className="p-8 text-center font-semibold text-slate-500">
              Nenhum registro encontrado.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse">
                <thead className="bg-slate-50">
                  <tr>
                    <th className="px-6 py-4 text-left text-xs font-black uppercase tracking-wide text-slate-500">
                      Data e horário
                    </th>

                    <th className="px-6 py-4 text-left text-xs font-black uppercase tracking-wide text-slate-500">
                      Responsável
                    </th>

                    <th className="px-6 py-4 text-left text-xs font-black uppercase tracking-wide text-slate-500">
                      Tipo de ação
                    </th>

                    <th className="px-6 py-4 text-left text-xs font-black uppercase tracking-wide text-slate-500">
                      Módulo
                    </th>

                    <th className="px-6 py-4 text-left text-xs font-black uppercase tracking-wide text-slate-500">
                      Descrição detalhada
                    </th>

                    <th className="px-6 py-4 text-left text-xs font-black uppercase tracking-wide text-slate-500">
                      Resultado
                    </th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-100">
                  {filteredLogs.map((log) => {
                    const responsibleName = formatResponsibleName(log);
                    const isSystem = isAutomaticSystemLog(log);

                    return (
                      <tr
                        key={log.id}
                        className="transition hover:bg-slate-50"
                      >
                        <td className="whitespace-nowrap px-6 py-5 text-sm text-slate-600">
                          {formatDate(log.createdAt)}
                        </td>

                        <td className="px-6 py-5 text-sm">
                          <div className="font-bold text-slate-800">
                            {responsibleName}
                          </div>
                          {log.userId ? (
                            <div
                              className="mt-0.5 font-mono text-[11px] text-slate-400"
                              title={`Identificador do usuário: ${log.userId}`}
                            >
                              ID: {log.userId}
                            </div>
                          ) : isSystem ? (
                            <div className="mt-0.5 text-[11px] font-semibold text-amber-600">
                              Rotina automática
                            </div>
                          ) : null}
                        </td>

                        <td className="px-6 py-5">
                          <ActionBadge action={log.action} />
                        </td>

                        <td className="whitespace-nowrap px-6 py-5 text-sm font-medium text-slate-700">
                          <div>{translateEntity(log.entity)}</div>
                          {log.entityId && (
                            <div
                              className="mt-0.5 font-mono text-[11px] text-slate-400"
                              title={`Identificador do registro afetado: ${log.entityId}`}
                            >
                              Reg: {log.entityId.slice(0, 8)}…
                            </div>
                          )}
                        </td>

                        <td className="px-6 py-5 text-sm text-slate-600">
                          <div>{log.description}</div>
                          {log.entityId && (
                            <div className="mt-1 font-mono text-[11px] text-slate-400">
                              ID do registro: {log.entityId}
                            </div>
                          )}
                        </td>

                        <td className="whitespace-nowrap px-6 py-5">
                          <ResultBadge result={log.result} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </DashboardLayout>
  );
}

function StatsCard({
  title,
  value,
  icon,
  color,
}: {
  title: string;
  value: number;
  icon: React.ReactNode;
  color: string;
}) {
  return (
    <div className="rounded-3xl bg-white p-6 shadow-lg shadow-slate-200/60 print-card">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-sm font-semibold text-slate-500">
            {title}
          </p>

          <h2 className="mt-3 text-5xl font-black text-slate-900">
            {value}
          </h2>
        </div>

        <div
          className={`flex h-14 w-14 items-center justify-center rounded-2xl text-white ${color}`}
        >
          {icon}
        </div>
      </div>
    </div>
  );
}

export function translateAction(action: string) {
  const map: Record<string, string> = {
    CREATE_USER: 'Usuário criado',
    UPDATE_USER: 'Usuário atualizado',
    APPROVE_USER: 'Usuário aprovado',
    SUSPEND_USER: 'Usuário suspenso',
    BLOCK_USER: 'Usuário bloqueado',
    CANCEL_USER: 'Usuário cancelado',
    DELETE_USER: 'Usuário excluído',

    ACCEPT_TERMS: 'Termos gerais aceitos',

    CREATE_EQUIPMENT: 'Equipamento cadastrado',
    UPDATE_EQUIPMENT: 'Equipamento atualizado',
    CHANGE_EQUIPMENT_STATUS: 'Status de equipamento alterado',
    PUBLISH_EQUIPMENT: 'Bicicleta publicada',
    UNPUBLISH_EQUIPMENT: 'Publicação cancelada',

    CREATE_LOAN_REQUEST: 'Solicitação de empréstimo criada',
    APPROVE_LOAN_REQUEST: 'Solicitação de empréstimo aprovada',
    REJECT_LOAN_REQUEST: 'Solicitação de empréstimo rejeitada',
    CANCEL_LOAN_REQUEST: 'Solicitação de empréstimo cancelada',
    EXPIRE_LOAN_REQUEST: 'Solicitação expirada automaticamente',
    CONVERT_LOAN_REQUEST: 'Retirada de bicicleta (empréstimo iniciado)',

    CREATE_LOAN: 'Empréstimo criado',
    RETURN_LOAN: 'Devolução registrada',
    SIGN_LOAN_TERM: 'Termo de responsabilidade assinado',
    MARK_LOAN_LOST: 'Empréstimo marcado como perdido',
    MARK_LOAN_DAMAGED: 'Devolução com dano registrada',
    EXPIRE_LOAN: 'Empréstimo em atraso (automático)',

    REQUEST_LOAN_RENEWAL: 'Renovação solicitada',
    APPROVE_LOAN_RENEWAL: 'Renovação aprovada',
    REJECT_LOAN_RENEWAL: 'Renovação rejeitada',

    CREATE_MAINTENANCE: 'Manutenção iniciada',
    UPDATE_MAINTENANCE: 'Manutenção atualizada',
    FINISH_MAINTENANCE: 'Manutenção finalizada',

    CREATE_LOST_REPORT: 'Ocorrência de perda/furto registrada',
    REVIEW_LOST_REPORT: 'Ocorrência analisada',
    REJECT_LOST_REPORT: 'Ocorrência rejeitada',

    UPDATE_SETTING: 'Configuração atualizada',
    UPDATE_OPERATING_HOURS: 'Horários de funcionamento atualizados',
  };

  return map[action] || formatUnknownAction(action);
}

function formatUnknownAction(action: string) {
  return action
    .toLowerCase()
    .split('_')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

function getActionPresentation(action: string) {
  const map: Record<
    string,
    {
      className: string;
      icon: React.ReactNode;
    }
  > = {
    CREATE_USER: {
      className: 'bg-emerald-100 text-emerald-700',
      icon: <UserPlus size={14} />,
    },
    UPDATE_USER: {
      className: 'bg-blue-100 text-blue-700',
      icon: <Pencil size={14} />,
    },
    APPROVE_USER: {
      className: 'bg-green-100 text-green-700',
      icon: <CheckCircle2 size={14} />,
    },
    SUSPEND_USER: {
      className: 'bg-amber-100 text-amber-700',
      icon: <ShieldX size={14} />,
    },
    BLOCK_USER: {
      className: 'bg-red-100 text-red-700',
      icon: <Ban size={14} />,
    },
    CANCEL_USER: {
      className: 'bg-slate-200 text-slate-700',
      icon: <ShieldX size={14} />,
    },
    DELETE_USER: {
      className: 'bg-rose-100 text-rose-700',
      icon: <Trash2 size={14} />,
    },
    ACCEPT_TERMS: {
      className: 'bg-cyan-100 text-cyan-700',
      icon: <FileCheck2 size={14} />,
    },
    CREATE_EQUIPMENT: {
      className: 'bg-indigo-100 text-indigo-700',
      icon: <Bike size={14} />,
    },
    UPDATE_EQUIPMENT: {
      className: 'bg-violet-100 text-violet-700',
      icon: <Pencil size={14} />,
    },
    CHANGE_EQUIPMENT_STATUS: {
      className: 'bg-purple-100 text-purple-700',
      icon: <RefreshCw size={14} />,
    },
    PUBLISH_EQUIPMENT: {
      className: 'bg-emerald-100 text-emerald-700',
      icon: <Eye size={14} />,
    },
    UNPUBLISH_EQUIPMENT: {
      className: 'bg-slate-200 text-slate-700',
      icon: <EyeOff size={14} />,
    },
    CREATE_LOAN_REQUEST: {
      className: 'bg-blue-100 text-blue-700',
      icon: <ClipboardList size={14} />,
    },
    APPROVE_LOAN_REQUEST: {
      className: 'bg-green-100 text-green-700',
      icon: <CheckCircle2 size={14} />,
    },
    REJECT_LOAN_REQUEST: {
      className: 'bg-red-100 text-red-700',
      icon: <XCircle size={14} />,
    },
    CANCEL_LOAN_REQUEST: {
      className: 'bg-slate-200 text-slate-700',
      icon: <Ban size={14} />,
    },
    EXPIRE_LOAN_REQUEST: {
      className: 'bg-amber-100 text-amber-700',
      icon: <Clock size={14} />,
    },
    CONVERT_LOAN_REQUEST: {
      className: 'bg-sky-100 text-sky-700',
      icon: <Bike size={14} />,
    },
    CREATE_LOAN: {
      className: 'bg-sky-100 text-sky-700',
      icon: <ClipboardList size={14} />,
    },
    RETURN_LOAN: {
      className: 'bg-teal-100 text-teal-700',
      icon: <ClipboardCheck size={14} />,
    },
    SIGN_LOAN_TERM: {
      className: 'bg-cyan-100 text-cyan-700',
      icon: <FileSignature size={14} />,
    },
    MARK_LOAN_LOST: {
      className: 'bg-rose-100 text-rose-700',
      icon: <AlertTriangle size={14} />,
    },
    MARK_LOAN_DAMAGED: {
      className: 'bg-orange-100 text-orange-700',
      icon: <AlertTriangle size={14} />,
    },
    EXPIRE_LOAN: {
      className: 'bg-amber-100 text-amber-700',
      icon: <Clock size={14} />,
    },
    REQUEST_LOAN_RENEWAL: {
      className: 'bg-indigo-100 text-indigo-700',
      icon: <RefreshCw size={14} />,
    },
    APPROVE_LOAN_RENEWAL: {
      className: 'bg-green-100 text-green-700',
      icon: <CheckCircle2 size={14} />,
    },
    REJECT_LOAN_RENEWAL: {
      className: 'bg-red-100 text-red-700',
      icon: <XCircle size={14} />,
    },
    CREATE_MAINTENANCE: {
      className: 'bg-orange-100 text-orange-700',
      icon: <Wrench size={14} />,
    },
    UPDATE_MAINTENANCE: {
      className: 'bg-amber-100 text-amber-700',
      icon: <Wrench size={14} />,
    },
    FINISH_MAINTENANCE: {
      className: 'bg-lime-100 text-lime-700',
      icon: <CheckCircle2 size={14} />,
    },
    CREATE_LOST_REPORT: {
      className: 'bg-rose-100 text-rose-700',
      icon: <AlertTriangle size={14} />,
    },
    REVIEW_LOST_REPORT: {
      className: 'bg-teal-100 text-teal-700',
      icon: <ClipboardCheck size={14} />,
    },
    REJECT_LOST_REPORT: {
      className: 'bg-red-100 text-red-700',
      icon: <XCircle size={14} />,
    },
    UPDATE_SETTING: {
      className: 'bg-slate-200 text-slate-800',
      icon: <Settings size={14} />,
    },
    UPDATE_OPERATING_HOURS: {
      className: 'bg-slate-200 text-slate-800',
      icon: <Clock size={14} />,
    },
  };

  return (
    map[action] || {
      className: 'bg-slate-100 text-slate-700',
      icon: <History size={14} />,
    }
  );
}

function ActionBadge({ action }: { action: string }) {
  const presentation = getActionPresentation(action);

  return (
    <span
      className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-black ${presentation.className}`}
    >
      {presentation.icon}
      {translateAction(action)}
    </span>
  );
}

function translateResult(result?: string | null) {
  const normalized = (result || 'SUCCESS').toUpperCase();
  if (normalized === 'SUCCESS') return 'Sucesso';
  if (normalized === 'FAILURE' || normalized === 'ERROR') return 'Falha';
  return normalized;
}

function ResultBadge({ result }: { result?: string | null }) {
  const normalized = (result || 'SUCCESS').toUpperCase();
  const isSuccess = normalized === 'SUCCESS';

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold ${
        isSuccess
          ? 'bg-emerald-50 text-emerald-700'
          : 'bg-rose-50 text-rose-700'
      }`}
    >
      {isSuccess ? <CheckCircle2 size={12} /> : <XCircle size={12} />}
      {translateResult(result)}
    </span>
  );
}

export function translateEntity(entity: string) {
  const map: Record<string, string> = {
    users: 'Usuários',
    user_documents: 'Documentos de Usuários',
    equipments: 'Equipamentos',
    loan_requests: 'Solicitações de Empréstimo',
    loans: 'Empréstimos',
    loan_renewals: 'Renovações de Empréstimo',
    maintenance: 'Manutenção',
    lost_reports: 'Ocorrências e Perdas',
    settings: 'Configurações',
    operating_hours: 'Horários de Funcionamento',
  };

  return map[entity] || entity;
}

function formatDate(value: string) {
  return new Date(value).toLocaleString('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    dateStyle: 'short',
    timeStyle: 'short',
  });
}
