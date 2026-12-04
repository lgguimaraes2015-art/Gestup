'use client';

import React, { useState, useRef, useEffect } from 'react';
import { useApp } from '@/context/AppContext';
import { obterCompetenciaAtual, ehRegistroSamira } from '@/lib/dateUtils';
import {
  Tarefa,
  StatusTarefa,
  Departamento,
  Prioridade,
  EtapaProcessoTarefa,
  ArquivoEtapa,
  FrequenciaCobrancaWhatsApp,
  ConfiguracaoCobrancaEtapa
} from '@/types';
import {
  CheckSquare,
  Clock,
  AlertCircle,
  Calendar,
  CheckCircle2,
  MessageSquare,
  Search,
  Building,
  Flame,
  X,
  History,
  LayoutGrid,
  List,
  ChevronLeft,
  ChevronRight,
  Copy,
  Sparkles,
  Upload,
  Eye,
  EyeOff,
  Send,
  FileText,
  DollarSign,
  ArrowRight,
  ExternalLink,
  Mail,
  Layers,
  Paperclip,
  Bell,
  PhoneCall,
  Smartphone,
  Check,
  PlusCircle,
  Trash2,
  Settings2,
  Download,
  Plus,
  Users,
  RotateCcw
} from 'lucide-react';

interface TarefasViewProps {
  modalOpen: boolean;
  setModalOpen: (open: boolean) => void;
}

