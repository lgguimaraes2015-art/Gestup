'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useApp } from '@/context/AppContext';
import { AutomacaoFilaGuia } from '@/types';
import {
  calcularMesApuracaoDaCompetencia,
  montarLinkWhatsAppGuia
} from '@/lib/automacao/guiasHelpers';
import { EmailTemplatesEditor } from '@/components/automacao/EmailTemplatesEditor';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Code2,
  Copy,
  ExternalLink,
  FileText,
  Filter,
  Link2,
  Mail,
  MessageCircle,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X
} from 'lucide-react';

interface ResumoFila {
  pendentes_aprovacao: number;
  alertas_divergencia: number;
  aprovados_email: number;
  concluidos_mes: number;
}

const STATUS_BADGE: Record<
  AutomacaoFilaGuia['status'],
  { label: string; className: string }
> = {
  pendente_aprovacao: {
    label: 'Pendente Aprovação',
    className: 'bg-amber-50 text-amber-800 border-amber-200'
  },
  aprovado_email: {
    label: 'Na Fila de E-mail',
    className: 'bg-blue-50 text-brand-blue border-blue-200'
  },
  enviado_email: {
    label: 'E-mail Enviado',
    className: 'bg-emerald-50 text-emerald-700 border-emerald-200'
  },
  enviado_whatsapp: {
    label: 'WhatsApp Enviado',
    className: 'bg-teal-50 text-teal-800 border-teal-200'
  },
  concluido: {
    label: 'Concluído',
    className: 'bg-emerald-100 text-emerald-900 border-emerald-300'
  },
  erro: {
    label: 'Erro no Envio',
    className: 'bg-red-50 text-red-700 border-red-200'
  },
  descartado: {
    label: 'Descartado',
    className: 'bg-slate-100 text-slate-500 border-slate-200'
  }
};

export function CentralEnviosView() {
  const { clientes, tarefas, sincronizarDaNuvem } = useApp();

  const [itens, setItens] = useState<AutomacaoFilaGuia[]>([]);
  const [resumo, setResumo] = useState<ResumoFila>({
    pendentes_aprovacao: 0,
    alertas_divergencia: 0,
    aprovados_email: 0,
    concluidos_mes: 0
  });
  const [competenciasDisponiveis, setCompetenciasDisponiveis] = useState<string[]>([]);
  const [dbConfigured, setDbConfigured] = useState<boolean>(true);
  const [carregando, setCarregando] = useState<boolean>(true);
  const [erroCarga, setErroCarga] = useState<string | null>(null);
  const [acaoBusy, setAcaoBusy] = useState<boolean>(false);

  // Filtros
  const [statusFiltro, setStatusFiltro] = useState<string>('todos');
  const [competenciaFiltro, setCompetenciaFiltro] = useState<string>('');
  const [busca, setBusca] = useState<string>('');

  // Seleção em lote + Vínculo manual de cliente e tarefa
  const [selecionados, setSelecionados] = useState<Set<string>>(new Set());
  const [editandoClienteId, setEditandoClienteId] = useState<string | null>(null);
  const [editandoTarefaId, setEditandoTarefaId] = useState<string | null>(null);
  const [baixarTarefaNoWhatsApp, setBaixarTarefaNoWhatsApp] = useState<boolean>(true);

  // Modal de confirmação manual de divergência
  const [modalDivergencia, setModalDivergencia] = useState<{
    todosIds: string[];
    divergentes: AutomacaoFilaGuia[];
    limposIds: string[];
  } | null>(null);

  // Painel de documentação dos endpoints Apps Script + Sub-aba ativa
  const [mostrarGuiaIntegracao, setMostrarGuiaIntegracao] = useState<boolean>(false);
  const [abaCentral, setAbaCentral] = useState<'fila' | 'modelos'>('fila');

  // Toast
  const [toast, setToast] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null);
  const mostrarToast = (texto: string, tipo: 'ok' | 'erro' = 'ok') => {
    setToast({ tipo, texto });
    setTimeout(() => setToast(null), 4500);
  };

  const clientesOrdenados = useMemo(
    () => [...clientes].sort((a, b) => a.nome.localeCompare(b.nome)),
    [clientes]
  );

  const carregarFila = useCallback(async () => {
    setCarregando(true);
    setErroCarga(null);
    try {
      const params = new URLSearchParams();
      if (statusFiltro && statusFiltro !== 'todos') params.set('status', statusFiltro);
      if (competenciaFiltro) params.set('competencia', competenciaFiltro);

      const res = await fetch(`/api/automacao/fila?${params.toString()}`, {
        cache: 'no-store'
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error || `Erro HTTP ${res.status}`);
      }

      setDbConfigured(json.configured !== false);
      setItens(Array.isArray(json.itens) ? json.itens : []);
      setCompetenciasDisponiveis(
        Array.isArray(json.competencias_disponiveis) ? json.competencias_disponiveis : []
      );
      if (json.resumo) setResumo(json.resumo);
    } catch (err) {
      setErroCarga(err instanceof Error ? err.message : 'Falha ao carregar fila de envios.');
    } finally {
      setCarregando(false);
    }
  }, [statusFiltro, competenciaFiltro]);

  useEffect(() => {
    void carregarFila();
  }, [carregarFila]);

  const itensVisiveis = useMemo(() => {
    const q = busca.trim().toLowerCase();
    if (!q) return itens;
    return itens.filter(it => {
      const alvo = [
        it.cliente_nome,
        it.pasta_cliente_nome,
        it.tipo_imposto,
        it.competencia,
        it.nome_arquivo,
        it.caminho_pasta
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return alvo.includes(q);
    });
  }, [itens, busca]);

  const isItemEmailEnviado = (item: AutomacaoFilaGuia) =>
    Boolean(
      item.email_enviado ||
        item.enviado_em ||
        item.status === 'enviado_email' ||
        item.status === 'concluido'
    );

  const isItemWhatsAppEnviado = (item: AutomacaoFilaGuia) =>
    Boolean(
      item.whatsapp_enviado ||
        item.whatsapp_enviado_em ||
        item.status === 'enviado_whatsapp'
    );

  // Qualquer guia cujo e-mail ainda não foi enviado (nem está na fila de e-mail/descartada)
  // permanece selecionável pelo checkbox — mesmo que já tenha sido enviada no WhatsApp!
  const isItemElegivelEmail = (item: AutomacaoFilaGuia) =>
    !isItemEmailEnviado(item) &&
    item.status !== 'aprovado_email' &&
    item.status !== 'descartado';

  const elegiveisAprovacao = useMemo(
    () => itensVisiveis.filter(isItemElegivelEmail),
    [itensVisiveis]
  );

  const toggleSelecionado = (id: string) => {
    setSelecionados(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelecionarTodos = () => {
    const idsElegiveis = elegiveisAprovacao.map(i => i.id);
    const todosMarcados =
      idsElegiveis.length > 0 && idsElegiveis.every(id => selecionados.has(id));
    if (todosMarcados) {
      setSelecionados(new Set());
    } else {
      setSelecionados(new Set(idsElegiveis));
    }
  };

  const executarPatchFila = async (payload: Record<string, unknown>) => {
    setAcaoBusy(true);
    try {
      const res = await fetch('/api/automacao/fila', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const json = await res.json();
      return { ok: res.ok && json.ok, status: res.status, data: json };
    } finally {
      setAcaoBusy(false);
    }
  };

  const handleVincularCliente = async (itemId: string, novoClienteId: string) => {
    const resp = await executarPatchFila({
      acao: 'vincular_cliente',
      id: itemId,
      cliente_id: novoClienteId || null
    });
    if (!resp.ok) {
      mostrarToast(resp.data?.error || 'Erro ao vincular cliente.', 'erro');
      return;
    }
    setEditandoClienteId(null);
    mostrarToast('Cliente vinculado com sucesso! Tarefa correspondente verificada.');
    await carregarFila();
    void sincronizarDaNuvem();
  };

  const handleVincularTarefaManual = async (itemId: string, tarefaId: string) => {
    const resp = await executarPatchFila({
      acao: 'vincular_tarefa',
      id: itemId,
      tarefa_id: tarefaId || null
    });
    if (!resp.ok) {
      mostrarToast(resp.data?.error || 'Erro ao vincular tarefa.', 'erro');
      return;
    }
    setEditandoTarefaId(null);
    mostrarToast(
      tarefaId
        ? 'Tarefa vinculada com sucesso! Guia anexada e status atualizado.'
        : 'Vínculo com tarefa removido.'
    );
    await carregarFila();
    void sincronizarDaNuvem();
  };

  const handleReconciliarTarefas = async () => {
    const resp = await executarPatchFila({ acao: 'reconciliar_tarefas' });
    if (!resp.ok) {
      mostrarToast(resp.data?.error || 'Erro ao reconciliar tarefas.', 'erro');
      return;
    }
    const vinc = Number(resp.data?.vinculadas || 0);
    const baix = Number(resp.data?.baixadas || 0);
    mostrarToast(
      vinc > 0 || baix > 0
        ? `Reconciliação concluída: ${vinc} guia(s) vinculada(s) e ${baix} tarefa(s) baixada(s) (regra M+1)!`
        : 'Todas as guias elegíveis já estão reconciliadas com as tarefas do mês de apuração.'
    );
    await carregarFila();
    void sincronizarDaNuvem();
  };

  const handleEnviarItemUnicoParaFilaEmail = (item: AutomacaoFilaGuia) => {
    if (!item.cliente_id) {
      mostrarToast(`Vincule um cliente antes de enviar "${item.nome_arquivo}" para a fila de e-mail.`, 'erro');
      return;
    }
    if (item.alerta_divergencia) {
      setModalDivergencia({ todosIds: [item.id], divergentes: [item], limposIds: [] });
      return;
    }
    void dispararAprovacaoLote([item.id], false);
  };

  const dispararAprovacaoLote = async (ids: string[], confirmarDivergentes = false) => {
    const resp = await executarPatchFila({
      acao: 'aprovar_email',
      ids,
      confirmar_divergentes: confirmarDivergentes
    });

    if (!resp.ok) {
      mostrarToast(resp.data?.error || 'Não foi possível aprovar os itens.', 'erro');
      return;
    }

    setSelecionados(new Set());
    setModalDivergencia(null);
    mostrarToast(
      `${resp.data?.aprovados_count || ids.length} guia(s) aprovada(s) e colocada(s) na fila de disparo de e-mail!`
    );
    await carregarFila();
  };

  const handleBotaoAprovarSelecionados = () => {
    const ids = Array.from(selecionados);
    if (ids.length === 0) return;

    const selecionadosObjs = itens.filter(i => ids.includes(i.id));
    const semCliente = selecionadosObjs.filter(i => !i.cliente_id);
    if (semCliente.length > 0) {
      mostrarToast(
        `Vincule um cliente antes de aprovar: ${semCliente.map(s => s.nome_arquivo).join(', ')}.`,
        'erro'
      );
      return;
    }

    const divergentes = selecionadosObjs.filter(i => Boolean(i.alerta_divergencia));
    if (divergentes.length > 0) {
      const limposIds = selecionadosObjs.filter(i => !i.alerta_divergencia).map(i => i.id);
      setModalDivergencia({ todosIds: ids, divergentes, limposIds });
      return;
    }

    void dispararAprovacaoLote(ids, false);
  };

  const handleWhatsAppUmClique = async (item: AutomacaoFilaGuia) => {
    const link = montarLinkWhatsAppGuia({
      clienteNome: item.cliente_nome || item.pasta_cliente_nome || 'Cliente',
      telefone: item.cliente_whatsapp,
      tipoImposto: item.tipo_imposto || 'Guia Fiscal',
      competencia: item.competencia || 'atual',
      driveFileUrl: item.drive_file_url
    });

    if (!link) {
      mostrarToast(
        'Cliente sem número de WhatsApp cadastrado. Atualize o cadastro em Clientes & Regimes.',
        'erro'
      );
      return;
    }

    window.open(link, '_blank', 'noopener,noreferrer');

    const resp = await executarPatchFila({
      acao: 'marcar_whatsapp',
      id: item.id,
      baixar_tarefa: baixarTarefaNoWhatsApp
    });
    if (resp.ok) {
      mostrarToast(
        `Aviso WhatsApp registrado para ${item.cliente_nome || item.pasta_cliente_nome}. A fila de e-mail continua disponível!`
      );
      await carregarFila();
      void sincronizarDaNuvem();
    }
  };

  const handleResolverDivergencia = async (item: AutomacaoFilaGuia) => {
    const resp = await executarPatchFila({
      acao: 'resolver_divergencia',
      id: item.id
    });
    if (!resp.ok) {
      mostrarToast(resp.data?.error || 'Erro ao marcar conferência.', 'erro');
      return;
    }
    mostrarToast(`Divergência conferida e liberada para "${item.nome_arquivo}".`);
    await carregarFila();
  };

  const handleDescartar = async (item: AutomacaoFilaGuia) => {
    const resp = await executarPatchFila({
      acao: 'descartar',
      id: item.id
    });
    if (!resp.ok) {
      mostrarToast(resp.data?.error || 'Erro ao descartar item.', 'erro');
      return;
    }
    setSelecionados(prev => {
      const next = new Set(prev);
      next.delete(item.id);
      return next;
    });
    mostrarToast(`"${item.nome_arquivo}" descartado (não será reimportado pelo Drive).`);
    await carregarFila();
  };

  const copiarTexto = (txt: string, rotulo: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(txt);
      mostrarToast(`${rotulo} copiado para a área de transferência!`);
    }
  };

  const baseUrl = typeof window !== 'undefined' ? window.location.origin : 'https://seu-gestup.vercel.app';

  return (
    <div className="space-y-6 pb-10">
      {/* Toast Flutuante */}
      {toast && (
        <div
          className={`fixed top-5 right-5 z-50 px-4 py-3 rounded-2xl shadow-xl border flex items-center gap-3 max-w-md animate-in fade-in slide-in-from-top-3 ${
            toast.tipo === 'ok'
              ? 'bg-slate-900 text-white border-slate-700'
              : 'bg-red-900 text-white border-red-700'
          }`}
        >
          {toast.tipo === 'ok' ? (
            <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
          ) : (
            <AlertTriangle className="w-5 h-5 text-amber-300 shrink-0" />
          )}
          <p className="text-xs font-semibold leading-snug">{toast.texto}</p>
        </div>
      )}

      {/* BANNER ESTRATÉGICO */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-[#0C2756] to-slate-900 p-5 sm:p-7 text-white shadow-card border border-slate-800">
        <div className="absolute -top-24 -right-24 w-72 h-72 bg-brand-blue/25 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 left-1/3 w-64 h-64 bg-brand-green/15 rounded-full blur-3xl pointer-events-none" />

        <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-[11px] font-bold tracking-wide text-emerald-300">
              <Send className="w-3.5 h-3.5" />
              DRIVE WEBHOOK • DUPLA CONFERÊNCIA • DISPARO ASSISTIDO
            </div>
            <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight">
              Central de Envios Automáticos de Guias
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              Fila relacional dedicada para guias detectadas no Google Drive. Valide competência, aprove disparos
              de e-mail em lote pelo Apps Script e avise clientes pelo WhatsApp em 1 clique.
            </p>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap shrink-0">
            <button
              type="button"
              onClick={() => setAbaCentral(prev => (prev === 'modelos' ? 'fila' : 'modelos'))}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border text-xs font-bold transition-all ${
                abaCentral === 'modelos'
                  ? 'bg-white text-slate-900 border-white shadow-sm'
                  : 'bg-white/10 hover:bg-white/20 text-white border-white/15'
              }`}
            >
              <Mail className={`w-4 h-4 ${abaCentral === 'modelos' ? 'text-brand-blue' : 'text-emerald-300'}`} />
              <span>Modelos de E-mail &amp; Assinatura</span>
            </button>

            <button
              type="button"
              onClick={() => setMostrarGuiaIntegracao(prev => !prev)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/15 text-xs font-bold transition-all"
            >
              <Code2 className="w-4 h-4 text-sky-300" />
              <span>{mostrarGuiaIntegracao ? 'Ocultar Endpoints' : 'Endpoints Apps Script'}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleReconciliarTarefas()}
              disabled={acaoBusy}
              title="Vincula guias já importadas às tarefas do mês de apuração (ex: competência 11/2026 -> tarefa 12/2026) e dá baixa nas já enviadas"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/15 text-xs font-bold transition-all disabled:opacity-60"
            >
              <Link2 className="w-4 h-4 text-amber-300" />
              <span>Reconciliar Tarefas</span>
            </button>

            <button
              type="button"
              onClick={() => void carregarFila()}
              disabled={carregando}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-brand-green hover:bg-emerald-600 text-white text-xs font-bold shadow-sm transition-all disabled:opacity-60"
            >
              <RefreshCw className={`w-4 h-4 ${carregando ? 'animate-spin' : ''}`} />
              <span>Atualizar Fila</span>
            </button>
          </div>
        </div>
      </div>

      {/* SUB-ABAS DA CENTRAL DE ENVIOS */}
      <div className="bg-white border border-slate-200 rounded-2xl p-1.5 shadow-subtle flex items-center gap-1.5 overflow-x-auto">
        <button
          type="button"
          onClick={() => setAbaCentral('fila')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
            abaCentral === 'fila'
              ? 'bg-brand-blue text-white shadow-sm'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          <Send className="w-3.5 h-3.5" />
          <span>Fila de Envios (Drive)</span>
          {resumo.pendentes_aprovacao > 0 && (
            <span
              className={`text-[10px] px-2 py-0.5 rounded-full font-extrabold ${
                abaCentral === 'fila' ? 'bg-white/20 text-white' : 'bg-amber-100 text-amber-800'
              }`}
            >
              {resumo.pendentes_aprovacao}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setAbaCentral('modelos')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
            abaCentral === 'modelos'
              ? 'bg-brand-blue text-white shadow-sm'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          <Mail className="w-3.5 h-3.5" />
          <span>Modelos de E-mail &amp; Assinatura</span>
        </button>
      </div>

      {/* PAINEL DE ENDPOINTS (GOOGLE APPS SCRIPT) */}
      {mostrarGuiaIntegracao && (
        <div className="bg-slate-900 text-slate-100 rounded-3xl p-5 sm:p-6 border border-slate-800 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
                <Code2 className="w-4 h-4 text-emerald-400" />
                Contrato de Integração — Google Apps Script
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Todas as rotas externas exigem o header{' '}
                <code className="px-1.5 py-0.5 rounded bg-slate-800 text-emerald-300">x-automacao-secret</code>{' '}
                configurado em <code className="px-1.5 py-0.5 rounded bg-slate-800 text-sky-300">AUTOMACAO_SECRET_KEY</code> na Vercel.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setMostrarGuiaIntegracao(false)}
              className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            {[
              {
                method: 'POST',
                path: '/api/automacao/drive-webhook',
                desc: 'Registra novo PDF do Drive com trava anti-duplicidade e dupla conferência.'
              },
              {
                method: 'GET',
                path: '/api/automacao/pendentes-email',
                desc: 'Retorna guias com status "aprovado_email" prontas para envio pelo GmailApp.'
              },
              {
                method: 'POST',
                path: '/api/automacao/confirmar-envio',
                desc: 'Confirma envio (ou erro) e conclui automaticamente a tarefa no GestUp.'
              }
            ].map(ep => {
              const full = `${baseUrl}${ep.path}`;
              return (
                <div
                  key={ep.path}
                  className="p-3.5 rounded-2xl bg-slate-800/80 border border-slate-700 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="px-2 py-0.5 rounded-md bg-brand-blue text-white font-mono text-[10px] font-extrabold">
                      {ep.method}
                    </span>
                    <button
                      type="button"
                      onClick={() => copiarTexto(full, ep.path)}
                      className="inline-flex items-center gap-1 text-[10px] font-bold text-slate-300 hover:text-white"
                    >
                      <Copy className="w-3 h-3" /> Copiar URL
                    </button>
                  </div>
                  <p className="font-mono text-[11px] text-emerald-300 break-all">{ep.path}</p>
                  <p className="text-[11px] text-slate-400 leading-snug">{ep.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ABA MODELOS DE E-MAIL & ASSINATURA */}
      {abaCentral === 'modelos' && (
        <EmailTemplatesEditor onSalvoToast={(msg) => mostrarToast(msg, 'ok')} />
      )}

      {/* ABA FILA DE ENVIOS (DRIVE) */}
      {abaCentral === 'fila' && (
        <>
      {/* AVISO SE BANCO NÃO CONFIGURADO LOCALMENTE */}
      {!dbConfigured && (
        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 flex items-start gap-3 text-xs text-amber-900">
          <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-extrabold">Banco PostgreSQL não conectado neste ambiente local</p>
            <p className="mt-0.5 text-amber-800">
              A tabela relacional <code className="font-mono">automacao_fila_guias</code> opera diretamente no
              PostgreSQL Neon (ativo em produção na Vercel com <code className="font-mono">DATABASE_URL</code> e{' '}
              <code className="font-mono">AUTOMACAO_SECRET_KEY</code>).
            </p>
          </div>
        </div>
      )}

      {erroCarga && (
        <div className="p-4 rounded-2xl bg-red-50 border border-red-200 flex items-start gap-3 text-xs text-red-800">
          <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">Falha ao carregar fila de envios</p>
            <p className="mt-0.5">{erroCarga}</p>
          </div>
        </div>
      )}

      {/* 4 CARDS RESUMO */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <button
          type="button"
          onClick={() => setStatusFiltro('pendente_aprovacao')}
          className={`text-left p-4 sm:p-5 rounded-2xl border transition-all shadow-subtle bg-white hover:border-brand-blue/50 ${
            statusFiltro === 'pendente_aprovacao' ? 'ring-2 ring-brand-blue/30 border-brand-blue' : 'border-slate-200'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Pendentes de Aprovação
            </span>
            <Clock className="w-4 h-4 text-amber-500" />
          </div>
          <p className="text-2xl sm:text-3xl font-extrabold text-slate-900 mt-2">
            {resumo.pendentes_aprovacao}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">Aguardando conferência da equipe</p>
        </button>

        <button
          type="button"
          onClick={() => setStatusFiltro('divergencia')}
          className={`text-left p-4 sm:p-5 rounded-2xl border transition-all shadow-subtle ${
            resumo.alertas_divergencia > 0
              ? 'bg-red-50/70 border-red-300 hover:border-red-400'
              : 'bg-white border-slate-200 hover:border-amber-300'
          } ${statusFiltro === 'divergencia' ? 'ring-2 ring-red-400/40' : ''}`}
        >
          <div className="flex items-center justify-between">
            <span
              className={`text-[11px] font-bold uppercase tracking-wider ${
                resumo.alertas_divergencia > 0 ? 'text-red-700' : 'text-slate-400'
              }`}
            >
              Alertas de Divergência
            </span>
            <ShieldAlert
              className={`w-4 h-4 ${resumo.alertas_divergencia > 0 ? 'text-red-600' : 'text-slate-400'}`}
            />
          </div>
          <p
            className={`text-2xl sm:text-3xl font-extrabold mt-2 ${
              resumo.alertas_divergencia > 0 ? 'text-red-700' : 'text-slate-900'
            }`}
          >
            {resumo.alertas_divergencia}
          </p>
          <p className="text-[11px] text-slate-600 mt-1">Arquivo × Pasta divergentes (bloqueados)</p>
        </button>

        <button
          type="button"
          onClick={() => setStatusFiltro('aprovado_email')}
          className={`text-left p-4 sm:p-5 rounded-2xl border transition-all shadow-subtle bg-white hover:border-brand-blue/50 ${
            statusFiltro === 'aprovado_email' ? 'ring-2 ring-brand-blue/30 border-brand-blue' : 'border-slate-200'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-brand-blue">
              Aprovados Fila E-mail
            </span>
            <Mail className="w-4 h-4 text-brand-blue" />
          </div>
          <p className="text-2xl sm:text-3xl font-extrabold text-brand-blue mt-2">
            {resumo.aprovados_email}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">Prontos p/ disparo automático Apps Script</p>
        </button>

        <button
          type="button"
          onClick={() => setStatusFiltro('concluidos')}
          className={`text-left p-4 sm:p-5 rounded-2xl border transition-all shadow-subtle bg-white hover:border-emerald-300 ${
            statusFiltro === 'concluidos' ? 'ring-2 ring-emerald-400/30 border-emerald-400' : 'border-slate-200'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
              Concluídos no Mês
            </span>
            <ShieldCheck className="w-4 h-4 text-brand-green" />
          </div>
          <p className="text-2xl sm:text-3xl font-extrabold text-emerald-700 mt-2">
            {resumo.concluidos_mes}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">E-mail / WhatsApp confirmados</p>
        </button>
      </div>

      {/* BARRA DE FILTROS + AÇÃO EM LOTE */}
      <div className="bg-white border border-slate-200 rounded-3xl p-4 sm:p-5 shadow-subtle space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          {/* Filtros de Status */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <Filter className="w-4 h-4 text-slate-400 mr-1" />
            {[
              { id: 'todos', label: 'Todos' },
              { id: 'pendente_aprovacao', label: 'Pendentes' },
              { id: 'divergencia', label: 'Divergências' },
              { id: 'aprovado_email', label: 'Fila E-mail' },
              { id: 'concluidos', label: 'Enviados / Concluídos' },
              { id: 'erro', label: 'Erros' }
            ].map(f => (
              <button
                key={f.id}
                type="button"
                onClick={() => {
                  setStatusFiltro(f.id);
                  setSelecionados(new Set());
                }}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                  statusFiltro === f.id
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {/* Busca + Competência + Botão Lote */}
          <div className="flex items-center gap-2 flex-wrap">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={busca}
                onChange={e => setBusca(e.target.value)}
                placeholder="Buscar cliente, imposto ou PDF..."
                className="pl-8 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl w-52 focus:outline-none focus:ring-2 focus:ring-brand-blue/20"
              />
            </div>

            <select
              value={competenciaFiltro}
              onChange={e => setCompetenciaFiltro(e.target.value)}
              className="px-3 py-2 text-xs font-mono font-bold bg-slate-50 border border-slate-200 rounded-xl"
            >
              <option value="">Todas Comp.</option>
              {competenciasDisponiveis.map(c => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <label
              className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-emerald-50/70 border border-emerald-200 text-[11px] font-semibold text-emerald-900 cursor-pointer"
              title="Quando marcado, clicar em WhatsApp (1 Clique) conclui automaticamente a tarefa vinculada em aberto"
            >
              <input
                type="checkbox"
                checked={baixarTarefaNoWhatsApp}
                onChange={e => setBaixarTarefaNoWhatsApp(e.target.checked)}
                className="rounded border-emerald-400 text-emerald-600"
              />
              <span>Baixar tarefa no WhatsApp</span>
            </label>

            <button
              type="button"
              disabled={selecionados.size === 0 || acaoBusy}
              onClick={handleBotaoAprovarSelecionados}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-brand-blue hover:bg-brand-blue-hover text-white text-xs font-bold shadow-sm transition-all disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Mail className="w-3.5 h-3.5" />
              <span>
                Aprovar e Disparar E-mails Selecionados
                {selecionados.size > 0 ? ` (${selecionados.size})` : ''}
              </span>
            </button>
          </div>
        </div>

        {/* TABELA DA FILA DE GUIAS */}
        <div className="overflow-x-auto border border-slate-200 rounded-2xl">
          <table className="w-full text-left border-collapse min-w-[900px]">
            <thead>
              <tr className="bg-slate-900 text-white text-[10px] uppercase tracking-wider">
                <th className="py-3 px-2.5 w-9 text-center">
                  <input
                    type="checkbox"
                    aria-label="Selecionar todos"
                    checked={
                      elegiveisAprovacao.length > 0 &&
                      elegiveisAprovacao.every(i => selecionados.has(i.id))
                    }
                    onChange={toggleSelecionarTodos}
                    className="rounded border-slate-500 text-brand-blue"
                  />
                </th>
                <th className="py-3 px-2.5 font-bold">Cliente (Pasta Drive)</th>
                <th className="py-3 px-2.5 font-bold">Imposto</th>
                <th className="py-3 px-2 font-bold text-center">Comp.</th>
                <th className="py-3 px-2.5 font-bold">Arquivo (Drive)</th>
                <th className="py-3 px-2.5 font-bold">Divergência</th>
                <th className="py-3 px-2.5 font-bold">Status Fila &amp; Tarefa</th>
                <th className="py-3 px-2.5 font-bold text-right">Ações</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-100 text-xs">
              {carregando ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-slate-500">
                    <RefreshCw className="w-5 h-5 animate-spin text-brand-blue mx-auto mb-2" />
                    Carregando fila de guias do PostgreSQL...
                  </td>
                </tr>
              ) : itensVisiveis.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center space-y-2">
                    <Send className="w-8 h-8 text-slate-300 mx-auto" />
                    <p className="text-sm font-bold text-slate-700">
                      Nenhuma guia encontrada nesta visualização
                    </p>
                    <p className="text-xs text-slate-500 max-w-md mx-auto">
                      Assim que o Google Apps Script enviar novos PDFs para{' '}
                      <code className="font-mono text-slate-700">/api/automacao/drive-webhook</code>, eles
                      aparecerão aqui automaticamente para conferência e disparo.
                    </p>
                  </td>
                </tr>
              ) : (
                itensVisiveis.map(item => {
                  const statusMeta = STATUS_BADGE[item.status] || STATUS_BADGE.pendente_aprovacao;
                  const whatsappEnviado = isItemWhatsAppEnviado(item);
                  const emailEnviado = isItemEmailEnviado(item);
                  const podeSelecionar = isItemElegivelEmail(item);
                  const podeEnviarRapidoEmail = whatsappEnviado && podeSelecionar;
                  const mostrandoSelect = !item.cliente_id || editandoClienteId === item.id;
                  const mostrandoSelectTarefa = editandoTarefaId === item.id;
                  const temWhats = Boolean(item.cliente_whatsapp && item.cliente_whatsapp.replace(/\D/g, '').length >= 10);

                  const mesApuracaoEsperado = calcularMesApuracaoDaCompetencia(item.competencia);
                  const tarefasDoClienteAbertas = item.cliente_id
                    ? tarefas
                        .filter(t => t.cliente_id === item.cliente_id && t.status !== 'Concluída')
                        .sort((a, b) => {
                          const aRank =
                            a.competencia === mesApuracaoEsperado
                              ? 0
                              : a.competencia === item.competencia
                              ? 1
                              : 2;
                          const bRank =
                            b.competencia === mesApuracaoEsperado
                              ? 0
                              : b.competencia === item.competencia
                              ? 1
                              : 2;
                          return aRank - bRank || a.titulo.localeCompare(b.titulo);
                        })
                    : [];

                  return (
                    <tr
                      key={item.id}
                      className={`transition-colors ${
                        item.alerta_divergencia
                          ? 'bg-red-50/50 hover:bg-red-50/80'
                          : selecionados.has(item.id)
                          ? 'bg-blue-50/60'
                          : 'hover:bg-slate-50/80'
                      }`}
                    >
                      {/* Checkbox */}
                      <td className="py-3 px-2.5 text-center">
                        <input
                          type="checkbox"
                          disabled={!podeSelecionar}
                          checked={selecionados.has(item.id)}
                          onChange={() => toggleSelecionado(item.id)}
                          className="rounded border-slate-300 text-brand-blue disabled:opacity-30"
                        />
                      </td>

                      {/* Cliente + Seletor Manual */}
                      <td className="py-3 px-2.5 min-w-[180px] max-w-[210px]">
                        {mostrandoSelect ? (
                          <div className="space-y-1">
                            <p className="text-[10px] font-bold text-amber-700 uppercase flex items-center gap-1">
                              <Link2 className="w-3 h-3" /> Pasta: {item.pasta_cliente_nome || 'Não informada'}
                            </p>
                            <select
                              value={item.cliente_id || ''}
                              disabled={acaoBusy}
                              onChange={e => void handleVincularCliente(item.id, e.target.value)}
                              className="w-full px-2 py-1.5 text-xs bg-white border border-amber-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-blue/20"
                            >
                              <option value="">— Vincular cliente —</option>
                              {clientesOrdenados.map(c => (
                                <option key={c.id} value={c.id}>
                                  {c.nome} {c.drive_pasta_nome ? `(${c.drive_pasta_nome})` : ''}
                                </option>
                              ))}
                            </select>
                            {editandoClienteId === item.id && (
                              <button
                                type="button"
                                onClick={() => setEditandoClienteId(null)}
                                className="text-[10px] text-slate-500 hover:text-slate-800 underline"
                              >
                                Cancelar
                              </button>
                            )}
                          </div>
                        ) : (
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-1.5">
                              <span className="font-bold text-slate-900 truncate max-w-[155px]" title={item.cliente_nome || ''}>
                                {item.cliente_nome}
                              </span>
                              <button
                                type="button"
                                onClick={() => setEditandoClienteId(item.id)}
                                className="text-[10px] font-semibold text-brand-blue hover:underline shrink-0"
                              >
                                alterar
                              </button>
                            </div>
                            <p className="text-[11px] text-slate-500 truncate max-w-[195px]">
                              {item.cliente_email || 'Sem e-mail cadastrado'}
                            </p>
                            {item.pasta_cliente_nome && (
                              <p className="text-[10px] text-slate-400 truncate max-w-[195px]">
                                Pasta: {item.pasta_cliente_nome}
                              </p>
                            )}
                          </div>
                        )}
                      </td>

                      {/* Tipo de Imposto */}
                      <td className="py-3 px-2.5 whitespace-nowrap">
                        <span className="px-2 py-1 rounded-lg bg-slate-100 text-slate-800 font-bold text-[11px]">
                          {item.tipo_imposto || 'Guia'}
                        </span>
                      </td>

                      {/* Competência */}
                      <td className="py-3 px-2 text-center whitespace-nowrap">
                        <span className="px-2 py-0.5 rounded-md bg-brand-blue-light text-brand-blue font-mono font-extrabold text-[11px]">
                          {item.competencia || '—'}
                        </span>
                      </td>

                      {/* Arquivo no Drive */}
                      <td className="py-3 px-2.5 max-w-[175px]">
                        <a
                          href={item.drive_file_url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-bold text-brand-blue hover:underline break-all"
                        >
                          <FileText className="w-3.5 h-3.5 shrink-0" />
                          <span>{item.nome_arquivo}</span>
                          <ExternalLink className="w-3 h-3 shrink-0" />
                        </a>
                        {item.caminho_pasta && (
                          <p
                            className="text-[10px] text-slate-400 truncate mt-0.5"
                            title={item.caminho_pasta}
                          >
                            {item.caminho_pasta}
                          </p>
                        )}
                      </td>

                      {/* Alerta de Divergência */}
                      <td className="py-3 px-2.5 max-w-[215px]">
                        {item.alerta_divergencia ? (
                          <div className="p-2 rounded-xl bg-red-100/80 border border-red-200 text-[10px] text-red-900 space-y-1">
                            <p className="font-bold leading-snug">⚠️ {item.alerta_divergencia}</p>
                            <button
                              type="button"
                              disabled={acaoBusy}
                              onClick={() => void handleResolverDivergencia(item)}
                              className="text-[10px] font-extrabold text-red-800 underline hover:text-red-950"
                            >
                              Confirmar conferência
                            </button>
                          </div>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                            <CheckCircle2 className="w-3 h-3" /> Conferido
                          </span>
                        )}
                      </td>

                      {/* Status Fila & Tarefa (com vínculo manual de fallback) */}
                      <td className="py-3 px-2.5 space-y-1 min-w-[165px]">
                        <div className="flex items-center gap-1 flex-wrap">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-full border text-[10px] font-bold ${statusMeta.className}`}
                          >
                            {statusMeta.label}
                          </span>
                          {emailEnviado && (
                            <span className="inline-block px-1.5 py-0.5 rounded-full bg-blue-50 text-brand-blue border border-blue-200 text-[9px] font-extrabold">
                              ✓ E-mail
                            </span>
                          )}
                        </div>

                        {mostrandoSelectTarefa ? (
                          <div className="space-y-1 pt-0.5">
                            <select
                              value={item.tarefa_id || ''}
                              disabled={acaoBusy}
                              onChange={e => void handleVincularTarefaManual(item.id, e.target.value)}
                              className="w-full px-2 py-1 text-[11px] bg-white border border-brand-blue rounded-lg focus:outline-none"
                            >
                              <option value="">— Sem tarefa vinculada —</option>
                              {tarefasDoClienteAbertas.length > 0 ? (
                                tarefasDoClienteAbertas.map(t => (
                                  <option key={t.id} value={t.id}>
                                    [{t.competencia || t.data_prazo_legal}] {t.titulo}
                                  </option>
                                ))
                              ) : (
                                <option value="" disabled>
                                  Nenhuma tarefa aberta deste cliente
                                </option>
                              )}
                            </select>
                            <button
                              type="button"
                              onClick={() => setEditandoTarefaId(null)}
                              className="text-[10px] text-slate-500 hover:text-slate-800 underline"
                            >
                              Cancelar
                            </button>
                          </div>
                        ) : item.tarefa_id ? (
                          <div className="flex items-center gap-1.5 flex-wrap text-[10px] text-slate-600">
                            <span title={item.tarefa_titulo || ''}>
                              Tarefa:{' '}
                              <strong
                                className={
                                  item.tarefa_status === 'Concluída'
                                    ? 'text-emerald-700'
                                    : item.tarefa_status === 'Aguardando Envio'
                                    ? 'text-amber-700'
                                    : 'text-slate-800'
                                }
                              >
                                {item.tarefa_status || 'Vinculada'}
                              </strong>
                            </span>
                            {item.cliente_id && (
                              <button
                                type="button"
                                onClick={() => setEditandoTarefaId(item.id)}
                                className="text-[10px] font-semibold text-brand-blue hover:underline"
                              >
                                trocar
                              </button>
                            )}
                          </div>
                        ) : item.cliente_id ? (
                          <button
                            type="button"
                            onClick={() => setEditandoTarefaId(item.id)}
                            className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-700 hover:text-brand-blue underline decoration-dashed underline-offset-2"
                            title="Clique para escolher manualmente qual tarefa aberta deste cliente vincular e baixar"
                          >
                            <Link2 className="w-3 h-3 shrink-0" />
                            <span>Sem vínculo — Vincular tarefa</span>
                          </button>
                        ) : (
                          <p className="text-[10px] text-slate-400">Sem vínculo (vincule o cliente)</p>
                        )}

                        {whatsappEnviado && (
                          <p className="text-[10px] font-bold text-emerald-700">✓ WhatsApp feito</p>
                        )}
                        {item.erro_log && (
                          <p className="text-[10px] text-red-600 max-w-[160px] truncate" title={item.erro_log}>
                            Erro: {item.erro_log}
                          </p>
                        )}
                      </td>

                      {/* Ações: WhatsApp 1 Clique + Botão rápido Fila E-mail + Descartar */}
                      <td className="py-3 px-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex flex-col sm:flex-row items-end sm:items-center gap-1">
                          {podeEnviarRapidoEmail && (
                            <button
                              type="button"
                              disabled={acaoBusy}
                              onClick={() => handleEnviarItemUnicoParaFilaEmail(item)}
                              title="Mesmo já avisado no WhatsApp, aprova esta guia para disparo automático por e-mail"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-brand-blue hover:bg-brand-blue-hover text-white text-[11px] font-bold shadow-xs transition-all disabled:opacity-40"
                            >
                              <Mail className="w-3.5 h-3.5 shrink-0" />
                              <span>Enviar p/ Fila de E-mail</span>
                            </button>
                          )}

                          <button
                            type="button"
                            disabled={!temWhats || acaoBusy}
                            onClick={() => void handleWhatsAppUmClique(item)}
                            title={
                              temWhats
                                ? 'Abrir WhatsApp Web com mensagem pronta (não cancela a fila de e-mail)'
                                : 'Vincule um cliente com WhatsApp cadastrado'
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold shadow-xs transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                            <span>WhatsApp (1 Clique)</span>
                          </button>

                          {item.status !== 'descartado' && (
                            <button
                              type="button"
                              disabled={acaoBusy}
                              onClick={() => void handleDescartar(item)}
                              title="Descartar item da fila"
                              className="p-1.5 rounded-xl text-slate-400 hover:text-red-600 hover:bg-red-50 transition-all"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
        </>
      )}

      {/* MODAL DE CONFIRMAÇÃO MANUAL PARA ITENS COM DIVERGÊNCIA */}
      {modalDivergencia && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setModalDivergencia(null)}
        >
          <div
            className="bg-white rounded-3xl border border-red-200 shadow-2xl max-w-lg w-full overflow-hidden"
            onClick={e => e.stopPropagation()}
          >
            <div className="px-6 py-4 bg-red-700 text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <ShieldAlert className="w-5 h-5" />
                <div>
                  <h3 className="text-sm font-extrabold">Atenção: Itens com Divergência Detectada</h3>
                  <p className="text-[11px] text-red-100">
                    Envio bloqueado preventivamente para evitar guia de competência trocada
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalDivergencia(null)}
                className="p-1.5 rounded-xl text-red-100 hover:text-white hover:bg-red-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-xs">
              <p className="text-slate-700 leading-relaxed">
                Os arquivos abaixo possuem divergência entre a competência identificada no nome do PDF e a pasta
                do Google Drive onde foram salvos:
              </p>

              <div className="space-y-2 max-h-52 overflow-y-auto">
                {modalDivergencia.divergentes.map(d => (
                  <div key={d.id} className="p-3 rounded-xl bg-red-50 border border-red-200">
                    <p className="font-bold text-slate-900">
                      {d.cliente_nome || d.pasta_cliente_nome} — {d.nome_arquivo}
                    </p>
                    <p className="text-red-700 mt-0.5">{d.alerta_divergencia}</p>
                  </div>
                ))}
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setModalDivergencia(null)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold"
                >
                  Cancelar
                </button>

                {modalDivergencia.limposIds.length > 0 && (
                  <button
                    type="button"
                    disabled={acaoBusy}
                    onClick={() => void dispararAprovacaoLote(modalDivergencia.limposIds, false)}
                    className="px-4 py-2 rounded-xl bg-brand-blue hover:bg-brand-blue-hover text-white font-bold"
                  >
                    Aprovar Só Conferidos ({modalDivergencia.limposIds.length})
                  </button>
                )}

                <button
                  type="button"
                  disabled={acaoBusy}
                  onClick={() => void dispararAprovacaoLote(modalDivergencia.todosIds, true)}
                  className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold"
                >
                  Confirmar e Aprovar Todos ({modalDivergencia.todosIds.length})
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