export function TarefasView({ modalOpen, setModalOpen }: TarefasViewProps) {
  const {
    tarefas,
    clientes,
    colaboradores,
    addTarefa,
    updateTarefa,
    moverTarefaStatus,
    concluirTarefa,
    prorrogarTarefa,
    adicionarComentarioTarefa,
    deleteTarefa,
    dispararCobrancaTarefa,
    toggleProcessoTarefa,
    adicionarEtapaProcesso,
    atualizarEtapaProcesso,
    alternarConclusaoEtapa,
    excluirEtapaProcesso,
    anexarArquivoEtapa,
    removerArquivoEtapa,
    configurarCobrancaWhatsAppEtapa,
    dispararCobrancaEtapaWhatsApp,
    adicionarAtualizacaoSubprocesso,
    prorrogarPrazoSubprocesso,
    padronizarResponsaveisCarteira,
    obterModeloMensagemParaTarefa,
    formatarMensagemGuiaTarefa,
    anexarArquivoTarefa,
    removerArquivoTarefa,
    gerarTarefasRecorrentesCarteira,
    gerarTarefasAteJaneiro2027,
    restaurarTarefasPadraoCarteira,
    setActiveTab,
    modelosMensagens,
    promoverProcessoAdmissaoParaDP
  } = useApp();

  // Referências para Inputs de Arquivos Reais
  const guiaFileInputRef = useRef<HTMLInputElement>(null);
  const etapaFileInputRef = useRef<HTMLInputElement>(null);
  const tarefaGeralFileInputRef = useRef<HTMLInputElement>(null);

  // Estados de Controle de Visualização e Filtros
  const [viewMode, setViewMode] = useState<'lista' | 'kanban'>('lista');
  const [competenciaSelecionada, setCompetenciaSelecionada] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('gestup_competencia_selecionada');
      if (saved) return saved;
    }
    return obterCompetenciaAtual();
  });
  const [filtroEmpresa, setFiltroEmpresa] = useState<string>('todos');
  const [filtroStatus, setFiltroStatus] = useState<string>('todos');
  const [filtroDepto, setFiltroDepto] = useState<string>('todos');
  const [filtroBusca, setFiltroBusca] = useState<string>('');
  
  // Por padrão tarefas concluídas FICAM VISÍVEIS para não sumir com o trabalho/baixas do usuário
  const [exibirConcluidas, setExibirConcluidas] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('gestup_exibir_concluidas');
      if (saved !== null) return saved === 'true';
    }
    return true;
  });

  const handleSelecionarCompetencia = (novaComp: string) => {
    setCompetenciaSelecionada(novaComp);
    try {
      localStorage.setItem('gestup_competencia_selecionada', novaComp);
    } catch {}
  };

  // Estados dos Modais
  const [prorrogarModalTarefa, setProrrogarModalTarefa] = useState<Tarefa | null>(null);
  const [novoPrazo, setNovoPrazo] = useState<string>('');
  const [motivoProrrogacao, setMotivoProrrogacao] = useState<string>('');

  // Modal de Comentários / Observações (Balãozinho Verde)
  const [comentarioModalTarefa, setComentarioModalTarefa] = useState<Tarefa | null>(null);
  const [novoComentarioTexto, setNovoComentarioTexto] = useState('');
  const [novoComentarioAutor, setNovoComentarioAutor] = useState(colaboradores[0]?.nome || 'Guilherme (Gestor)');

  // Modal Inteligente de Conclusão com Guia de Pagamento & Arquivos Reais
  const [concluirModalTarefa, setConcluirModalTarefa] = useState<Tarefa | null>(null);
  const [concluirEhPagamento, setConcluirEhPagamento] = useState<'sim' | 'nao'>('sim');
  const [concluirDataVencimento, setConcluirDataVencimento] = useState<string>('');
  const [concluirValor, setConcluirValor] = useState<string>('');
  const [concluirArquivoNome, setConcluirArquivoNome] = useState<string>('');
  const [concluirArquivoConteudo, setConcluirArquivoConteudo] = useState<string>('');
  const [concluirArquivoTamanho, setConcluirArquivoTamanho] = useState<string>('');
  const [concluirMensagemCustom, setConcluirMensagemCustom] = useState<string>('');
  const [concluirEditandoMensagem, setConcluirEditandoMensagem] = useState<boolean>(false);
  const [concluirMensagemPreview, setConcluirMensagemPreview] = useState<string>('');
  const [isDraggingGuia, setIsDraggingGuia] = useState<boolean>(false);

  // Modal de Fallback de Disparo WhatsApp Web (quando Evolution API estiver offline ou der erro)
  const [modalWhatsAppFallback, setModalWhatsAppFallback] = useState<{
    clienteNome: string;
    telefone: string;
    mensagem: string;
    fallbackUrl: string;
    linkPortalGuia?: string;
    motivo?: string;
  } | null>(null);
  const [fallbackTelefoneInput, setFallbackTelefoneInput] = useState('');
  const [copiouMsgFallback, setCopiouMsgFallback] = useState(false);
  const [copiouLinkFallback, setCopiouLinkFallback] = useState(false);

  // NOVO: Gestão de Processos & Etapas
  const [processoModalTarefa, setProcessoModalTarefa] = useState<Tarefa | null>(null);
  const [novaEtapaTitulo, setNovaEtapaTitulo] = useState('');
  const [novaEtapaDescricao, setNovaEtapaDescricao] = useState('');
  const [novaEtapaDataLimite, setNovaEtapaDataLimite] = useState('');
  const [novaEtapaCobrarWhatsApp, setNovaEtapaCobrarWhatsApp] = useState(true);

  // NOVO: Atualizações & Prorrogação 24h de Subprocessos
  const [etapaAtualizacaoTexto, setEtapaAtualizacaoTexto] = useState<Record<string, string>>({});
  const [etapaProrrogandoId, setEtapaProrrogandoId] = useState<string | null>(null);
  const [etapaJustificativa, setEtapaJustificativa] = useState<string>('');
  const [etapaNovoPrazoCustom, setEtapaNovoPrazoCustom] = useState<string>('');

  // NOVO: Janela Suspensa de Configuração de Cobrança WhatsApp da Etapa
  const [cobrancaSuspensa, setCobrancaSuspensa] = useState<{
    tarefaId: string;
    etapaId: string;
    etapaTitulo: string;
    clienteNome: string;
    dataLimite: string;
    telefones: string[];
    mensagem: string;
    frequencia: FrequenciaCobrancaWhatsApp;
  } | null>(null);

  // NOVO: Modal / Formulário rápido de anexo por etapa
  const [modalAnexoEtapa, setModalAnexoEtapa] = useState<{ tarefaId: string; etapaId: string } | null>(null);
  const [novoArquivoNome, setNovoArquivoNome] = useState('');
  const [novoEtapaArquivoConteudo, setNovoEtapaArquivoConteudo] = useState<string>('');
  const [novoEtapaArquivoTamanho, setNovoEtapaArquivoTamanho] = useState<string>('');

  // Estados do Formulário de Nova Tarefa / Processo
  const [novoTitulo, setNovoTitulo] = useState('');
  const [novoDescricao, setNovoDescricao] = useState('');
  const [novoClienteId, setNovoClienteId] = useState(clientes[0]?.id || '');
  const [novoResponsavel, setNovoResponsavel] = useState(colaboradores[0]?.nome || '');
  const [novoDepto, setNovoDepto] = useState<Departamento>('Fiscal');
  const [novoPrioridade, setNovoPrioridade] = useState<Prioridade>('Normal');
  const [novoCompetencia, setNovoCompetencia] = useState(() => competenciaSelecionada === 'todas' ? obterCompetenciaAtual() : competenciaSelecionada);

  // Recorrência: 'Mensal' | 'Trimestral' | 'Anual' | 'Eventual'
  const [novoRecorrenciaTipo, setNovoRecorrenciaTipo] = useState<'Mensal' | 'Trimestral' | 'Anual' | 'Eventual'>('Mensal');
  const [novoDiaLimitePadrao, setNovoDiaLimitePadrao] = useState<number>(20);
  const [novoPrazoMeta, setNovoPrazoMeta] = useState('');
  const [novoPrazoLegal, setNovoPrazoLegal] = useState('');
  const [novoPrazoFinalizacao, setNovoPrazoFinalizacao] = useState('');

  // Flag: Tarefa vs Processo
  const [novoTipoExecucao, setNovoTipoExecucao] = useState<'Tarefa' | 'Processo'>('Tarefa');

  // Subtarefas do Processo (Obrigatórias quando novoTipoExecucao === 'Processo')
  interface SubtarefaDraft {
    id: string;
    titulo: string;
    prazo: string;
    responsavel: string;
    cobrar_whatsapp: boolean;
    frequencia: FrequenciaCobrancaWhatsApp;
    observacoes: string;
  }
  const [subtarefasDraft, setSubtarefasDraft] = useState<SubtarefaDraft[]>([]);
  const [draftSubTitulo, setDraftSubTitulo] = useState('');
  const [draftSubPrazo, setDraftSubPrazo] = useState('');
  const [draftSubResponsavel, setDraftSubResponsavel] = useState(colaboradores[0]?.nome || '');
  const [draftSubCobrarWA, setDraftSubCobrarWA] = useState(false);
  const [draftSubFrequencia, setDraftSubFrequencia] = useState<FrequenciaCobrancaWhatsApp>('Diariamente');
  const [draftSubObservacoes, setDraftSubObservacoes] = useState('');

  // Feedbacks visuais
  const [feedbackToast, setFeedbackToast] = useState<string | null>(null);

  // Lista de todas as competências existentes ordenadas (decrescente), incluindo a competência vigente e até Jan/2027
  const competenciasDisponiveis = Array.from(
    new Set([obterCompetenciaAtual(), '11/2026', '12/2026', '01/2027', ...tarefas.map(t => t.competencia).filter(Boolean)])
  ).sort((a, b) => {
    const [ma, ya] = a.split('/').map(Number);
    const [mb, yb] = b.split('/').map(Number);
    return (yb * 100 + mb) - (ya * 100 + ma);
  });

  // Navegação de mês anterior e próximo
  const handleMudarMes = (direcao: 'anterior' | 'proximo') => {
    if (competenciaSelecionada === 'todas') {
      handleSelecionarCompetencia(obterCompetenciaAtual());
      return;
    }
    const [mes, ano] = competenciaSelecionada.split('/').map(Number);
    let novoM = direcao === 'proximo' ? mes + 1 : mes - 1;
    let novoA = ano;
    if (novoM > 12) { novoM = 1; novoA += 1; }
    if (novoM < 1) { novoM = 12; novoA -= 1; }
    const novaComp = `${String(novoM).padStart(2, '0')}/${novoA}`;
    handleSelecionarCompetencia(novaComp);
  };

  // Filtragem por Competência
  const tarefasDaCompetencia = competenciaSelecionada === 'todas'
    ? tarefas
    : tarefas.filter(t => t.competencia === competenciaSelecionada);

  // Quantidade de tarefas concluídas na competência (para indicar quantas estão ocultas no modo Clean)
  const totalConcluidasNaCompetencia = tarefasDaCompetencia.filter(t => t.status === 'Concluída').length;

  // Filtragem completa refinada
  const tarefasFiltradas = tarefasDaCompetencia.filter(t => {
    // 1. Filtro por Empresa
    if (filtroEmpresa !== 'todos' && t.cliente_id !== filtroEmpresa) {
      return false;
    }

    // 2. Filtro por Departamento
    if (filtroDepto !== 'todos' && t.categoria !== filtroDepto) {
      return false;
    }

    // 3. Filtro por Status & Regra Clean UI (Ocultar concluídas por padrão)
    if (filtroStatus === 'todos') {
      if (!exibirConcluidas && t.status === 'Concluída') {
        return false;
      }
    } else if (t.status !== filtroStatus) {
      return false;
    }

    // 4. Busca por texto
    if (filtroBusca) {
      const q = filtroBusca.toLowerCase();
      const matchTitulo = t.titulo.toLowerCase().includes(q);
      const matchCliente = t.cliente_nome.toLowerCase().includes(q);
      const matchResp = t.responsavel.toLowerCase().includes(q);
      if (!matchTitulo && !matchCliente && !matchResp) return false;
    }

    return true;
  });

  // Métricas da Competência Ativa
  const totalNaComp = tarefasDaCompetencia.length;
  const concluidasNaComp = tarefasDaCompetencia.filter(t => t.status === 'Concluída').length;
  const atrasadasNaComp = tarefasDaCompetencia.filter(t => t.status === 'Atrasada').length;
  const pendentesNaComp = tarefasDaCompetencia.filter(t => t.status === 'Pendente' || t.status === 'Em Andamento').length;
  const taxaConclusaoComp = totalNaComp > 0 ? Math.round((concluidasNaComp / totalNaComp) * 100) : 0;

  // Replicar obrigações para a próxima competência
  const handleReplicarProximaCompetencia = () => {
    if (competenciaSelecionada === 'todas') return;
    const [mes, ano] = competenciaSelecionada.split('/').map(Number);
    let proxM = mes + 1;
    let proxA = ano;
    if (proxM > 12) { proxM = 1; proxA += 1; }
    const proxComp = `${String(proxM).padStart(2, '0')}/${proxA}`;

    let clonadas = 0;
    tarefasDaCompetencia.forEach(t => {
      const [y, m, d] = (t.data_prazo_meta || '2026-10-15').split('-').map(Number);
      let ny = y;
      let nm = m + 1;
      if (nm > 12) { nm = 1; ny += 1; }
      const novoPrazoCalculado = `${ny}-${String(nm).padStart(2, '0')}-${String(d || 15).padStart(2, '0')}`;

      addTarefa({
        titulo: t.titulo,
        descricao: t.descricao,
        tipo: 'Recorrente',
        status: 'Pendente',
        prioridade: t.prioridade,
        cliente_id: t.cliente_id,
        cliente_nome: t.cliente_nome,
        responsavel: t.responsavel,
        data_prazo_meta: novoPrazoCalculado,
        data_prazo_legal: t.data_prazo_legal,
        categoria: t.categoria,
        competencia: proxComp,
        tempo_gasto_minutos: 0,
        recorrencia_tipo: 'Mensal'
      });
      clonadas++;
    });

    setFeedbackToast(`🎉 ${clonadas} tarefas replicadas com sucesso para a competência ${proxComp}!`);
    handleSelecionarCompetencia(proxComp);
    setTimeout(() => setFeedbackToast(null), 5000);
  };

  // Adicionar subtarefa ao rascunho do processo na criação
  const handleAdicionarSubtarefaDraft = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!draftSubTitulo.trim()) {
      alert('Informe o nome da subtarefa.');
      return;
    }
    const prazoFinalSub = draftSubPrazo || novoPrazoFinalizacao || novoPrazoLegal || novoPrazoMeta || new Date().toISOString().split('T')[0];

    const nova: SubtarefaDraft = {
      id: `draft-${Date.now()}-${Math.random().toString(36).substring(2, 5)}`,
      titulo: draftSubTitulo.trim(),
      prazo: prazoFinalSub,
      responsavel: draftSubResponsavel || novoResponsavel,
      cobrar_whatsapp: draftSubCobrarWA,
      frequencia: draftSubFrequencia,
      observacoes: draftSubObservacoes.trim()
    };
    setSubtarefasDraft(prev => [...prev, nova]);
    setDraftSubTitulo('');
    setDraftSubObservacoes('');
  };

  const handleRemoverSubtarefaDraft = (id: string) => {
    setSubtarefasDraft(prev => prev.filter(st => st.id !== id));
  };

  const limparFormNovaTarefa = () => {
    setNovoTitulo('');
    setNovoDescricao('');
    setNovoPrazoMeta('');
    setNovoPrazoLegal('');
    setNovoPrazoFinalizacao('');
    setNovoRecorrenciaTipo('Mensal');
    setNovoTipoExecucao('Tarefa');
    setSubtarefasDraft([]);
    setDraftSubTitulo('');
    setDraftSubPrazo('');
    setDraftSubObservacoes('');
    setDraftSubCobrarWA(false);
  };

  // Salvar Nova Tarefa ou Processo
  const handleSalvarNovaTarefa = (e: React.FormEvent) => {
    e.preventDefault();
    const cliente = clientes.find(c => c.id === novoClienteId);
    if (!novoTitulo.trim() || !cliente) return;

    const ehProcesso = novoTipoExecucao === 'Processo';

    // REGRA DE OURO: Se for Processo, é OBRIGATÓRIO descrever por subtarefas os passos a passos!
    if (ehProcesso && subtarefasDraft.length === 0) {
      alert('⚠️ Para cadastrar um Processo, é obrigatório descrever por subtarefas os passos a passos para executar a tarefa.');
      return;
    }

    const prazoFinal = novoRecorrenciaTipo === 'Eventual'
      ? (novoPrazoFinalizacao || novoPrazoLegal || novoPrazoMeta || new Date().toISOString().split('T')[0])
      : (novoPrazoLegal || novoPrazoMeta || new Date().toISOString().split('T')[0]);

    if (!prazoFinal) {
      alert('Por favor, informe a data de prazo.');
      return;
    }

    const etapasIniciais: EtapaProcessoTarefa[] = ehProcesso ? subtarefasDraft.map((st, idx) => ({
      id: `etp-${Date.now()}-${idx + 1}`,
      titulo: st.titulo,
      descricao: st.observacoes,
      observacoes: st.observacoes,
      ordem: idx + 1,
      data_limite: st.prazo,
      responsavel: st.responsavel,
      concluida: false,
      arquivos: [],
      cobrar_whatsapp: st.cobrar_whatsapp,
      configuracao_cobranca: st.cobrar_whatsapp ? {
        habilitado: true,
        telefones: [cliente.whatsapp || cliente.telefone || ''].filter(Boolean),
        mensagem_padrao: `Olá {cliente}! Lembramos que a etapa *{etapa}* referente à *{empresa}* tem data limite até *{data_limite}*. Favor nos enviar para finalizarmos no prazo.`,
        frequencia: st.frequencia,
        horario_envio: '08:00',
        total_envios: 0
      } : undefined
    })) : [];

    addTarefa({
      titulo: novoTitulo,
      descricao: novoDescricao,
      tipo: novoRecorrenciaTipo === 'Eventual' ? 'Avulsa' : 'Recorrente',
      status: 'Pendente',
      prioridade: novoPrioridade,
      cliente_id: cliente.id,
      cliente_nome: cliente.nome,
      responsavel: novoResponsavel,
      data_prazo_meta: novoRecorrenciaTipo === 'Eventual' ? prazoFinal : (novoPrazoMeta || prazoFinal),
      data_prazo_legal: prazoFinal,
      categoria: novoDepto,
      competencia: novoCompetencia || obterCompetenciaAtual(),
      tempo_gasto_minutos: 0,
      recorrencia_tipo: novoRecorrenciaTipo,
      prazo_finalizacao: novoRecorrenciaTipo === 'Eventual' ? prazoFinal : undefined,
      tipo_execucao: novoTipoExecucao,
      eh_processo: ehProcesso,
      etapas_processo: etapasIniciais
    });

    setModalOpen(false);
    limparFormNovaTarefa();
    setFeedbackToast(`✅ ${ehProcesso ? 'Processo' : 'Tarefa'} "${novoTitulo}" cadastrado(a) com sucesso!`);
    setTimeout(() => setFeedbackToast(null), 4000);
  };

  // Funções de Gestão de Processos e Etapas
  const handleAdicionarNovaEtapa = (e: React.FormEvent) => {
    e.preventDefault();
    if (!processoModalTarefa || !novaEtapaTitulo) return;
    const tarefaLive = tarefas.find(t => t.id === processoModalTarefa.id) || processoModalTarefa;
    const cliente = clientes.find(c => c.id === tarefaLive.cliente_id);
    const ordemNova = (tarefaLive.etapas_processo?.length || 0) + 1;
    const telefonesPadrao = [cliente?.whatsapp || cliente?.telefone || ''].filter(Boolean);

    adicionarEtapaProcesso(tarefaLive.id, {
      titulo: novaEtapaTitulo,
      descricao: novaEtapaDescricao,
      ordem: ordemNova,
      data_limite: novaEtapaDataLimite || tarefaLive.data_prazo_meta,
      arquivos: [],
      cobrar_whatsapp: novaEtapaCobrarWhatsApp,
      configuracao_cobranca: novaEtapaCobrarWhatsApp ? {
        habilitado: true,
        telefones: telefonesPadrao,
        mensagem_padrao: `Olá {cliente}! Lembramos que a etapa *{etapa}* referente à *{empresa}* tem data limite até *{data_limite}*. Favor nos enviar para finalizarmos no prazo.`,
        frequencia: 'Diariamente',
        horario_envio: '08:00',
        total_envios: 0
      } : undefined
    });

    setNovaEtapaTitulo('');
    setNovaEtapaDescricao('');
    setNovaEtapaDataLimite('');
    setFeedbackToast('✅ Nova etapa adicionada ao processo com sucesso!');
    setTimeout(() => setFeedbackToast(null), 3000);
  };

  const handleAbrirConfiguracaoCobranca = (tarefaId: string, etapa: EtapaProcessoTarefa, clienteNome: string) => {
    const tarefa = tarefas.find(t => t.id === tarefaId);
    const cliente = clientes.find(c => c.id === tarefa?.cliente_id || c.nome === clienteNome);
    const telOficial = (cliente?.whatsapp || cliente?.telefone || '').trim();

    const telExistente1 = (etapa.configuracao_cobranca?.telefones?.[0] || '').trim();
    const telExistente2 = (etapa.configuracao_cobranca?.telefones?.[1] || '').trim();

    // Se o telefone configurado for um placeholder antigo ('19992803902', '19999990000'), substitui pelo oficial
    const tel1 = (telExistente1 && !['19992803902', '19999990000'].includes(telExistente1.replace(/\D/g, '')))
      ? telExistente1
      : telOficial;

    const tel2 = (telExistente2 && !['19992803902', '19999990000', '19992080639'].includes(telExistente2.replace(/\D/g, '')))
      ? telExistente2
      : '';

    setCobrancaSuspensa({
      tarefaId,
      etapaId: etapa.id,
      etapaTitulo: etapa.titulo,
      clienteNome: cliente?.nome || clienteNome,
      dataLimite: etapa.data_limite,
      telefones: [tel1, tel2],
      mensagem: etapa.configuracao_cobranca?.mensagem_padrao || `Olá {cliente}! Lembramos que a etapa *{etapa}* referente à empresa *{empresa}* tem data limite até *{data_limite}*. Favor nos enviar para darmos continuidade ao processo.`,
      frequencia: etapa.configuracao_cobranca?.frequencia || 'Diariamente'
    });
  };

  const handleSalvarCobrancaSuspensa = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cobrancaSuspensa) return;
    const telefonesFiltrados = cobrancaSuspensa.telefones.map(t => t.trim()).filter(Boolean);
    if (telefonesFiltrados.length === 0) {
      alert('Informe ao menos 1 número de WhatsApp para os disparos automáticos.');
      return;
    }

    configurarCobrancaWhatsAppEtapa(cobrancaSuspensa.tarefaId, cobrancaSuspensa.etapaId, {
      habilitado: true,
      telefones: telefonesFiltrados,
      mensagem_padrao: cobrancaSuspensa.mensagem,
      frequencia: cobrancaSuspensa.frequencia,
      horario_envio: '08:00'
    });

    setCobrancaSuspensa(null);
    setFeedbackToast('📲 Régua de cobrança via WhatsApp configurada para as 08:00h com sucesso!');
    setTimeout(() => setFeedbackToast(null), 4000);
  };

  // Formatador de bytes legível
  const formatarTamanhoBytes = (bytes: number): string => {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
  };

  // Handler de seleção de arquivo da Guia (PDF)
  const handleArquivoGuiaChange = (file: File) => {
    setConcluirArquivoNome(file.name);
    setConcluirArquivoTamanho(formatarTamanhoBytes(file.size));
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setConcluirArquivoConteudo(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  // Arquivos em draft para Etapa do Processo
  const [arquivosEtapaDraft, setArquivosEtapaDraft] = useState<{ nome: string; url: string; conteudo: string; tamanho: string }[]>([]);

  // Handler de seleção de arquivos da Etapa (múltiplos)
  const handleArquivosEtapaChange = (files: FileList | File[]) => {
    const fileList = Array.from(files);
    if (fileList.length === 0) return;

    fileList.forEach(file => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          setArquivosEtapaDraft(prev => [
            ...prev,
            {
              nome: file.name,
              url: reader.result as string,
              conteudo: reader.result as string,
              tamanho: formatarTamanhoBytes(file.size)
            }
          ]);
          setNovoArquivoNome(file.name);
          setNovoEtapaArquivoConteudo(reader.result);
          setNovoEtapaArquivoTamanho(formatarTamanhoBytes(file.size));
        }
      };
      reader.readAsDataURL(file);
    });
  };

  // Handler de seleção de arquivos gerais para a Tarefa (múltiplos)
  const handleArquivosGeraisTarefaChange = (tarefaId: string, files: FileList | File[]) => {
    const fileList = Array.from(files);
    if (fileList.length === 0) return;

    let processados = 0;
    fileList.forEach(file => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          anexarArquivoTarefa(tarefaId, {
            nome: file.name,
            tamanho: formatarTamanhoBytes(file.size),
            url: reader.result,
            conteudo: reader.result
          });
          processados++;
          if (processados === fileList.length) {
            setFeedbackToast(`📎 ${processados} arquivo(s) anexado(s) à tarefa com sucesso!`);
            setTimeout(() => setFeedbackToast(null), 3000);
          }
        }
      };
      reader.readAsDataURL(file);
    });
  };

  // Salvar anexos na etapa do processo (suporta múltiplos)
  const handleSalvarAnexoEtapa = (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalAnexoEtapa) return;

    if (arquivosEtapaDraft.length > 0) {
      arquivosEtapaDraft.forEach(arq => {
        anexarArquivoEtapa(modalAnexoEtapa.tarefaId, modalAnexoEtapa.etapaId, {
          nome: arq.nome,
          url: arq.url,
          tamanho: arq.tamanho,
          conteudo: arq.conteudo
        });
      });
      setFeedbackToast(`📎 ${arquivosEtapaDraft.length} arquivo(s) anexado(s) à etapa com sucesso!`);
    } else if (novoArquivoNome) {
      const nomeFormatado = novoArquivoNome.includes('.') ? novoArquivoNome : `${novoArquivoNome}.pdf`;
      anexarArquivoEtapa(modalAnexoEtapa.tarefaId, modalAnexoEtapa.etapaId, {
        nome: nomeFormatado,
        url: novoEtapaArquivoConteudo || '#',
        tamanho: novoEtapaArquivoTamanho || '1.2 MB',
        conteudo: novoEtapaArquivoConteudo || undefined
      });
      setFeedbackToast('📎 Arquivo anexado à etapa com sucesso!');
    } else {
      return;
    }

    setModalAnexoEtapa(null);
    setArquivosEtapaDraft([]);
    setNovoArquivoNome('');
    setNovoEtapaArquivoConteudo('');
    setNovoEtapaArquivoTamanho('');
    if (etapaFileInputRef.current) etapaFileInputRef.current.value = '';
    setTimeout(() => setFeedbackToast(null), 3000);
  };

  // Abrir Modal Inteligente de Conclusão de Tarefa com Guia & Template Customizado
  const handleIniciarConclusao = (tarefa: Tarefa) => {
    setConcluirModalTarefa(tarefa);
    setConcluirEhPagamento('sim');
    const dtVenc = tarefa.data_prazo_legal || new Date().toISOString().split('T')[0];
    setConcluirDataVencimento(dtVenc);
    setConcluirValor('');
    setConcluirArquivoConteudo('');
    setConcluirArquivoTamanho('');
    setConcluirEditandoMensagem(false);

    const siglaDoc = tarefa.categoria === 'Fiscal' ? 'DAS' : tarefa.categoria === 'Pessoal' ? 'GPS' : 'GUIA';
    const compClean = (tarefa.competencia || '10_2026').replace('/', '_');
    const cliClean = (tarefa.cliente_nome || 'CLIENTE').replace(/[^a-zA-Z0-9]/g, '_').toUpperCase();
    const nomeSugerido = `${siglaDoc}_${compClean}_${cliClean}.pdf`;
    setConcluirArquivoNome(nomeSugerido);

    const msgInicial = formatarMensagemGuiaTarefa(
      tarefa,
      {
        dataVencimento: dtVenc,
        valor: undefined,
        arquivoNome: nomeSugerido
      },
      'Cliente'
    );
    setConcluirMensagemPreview(msgInicial);
    setConcluirMensagemCustom(msgInicial);
  };

  // Atualização dinâmica da prévia da mensagem sempre que os campos da guia mudarem
  useEffect(() => {
    if (concluirModalTarefa && concluirEhPagamento === 'sim') {
      const valorNum = concluirValor ? parseFloat(concluirValor.replace(',', '.')) : undefined;
      const msgAtualizada = formatarMensagemGuiaTarefa(
        concluirModalTarefa,
        {
          dataVencimento: concluirDataVencimento,
          valor: valorNum,
          arquivoNome: concluirArquivoNome || 'Guia_Pagamento.pdf'
        },
        'Cliente'
      );
      setConcluirMensagemPreview(msgAtualizada);
      if (!concluirEditandoMensagem) {
        setConcluirMensagemCustom(msgAtualizada);
      }
    }
  }, [concluirModalTarefa, concluirEhPagamento, concluirDataVencimento, concluirValor, concluirArquivoNome, formatarMensagemGuiaTarefa, concluirEditandoMensagem]);

  // Confirmar Conclusão com Guia e Notificações Automáticas
  const handleConfirmarConclusao = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!concluirModalTarefa) return;

    const cliente = clientes.find(c => c.id === concluirModalTarefa.cliente_id);
    const ehPagamento = concluirEhPagamento === 'sim';

    if (ehPagamento && !concluirDataVencimento) {
      alert('Favor informar a data de vencimento da guia.');
      return;
    }

    const valorNum = concluirValor ? parseFloat(concluirValor.replace(',', '.')) : undefined;

    const resultado = await concluirTarefa(concluirModalTarefa.id, {
      ehPagamento,
      arquivoNome: ehPagamento ? (concluirArquivoNome || 'Guia_Pagamento.pdf') : undefined,
      arquivoConteudo: ehPagamento ? concluirArquivoConteudo : undefined,
      arquivoTamanho: ehPagamento ? concluirArquivoTamanho : undefined,
      dataVencimento: ehPagamento ? concluirDataVencimento : undefined,
      valor: valorNum,
      mensagemPersonalizada: ehPagamento && concluirEditandoMensagem && concluirMensagemCustom.trim()
        ? concluirMensagemCustom.trim()
        : undefined
    });

    const nomeCli = cliente?.nome || concluirModalTarefa.cliente_nome;
    setConcluirModalTarefa(null);
    setConcluirArquivoNome('');
    setConcluirArquivoConteudo('');
    setConcluirArquivoTamanho('');
    setConcluirEditandoMensagem(false);
    if (guiaFileInputRef.current) guiaFileInputRef.current.value = '';

    if (ehPagamento) {
      if (resultado.whatsAppEnviado) {
        setFeedbackToast(`🎉 Tarefa concluída! Guia enviada via robô do WhatsApp para ${nomeCli}.`);
        setTimeout(() => setFeedbackToast(null), 5000);
      } else {
        // Prioriza SEMPRE o WhatsApp principal cadastrado no perfil da empresa
        const telDest = cliente?.whatsapp || cliente?.telefone || resultado.telefoneDestinatario || '';
        setFallbackTelefoneInput(telDest);
        setModalWhatsAppFallback({
          clienteNome: nomeCli,
          telefone: telDest,
          mensagem: resultado.mensagemTexto || '',
          fallbackUrl: resultado.fallbackWhatsAppWebUrl || '',
          linkPortalGuia: resultado.linkPortalGuia,
          motivo: resultado.erroWhats || 'Robô da Evolution API offline (HTTP 404 no Railway)'
        });
      }
    } else {
      setFeedbackToast(`✅ Tarefa concluída com sucesso! (Modo Clean: movida para concluídas)`);
      setTimeout(() => setFeedbackToast(null), 5000);
    }
  };

  // Confirmar Prorrogação
  const handleConfirmarProrrogacao = (e: React.FormEvent) => {
    e.preventDefault();
    if (!prorrogarModalTarefa || !novoPrazo || !motivoProrrogacao.trim()) return;

    prorrogarTarefa(prorrogarModalTarefa.id, novoPrazo, motivoProrrogacao.trim());
    setProrrogarModalTarefa(null);
    setNovoPrazo('');
    setMotivoProrrogacao('');
    setFeedbackToast('📌 Prazo prorrogado e auditoria registrada com sucesso!');
    setTimeout(() => setFeedbackToast(null), 4000);
  };

  // Salvar Comentário (Balãozinho Verde)
  const handleSalvarComentario = (e: React.FormEvent) => {
    e.preventDefault();
    if (!comentarioModalTarefa || !novoComentarioTexto.trim()) return;

    adicionarComentarioTarefa(comentarioModalTarefa.id, novoComentarioAutor, novoComentarioTexto.trim());
    
    // Atualiza a referência do modal aberto para refletir o novo comentário na hora
    const tarefaAtualizada = tarefas.find(t => t.id === comentarioModalTarefa.id);
    if (tarefaAtualizada) {
      setComentarioModalTarefa({
        ...tarefaAtualizada,
        comentarios_lista: [
          {
            id: `temp-${Date.now()}`,
            autor: novoComentarioAutor,
            data: 'Agora',
            texto: novoComentarioTexto.trim()
          },
          ...(tarefaAtualizada.comentarios_lista || [])
        ]
      });
    }

    setNovoComentarioTexto('');
    setFeedbackToast('💬 Comentário adicionado à tarefa!');
    setTimeout(() => setFeedbackToast(null), 3000);
  };

  return (
    <div className="space-y-6">
      {/* Toast Feedback */}
      {feedbackToast && (
        <div className="bg-emerald-900 text-white px-5 py-3 rounded-2xl shadow-lg border border-emerald-700 flex items-center justify-between animate-in fade-in slide-in-from-top duration-300">
          <div className="flex items-center gap-3">
            <Sparkles className="w-5 h-5 text-brand-green" />
            <p className="text-xs font-semibold">{feedbackToast}</p>
          </div>
          <button onClick={() => setFeedbackToast(null)} className="text-emerald-300 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 1. SELETOR & CONTROLE DE COMPETÊNCIA */}
      <div className="bg-white p-5 rounded-3xl border border-slate-200/90 shadow-subtle flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        {/* Navegador de Mês/Competência */}
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex items-center p-1 rounded-2xl bg-slate-100 border border-slate-200">
            <button
              onClick={() => handleMudarMes('anterior')}
              title="Competência Anterior"
              className="p-2 rounded-xl text-slate-600 hover:bg-white hover:text-slate-900 transition-all shadow-sm"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <div className="px-4 py-1 flex items-center gap-2">
              <Calendar className="w-4 h-4 text-brand-blue" />
              <span className="font-extrabold text-sm text-slate-900">
                {competenciaSelecionada === 'todas'
                  ? 'Todas as Competências'
                  : `Competência ${competenciaSelecionada}`}
              </span>
            </div>

            <button
              onClick={() => handleMudarMes('proximo')}
              title="Próxima Competência"
              className="p-2 rounded-xl text-slate-600 hover:bg-white hover:text-slate-900 transition-all shadow-sm"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* Dropdown de Competências Existentes */}
          <select
            value={competenciaSelecionada}
            onChange={e => handleSelecionarCompetencia(e.target.value)}
            className="text-xs rounded-xl border border-slate-200 px-3 py-2.5 bg-white text-slate-800 font-bold focus:ring-2 focus:ring-brand-blue/20"
          >
            <option value="todas">Ver Todas as Competências ({tarefas.length})</option>
            {competenciasDisponiveis.map(c => {
              const qtd = tarefas.filter(t => t.competencia === c).length;
              return (
                <option key={c} value={c}>
                  {c} ({qtd} obrigações)
                </option>
              );
            })}
          </select>
        </div>

        {/* Barra de Progresso e Replicação */}
        <div className="flex items-center gap-4 flex-wrap">
          {competenciaSelecionada !== 'todas' && (
            <div className="min-w-[190px]">
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="text-slate-500 font-medium">Progresso da Competência:</span>
                <span className="font-bold text-slate-900">{taxaConclusaoComp}%</span>
              </div>
              <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
                <div
                  className="bg-brand-green h-full rounded-full transition-all duration-500"
                  style={{ width: `${taxaConclusaoComp}%` }}
                />
              </div>
            </div>
          )}

          {competenciaSelecionada !== 'todas' && (
            <button
              onClick={handleReplicarProximaCompetencia}
              title="Gera automaticamente todas as obrigações para o próximo mês"
              className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-semibold transition-all shadow-sm"
            >
              <Copy className="w-3.5 h-3.5 text-brand-blue" />
              <span>Gerar Próxima Competência</span>
            </button>
          )}

          <button
            onClick={() => {
              const comp = competenciaSelecionada === 'todas' ? obterCompetenciaAtual() : competenciaSelecionada;
              const res = gerarTarefasRecorrentesCarteira(comp);
              if (res.totalCriadas > 0) {
                setFeedbackToast(`⚡ ${res.totalCriadas} tarefa(s) gerada(s) da carteira de empresas para ${comp}!`);
              } else {
                setFeedbackToast(`ℹ️ Todas as tarefas das empresas já estão lançadas para ${comp}.`);
              }
              setTimeout(() => setFeedbackToast(null), 4000);
            }}
            title="Gera automaticamente todas as obrigações cadastradas em cada empresa para esta competência"
            className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 text-xs font-semibold transition-all shadow-sm"
          >
            <Sparkles className="w-3.5 h-3.5 text-purple-600" />
            <span>Gerar Tarefas da Carteira</span>
          </button>

          <button
            onClick={() => {
              const res = gerarTarefasAteJaneiro2027();
              if (res.totalCriadas > 0) {
                setFeedbackToast(`⚡ Sucesso! ${res.totalCriadas} tarefa(s) gerada(s) até Janeiro/2027 para todas as empresas!`);
              } else {
                setFeedbackToast(`ℹ️ Nenhuma nova tarefa a ser gerada até Janeiro/2027. Adicione tarefas às empresas.`);
              }
              setTimeout(() => setFeedbackToast(null), 4000);
            }}
            title="Gera todas as obrigações ativas das empresas para 11/2026, 12/2026 e 01/2027"
            className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-all shadow-sm"
          >
            <Calendar className="w-3.5 h-3.5 text-white" />
            <span>Lançar até Jan/2027</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const res = padronizarResponsaveisCarteira();
              setFeedbackToast(`⚡ Responsáveis padronizados com sucesso! Fiscal → Guilherme | Pessoal/RH → Ygor (${res.totalAlteradas} ajustadas).`);
              setTimeout(() => setFeedbackToast(null), 4000);
            }}
            title="Atualiza todas as tarefas: Fiscal para Guilherme e Pessoal/RH para Ygor"
            className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-blue-50 hover:bg-blue-100 text-brand-blue border border-blue-200 text-xs font-bold transition-all shadow-sm"
          >
            <Users className="w-3.5 h-3.5 text-brand-blue" />
            <span>Padronizar Responsáveis</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (window.confirm('Deseja restaurar as tarefas padrão da carteira que possam estar faltando? Suas alterações existentes serão preservadas.')) {
                const res = restaurarTarefasPadraoCarteira();
                setFeedbackToast(`🔄 Restauração concluída com sucesso! ${res.totalRestauradas} tarefa(s) adicionada(s) ou atualizada(s).`);
                setTimeout(() => setFeedbackToast(null), 4000);
              }
            }}
            title="Restaura tarefas padrão e garante que nenhuma tarefa seja perdida"
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 text-xs font-semibold transition-all shadow-sm"
          >
            <RotateCcw className="w-3.5 h-3.5 text-slate-600" />
            <span>Restaurar Base</span>
          </button>
        </div>
      </div>

      {/* 2. CARDS DE MÉTRICAS */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-subtle flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              {competenciaSelecionada === 'todas' ? 'Total Geral' : `Total na Comp. ${competenciaSelecionada}`}
            </p>
            <p className="text-2xl font-bold text-slate-900 mt-1">{totalNaComp}</p>
            <p className="text-[11px] text-slate-500 mt-1">Obrigações cadastradas</p>
          </div>
          <div className="w-11 h-11 rounded-xl bg-blue-50 text-brand-blue flex items-center justify-center">
            <CheckSquare className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-subtle flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Na Fila (A Fazer)</p>
            <p className="text-2xl font-bold text-slate-900 mt-1">{pendentesNaComp}</p>
            <p className="text-[11px] text-slate-500 mt-1">Aguardando entrega</p>
          </div>
          <div className="w-11 h-11 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
            <Clock className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-subtle flex items-center justify-between">
          <div>
            <div className="flex items-center gap-1.5">
              <Flame className="w-4 h-4 text-red-500" />
              <p className="text-xs font-semibold text-red-600 uppercase tracking-wider">Risco de Atraso / Multa</p>
            </div>
            <p className="text-2xl font-bold text-red-600 mt-1">{atrasadasNaComp}</p>
            <p className="text-[11px] text-slate-500 mt-1">Prazo legal ultrapassado</p>
          </div>
          <div className="w-11 h-11 rounded-xl bg-red-50 text-red-600 flex items-center justify-center">
            <AlertCircle className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-subtle flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-emerald-700 uppercase tracking-wider">Concluídas</p>
            <p className="text-2xl font-bold text-brand-green mt-1">{concluidasNaComp}</p>
            <p className="text-[11px] text-emerald-600 mt-1">{taxaConclusaoComp}% de conformidade</p>
          </div>
          <div className="w-11 h-11 rounded-xl bg-emerald-50 text-brand-green flex items-center justify-center">
            <CheckCircle2 className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* 3. BARRA DE FILTROS & VISUALIZAÇÃO KANBAN / LISTA */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-subtle flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        {/* Campo de Busca */}
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Buscar por obrigação, cliente ou responsável..."
            value={filtroBusca}
            onChange={e => setFiltroBusca(e.target.value)}
            className="w-full pl-9 pr-4 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-blue/20"
          />
        </div>

        {/* Filtros Dropdowns, Filtro Empresa e Modo Clean */}
        <div className="flex items-center gap-2 flex-wrap">
          {/* NOVO: Filtro por Empresa */}
          <select
            value={filtroEmpresa}
            onChange={e => setFiltroEmpresa(e.target.value)}
            className="text-xs rounded-xl border border-slate-200 px-3 py-2 bg-white text-slate-800 font-semibold max-w-[200px]"
            title="Filtrar por Empresa"
          >
            <option value="todos">🏢 Todas as Empresas ({clientes.length})</option>
            {clientes.map(c => (
              <option key={c.id} value={c.id}>
                {c.nome}
              </option>
            ))}
          </select>

          {/* Filtro Status */}
          <select
            value={filtroStatus}
            onChange={e => setFiltroStatus(e.target.value)}
            className="text-xs rounded-xl border border-slate-200 px-3 py-2 bg-white text-slate-700 font-medium"
          >
            <option value="todos">Status: Ativas</option>
            <option value="Pendente">Pendentes</option>
            <option value="Em Andamento">Em Andamento</option>
            <option value="Atrasada">Atrasadas</option>
            <option value="Concluída">Apenas Concluídas</option>
          </select>

          {/* Filtro Departamento */}
          <select
            value={filtroDepto}
            onChange={e => setFiltroDepto(e.target.value)}
            className="text-xs rounded-xl border border-slate-200 px-3 py-2 bg-white text-slate-700 font-medium"
          >
            <option value="todos">Todos os Setores</option>
            <option value="Fiscal">Fiscal</option>
            <option value="Contábil">Contábil</option>
            <option value="Pessoal">Pessoal / RH</option>
            <option value="Financeiro">Financeiro / BPO</option>
            <option value="Outros">Outros</option>
          </select>

          {/* Toggle Clean UI - Exibir/Ocultar Concluídas */}
          <button
            onClick={() => {
              const novo = !exibirConcluidas;
              setExibirConcluidas(novo);
              try {
                localStorage.setItem('gestup_exibir_concluidas', String(novo));
              } catch {}
            }}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition-all ${
              exibirConcluidas
                ? 'bg-emerald-50 text-emerald-800 border-emerald-300 shadow-sm'
                : 'bg-slate-50 text-slate-600 hover:bg-slate-100 border-slate-200'
            }`}
            title={exibirConcluidas ? 'Ocultar tarefas já finalizadas' : 'Exibir tarefas concluídas'}
          >
            {exibirConcluidas ? (
              <>
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                <span>Concluídas Visíveis ({totalConcluidasNaCompetencia})</span>
              </>
            ) : (
              <>
                <Eye className="w-3.5 h-3.5 text-slate-400" />
                <span>Mostrar Concluídas ({totalConcluidasNaCompetencia})</span>
              </>
            )}
          </button>

          {/* NOVO: Botão Alternador Modo Lista vs. Modo Kanban */}
          <div className="flex items-center p-0.5 rounded-xl bg-slate-100 border border-slate-200 shadow-inner">
            <button
              onClick={() => setViewMode('lista')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                viewMode === 'lista'
                  ? 'bg-white text-brand-blue shadow-sm'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
              title="Visualização em Lista / Tabela"
            >
              <List className="w-3.5 h-3.5" />
              <span>Lista</span>
            </button>
            <button
              onClick={() => setViewMode('kanban')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                viewMode === 'kanban'
                  ? 'bg-white text-brand-blue shadow-sm'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
              title="Visualização em Quadro Kanban"
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>Kanban</span>
            </button>
          </div>
        </div>
      </div>

      {/* AVISO DO MODO CLEAN: Se houver concluídas ocultas e exibirConcluidas estiver falso */}
      {!exibirConcluidas && totalConcluidasNaCompetencia > 0 && filtroStatus === 'todos' && (
        <div className="bg-slate-50 border border-slate-200/80 px-4 py-2 rounded-xl flex items-center justify-between text-xs text-slate-500">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-brand-green" />
            <span>
              <strong>Visão Clean ativa:</strong> {totalConcluidasNaCompetencia} tarefas concluídas foram ocultadas da tela para facilitar seu foco.
            </span>
          </div>
          <button
            onClick={() => setExibirConcluidas(true)}
            className="text-brand-blue font-semibold hover:underline flex items-center gap-1"
          >
            <span>Exibir todas</span>
            <Eye className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 4. CONTEÚDO: MODO LISTA OU MODO KANBAN */}
      {viewMode === 'lista' ? (
        /* VISÃO LISTA / TABELA */
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-subtle overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 font-semibold uppercase tracking-wider text-[10px]">
                <tr>
                  <th className="px-5 py-3.5">Obrigação & Cliente</th>
                  <th className="px-4 py-3.5">Competência</th>
                  <th className="px-4 py-3.5">Setor</th>
                  <th className="px-4 py-3.5">Responsável</th>
                  <th className="px-4 py-3.5">Prazo Meta</th>
                  <th className="px-4 py-3.5">Prazo Legal</th>
                  <th className="px-4 py-3.5">Status</th>
                  <th className="px-5 py-3.5 text-right">Ações Inteligentes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {tarefasFiltradas.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-5 py-10 text-center text-slate-400">
                      Nenhuma tarefa encontrada com os filtros selecionados.
                      {!exibirConcluidas && totalConcluidasNaCompetencia > 0 && (
                        <p className="mt-1 text-xs text-brand-blue cursor-pointer underline" onClick={() => setExibirConcluidas(true)}>
                          Clique aqui para exibir as {totalConcluidasNaCompetencia} tarefas concluídas desta competência.
                        </p>
                      )}
                    </td>
                  </tr>
                ) : (
                  tarefasFiltradas.map(tarefa => {
                    const isAtrasada = tarefa.status === 'Atrasada';
                    const numComentarios = tarefa.comentarios_lista?.length || 0;
                    return (
                      <tr
                        key={tarefa.id}
                        className={`hover:bg-slate-50/70 transition-colors ${
                          isAtrasada ? 'bg-red-50/30' : ''
                        }`}
                      >
                        {/* Tarefa & Cliente */}
                        <td className="px-5 py-4">
                          <div>
                            <span className="font-semibold text-slate-900 hover:text-brand-blue cursor-pointer">
                              {tarefa.titulo}
                            </span>
                            <div className="flex items-center gap-2 mt-0.5 text-slate-500 text-[11px]">
                              <span className="flex items-center gap-1 font-medium text-slate-700">
                                <Building className="w-3 h-3 text-slate-400" />
                                {tarefa.cliente_nome}
                              </span>
                              {/* NOVO: Badge Interativo de Gestão de Processos */}
                              {tarefa.eh_processo && (
                                <button
                                  onClick={() => setProcessoModalTarefa(tarefa)}
                                  className="bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-[9px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1 transition-all"
                                  title="Abrir Gestão de Processos e Etapas"
                                >
                                  <Layers className="w-2.5 h-2.5 text-indigo-600" />
                                  <span>Processo ({tarefa.etapas_processo?.filter(e => e.concluida).length || 0}/{tarefa.etapas_processo?.length || 0})</span>
                                </button>
                              )}
                              {tarefa.prorrogacoes_count ? (
                                <span className="bg-amber-100 text-amber-800 text-[9px] font-bold px-1.5 py-0.2 rounded-full">
                                  {tarefa.prorrogacoes_count}x prorrogada
                                </span>
                              ) : null}
                              {tarefa.eh_pagamento && tarefa.guia_pagamento && (
                                <span className="bg-emerald-100 text-emerald-800 text-[9px] font-bold px-1.5 py-0.2 rounded-full flex items-center gap-0.5">
                                  <FileText className="w-2.5 h-2.5" />
                                  Guia Anexa
                                </span>
                              )}
                            </div>
                          </div>
                        </td>

                        {/* Competência */}
                        <td className="px-4 py-4">
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-brand-blue border border-blue-200">
                            {tarefa.competencia || obterCompetenciaAtual()}
                          </span>
                        </td>

                        {/* Setor */}
                        <td className="px-4 py-4">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                              tarefa.categoria === 'Fiscal'
                                ? 'bg-purple-100 text-purple-700'
                                : tarefa.categoria === 'Contábil'
                                ? 'bg-blue-100 text-blue-700'
                                : tarefa.categoria === 'Pessoal' || tarefa.categoria === 'Pessoal/RH'
                                ? 'bg-green-100 text-green-700'
                                : 'bg-orange-100 text-orange-700'
                            }`}
                          >
                            {tarefa.categoria}
                          </span>
                        </td>

                        {/* Responsável */}
                        <td className="px-4 py-4">
                          <div className="flex items-center gap-1.5 text-slate-700 font-medium">
                            <div className="w-5 h-5 rounded-full bg-slate-200 text-[10px] font-bold flex items-center justify-center text-slate-700">
                              {tarefa.responsavel.charAt(0)}
                            </div>
                            <span>{tarefa.responsavel}</span>
                          </div>
                        </td>

                        {/* Prazo Meta */}
                        <td className="px-4 py-4">
                          <div className="flex items-center gap-1 font-semibold text-slate-800">
                            <Calendar className="w-3.5 h-3.5 text-slate-400" />
                            <span>{tarefa.data_prazo_meta}</span>
                          </div>
                        </td>

                        {/* Prazo Legal */}
                        <td className="px-4 py-4">
                          <div className="flex items-center gap-1">
                            <AlertCircle
                              className={`w-3.5 h-3.5 ${
                                isAtrasada ? 'text-red-500' : 'text-slate-400'
                              }`}
                            />
                            <span
                              className={`font-semibold ${
                                isAtrasada ? 'text-red-600' : 'text-slate-600'
                              }`}
                            >
                              {tarefa.data_prazo_legal}
                            </span>
                          </div>
                        </td>

                        {/* Status */}
                        <td className="px-4 py-4">
                          <span
                            className={`px-2.5 py-1 rounded-full text-[10px] font-bold ${
                              tarefa.status === 'Concluída'
                                ? 'bg-emerald-50 text-brand-green border border-emerald-200'
                                : tarefa.status === 'Atrasada'
                                ? 'bg-red-50 text-red-600 border border-red-200'
                                : tarefa.status === 'Aguardando Envio'
                                ? 'bg-amber-50 text-amber-800 border border-amber-300'
                                : tarefa.status === 'Em Andamento'
                                ? 'bg-blue-50 text-brand-blue border border-blue-200'
                                : 'bg-slate-100 text-slate-600 border border-slate-200'
                            }`}
                          >
                            {tarefa.status}
                          </span>
                        </td>

                        {/* Ações Inteligentes */}
                        <td className="px-5 py-4 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            {/* NOVO: Gestão de Processos & Etapas */}
                            <button
                              onClick={() => {
                                if (!tarefa.eh_processo) {
                                  toggleProcessoTarefa(tarefa.id, true);
                                }
                                setProcessoModalTarefa(tarefa);
                              }}
                              title={tarefa.eh_processo ? "Gerenciar Etapas e Cobrança do Processo" : "Habilitar Gestão de Processos nesta Tarefa"}
                              className={`p-1.5 rounded-lg border flex items-center gap-1 transition-all ${
                                tarefa.eh_processo
                                  ? 'bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border-indigo-200 font-bold'
                                  : 'bg-slate-50 hover:bg-slate-100 text-slate-400 border-slate-200'
                              }`}
                            >
                              <Layers className="w-3.5 h-3.5 text-indigo-600" />
                              {tarefa.eh_processo && tarefa.etapas_processo && (
                                <span className="text-[10px] text-indigo-700">
                                  {tarefa.etapas_processo.filter(e => e.concluida).length}/{tarefa.etapas_processo.length}
                                </span>
                              )}
                            </button>

                            {/* NOVO: Botãozinho com Balão Verde de Comentários */}
                            <button
                              onClick={() => {
                                setComentarioModalTarefa(tarefa);
                                setNovoComentarioTexto('');
                              }}
                              title="Comentários e Observações da Tarefa"
                              className={`p-1.5 rounded-lg border flex items-center gap-1 transition-all ${
                                numComentarios > 0
                                  ? 'bg-emerald-100 text-emerald-800 border-emerald-300 font-bold'
                                  : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200'
                              }`}
                            >
                              <MessageSquare className="w-3.5 h-3.5 text-emerald-600" />
                              {numComentarios > 0 && (
                                <span className="text-[10px]">{numComentarios}</span>
                              )}
                            </button>

                            {/* Prorrogar Prazo */}
                            {tarefa.status !== 'Concluída' && (
                              <button
                                onClick={() => {
                                  setProrrogarModalTarefa(tarefa);
                                  setNovoPrazo(tarefa.data_prazo_meta);
                                }}
                                title="Prorrogar Prazo Meta com Justificativa"
                                className="p-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 transition-all"
                              >
                                <History className="w-3.5 h-3.5" />
                              </button>
                            )}

                            {/* NOVO: Concluir com Guia de Pagamento & Disparo Automático */}
                            {tarefa.status !== 'Concluída' ? (
                              <button
                                onClick={() => handleIniciarConclusao(tarefa)}
                                title="Concluir Tarefa e Enviar Guia"
                                className="p-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-brand-blue border border-blue-200 transition-all font-semibold flex items-center gap-1"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                              </button>
                            ) : null}

                            {/* Excluir */}
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                if (window.confirm(`Deseja excluir a tarefa "${tarefa.titulo}" da competência ${tarefa.competencia}?`)) {
                                  deleteTarefa(tarefa.id);
                                  setFeedbackToast(`🗑️ Tarefa "${tarefa.titulo}" excluída com sucesso.`);
                                  setTimeout(() => setFeedbackToast(null), 3000);
                                }
                              }}
                              title="Excluir Tarefa"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-all cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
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
      ) : (
        /* VISÃO MODO KANBAN */
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {(['Pendente', 'Em Andamento', 'Atrasada', 'Concluída'] as StatusTarefa[]).map(statusCol => {
            const colTarefas = tarefasFiltradas.filter(t => t.status === statusCol);
            
            // Estilização do cabeçalho da coluna
            const corHeader =
              statusCol === 'Pendente'
                ? 'bg-amber-50 border-amber-200 text-amber-800'
                : statusCol === 'Em Andamento'
                ? 'bg-blue-50 border-blue-200 text-blue-800'
                : statusCol === 'Atrasada'
                ? 'bg-red-50 border-red-200 text-red-800'
                : 'bg-emerald-50 border-emerald-200 text-emerald-800';

            return (
              <div
                key={statusCol}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  const tarefaId = e.dataTransfer.getData('text/plain');
                  if (tarefaId) {
                    if (statusCol === 'Concluída') {
                      const t = tarefas.find(x => x.id === tarefaId);
                      if (t) handleIniciarConclusao(t);
                    } else {
                      moverTarefaStatus(tarefaId, statusCol);
                    }
                  }
                }}
                className="bg-slate-100/70 p-3.5 rounded-2xl border border-slate-200 flex flex-col min-h-[500px] transition-all hover:border-brand-blue/40"
              >
                {/* Header da Coluna */}
                <div className={`flex items-center justify-between px-3 py-2 rounded-xl border mb-3 ${corHeader}`}>
                  <span className="font-bold text-xs uppercase tracking-wider">{statusCol}</span>
                  <span className="bg-white text-slate-700 text-[11px] font-bold px-2 py-0.5 rounded-full border border-slate-200 shadow-xs">
                    {colTarefas.length}
                  </span>
                </div>

                {/* Lista de Cards da Coluna */}
                <div className="space-y-3 flex-1 overflow-y-auto">
                  {colTarefas.length === 0 ? (
                    <div className="p-4 text-center border-2 border-dashed border-slate-200 rounded-xl text-slate-400 text-xs">
                      {statusCol === 'Concluída' && !exibirConcluidas
                        ? 'Concluídas ocultas (Modo Clean)'
                        : 'Nenhuma tarefa'}
                    </div>
                  ) : (
                    colTarefas.map(tarefa => {
                      const numComentarios = tarefa.comentarios_lista?.length || 0;
                      return (
                        <div
                          key={tarefa.id}
                          draggable
                          onDragStart={(e) => {
                            e.dataTransfer.setData('text/plain', tarefa.id);
                          }}
                          className="bg-white p-4 rounded-xl border border-slate-200/90 shadow-subtle hover:shadow-card transition-all flex flex-col justify-between gap-3 cursor-grab active:cursor-grabbing hover:border-brand-blue/60"
                        >
                          <div>
                            {/* Badges de Topo */}
                            <div className="flex items-center justify-between gap-2 mb-2">
                              <span
                                className={`px-2 py-0.5 rounded text-[9px] font-bold uppercase ${
                                  tarefa.categoria === 'Fiscal'
                                    ? 'bg-purple-100 text-purple-700'
                                    : tarefa.categoria === 'Contábil'
                                    ? 'bg-blue-100 text-blue-700'
                                    : 'bg-orange-100 text-orange-700'
                                }`}
                              >
                                {tarefa.categoria}
                              </span>
                              <span className="text-[10px] text-brand-blue font-bold bg-blue-50 border border-blue-200 px-1.5 py-0.5 rounded">
                                {tarefa.competencia}
                              </span>
                            </div>

                            {/* Título & Empresa */}
                            <h4 className="font-bold text-xs text-slate-900 leading-snug">
                              {tarefa.titulo}
                            </h4>
                            <div className="flex items-center gap-1 text-[11px] font-semibold text-slate-600 mt-1.5">
                              <Building className="w-3 h-3 text-slate-400" />
                              <span className="truncate">{tarefa.cliente_nome}</span>
                            </div>

                            {/* Prazos */}
                            <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-[11px]">
                              <div className="text-slate-600">
                                <span className="text-slate-400 text-[10px] block">Prazo Meta</span>
                                <span className="font-semibold">{tarefa.data_prazo_meta}</span>
                              </div>
                              <div className="text-right">
                                <span className="text-slate-400 text-[10px] block">Prazo Legal</span>
                                <span className={`font-semibold ${tarefa.status === 'Atrasada' ? 'text-red-600' : 'text-slate-700'}`}>
                                  {tarefa.data_prazo_legal}
                                </span>
                              </div>
                            </div>

                            {/* NOVO: Bloco de Gestão de Processos no Card do Kanban */}
                            {tarefa.eh_processo && (
                              <div className="mt-2.5 p-2 bg-indigo-50/80 rounded-xl border border-indigo-200">
                                <div className="flex items-center justify-between text-[10px] font-bold text-indigo-950 mb-1">
                                  <span className="flex items-center gap-1">
                                    <Layers className="w-3 h-3 text-indigo-600" />
                                    Processo
                                  </span>
                                  <span>
                                    {tarefa.etapas_processo?.filter(e => e.concluida).length || 0}/{tarefa.etapas_processo?.length || 0} concluídas
                                  </span>
                                </div>
                                <div className="w-full bg-indigo-200 rounded-full h-1.5 overflow-hidden">
                                  <div
                                    className="bg-indigo-600 h-1.5 rounded-full transition-all"
                                    style={{
                                      width: `${(tarefa.etapas_processo && tarefa.etapas_processo.length > 0)
                                        ? (tarefa.etapas_processo.filter(e => e.concluida).length / tarefa.etapas_processo.length) * 100
                                        : 0}%`
                                    }}
                                  />
                                </div>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setProcessoModalTarefa(tarefa);
                                  }}
                                  className="mt-1.5 w-full py-0.5 text-center text-[10px] font-bold text-indigo-700 hover:text-indigo-900 hover:bg-indigo-100 rounded-lg transition-all"
                                >
                                  Etapas & Cobrança WhatsApp ➔
                                </button>
                              </div>
                            )}
                          </div>

                          {/* Rodapé do Card com Ações */}
                          <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
                            <span className="text-[10px] font-medium text-slate-500 truncate max-w-[85px]">
                              {tarefa.responsavel}
                            </span>

                            <div className="flex items-center gap-1">
                              {/* NOVO: Ação de Processo */}
                              <button
                                type="button"
                                onClick={() => {
                                  if (!tarefa.eh_processo) toggleProcessoTarefa(tarefa.id, true);
                                  setProcessoModalTarefa(tarefa);
                                }}
                                title={tarefa.eh_processo ? "Gerenciar Etapas e Cobrança" : "Habilitar Processo"}
                                className={`p-1.5 rounded-lg border transition-all ${
                                  tarefa.eh_processo
                                    ? 'bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border-indigo-200 font-bold'
                                    : 'bg-slate-50 hover:bg-slate-100 text-slate-400 border-slate-200'
                                }`}
                              >
                                <Layers className="w-3 h-3 text-indigo-600" />
                              </button>
                              {/* Botão de Comentários (Balão Verde) */}
                              <button
                                onClick={() => {
                                  setComentarioModalTarefa(tarefa);
                                  setNovoComentarioTexto('');
                                }}
                                title="Comentários / Observações"
                                className={`p-1.5 rounded-lg border flex items-center gap-1 transition-all ${
                                  numComentarios > 0
                                    ? 'bg-emerald-100 text-emerald-800 border-emerald-300 font-bold'
                                    : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200'
                                }`}
                              >
                                <MessageSquare className="w-3 h-3 text-emerald-600" />
                                {numComentarios > 0 && (
                                  <span className="text-[9px]">{numComentarios}</span>
                                )}
                              </button>

                              {/* Mover status ou Concluir */}
                              {tarefa.status !== 'Concluída' ? (
                                <button
                                  onClick={() => handleIniciarConclusao(tarefa)}
                                  className="p-1.5 rounded-lg bg-blue-50 text-brand-blue hover:bg-blue-100 border border-blue-200 transition-all font-semibold"
                                  title="Concluir Tarefa com Guia"
                                >
                                  <CheckCircle2 className="w-3 h-3" />
                                </button>
                              ) : null}

                              {/* Excluir Tarefa no Kanban */}
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (window.confirm(`Deseja excluir a tarefa "${tarefa.titulo}" da competência ${tarefa.competencia}?`)) {
                                    deleteTarefa(tarefa.id);
                                    setFeedbackToast(`🗑️ Tarefa "${tarefa.titulo}" excluída com sucesso.`);
                                    setTimeout(() => setFeedbackToast(null), 3000);
                                  }
                                }}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-all cursor-pointer"
                                title="Excluir Tarefa"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* 5. MODAL INTELIGENTE DE CONCLUSÃO COM GUIA DE PAGAMENTO */}
      {concluirModalTarefa && (() => {
        const modeloCorrespondente = obterModeloMensagemParaTarefa(concluirModalTarefa);
        const cliModal = clientes.find(c => c.id === concluirModalTarefa.cliente_id);

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-3 sm:p-4 animate-in fade-in">
            <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-lg max-h-[92vh] overflow-y-auto">
              <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-blue-50/50 sticky top-0 bg-white/95 backdrop-blur-xs z-10">
                <div className="flex items-center gap-2 text-slate-900 font-bold text-sm">
                  <CheckCircle2 className="w-5 h-5 text-brand-blue" />
                  <span>Concluir Tarefa & Emissão de Guia</span>
                </div>
                <button
                  type="button"
                  onClick={() => setConcluirModalTarefa(null)}
                  className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleConfirmarConclusao} className="p-4 sm:p-6 space-y-4 text-xs">
                {/* Identificação da Tarefa */}
                <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200">
                  <p className="font-bold text-slate-900 text-sm">{concluirModalTarefa.titulo}</p>
                  <div className="flex items-center gap-3 text-slate-500 mt-1 flex-wrap">
                    <span>🏢 {concluirModalTarefa.cliente_nome}</span>
                    <span>🗓️ Comp: {concluirModalTarefa.competencia}</span>
                  </div>
                </div>

                {/* Pergunta Obrigatória: É algo para pagamento? */}
                <div>
                  <label className="block font-bold text-slate-800 text-xs mb-2">
                    Esta tarefa envolve Guia para Pagamento (Tributo, DAS, DARF, Boleto, GPS)?
                  </label>
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => setConcluirEhPagamento('sim')}
                      className={`p-3 rounded-2xl border text-center transition-all ${
                        concluirEhPagamento === 'sim'
                          ? 'bg-blue-50 border-brand-blue text-brand-blue font-bold shadow-sm'
                          : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <span className="block text-sm">💰 SIM</span>
                      <span className="text-[10px] font-normal text-slate-500">Gera Guia para o Cliente</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setConcluirEhPagamento('nao')}
                      className={`p-3 rounded-2xl border text-center transition-all ${
                        concluirEhPagamento === 'nao'
                          ? 'bg-slate-100 border-slate-400 text-slate-900 font-bold shadow-sm'
                          : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <span className="block text-sm">📋 NÃO</span>
                      <span className="text-[10px] font-normal text-slate-500">Apenas obrigação interna</span>
                    </button>
                  </div>
                </div>

                {/* Se for SIM: Campos da Guia Obrigatória */}
                {concluirEhPagamento === 'sim' && (
                  <div className="p-4 bg-emerald-50/50 rounded-2xl border border-emerald-200 space-y-3.5 animate-in fade-in">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">
                          Data de Vencimento da Guia *
                        </label>
                        <input
                          type="date"
                          required
                          value={concluirDataVencimento}
                          onChange={e => setConcluirDataVencimento(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-semibold text-slate-800"
                        />
                      </div>

                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">
                          Valor a Pagar (R$)
                        </label>
                        <input
                          type="text"
                          placeholder="Ex: 1.450,80"
                          value={concluirValor}
                          onChange={e => setConcluirValor(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                        />
                      </div>
                    </div>

                    {/* Anexo Real da Guia (Input File Interativo) */}
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="font-semibold text-slate-700">
                          Documento da Guia para Pagamento (PDF) *
                        </label>
                        <span className="text-[10px] text-slate-400">PDF, Imagens ou Documentos</span>
                      </div>

                      {/* Input de arquivo real oculto */}
                      <input
                        type="file"
                        ref={guiaFileInputRef}
                        accept="application/pdf,image/*,.doc,.docx,.xml"
                        onChange={e => {
                          const file = e.target.files?.[0];
                          if (file) handleArquivoGuiaChange(file);
                        }}
                        className="hidden"
                      />

                      {/* Box interativo de upload */}
                      {concluirArquivoConteudo ? (
                        <div className="p-3 bg-white rounded-2xl border-2 border-emerald-400 flex items-center justify-between gap-3 shadow-xs">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                              <FileText className="w-5 h-5" />
                            </div>
                            <div className="min-w-0">
                              <p className="font-bold text-slate-900 text-xs truncate">{concluirArquivoNome}</p>
                              <div className="flex items-center gap-2 text-[10px] text-slate-500">
                                <span>Tamanho: {concluirArquivoTamanho}</span>
                                <span className="text-emerald-600 font-bold flex items-center gap-0.5">
                                  <Check className="w-3 h-3" /> Arquivo Carregado
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => guiaFileInputRef.current?.click()}
                              className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold"
                            >
                              Trocar
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setConcluirArquivoNome('');
                                setConcluirArquivoConteudo('');
                                setConcluirArquivoTamanho('');
                                if (guiaFileInputRef.current) guiaFileInputRef.current.value = '';
                              }}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50"
                              title="Remover anexo"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div
                          onClick={() => guiaFileInputRef.current?.click()}
                          onDragOver={e => { e.preventDefault(); setIsDraggingGuia(true); }}
                          onDragLeave={() => setIsDraggingGuia(false)}
                          onDrop={e => {
                            e.preventDefault();
                            setIsDraggingGuia(false);
                            const file = e.dataTransfer.files?.[0];
                            if (file) handleArquivoGuiaChange(file);
                          }}
                          className={`border-2 border-dashed p-4 rounded-2xl text-center cursor-pointer transition-all ${
                            isDraggingGuia
                              ? 'border-brand-blue bg-blue-50/60'
                              : 'border-emerald-300 bg-white hover:bg-emerald-50/40 hover:border-emerald-400'
                          }`}
                        >
                          <Upload className="w-6 h-6 text-emerald-600 mx-auto mb-1.5" />
                          <p className="font-bold text-slate-900 text-xs">
                            Clique aqui para selecionar a Guia em PDF do seu computador
                          </p>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            {concluirArquivoNome ? `Arquivo sugerido: ${concluirArquivoNome}` : 'Ou arraste o arquivo PDF diretamente aqui'}
                          </p>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              guiaFileInputRef.current?.click();
                            }}
                            className="mt-2.5 px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold rounded-xl shadow-xs transition-all inline-flex items-center gap-1"
                          >
                            <Upload className="w-3 h-3" />
                            <span>Abrir Meus Arquivos</span>
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Preview da Mensagem do WhatsApp Personalizada para Esta Tarefa */}
                    <div className="pt-2 border-t border-emerald-200/80 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-xs text-slate-800 flex items-center gap-1.5">
                          <MessageSquare className="w-3.5 h-3.5 text-brand-green" />
                          <span>Mensagem WhatsApp da Tarefa ({modeloCorrespondente.nome}):</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => setConcluirEditandoMensagem(!concluirEditandoMensagem)}
                          className="text-[11px] font-semibold text-brand-blue hover:underline"
                        >
                          {concluirEditandoMensagem ? 'Visualizar Prévia' : 'Personalizar Texto'}
                        </button>
                      </div>

                      {concluirEditandoMensagem ? (
                        <textarea
                          rows={4}
                          value={concluirMensagemCustom}
                          onChange={e => setConcluirMensagemCustom(e.target.value)}
                          className="w-full p-2.5 rounded-xl border border-slate-300 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-blue bg-white"
                          placeholder="Digite ou ajuste o texto da mensagem para este envio..."
                        />
                      ) : (
                        <div className="p-3 bg-white/95 rounded-xl border border-emerald-200 text-[11px] text-slate-700 whitespace-pre-line leading-relaxed max-h-36 overflow-y-auto font-sans shadow-2xs">
                          {concluirMensagemPreview}
                        </div>
                      )}
                    </div>

                    {/* Detalhamento das Automações que serão disparadas */}
                    <div className="pt-2 border-t border-emerald-200/80 space-y-1.5 text-[11px] text-emerald-950">
                      <div className="flex items-center gap-2">
                        <Mail className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <span>
                          <strong>E-mail Automático:</strong> Enviado com a guia anexa e texto padrão de cobrança.
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <MessageSquare className="w-3.5 h-3.5 text-brand-green shrink-0" />
                        <span>
                          <strong>WhatsApp Automático:</strong> Notificação oficial enviada para: <strong className="text-emerald-800">{cliModal?.whatsapp || cliModal?.telefone || 'Sem WhatsApp'}</strong> (com link no Portal).
                        </span>
                      </div>
                    </div>
                  </div>
                )}

                {/* Botões de Ação */}
                <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setConcluirModalTarefa(null)}
                    className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2.5 rounded-xl bg-brand-green hover:bg-emerald-600 text-white font-bold shadow-sm transition-all"
                  >
                    Confirmar Conclusão & Disparar
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

      {/* MODAL DE FALLBACK DE DISPARO VIA WHATSAPP WEB */}
      {modalWhatsAppFallback && (() => {
        let cleanTel = fallbackTelefoneInput.replace(/\D/g, '');
        if (cleanTel.length === 10 || cleanTel.length === 11) {
          cleanTel = `55${cleanTel}`;
        }
        const linkWhatsAppWeb = cleanTel.length >= 10
          ? `https://api.whatsapp.com/send?phone=${cleanTel}&text=${encodeURIComponent(modalWhatsAppFallback.mensagem)}`
          : '';

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-3 sm:p-4 animate-in fade-in">
            <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden animate-in zoom-in-95 duration-200">
              <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-emerald-50">
                <div className="flex items-center gap-2.5 text-slate-900 font-bold text-sm">
                  <div className="w-8 h-8 rounded-xl bg-emerald-100 text-brand-green flex items-center justify-center">
                    <Smartphone className="w-4 h-4" />
                  </div>
                  <div>
                    <span>Disparo no WhatsApp Web / Desktop</span>
                    <p className="text-[10px] text-slate-500 font-normal">Envio direto para o celular do cliente</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setModalWhatsAppFallback(null)}
                  className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 sm:p-6 space-y-4 text-xs">
                {/* Alerta explicativo */}
                <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <p className="font-bold text-[11px]">Aviso de Envio:</p>
                    <p className="text-[11px] text-amber-800 leading-relaxed">
                      O servidor da Evolution API no Railway está offline (HTTP 404). A tarefa foi concluída e a Guia oficial gerada.
                      Clique no botão abaixo para abrir a mensagem preenchida no WhatsApp Web e enviar ao cliente agora!
                    </p>
                  </div>
                </div>

                {/* Dados do Cliente e Telefone */}
                <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-slate-700">🏢 Empresa / Cliente:</span>
                    <span className="text-xs font-black text-slate-900">{modalWhatsAppFallback.clienteNome}</span>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Número do WhatsApp com DDD:
                    </label>
                    <input
                      type="text"
                      value={fallbackTelefoneInput}
                      onChange={e => setFallbackTelefoneInput(e.target.value)}
                      placeholder="Ex: 19992080639"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white font-mono font-bold text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-green"
                    />
                    {cleanTel.length < 10 && (
                      <p className="text-[10px] text-red-500 mt-1">
                        * Digite o telefone com DDD para abrir a conversa no WhatsApp.
                      </p>
                    )}
                  </div>
                </div>

                {/* Pré-visualização do Balão de WhatsApp */}
                <div className="space-y-1.5">
                  <span className="font-bold text-[11px] text-slate-700">Mensagem Oficial Pronta para Envio:</span>
                  <div className="bg-[#EFEAE2] p-3.5 rounded-2xl border border-slate-200 max-h-44 overflow-y-auto">
                    <div className="bg-[#D9FDD3] text-slate-900 p-3 rounded-xl shadow-2xs text-[11px] whitespace-pre-wrap leading-relaxed">
                      {modalWhatsAppFallback.mensagem}
                    </div>
                  </div>
                </div>

                {/* Ações de Envio e Cópia */}
                <div className="space-y-2 pt-2">
                  <button
                    type="button"
                    disabled={cleanTel.length < 10}
                    onClick={() => {
                      if (linkWhatsAppWeb) {
                        window.open(linkWhatsAppWeb, '_blank');
                        setFeedbackToast('🚀 Abrindo WhatsApp com mensagem preenchida para envio!');
                        setTimeout(() => setFeedbackToast(null), 4000);
                        setModalWhatsAppFallback(null);
                      }
                    }}
                    className={`w-full py-3.5 px-4 rounded-2xl font-black text-xs sm:text-sm flex items-center justify-center gap-2 shadow-md transition-all ${
                      cleanTel.length >= 10
                        ? 'bg-brand-green hover:bg-emerald-600 text-white cursor-pointer active:scale-[0.99]'
                        : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                    }`}
                  >
                    <Smartphone className="w-4 h-4" />
                    <span>Abrir no WhatsApp Web e Enviar Agora</span>
                  </button>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(modalWhatsAppFallback.mensagem);
                        setCopiouMsgFallback(true);
                        setTimeout(() => setCopiouMsgFallback(false), 3000);
                      }}
                      className="py-2 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-bold text-[11px] flex items-center justify-center gap-1.5 transition-all"
                    >
                      {copiouMsgFallback ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-brand-green" />
                          <span>Texto Copiado!</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5 text-slate-500" />
                          <span>Copiar Mensagem</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        if (modalWhatsAppFallback.linkPortalGuia) {
                          navigator.clipboard.writeText(modalWhatsAppFallback.linkPortalGuia);
                          setCopiouLinkFallback(true);
                          setTimeout(() => setCopiouLinkFallback(false), 3000);
                        }
                      }}
                      className="py-2 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-bold text-[11px] flex items-center justify-center gap-1.5 transition-all"
                    >
                      {copiouLinkFallback ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-brand-green" />
                          <span>Link Copiado!</span>
                        </>
                      ) : (
                        <>
                          <ExternalLink className="w-3.5 h-3.5 text-slate-500" />
                          <span>Copiar Link da Guia</span>
                        </>
                      )}
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setModalWhatsAppFallback(null);
                      setActiveTab('whatsapp');
                    }}
                    className="w-full py-2 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs flex items-center justify-center gap-1.5 transition-all"
                  >
                    <Settings2 className="w-3.5 h-3.5 text-slate-500" />
                    <span>Ver Central do WhatsApp / Diagnóstico do Robô</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setModalWhatsAppFallback(null)}
                    className="w-full py-1 text-center text-[11px] font-semibold text-slate-400 hover:text-slate-600"
                  >
                    Fechar (Concluir sem enviar agora)
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* 6. MODAL DE COMENTÁRIOS E OBSERVAÇÕES (BALÃO VERDE) */}
      {comentarioModalTarefa && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4 animate-in fade-in">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden flex flex-col max-h-[85vh]">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-emerald-50/50">
              <div className="flex items-center gap-2 text-emerald-900 font-bold text-sm">
                <MessageSquare className="w-4 h-4 text-emerald-600" />
                <span>Comentários & Observações</span>
              </div>
              <button
                onClick={() => setComentarioModalTarefa(null)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 flex-1 overflow-y-auto space-y-4 text-xs">
              {/* Dados da Tarefa */}
              <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200">
                <p className="font-bold text-slate-900">{comentarioModalTarefa.titulo}</p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Cliente: <strong>{comentarioModalTarefa.cliente_nome}</strong> | Competência: {comentarioModalTarefa.competencia}
                </p>
                {comentarioModalTarefa.observacoes && (
                  <p className="mt-2 text-[11px] text-slate-600 bg-white p-2 rounded-lg border border-slate-200">
                    <strong>Nota da Tarefa:</strong> {comentarioModalTarefa.observacoes}
                  </p>
                )}
              </div>

              {/* Linha do Tempo de Comentários */}
              <div className="space-y-2.5">
                <span className="font-bold text-slate-700 text-xs block">Histórico de Comentários:</span>
                {!comentarioModalTarefa.comentarios_lista || comentarioModalTarefa.comentarios_lista.length === 0 ? (
                  <p className="text-slate-400 italic text-center py-4">Nenhum comentário registrado ainda. Seja o primeiro a comentar!</p>
                ) : (
                  comentarioModalTarefa.comentarios_lista.map(c => (
                    <div key={c.id} className="p-3 bg-emerald-50/40 border border-emerald-100 rounded-2xl space-y-1">
                      <div className="flex items-center justify-between text-[10px] text-emerald-900 font-bold">
                        <span>{c.autor}</span>
                        <span className="text-slate-400 font-normal">{c.data}</span>
                      </div>
                      <p className="text-slate-800 text-xs leading-relaxed">{c.texto}</p>
                    </div>
                  ))
                )}
              </div>

              {/* Formulário para Adicionar Comentário */}
              <form onSubmit={handleSalvarComentario} className="pt-3 border-t border-slate-100 space-y-3">
                <div className="flex items-center justify-between">
                  <label className="font-semibold text-slate-700">Novo Comentário:</label>
                  <select
                    value={novoComentarioAutor}
                    onChange={e => setNovoComentarioAutor(e.target.value)}
                    className="text-[11px] border border-slate-200 rounded-lg px-2 py-1 bg-white"
                  >
                    {colaboradores.map(col => (
                      <option key={col.id} value={col.nome}>{col.nome}</option>
                    ))}
                    <option value="Guilherme (Gestor)">Guilherme (Gestor)</option>
                    <option value="Ygor (Gestor)">Ygor (Gestor)</option>
                  </select>
                </div>

                <textarea
                  required
                  rows={3}
                  placeholder="Escreva uma observação ou atualização sobre esta obrigação..."
                  value={novoComentarioTexto}
                  onChange={e => setNovoComentarioTexto(e.target.value)}
                  className="w-full px-3 py-2 rounded-2xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-300"
                />

                <div className="flex justify-end">
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl bg-brand-green hover:bg-emerald-600 text-white font-semibold flex items-center gap-1.5 shadow-sm"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Adicionar Comentário</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* 7. MODAL: NOVA TAREFA OU PROCESSO */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4 animate-in fade-in">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-2xl overflow-hidden flex flex-col max-h-[92vh]">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-gradient-to-r from-blue-50/70 via-indigo-50/40 to-white">
              <div>
                <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                  {novoTipoExecucao === 'Processo' ? (
                    <>
                      <Layers className="w-4 h-4 text-indigo-600" />
                      <span>Cadastrar Novo Processo com Subtarefas</span>
                    </>
                  ) : (
                    <>
                      <CheckSquare className="w-4 h-4 text-brand-blue" />
                      <span>Cadastrar Nova Obrigação / Tarefa</span>
                    </>
                  )}
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Preencha os dados da obrigação contábil/fiscal e configure regras de execução
                </p>
              </div>
              <button
                onClick={() => {
                  limparFormNovaTarefa();
                  setModalOpen(false);
                }}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSalvarNovaTarefa} className="p-6 overflow-y-auto space-y-4 text-xs flex-1">
              {/* ALERTA DE DIRETRIZ: TAREFAS RECORRENTES VS EXCEPCIONAIS */}
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-2xl flex items-start gap-2.5 text-xs text-amber-800">
                <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">Tarefas da Carteira vs. Tarefas Excepcionais:</p>
                  <p className="text-[11px] text-amber-700 mt-0.5">
                    As tarefas recorrentes de cada empresa são geradas a partir do <strong>Cadastro do Cliente (Menu Clientes)</strong>. 
                    Utilize este modal apenas para incluir <strong>tarefas ou processos novos excepcionais</strong>.
                  </p>
                </div>
              </div>

              {/* CAMPO FLAG: TAREFA OU PROCESSO */}
              <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200/90 space-y-1.5">
                <label className="block font-bold text-slate-800 text-xs">
                  Tipo de Execução (Flag) *
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setNovoTipoExecucao('Tarefa')}
                    className={`py-2 px-3 rounded-xl border font-bold text-xs flex items-center justify-center gap-2 transition-all ${
                      novoTipoExecucao === 'Tarefa'
                        ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <CheckSquare className="w-3.5 h-3.5" />
                    <span>📌 Tarefa (Fluxo Normal)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setNovoTipoExecucao('Processo')}
                    className={`py-2 px-3 rounded-xl border font-bold text-xs flex items-center justify-center gap-2 transition-all ${
                      novoTipoExecucao === 'Processo'
                        ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>🗂️ Processo (Passo a Passo)</span>
                  </button>
                </div>
                <p className="text-[10px] text-slate-500">
                  {novoTipoExecucao === 'Processo'
                    ? '⚠️ Para processos, é obrigatório detalhar cada passo através de subtarefas antes de salvar.'
                    : 'Tarefas normais possuem um fluxo simples e direto de execução.'}
                </p>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Título {novoTipoExecucao === 'Processo' ? 'do Processo *' : 'da Tarefa / Obrigação *'}
                </label>
                <input
                  type="text"
                  required
                  placeholder={
                    novoTipoExecucao === 'Processo'
                      ? 'Ex: Processo de Fechamento Contábil & Fiscal Mensal, Abertura de Empresa...'
                      : 'Ex: Transmissão PGDAS-D, Conciliação Bancária...'
                  }
                  value={novoTitulo}
                  onChange={e => setNovoTitulo(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-blue/20 font-medium"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Cliente *</label>
                  <select
                    value={novoClienteId}
                    onChange={e => setNovoClienteId(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-white"
                  >
                    {clientes.map(c => (
                      <option key={c.id} value={c.id}>{c.nome}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Competência (Mês/Ano)</label>
                  <input
                    type="text"
                    required
                    placeholder="Ex: 11/2026"
                    value={novoCompetencia}
                    onChange={e => setNovoCompetencia(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 font-bold text-brand-blue"
                  />
                </div>
              </div>

              {/* RECORRÊNCIA E PRAZO DINÂMICO (EVENTUAL -> PRAZO PARA FINALIZAÇÃO) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 bg-slate-50/70 rounded-2xl border border-slate-200">
                <div>
                  <label className="block font-bold text-slate-800 mb-1">Recorrência da Obrigação *</label>
                  <select
                    value={novoRecorrenciaTipo}
                    onChange={e => setNovoRecorrenciaTipo(e.target.value as any)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-semibold"
                  >
                    <option value="Mensal">Mensal (Todo Mês)</option>
                    <option value="Trimestral">Trimestral</option>
                    <option value="Anual">Anual</option>
                    <option value="Eventual">📌 Eventual / Pontual</option>
                  </select>
                </div>

                {/* CAMPO DE PRAZO DINÂMICO */}
                {novoRecorrenciaTipo === 'Eventual' ? (
                  <div>
                    <label className="block font-bold text-indigo-700 mb-1 flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5 text-indigo-600" />
                      <span>Prazo para finalização *</span>
                    </label>
                    <input
                      type="date"
                      required
                      value={novoPrazoFinalizacao}
                      onChange={e => setNovoPrazoFinalizacao(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border-2 border-indigo-400 bg-indigo-50/30 text-indigo-950 font-bold"
                    />
                    <span className="text-[10px] text-indigo-600 font-semibold block mt-0.5">
                      Obrigação eventual: Data limite para conclusão final.
                    </span>
                  </div>
                ) : (
                  <div>
                    <label className="block font-bold text-slate-800 mb-1 flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5 text-slate-600" />
                      <span>Dia Limite Padrão (Prazo Legal) *</span>
                    </label>
                    <input
                      type="date"
                      required
                      value={novoPrazoLegal}
                      onChange={e => {
                        setNovoPrazoLegal(e.target.value);
                        if (!novoPrazoMeta) setNovoPrazoMeta(e.target.value);
                      }}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-bold text-slate-900"
                    />
                    <span className="text-[10px] text-slate-400 block mt-0.5">
                      Vencimento padrão legal para risco de multa
                    </span>
                  </div>
                )}
              </div>

              {/* PRAZO META INTERNO (SE NÃO FOR EVENTUAL) */}
              {novoRecorrenciaTipo !== 'Eventual' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Prazo Meta (Interno da Equipe)</label>
                    <input
                      type="date"
                      value={novoPrazoMeta}
                      onChange={e => setNovoPrazoMeta(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Prioridade</label>
                    <select
                      value={novoPrioridade}
                      onChange={e => setNovoPrioridade(e.target.value as Prioridade)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                    >
                      <option value="Normal">Normal</option>
                      <option value="Alta">Alta</option>
                      <option value="Urgente">Urgente</option>
                      <option value="Baixa">Baixa</option>
                    </select>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Departamento</label>
                  <select
                    value={novoDepto}
                    onChange={e => setNovoDepto(e.target.value as Departamento)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                  >
                    <option value="Fiscal">Fiscal</option>
                    <option value="Contábil">Contábil</option>
                    <option value="Pessoal">Pessoal / RH</option>
                    <option value="Societário">Societário</option>
                    <option value="Financeiro">Financeiro / BPO</option>
                    <option value="Outros">Outros</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Responsável Geral</label>
                  <select
                    value={novoResponsavel}
                    onChange={e => setNovoResponsavel(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-medium"
                  >
                    {colaboradores.map(col => (
                      <option key={col.id} value={col.nome}>{col.nome}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Instruções / Descrição Geral</label>
                <textarea
                  rows={2}
                  placeholder="Orientações e instruções gerais sobre esta obrigação..."
                  value={novoDescricao}
                  onChange={e => setNovoDescricao(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200"
                />
              </div>

              {/* BLOCO EXCLUSIVO: SUBTAREFAS DO PROCESSO (OBRIGATÓRIO SE FOR PROCESSO) */}
              {novoTipoExecucao === 'Processo' && (
                <div className="p-4 bg-indigo-50/60 rounded-2xl border-2 border-indigo-200 space-y-3.5 animate-in fade-in">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="font-bold text-xs text-indigo-950 flex items-center gap-1.5">
                        <Layers className="w-4 h-4 text-indigo-600" />
                        <span>Passo a Passo do Processo (Subtarefas Obrigatórias)</span>
                      </h4>
                      <p className="text-[10px] text-indigo-800 mt-0.5">
                        Cadastre cada subtarefa com prazo, responsável e régua de cobrança automática via WhatsApp.
                      </p>
                    </div>
                    <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                      subtarefasDraft.length > 0
                        ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                        : 'bg-amber-100 text-amber-900 border border-amber-300 animate-pulse'
                    }`}>
                      {subtarefasDraft.length} subtarefa(s)
                    </span>
                  </div>

                  {/* Form para adicionar subtarefa */}
                  <div className="p-3 bg-white rounded-xl border border-indigo-100 space-y-2.5">
                    <span className="text-[11px] font-bold text-slate-800 block">
                      + Adicionar Nova Subtarefa ao Passo a Passo:
                    </span>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <div className="sm:col-span-2">
                        <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                          Nome da Subtarefa *
                        </label>
                        <input
                          type="text"
                          placeholder="Ex: 1. Coleta e solicitação de extratos OFX"
                          value={draftSubTitulo}
                          onChange={e => setDraftSubTitulo(e.target.value)}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
                        />
                      </div>

                      <div>
                        <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                          Prazo da Subtarefa *
                        </label>
                        <input
                          type="date"
                          value={draftSubPrazo}
                          onChange={e => setDraftSubPrazo(e.target.value)}
                          className="w-full px-2 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                          Responsável pela Subtarefa *
                        </label>
                        <select
                          value={draftSubResponsavel}
                          onChange={e => setDraftSubResponsavel(e.target.value)}
                          className="w-full px-2 py-1.5 rounded-lg border border-slate-200 text-xs bg-white"
                        >
                          {colaboradores.map(c => (
                            <option key={c.id} value={c.nome}>{c.nome}</option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                          Notificação via WhatsApp? *
                        </label>
                        <div className="flex items-center gap-2 pt-1">
                          <label className="inline-flex items-center gap-1.5 cursor-pointer text-xs font-semibold">
                            <input
                              type="radio"
                              name="draftCobrarWA"
                              checked={draftSubCobrarWA === true}
                              onChange={() => setDraftSubCobrarWA(true)}
                              className="text-emerald-600 focus:ring-emerald-500"
                            />
                            <span className="text-emerald-700">🟢 Sim (Cobrar Retorno)</span>
                          </label>
                          <label className="inline-flex items-center gap-1.5 cursor-pointer text-xs font-semibold ml-2">
                            <input
                              type="radio"
                              name="draftCobrarWA"
                              checked={draftSubCobrarWA === false}
                              onChange={() => setDraftSubCobrarWA(false)}
                              className="text-slate-600 focus:ring-slate-500"
                            />
                            <span className="text-slate-500">⚪ Não</span>
                          </label>
                        </div>
                      </div>
                    </div>

                    {/* SE HOUVER NOTIFICAÇÃO VIA WHATSAPP: PERIODICIDADE */}
                    {draftSubCobrarWA && (
                      <div className="p-2.5 bg-emerald-50/80 rounded-lg border border-emerald-200 text-[11px] space-y-1.5 animate-in fade-in">
                        <div className="flex items-center justify-between">
                          <label className="font-bold text-emerald-950 flex items-center gap-1">
                            <MessageSquare className="w-3.5 h-3.5 text-emerald-700" />
                            <span>Periodicidade da Mensagem "Cobrando" Retorno:</span>
                          </label>
                          <span className="text-[10px] text-emerald-800 font-semibold">Disparo matinal às 08:00h</span>
                        </div>
                        <select
                          value={draftSubFrequencia}
                          onChange={e => setDraftSubFrequencia(e.target.value as FrequenciaCobrancaWhatsApp)}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-emerald-300 bg-white font-bold text-emerald-950"
                        >
                          <option value="Diariamente">Diariamente (às 08:00h)</option>
                          <option value="Dia sim, dia não">Dia sim, dia não (às 08:00h)</option>
                          <option value="Semanalmente (Segundas-feiras)">Semanalmente (Segundas-feiras às 08:00h)</option>
                          <option value="Quinzenalmente">Quinzenalmente (às 08:00h)</option>
                        </select>
                        <p className="text-[10px] text-emerald-800/90 leading-tight">
                          💡 O cliente receberá um link onde poderá digitar comentários e anexar documentos (PDF ou imagem). O retorno será vinculado automaticamente nesta subtarefa.
                        </p>
                      </div>
                    )}

                    <div>
                      <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                        Observações da Subtarefa (Instruções específicas)
                      </label>
                      <input
                        type="text"
                        placeholder="Ex: Verificar conciliação bancária do PicPay e extrato em PDF..."
                        value={draftSubObservacoes}
                        onChange={e => setDraftSubObservacoes(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
                      />
                    </div>

                    <div className="flex justify-end pt-1">
                      <button
                        type="button"
                        onClick={handleAdicionarSubtarefaDraft}
                        className="px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs flex items-center gap-1 shadow-2xs transition-all"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Adicionar Subtarefa ao Passo a Passo</span>
                      </button>
                    </div>
                  </div>

                  {/* Lista de subtarefas adicionadas */}
                  <div className="space-y-2 pt-1">
                    <span className="text-[11px] font-bold text-indigo-950 block">
                      Subtarefas Cadastradas no Processo ({subtarefasDraft.length}):
                    </span>

                    {subtarefasDraft.length === 0 ? (
                      <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 text-amber-900 text-xs text-center font-medium">
                        ⚠️ Nenhuma subtarefa adicionada ainda. Para cadastrar um processo, adicione pelo menos uma subtarefa acima.
                      </div>
                    ) : (
                      subtarefasDraft.map((st, idx) => (
                        <div
                          key={st.id}
                          className="p-2.5 bg-white rounded-xl border border-indigo-100 flex items-start justify-between gap-2 shadow-2xs"
                        >
                          <div className="space-y-1 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="w-5 h-5 rounded-full bg-indigo-100 text-indigo-700 font-bold text-[10px] flex items-center justify-center shrink-0">
                                {idx + 1}
                              </span>
                              <span className="font-bold text-slate-900 text-xs">{st.titulo}</span>
                              <span className="px-2 py-0.2 rounded-full text-[9px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                                Prazo: {st.prazo}
                              </span>
                              <span className="px-2 py-0.2 rounded-full text-[9px] font-medium bg-slate-100 text-slate-600">
                                Resp: {st.responsavel}
                              </span>
                              {st.cobrar_whatsapp ? (
                                <span className="px-2 py-0.2 rounded-full text-[9px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200 flex items-center gap-1">
                                  <Bell className="w-2.5 h-2.5 text-emerald-600" />
                                  <span>WhatsApp ({st.frequencia})</span>
                                </span>
                              ) : (
                                <span className="px-2 py-0.2 rounded-full text-[9px] font-medium bg-slate-50 text-slate-400">
                                  Sem WhatsApp
                                </span>
                              )}
                            </div>
                            {st.observacoes && (
                              <p className="text-[11px] text-slate-500 pl-7">{st.observacoes}</p>
                            )}
                          </div>

                          <button
                            type="button"
                            onClick={() => handleRemoverSubtarefaDraft(st.id)}
                            className="p-1 text-slate-400 hover:text-red-600 rounded-lg hover:bg-red-50"
                            title="Remover subtarefa"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    limparFormNovaTarefa();
                    setModalOpen(false);
                  }}
                  className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-brand-blue hover:bg-brand-blue-hover text-white font-bold text-xs shadow-sm flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  <span>
                    {novoTipoExecucao === 'Processo' ? 'Salvar Processo com Subtarefas' : 'Cadastrar Tarefa'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 8. MODAL: PRORROGAÇÃO */}
      {prorrogarModalTarefa && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4 animate-in fade-in">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-amber-50/50">
              <div className="flex items-center gap-2 text-amber-900 font-bold text-sm">
                <History className="w-4 h-4 text-amber-600" />
                <span>Prorrogar Prazo Meta</span>
              </div>
              <button
                onClick={() => setProrrogarModalTarefa(null)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmarProrrogacao} className="p-6 space-y-4 text-xs">
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                <p className="font-semibold text-slate-800">{prorrogarModalTarefa.titulo}</p>
                <p className="text-[11px] text-slate-500 mt-0.5">{prorrogarModalTarefa.cliente_nome}</p>
                <div className="mt-2 text-[10px] text-red-600 font-semibold">
                  ⚠️ Prazo Legal Máximo: {prorrogarModalTarefa.data_prazo_legal} (Comp. {prorrogarModalTarefa.competencia})
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Novo Prazo Meta Desejado</label>
                <input
                  type="date"
                  required
                  value={novoPrazo}
                  onChange={e => setNovoPrazo(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Justificativa Obrigatória (Auditoria fin.up)
                </label>
                <textarea
                  required
                  rows={3}
                  placeholder="Ex: Aguardando cliente enviar extratos bancários..."
                  value={motivoProrrogacao}
                  onChange={e => setMotivoProrrogacao(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-amber-200"
                />
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setProrrogarModalTarefa(null)}
                  className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-semibold shadow-sm"
                >
                  Confirmar Prorrogação
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 9. MODAL PRINCIPAL: GESTÃO DE PROCESSOS & ETAPAS */}
      {processoModalTarefa && (() => {
        const tarefaLive = tarefas.find(t => t.id === processoModalTarefa.id) || processoModalTarefa;
        const etapas = tarefaLive.etapas_processo || [];
        const totalEtapas = etapas.length;
        const etapasConcluidas = etapas.filter(e => e.concluida).length;
        const percentualConcluido = totalEtapas > 0 ? Math.round((etapasConcluidas / totalEtapas) * 100) : 0;
        const etapasComCobranca = etapas.filter(e => e.cobrar_whatsapp && !e.concluida).length;

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4 animate-in fade-in">
            <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-3xl overflow-hidden flex flex-col max-h-[90vh]">
              {/* Topo do Modal de Processo */}
              <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-gradient-to-r from-indigo-50/80 via-blue-50/50 to-white">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-indigo-600 text-white flex items-center justify-center shadow-md">
                    <Layers className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-bold text-slate-900 text-base">Gestão de Processos & Etapas</h3>
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 text-indigo-800 border border-indigo-200">
                        {tarefaLive.eh_processo ? 'Processo Ativo' : 'Modo Simples'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      <strong>{tarefaLive.titulo}</strong> • 🏢 {tarefaLive.cliente_nome} • 🗓️ Comp: {tarefaLive.competencia}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => toggleProcessoTarefa(tarefaLive.id, !tarefaLive.eh_processo)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all ${
                      tarefaLive.eh_processo
                        ? 'bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100'
                        : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200'
                    }`}
                  >
                    {tarefaLive.eh_processo ? 'Desativar Processo' : 'Ativar como Processo'}
                  </button>
                  <button
                    onClick={() => setProcessoModalTarefa(null)}
                    className="text-slate-400 hover:text-slate-600 p-1.5 rounded-xl hover:bg-slate-100"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {/* Corpo com Rolagem */}
              <div className="p-6 flex-1 overflow-y-auto space-y-6 text-xs">
                {/* Banner de Integração Automática com DP & SST */}
                {(ehRegistroSamira(tarefaLive) || tarefaLive.titulo.toLowerCase().includes('admissão') || tarefaLive.titulo.toLowerCase().includes('registro')) && (
                  <div className="p-4 rounded-2xl bg-gradient-to-r from-emerald-50 via-teal-50 to-blue-50 border border-emerald-200 shadow-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 text-emerald-800 font-bold text-xs">
                        <Sparkles className="w-4 h-4 text-emerald-600" />
                        <span>Automação Integrada: Admissão & Prontuário DP</span>
                      </div>
                      <p className="text-[11px] text-slate-600 max-w-lg">
                        Ao concluir o processo de admissão, o robô do GestUp coleta todos os documentos anexados (ASO, RG, CPF, CTPS), cria automaticamente o colaborador na empresa <strong>{tarefaLive.cliente_nome}</strong>, cadastra o ASO Admissional com validade de 1 ano e gera o prontuário trabalhista com link do Drive!
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        promoverProcessoAdmissaoParaDP(tarefaLive);
                        setFeedbackToast(`🎉 Registro e Prontuário de ${tarefaLive.titulo} criados com sucesso no módulo de DP & SST da empresa ${tarefaLive.cliente_nome}!`);
                        setTimeout(() => setFeedbackToast(null), 5000);
                      }}
                      className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-md transition-all shrink-0 cursor-pointer flex items-center gap-1.5"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Efetivar Admissão no DP Agora</span>
                    </button>
                  </div>
                )}

                {/* Banner Oficial da Regra de Cobrança das 08h */}
                <div className="p-4 rounded-2xl bg-indigo-50/70 border border-indigo-200/90 flex items-start gap-3">
                  <div className="p-2 rounded-xl bg-indigo-100 text-indigo-700 shrink-0 mt-0.5">
                    <Clock className="w-4 h-4" />
                  </div>
                  <div className="space-y-1 text-indigo-950">
                    <h4 className="font-bold text-xs flex items-center gap-2">
                      <span>Régua Automática das 08:00h da Manhã por WhatsApp</span>
                      <span className="bg-emerald-100 text-emerald-800 text-[10px] font-bold px-2 py-0.5 rounded-full">
                        Ativa
                      </span>
                    </h4>
                    <p className="text-[11px] leading-relaxed text-indigo-900/80">
                      As etapas com cobrança ativada disparam mensagens pontualmente às <strong>08:00h da manhã</strong> para até 2 contatos cadastrados, conforme a frequência configurada (diária, dia sim dia não, segundas ou quinzenal). 
                      <strong className="text-indigo-950 block mt-0.5">⚠️ A cobrança só é interrompida quando a etapa for manualmente marcada como CONCLUÍDA.</strong>
                    </p>
                  </div>
                </div>

                {/* Resumo e Barra de Progresso */}
                <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-700">Progresso Geral do Processo:</span>
                    <span className="font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded-lg">
                      {etapasConcluidas} de {totalEtapas} etapas concluídas ({percentualConcluido}%)
                    </span>
                  </div>
                  <div className="w-full bg-slate-200 rounded-full h-2.5 overflow-hidden">
                    <div
                      className="bg-indigo-600 h-2.5 rounded-full transition-all duration-500"
                      style={{ width: `${percentualConcluido}%` }}
                    />
                  </div>
                  {etapasComCobranca > 0 && (
                    <p className="text-[11px] text-emerald-700 font-semibold flex items-center gap-1.5">
                      <Bell className="w-3.5 h-3.5" />
                      <span>{etapasComCobranca} etapa(s) pendente(s) programada(s) para cobrança via WhatsApp às 08:00h.</span>
                    </p>
                  )}
                </div>

                {/* Documentos & Anexos Gerais da Tarefa */}
                <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="font-bold text-xs text-slate-800 flex items-center gap-1.5">
                      <Paperclip className="w-3.5 h-3.5 text-indigo-600" />
                      <span>Documentos & Anexos da Tarefa ({((tarefaLive.arquivos_anexos?.length || 0) + (tarefaLive.guia_pagamento ? 1 : 0))})</span>
                    </h4>

                    {/* Input real para anexar múltiplos arquivos diretamente à tarefa */}
                    <input
                      type="file"
                      multiple
                      ref={tarefaGeralFileInputRef}
                      onChange={e => {
                        const files = e.target.files;
                        if (files && files.length > 0) handleArquivosGeraisTarefaChange(tarefaLive.id, files);
                        e.target.value = '';
                      }}
                      className="hidden"
                    />

                    <button
                      type="button"
                      onClick={() => tarefaGeralFileInputRef.current?.click()}
                      className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-[11px] flex items-center gap-1.5 shadow-2xs transition-all"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Anexar Arquivos à Tarefa</span>
                    </button>
                  </div>

                  {/* Se houver Guia anexada nesta tarefa */}
                  {tarefaLive.guia_pagamento && (
                    <div className="p-3 bg-emerald-50 rounded-xl border border-emerald-200 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-800 flex items-center justify-center shrink-0">
                          <DollarSign className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-slate-900 text-xs">Guia Oficial de Pagamento</span>
                            <span className="text-[9px] font-bold bg-emerald-200 text-emerald-900 px-1.5 py-0.2 rounded-full">
                              Venc: {tarefaLive.guia_pagamento.data_vencimento}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 truncate">
                            {tarefaLive.guia_pagamento.arquivo_nome}
                            {tarefaLive.guia_pagamento.valor ? ` • R$ ${tarefaLive.guia_pagamento.valor.toFixed(2)}` : ''}
                          </p>
                        </div>
                      </div>

                      <a
                        href={tarefaLive.guia_pagamento.arquivo_conteudo || tarefaLive.guia_pagamento.arquivo_url || `/portal/guia?id=${tarefaLive.id}`}
                        target="_blank"
                        rel="noreferrer"
                        className="px-3 py-1.5 rounded-xl bg-brand-green hover:bg-emerald-600 text-white text-[11px] font-bold flex items-center gap-1 shrink-0 shadow-2xs transition-all"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Abrir Guia</span>
                      </a>
                    </div>
                  )}

                  {/* Arquivos avulsos anexados */}
                  {(!tarefaLive.arquivos_anexos || tarefaLive.arquivos_anexos.length === 0) && !tarefaLive.guia_pagamento ? (
                    <p className="text-[11px] text-slate-400 italic">Nenhum documento geral fixado nesta obrigação ainda.</p>
                  ) : (
                    <div className="flex items-center gap-2 flex-wrap">
                      {(tarefaLive.arquivos_anexos || []).map(arq => (
                        <div
                          key={arq.id}
                          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-xs text-slate-800 shadow-2xs"
                        >
                          <FileText className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                          <a
                            href={arq.conteudo || arq.url || '#'}
                            download={arq.nome}
                            target="_blank"
                            rel="noreferrer"
                            className="font-medium hover:text-indigo-600 hover:underline truncate max-w-[180px]"
                            title="Clique para baixar ou abrir"
                          >
                            {arq.nome}
                          </a>
                          {arq.tamanho && <span className="text-[10px] text-slate-400">({arq.tamanho})</span>}
                          <button
                            type="button"
                            onClick={() => removerArquivoTarefa(tarefaLive.id, arq.id)}
                            className="text-slate-400 hover:text-red-600 p-0.5 ml-1"
                            title="Remover anexo"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Lista de Etapas Existentes */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="font-bold text-sm text-slate-900 flex items-center gap-1.5">
                      <span>Etapas do Processo ({totalEtapas})</span>
                    </h4>
                    <span className="text-[11px] text-slate-400">Marque o check para concluir a etapa e parar a cobrança</span>
                  </div>

                  {totalEtapas === 0 ? (
                    <div className="p-6 text-center border-2 border-dashed border-slate-200 rounded-2xl text-slate-400">
                      Nenhuma etapa cadastrada neste processo ainda. Adicione uma etapa no formulário abaixo.
                    </div>
                  ) : (
                    etapas.map((etapa, idx) => (
                      <div
                        key={etapa.id}
                        className={`p-4 rounded-2xl border transition-all ${
                          etapa.concluida
                            ? 'bg-emerald-50/40 border-emerald-200/80 shadow-xs'
                            : 'bg-white border-slate-200 hover:border-indigo-300 shadow-sm'
                        }`}
                      >
                        {/* Linha 1: Checkbox de Conclusão, Título e Badges */}
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-start gap-3 flex-1">
                            <input
                              type="checkbox"
                              checked={etapa.concluida}
                              onChange={() => alternarConclusaoEtapa(tarefaLive.id, etapa.id)}
                              className="w-5 h-5 mt-0.5 text-brand-green rounded border-slate-300 focus:ring-emerald-500 cursor-pointer"
                              title={etapa.concluida ? "Reabrir etapa" : "Concluir etapa (interrompe cobrança WhatsApp)"}
                            />
                            <div className="space-y-1 flex-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span
                                  className={`font-bold text-sm ${
                                    etapa.concluida
                                      ? 'line-through text-slate-500'
                                      : 'text-slate-900'
                                  }`}
                                >
                                  {etapa.titulo}
                                </span>

                                {/* Badges de Status da Etapa */}
                                {etapa.concluida ? (
                                  <>
                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200 flex items-center gap-1">
                                      <CheckCircle2 className="w-3 h-3 text-brand-green" />
                                      Concluída ({etapa.data_conclusao || 'Manual'})
                                    </span>
                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600 border border-slate-200">
                                      🛑 Cobrança WhatsApp Pausada
                                    </span>
                                  </>
                                ) : (
                                  <>
                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200 flex items-center gap-1">
                                      <Calendar className="w-3 h-3 text-amber-600" />
                                      Data Limite: {etapa.data_limite}
                                    </span>
                                    {etapa.prorrogacoes_count ? (
                                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-orange-100 text-orange-900 border border-orange-200 flex items-center gap-1">
                                        <Clock className="w-3 h-3 text-orange-600" />
                                        {etapa.prorrogacoes_count}x prorrogada
                                      </span>
                                    ) : null}
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (etapaProrrogandoId === etapa.id) {
                                          setEtapaProrrogandoId(null);
                                        } else {
                                          setEtapaProrrogandoId(etapa.id);
                                          setEtapaJustificativa('');
                                          try {
                                            const d = new Date((etapa.data_limite || new Date().toISOString().split('T')[0]) + 'T12:00:00');
                                            d.setDate(d.getDate() + 1);
                                            setEtapaNovoPrazoCustom(d.toISOString().split('T')[0]);
                                          } catch {
                                            setEtapaNovoPrazoCustom('');
                                          }
                                        }
                                      }}
                                      className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 flex items-center gap-1 transition-all cursor-pointer shadow-2xs hover:shadow-xs"
                                      title="Prorrogar prazo desta etapa em 24h mediante justificativa"
                                    >
                                      <Clock className="w-3 h-3 text-purple-600" />
                                      <span>⏱️ Prorrogar 24h</span>
                                    </button>
                                    {etapa.cobrar_whatsapp ? (
                                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200 flex items-center gap-1 animate-pulse">
                                        <Bell className="w-3 h-3 text-emerald-600" />
                                        Cobrança Ativa às 08h ({etapa.configuracao_cobranca?.frequencia || 'Diariamente'})
                                      </span>
                                    ) : (
                                      <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-slate-100 text-slate-500">
                                        Sem cobrança automática
                                      </span>
                                    )}
                                  </>
                                )}
                              </div>

                              {/* Form Inline de Prorrogação de Prazo (+24h com Justificativa) */}
                              {etapaProrrogandoId === etapa.id && (
                                <div className="p-3 bg-purple-50/90 rounded-2xl border border-purple-200 space-y-2.5 mt-2 animate-in fade-in">
                                  <div className="flex items-center justify-between text-xs font-bold text-purple-950">
                                    <span className="flex items-center gap-1.5">
                                      <Clock className="w-3.5 h-3.5 text-purple-600" />
                                      <span>Prorrogação de Prazo (+24 horas)</span>
                                    </span>
                                    <span className="text-[11px] font-normal text-purple-800">
                                      Prazo Atual: <strong>{etapa.data_limite}</strong> → Novo Prazo: <strong>{etapaNovoPrazoCustom}</strong>
                                    </span>
                                  </div>

                                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                    <div className="sm:col-span-1">
                                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">Novo Prazo (+24h):</label>
                                      <input
                                        type="date"
                                        value={etapaNovoPrazoCustom}
                                        onChange={e => setEtapaNovoPrazoCustom(e.target.value)}
                                        className="w-full px-2.5 py-1.5 rounded-xl border border-purple-200 bg-white text-xs font-semibold"
                                      />
                                    </div>
                                    <div className="sm:col-span-2">
                                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">Justificativa da Prorrogação * (Obrigatória):</label>
                                      <input
                                        type="text"
                                        placeholder="Ex: Cliente solicitou 24h para envio dos extratos / Instabilidade SEFAZ"
                                        value={etapaJustificativa}
                                        onChange={e => setEtapaJustificativa(e.target.value)}
                                        className="w-full px-2.5 py-1.5 rounded-xl border border-purple-200 bg-white text-xs"
                                      />
                                    </div>
                                  </div>

                                  <div className="flex items-center justify-end gap-2 pt-1">
                                    <button
                                      type="button"
                                      onClick={() => setEtapaProrrogandoId(null)}
                                      className="px-3 py-1 rounded-xl text-slate-600 hover:bg-slate-200/60 text-xs font-semibold"
                                    >
                                      Cancelar
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (!etapaJustificativa.trim()) {
                                          alert('Atenção: A justificativa é obrigatória para prorrogar o prazo do processo em 24h.');
                                          return;
                                        }
                                        const res = prorrogarPrazoSubprocesso(
                                          tarefaLive.id,
                                          etapa.id,
                                          etapaJustificativa.trim(),
                                          etapaNovoPrazoCustom || undefined
                                        );
                                        if (res.sucesso) {
                                          setEtapaProrrogandoId(null);
                                          setEtapaJustificativa('');
                                          setFeedbackToast(`⏰ Prazo da etapa prorrogado com sucesso para ${res.novoPrazo}!`);
                                          setTimeout(() => setFeedbackToast(null), 3500);
                                        }
                                      }}
                                      className="px-3.5 py-1.5 rounded-xl bg-purple-700 hover:bg-purple-800 text-white text-xs font-bold shadow-xs flex items-center gap-1.5"
                                    >
                                      <CheckCircle2 className="w-3.5 h-3.5" />
                                      <span>Confirmar Prorrogação (+24h)</span>
                                    </button>
                                  </div>
                                </div>
                              )}

                              {etapa.descricao && (
                                <p className="text-slate-600 text-xs mt-0.5 leading-relaxed">{etapa.descricao}</p>
                              )}
                              {etapa.observacoes && etapa.observacoes !== etapa.descricao && (
                                <p className="text-indigo-900/80 text-[11px] mt-0.5 italic">Obs: {etapa.observacoes}</p>
                              )}
                              {etapa.responsavel && (
                                <span className="inline-block mt-1 text-[10px] text-slate-500 font-semibold bg-slate-100 px-2 py-0.5 rounded-md">
                                  👤 Responsável: {etapa.responsavel}
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Botão de Excluir Etapa */}
                          <button
                            type="button"
                            onClick={() => excluirEtapaProcesso(tarefaLive.id, etapa.id)}
                            className="p-1.5 rounded-xl text-slate-400 hover:text-red-600 hover:bg-red-50 transition-all"
                            title="Remover esta etapa"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>

                        {/* RETORNOS DO CLIENTE (Comentários e Documentos enviados via link WhatsApp) */}
                        {etapa.retornos_cliente && etapa.retornos_cliente.length > 0 && (
                          <div className="mt-3 p-3 rounded-2xl bg-gradient-to-r from-blue-50/80 to-indigo-50/50 border border-blue-200 space-y-2">
                            <div className="flex items-center justify-between">
                              <span className="font-bold text-xs text-blue-950 flex items-center gap-1.5">
                                <MessageSquare className="w-3.5 h-3.5 text-blue-600" />
                                <span>Retorno Recebido do Cliente ({etapa.retornos_cliente.length})</span>
                              </span>
                              <span className="text-[10px] font-bold bg-blue-100 text-blue-800 px-2 py-0.5 rounded-full">
                                Via Portal Seguro
                              </span>
                            </div>
                            <div className="space-y-1.5">
                              {etapa.retornos_cliente.map(ret => (
                                <div key={ret.id} className="p-2.5 bg-white rounded-xl border border-blue-100 text-[11px] space-y-1 shadow-2xs">
                                  <div className="flex items-center justify-between text-slate-500 text-[10px]">
                                    <span className="font-bold text-slate-800">👤 {ret.autor_cliente}</span>
                                    <span>🕒 {ret.data}</span>
                                  </div>
                                  {ret.comentario && (
                                    <p className="text-slate-800 font-medium italic bg-slate-50 p-1.5 rounded-lg border border-slate-100">
                                      &ldquo;{ret.comentario}&rdquo;
                                    </p>
                                  )}
                                  {ret.arquivos && ret.arquivos.length > 0 && (
                                    <div className="pt-1">
                                      <span className="text-[10px] font-bold text-slate-600 block mb-1">
                                        Documentos enviados pelo cliente:
                                      </span>
                                      <div className="flex items-center gap-1.5 flex-wrap">
                                        {ret.arquivos.map(arq => (
                                          <a
                                            key={arq.id}
                                            href={arq.conteudo || arq.url || '#'}
                                            download={arq.nome}
                                            target="_blank"
                                            rel="noreferrer"
                                            className="px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 text-[10px] font-bold flex items-center gap-1 transition"
                                          >
                                            <FileText className="w-3 h-3 text-blue-600" />
                                            <span className="truncate max-w-[150px]">{arq.nome}</span>
                                          </a>
                                        ))}
                                      </div>
                                    </div>
                                  )}
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* STATUS & ATUALIZAÇÕES DO SUBPROCESSO (Anotações de andamento da equipe) */}
                        <div className="mt-3 p-3.5 bg-slate-50/90 rounded-2xl border border-slate-200/90 space-y-2.5">
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-xs text-slate-800 flex items-center gap-1.5">
                              <MessageSquare className="w-3.5 h-3.5 text-indigo-600" />
                              <span>Status & Atualizações do Subprocesso ({etapa.atualizacoes?.length || 0})</span>
                            </span>
                            <span className="text-[10px] text-slate-500 font-medium">
                              Notas internas & justificativas de prazos
                            </span>
                          </div>

                          {/* Feed de Atualizações */}
                          {etapa.atualizacoes && etapa.atualizacoes.length > 0 && (
                            <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                              {etapa.atualizacoes.map(at => (
                                <div
                                  key={at.id}
                                  className={`p-2.5 rounded-xl text-[11px] border shadow-2xs ${
                                    at.tipo === 'Prorrogação'
                                      ? 'bg-amber-50/80 border-amber-200 text-amber-950'
                                      : 'bg-white border-slate-200/90 text-slate-800'
                                  }`}
                                >
                                  <div className="flex items-center justify-between text-[10px] text-slate-500 mb-1">
                                    <span className="font-bold flex items-center gap-1.5">
                                      <span>👤 {at.autor}</span>
                                      <span
                                        className={`px-1.5 py-0.2 rounded text-[9px] font-bold ${
                                          at.tipo === 'Prorrogação'
                                            ? 'bg-orange-100 text-orange-900 border border-orange-200'
                                            : 'bg-indigo-100 text-indigo-800 border border-indigo-200'
                                        }`}
                                      >
                                        {at.tipo}
                                      </span>
                                    </span>
                                    <span>🕒 {at.data}</span>
                                  </div>
                                  <p className="font-medium leading-relaxed">{at.texto}</p>
                                  {at.justificativa && at.tipo === 'Prorrogação' && (
                                    <div className="mt-1 pt-1 border-t border-amber-200/60 text-[10px] text-amber-900">
                                      <strong>Justificativa da prorrogação:</strong> &ldquo;{at.justificativa}&rdquo;
                                    </div>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}

                          {/* Campo para Escrever Atualização ou Novo Status */}
                          <div className="flex items-center gap-2 pt-1">
                            <input
                              type="text"
                              placeholder="Escreva uma nota de andamento ou atualização para esta etapa..."
                              value={etapaAtualizacaoTexto[etapa.id] || ''}
                              onChange={e =>
                                setEtapaAtualizacaoTexto({
                                  ...etapaAtualizacaoTexto,
                                  [etapa.id]: e.target.value
                                })
                              }
                              onKeyDown={e => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  const txt = (etapaAtualizacaoTexto[etapa.id] || '').trim();
                                  if (!txt) return;
                                  adicionarAtualizacaoSubprocesso(tarefaLive.id, etapa.id, {
                                    texto: txt,
                                    autor: 'Guilherme',
                                    tipo: 'Status'
                                  });
                                  setEtapaAtualizacaoTexto({ ...etapaAtualizacaoTexto, [etapa.id]: '' });
                                  setFeedbackToast('📝 Atualização de status registrada no subprocesso!');
                                  setTimeout(() => setFeedbackToast(null), 3000);
                                }
                              }}
                              className="flex-1 px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs placeholder:text-slate-400 focus:outline-indigo-500"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const txt = (etapaAtualizacaoTexto[etapa.id] || '').trim();
                                if (!txt) return;
                                adicionarAtualizacaoSubprocesso(tarefaLive.id, etapa.id, {
                                  texto: txt,
                                  autor: 'Guilherme',
                                  tipo: 'Status'
                                });
                                setEtapaAtualizacaoTexto({ ...etapaAtualizacaoTexto, [etapa.id]: '' });
                                setFeedbackToast('📝 Atualização de status registrada no subprocesso!');
                                setTimeout(() => setFeedbackToast(null), 3000);
                              }}
                              className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shrink-0 shadow-2xs flex items-center gap-1.5 transition-all"
                            >
                              <Send className="w-3.5 h-3.5" />
                              <span>Registrar</span>
                            </button>
                          </div>
                        </div>

                        {/* Linha 2: Arquivos Anexos da Etapa */}
                        <div className="mt-3 pt-3 border-t border-slate-100/90 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-[11px] font-semibold text-slate-500 flex items-center gap-1">
                              <Paperclip className="w-3 h-3 text-slate-400" />
                              Anexos ({etapa.arquivos?.length || 0}):
                            </span>

                            {(!etapa.arquivos || etapa.arquivos.length === 0) ? (
                              <span className="text-[11px] text-slate-400 italic">Nenhum arquivo anexado</span>
                            ) : (
                              etapa.arquivos.map(arq => (
                                <div
                                  key={arq.id}
                                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-[11px] text-slate-700 font-medium"
                                >
                                  <FileText className="w-3 h-3 text-indigo-600 shrink-0" />
                                  <a
                                    href={arq.conteudo || arq.url || '#'}
                                    download={arq.nome}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="truncate max-w-[140px] hover:text-indigo-600 hover:underline cursor-pointer"
                                    title="Clique para baixar ou abrir"
                                  >
                                    {arq.nome}
                                  </a>
                                  {arq.tamanho && <span className="text-[9px] text-slate-400">({arq.tamanho})</span>}
                                  <button
                                    type="button"
                                    onClick={() => removerArquivoEtapa(tarefaLive.id, etapa.id, arq.id)}
                                    className="text-slate-400 hover:text-red-600 p-0.5"
                                    title="Remover anexo"
                                  >
                                    <X className="w-3 h-3" />
                                  </button>
                                </div>
                              ))
                            )}
                          </div>

                          <button
                            type="button"
                            onClick={() => setModalAnexoEtapa({ tarefaId: tarefaLive.id, etapaId: etapa.id })}
                            className="px-2.5 py-1 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-700 text-[11px] font-bold flex items-center gap-1 shrink-0 transition-all"
                          >
                            <Upload className="w-3 h-3" />
                            <span>Anexar Arquivo</span>
                          </button>
                        </div>

                        {/* Linha 3: Bloco de Cobrança WhatsApp da Etapa */}
                        <div className="mt-3 pt-3 border-t border-slate-100/90">
                          {etapa.cobrar_whatsapp ? (
                            <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                              <div className="space-y-1">
                                <div className="flex items-center gap-2">
                                  <span className="font-bold text-xs text-emerald-950 flex items-center gap-1">
                                    <MessageSquare className="w-3.5 h-3.5 text-brand-green" />
                                    Cobrança via WhatsApp Configurada
                                  </span>
                                  <span className="text-[10px] font-bold text-emerald-800 bg-white border border-emerald-300 px-2 py-0.5 rounded-full shadow-2xs">
                                    {etapa.configuracao_cobranca?.frequencia || 'Diariamente'} às 08:00h
                                  </span>
                                </div>
                                <div className="text-[11px] text-emerald-900 space-x-3">
                                  <span>
                                    📱 <strong>Destinatários:</strong> {etapa.configuracao_cobranca?.telefones?.filter(Boolean).join(', ') || 'Nenhum'}
                                  </span>
                                  <span>
                                    📤 <strong>Disparos Realizados:</strong> {etapa.configuracao_cobranca?.total_envios || 0}
                                  </span>
                                </div>
                              </div>

                              <div className="flex items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => {
                                    const link = typeof window !== 'undefined'
                                      ? `${window.location.origin}/portal/processo?t=${tarefaLive.id}&e=${etapa.id}`
                                      : `https://gestup.vercel.app/portal/processo?t=${tarefaLive.id}&e=${etapa.id}`;
                                    navigator.clipboard.writeText(link);
                                    setFeedbackToast('🔗 Link do portal de retorno copiado com sucesso!');
                                    setTimeout(() => setFeedbackToast(null), 3000);
                                  }}
                                  className="px-2.5 py-1.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-bold transition-all shadow-2xs flex items-center gap-1"
                                  title="Copiar link para o cliente comentar e anexar arquivos"
                                >
                                  <Copy className="w-3.5 h-3.5 text-slate-500" />
                                  <span>Link p/ Cliente</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleAbrirConfiguracaoCobranca(tarefaLive.id, etapa, tarefaLive.cliente_nome)}
                                  className="px-3 py-1.5 rounded-xl bg-white hover:bg-emerald-100 border border-emerald-300 text-emerald-900 text-xs font-bold transition-all shadow-xs"
                                >
                                  ⚙️ Ajustar Cobrança
                                </button>
                                {!etapa.concluida && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      dispararCobrancaEtapaWhatsApp(tarefaLive.id, etapa.id);
                                      setFeedbackToast(`📲 Cobrança da etapa "${etapa.titulo}" disparada imediatamente via WhatsApp!`);
                                      setTimeout(() => setFeedbackToast(null), 4000);
                                    }}
                                    className="px-3 py-1.5 rounded-xl bg-brand-green hover:bg-emerald-600 text-white text-xs font-bold transition-all shadow-xs flex items-center gap-1"
                                    title="Testar disparo da mensagem para os contatos configurados agora"
                                  >
                                    <Send className="w-3 h-3" />
                                    <span>Disparar Agora (Teste)</span>
                                  </button>
                                )}
                              </div>
                            </div>
                          ) : (
                            <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                              <span className="text-slate-600 text-xs">
                                Deseja notificar o cliente automaticamente caso esta etapa não seja cumprida?
                              </span>
                              <button
                                type="button"
                                onClick={() => handleAbrirConfiguracaoCobranca(tarefaLive.id, etapa, tarefaLive.cliente_nome)}
                                className="px-3 py-1.5 rounded-xl bg-brand-green hover:bg-emerald-600 text-white text-xs font-bold shadow-xs flex items-center gap-1.5 transition-all"
                              >
                                <Bell className="w-3.5 h-3.5" />
                                <span>Configurar Cobrança via WhatsApp</span>
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>

                {/* Formulário: Adicionar Nova Etapa */}
                <form onSubmit={handleAdicionarNovaEtapa} className="p-4 bg-slate-50/80 rounded-2xl border border-slate-200 space-y-3">
                  <h4 className="font-bold text-xs text-slate-800 flex items-center gap-1.5">
                    <Plus className="w-4 h-4 text-indigo-600" />
                    <span>Adicionar Nova Etapa a este Processo</span>
                  </h4>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div className="md:col-span-2">
                      <label className="block font-semibold text-slate-700 mb-1">Título da Etapa *</label>
                      <input
                        type="text"
                        required
                        placeholder="Ex: Coleta de Assinaturas, Emissão de DARE, Protocolo..."
                        value={novaEtapaTitulo}
                        onChange={e => setNovaEtapaTitulo(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                      />
                    </div>

                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Data Limite da Etapa *</label>
                      <input
                        type="date"
                        required
                        value={novaEtapaDataLimite}
                        onChange={e => setNovaEtapaDataLimite(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-semibold"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Instruções / Descrição (Opcional)</label>
                    <input
                      type="text"
                      placeholder="Detalhes ou checklist de documentos desta etapa..."
                      value={novaEtapaDescricao}
                      onChange={e => setNovaEtapaDescricao(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                    />
                  </div>

                  <div className="flex items-center justify-between pt-2">
                    <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-slate-700">
                      <input
                        type="checkbox"
                        checked={novaEtapaCobrarWhatsApp}
                        onChange={e => setNovaEtapaCobrarWhatsApp(e.target.checked)}
                        className="w-4 h-4 text-brand-green rounded border-slate-300 focus:ring-emerald-500"
                      />
                      <span>Habilitar cobrança automática via WhatsApp às 08:00h para esta etapa</span>
                    </label>

                    <button
                      type="submit"
                      className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-sm flex items-center gap-1.5 transition-all"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Adicionar Etapa</span>
                    </button>
                  </div>
                </form>
              </div>

              {/* Rodapé do Modal */}
              <div className="px-6 py-3.5 border-t border-slate-100 flex items-center justify-end bg-slate-50/50">
                <button
                  type="button"
                  onClick={() => setProcessoModalTarefa(null)}
                  className="px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs transition-all shadow-sm"
                >
                  Fechar Painel
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* 10. JANELA SUSPENSA (MODAL SUSPENSO): CONFIGURAÇÃO DE COBRANÇA WHATSAPP */}
      {cobrancaSuspensa && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4 animate-in fade-in">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-emerald-50/60">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-brand-green text-white flex items-center justify-center shadow-md">
                  <Smartphone className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-sm">Configuração de Cobrança Automática via WhatsApp</h3>
                  <p className="text-xs text-slate-500">
                    Etapa: <strong>{cobrancaSuspensa.etapaTitulo}</strong> • {cobrancaSuspensa.clienteNome}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setCobrancaSuspensa(null)}
                className="text-slate-400 hover:text-slate-600 p-1.5 rounded-xl hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSalvarCobrancaSuspensa} className="p-6 overflow-y-auto space-y-4 text-xs flex-1">
              {/* Alerta de Horário e Regra */}
              <div className="p-3.5 rounded-2xl bg-emerald-50/70 border border-emerald-200 text-emerald-950 space-y-1">
                <div className="flex items-center gap-2 font-bold text-xs">
                  <Clock className="w-4 h-4 text-emerald-700" />
                  <span>Horário Fixo de Disparo: 08:00h da Manhã</span>
                </div>
                <p className="text-[11px] leading-relaxed text-emerald-900/80">
                  O robô do WhatsApp enviará a cobrança pontualmente às <strong>08h da manhã</strong> na frequência escolhida. 
                  <strong>A régua só é interrompida quando a etapa for manualmente marcada como CONCLUÍDA.</strong>
                </p>
              </div>

              {/* Telefones 1 e 2 do WhatsApp */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <label className="font-bold text-slate-800">Números de WhatsApp para Cobrança (Até 2 números)</label>
                  <button
                    type="button"
                    onClick={() => {
                      const cli = clientes.find(c => c.nome === cobrancaSuspensa.clienteNome || c.id === tarefas.find(t => t.id === cobrancaSuspensa.tarefaId)?.cliente_id);
                      if (cli) {
                        const tel1 = cli.whatsapp || cli.telefone || '';
                        const tel2 = (cli.contatos_notificacao && cli.contatos_notificacao[1]?.telefoneOuGrupo && !cli.contatos_notificacao[1]?.telefoneOuGrupo.includes('@g.us')) ? cli.contatos_notificacao[1].telefoneOuGrupo : '';
                        setCobrancaSuspensa(prev => prev ? { ...prev, telefones: [tel1, tel2] } : null);
                      }
                    }}
                    className="text-[11px] font-bold text-brand-blue hover:underline"
                  >
                    Puxar Telefones do Cadastro ➔
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">WhatsApp 1 (Principal) *</label>
                    <input
                      type="text"
                      required
                      placeholder="Ex: 5519992080639"
                      value={cobrancaSuspensa.telefones[0] || ''}
                      onChange={e => {
                        const val = e.target.value;
                        setCobrancaSuspensa(prev => prev ? {
                          ...prev,
                          telefones: [val, prev.telefones[1] || '']
                        } : null);
                      }}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-semibold text-slate-800"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">WhatsApp 2 (Opcional - Sócio / Financeiro)</label>
                    <input
                      type="text"
                      placeholder="Ex: 5519992803902"
                      value={cobrancaSuspensa.telefones[1] || ''}
                      onChange={e => {
                        const val = e.target.value;
                        setCobrancaSuspensa(prev => prev ? {
                          ...prev,
                          telefones: [prev.telefones[0] || '', val]
                        } : null);
                      }}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                    />
                  </div>
                </div>
              </div>

              {/* Frequência de Envio */}
              <div>
                <label className="block font-bold text-slate-800 mb-1.5">
                  Frequência de Envio das Mensagens às 08:00h *
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  {(['Diariamente', 'Dia sim, dia não', 'Semanalmente (Segundas-feiras)', 'Quinzenalmente'] as FrequenciaCobrancaWhatsApp[]).map(freq => (
                    <button
                      key={freq}
                      type="button"
                      onClick={() => setCobrancaSuspensa(prev => prev ? { ...prev, frequencia: freq } : null)}
                      className={`p-2.5 rounded-2xl border text-left transition-all ${
                        cobrancaSuspensa.frequencia === freq
                          ? 'bg-emerald-50 border-brand-green text-emerald-950 font-bold shadow-xs'
                          : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs">{freq}</span>
                        {cobrancaSuspensa.frequencia === freq && (
                          <Check className="w-3.5 h-3.5 text-brand-green" />
                        )}
                      </div>
                      <span className="text-[10px] text-slate-400 block mt-0.5">Disparo matinal às 08:00h</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Mensagem Padrão para Cobrança */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="font-bold text-slate-800">Mensagem Padrão de Cobrança *</label>
                  <span className="text-[10px] text-slate-400">Variáveis dinâmicas suportadas</span>
                </div>

                {/* Variáveis Dinâmicas */}
                <div className="flex items-center gap-1.5 flex-wrap">
                  {[
                    { tag: '{cliente}', label: 'Nome do Cliente' },
                    { tag: '{empresa}', label: 'Nome da Empresa' },
                    { tag: '{etapa}', label: 'Nome da Etapa' },
                    { tag: '{data_limite}', label: 'Data Limite' }
                  ].map(v => (
                    <button
                      key={v.tag}
                      type="button"
                      onClick={() => {
                        setCobrancaSuspensa(prev => prev ? {
                          ...prev,
                          mensagem: `${prev.mensagem} ${v.tag}`
                        } : null);
                      }}
                      className="px-2 py-0.5 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-200 text-[10px] font-bold text-slate-700 transition-all"
                    >
                      + {v.tag}
                    </button>
                  ))}
                </div>

                <textarea
                  required
                  rows={4}
                  value={cobrancaSuspensa.mensagem}
                  onChange={e => setCobrancaSuspensa(prev => prev ? { ...prev, mensagem: e.target.value } : null)}
                  className="w-full px-3 py-2.5 rounded-2xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-300 leading-relaxed font-sans"
                />
              </div>

              {/* Pré-visualização do Balão de WhatsApp */}
              <div className="p-3 bg-slate-100 rounded-2xl border border-slate-200 space-y-1.5">
                <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
                  Pré-visualização da Notificação no WhatsApp
                </span>
                <div className="bg-[#E7FFDB] p-3 rounded-2xl border border-[#D0F5BD] shadow-2xs space-y-1 text-slate-900 text-xs">
                  <p className="font-bold text-emerald-950 text-[11px]">🔔 Lembrete de Etapa - fin.up (08:00h)</p>
                  <p className="whitespace-pre-line leading-relaxed">
                    {cobrancaSuspensa.mensagem
                      .replace(/\{cliente\}/g, cobrancaSuspensa.clienteNome.split(' ')[0] || 'Cliente')
                      .replace(/\{empresa\}/g, cobrancaSuspensa.clienteNome)
                      .replace(/\{etapa\}/g, cobrancaSuspensa.etapaTitulo)
                      .replace(/\{data_limite\}/g, cobrancaSuspensa.dataLimite)}
                  </p>
                  <div className="flex items-center justify-end gap-1 text-[9px] text-slate-500 pt-1">
                    <span>08:00</span>
                    <span className="text-brand-blue font-bold">✓✓</span>
                  </div>
                </div>
              </div>

              {/* Botões de Ação */}
              <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => {
                    const tel = cobrancaSuspensa.telefones[0];
                    if (!tel) {
                      alert('Informe o WhatsApp 1 para enviar o teste.');
                      return;
                    }
                    dispararCobrancaEtapaWhatsApp(cobrancaSuspensa.tarefaId, cobrancaSuspensa.etapaId);
                    setFeedbackToast(`📲 Mensagem de teste enviada com sucesso para ${tel}!`);
                    setTimeout(() => setFeedbackToast(null), 4000);
                  }}
                  className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition-all flex items-center gap-1.5"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Testar Disparo Agora</span>
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setCobrancaSuspensa(null)}
                    className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold text-xs"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2.5 rounded-xl bg-brand-green hover:bg-emerald-600 text-white font-bold text-xs shadow-sm transition-all"
                  >
                    Salvar e Ativar Cobrança
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 11. MODAL: ANEXAR ARQUIVO À ETAPA */}
      {modalAnexoEtapa && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4 animate-in fade-in">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-indigo-50/50">
              <div className="flex items-center gap-2 text-slate-900 font-bold text-sm">
                <Paperclip className="w-4 h-4 text-indigo-600" />
                <span>Anexar Arquivo à Etapa</span>
              </div>
              <button
                type="button"
                onClick={() => setModalAnexoEtapa(null)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSalvarAnexoEtapa} className="p-6 space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Selecionar Arquivo do Computador *
                </label>
                <input
                  type="file"
                  multiple
                  ref={etapaFileInputRef}
                  onChange={e => {
                    const files = e.target.files;
                    if (files && files.length > 0) handleArquivosEtapaChange(files);
                  }}
                  className="hidden"
                />

                <div
                  onClick={() => etapaFileInputRef.current?.click()}
                  className="border-2 border-dashed border-indigo-300 hover:border-indigo-500 bg-white hover:bg-indigo-50/50 p-4 rounded-2xl text-center cursor-pointer transition-all mb-3"
                >
                  <Upload className="w-5 h-5 text-indigo-600 mx-auto mb-1.5" />
                  <p className="font-bold text-slate-900 text-xs">
                    {novoArquivoNome ? `Arquivo: ${novoArquivoNome}` : 'Clique aqui para selecionar o arquivo do seu computador'}
                  </p>
                  <p className="text-[10px] text-slate-500 mt-0.5">
                    {novoEtapaArquivoTamanho ? `Tamanho: ${novoEtapaArquivoTamanho}` : 'Suporta PDF, XLSX, DOCX, Imagens e outros formatos'}
                  </p>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      etapaFileInputRef.current?.click();
                    }}
                    className="mt-2 px-3 py-1 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 border border-indigo-200 text-[10px] font-bold rounded-xl transition-all inline-flex items-center gap-1"
                  >
                    <Upload className="w-3 h-3" />
                    <span>Procurar nos meus arquivos</span>
                  </button>
                </div>

                <label className="block font-semibold text-slate-700 mb-1">Nome do Arquivo / Identificação:</label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Contrato_Social_Consolidado.pdf, Extrato_OFX_092026.ofx..."
                  value={novoArquivoNome}
                  onChange={e => setNovoArquivoNome(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>

              {/* Botões de sugestão rápida */}
              <div className="space-y-1.5">
                <span className="text-[10px] font-bold text-slate-400 block uppercase">Sugestões Rápidas:</span>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {[
                    'Extrato_Bancario_Consolidado.pdf',
                    'Planilha_Fechamento_Fiscal.xlsx',
                    'DARE_Taxa_Junta_Comercial.pdf',
                    'Checklist_Documentos_Assinados.pdf'
                  ].map(sug => (
                    <button
                      key={sug}
                      type="button"
                      onClick={() => setNovoArquivoNome(sug)}
                      className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-[10px] text-slate-700 font-medium"
                    >
                      {sug}
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalAnexoEtapa(null)}
                  className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold shadow-sm"
                >
                  Anexar Documento
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
