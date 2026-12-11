'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '@/context/AppContext';
import {
  DPConfigPontoFuncionario,
  DPFechamentoPonto,
  DPFeriado,
  DPFuncionario,
  DPStatusFechamentoPonto,
  PontoAjusteManual,
  PontoApuracaoFuncionario,
  PontoDiaImportado
} from '@/types';
import {
  ColaboradorImportadoPontomais,
  conciliarColaboradorAutomatico,
  parseArquivoPontomais
} from '@/lib/ponto/pontomaisParser';
import { apurarCompetenciaFuncionario, calcularValorHoraBase } from '@/lib/ponto/cltEngine';
import {
  exportarFechamentoPontoExcel,
  exportarRelatorioAuditoriaEscalaPDF,
  exportarRelatorioPontoPDF
} from '@/lib/ponto/exportadoresPonto';
import {
  criarConfigEscalaTheBlackLeticia,
  criarConfigEscalaTheBlackSamira,
  detectarPerfilTheBlackV1
} from '@/lib/ponto/escalaTheBlack';
import { gerarFeriadosNacionaisBrasil, obterFeriadosAplicaveis } from '@/lib/ponto/feriadosBrasil';
import {
  criarConfigPontoPadrao,
  formatarDataBR,
  formatarMinutosParaHHMM,
  normalizarHorarioHHMM,
  obterLabelEscalaPonto,
  obterNomeDiaSemanaCurto
} from '@/lib/ponto/timeUtils';
import { ConfigPontoEditor } from '@/components/ponto/ConfigPontoEditor';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeftRight,
  Calendar,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  Edit3,
  FileSpreadsheet,
  FileText,
  Filter,
  GitCompare,
  History,
  Plus,
  RefreshCw,
  Repeat,
  Save,
  Scale,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  UserCheck,
  Users,
  Utensils,
  X
} from 'lucide-react';

type SubTabPonto = 'importar' | 'conferencia' | 'historico' | 'feriados';
type FiltroDiaConferencia = 'todos' | 'alertas' | 'divergencias' | 'vr' | 'ajustados';

const fmtBRL = (v: number) =>
  `R$ ${(Number(v) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function competenciaAtual(): string {
  const d = new Date();
  return `${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

interface ConciliacaoItem {
  key: string;
  importado: ColaboradorImportadoPontomais;
  funcionarioId: string; // '' = Avulso
  confiancaAuto?: 'exata' | 'alta' | 'media' | 'manual';
  configOverride?: DPConfigPontoFuncionario;
}

export function FechamentoPontoView() {
  const {
    clientes,
    dpFuncionarios,
    dpFechamentosPonto,
    dpFeriados,
    updateDPFuncionario,
    salvarDPFechamentoPonto,
    deleteDPFechamentoPonto,
    addDPFeriado,
    deleteDPFeriado,
    userRole
  } = useApp();

  const empresasDisponiveis = useMemo(() => {
    const idsComFunc = new Set(dpFuncionarios.map(f => f.empresa_id));
    return [...clientes].sort((a, b) => {
      const aHas = idsComFunc.has(a.id) ? 0 : 1;
      const bHas = idsComFunc.has(b.id) ? 0 : 1;
      if (aHas !== bHas) return aHas - bHas;
      return a.nome.localeCompare(b.nome);
    });
  }, [clientes, dpFuncionarios]);

  const [subTab, setSubTab] = useState<SubTabPonto>('importar');
  const [empresaIdSelecionada, setEmpresaIdSelecionada] = useState<string>(
    () => empresasDisponiveis[0]?.id || ''
  );
  const [competencia, setCompetencia] = useState<string>(() => competenciaAtual());

  // Estado de importação & conciliação
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [dragAtivo, setDragAtivo] = useState(false);
  const [arquivoNome, setArquivoNome] = useState<string>('');
  const [erroImportacao, setErroImportacao] = useState<string | null>(null);
  const [periodoDetectado, setPeriodoDetectado] = useState<{ inicio?: string; fim?: string }>({});
  const [itensConciliacao, setItensConciliacao] = useState<ConciliacaoItem[]>([]);

  // Estado do fechamento em conferência
  const [fechamentoAtivo, setFechamentoAtivo] = useState<DPFechamentoPonto | null>(null);
  const [alteracoesNaoSalvas, setAlteracoesNaoSalvas] = useState(false);
  const [apuracaoSelecionadaId, setApuracaoSelecionadaId] = useState<string>('');
  const [mostrarComparativoPontomais, setMostrarComparativoPontomais] = useState(true);
  const [filtroDias, setFiltroDias] = useState<FiltroDiaConferencia>('todos');

  // Toast feedback
  const [toast, setToast] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null);
  const mostrarToast = (texto: string, tipo: 'ok' | 'erro' = 'ok') => {
    setToast({ tipo, texto });
    setTimeout(() => setToast(null), 4000);
  };

  // Modal de Ajuste Manual do Dia
  const [modalAjusteDia, setModalAjusteDia] = useState<{
    apuracaoId: string;
    diaImportado: PontoDiaImportado;
  } | null>(null);
  const [ajusteBatidasTxt, setAjusteBatidasTxt] = useState('');
  const [ajusteHorarioCombinado, setAjusteHorarioCombinado] = useState(false);
  const [ajusteForcarVr, setAjusteForcarVr] = useState<'padrao' | 'pagar' | 'nao_pagar'>('padrao');
  const [ajusteDesconsiderar, setAjusteDesconsiderar] = useState(false);
  const [ajusteJustificativa, setAjusteJustificativa] = useState('');
  const [ajusteResponsavel, setAjusteResponsavel] = useState(
    userRole === 'operacional_dp' ? 'Auxiliar DP' : 'Sócio / DP fin.up'
  );
  const [ajusteErro, setAjusteErro] = useState<string | null>(null);

  // Modal de Configuração de Regras de Ponto (reusado na Conferência, Conciliação e Aba Regras)
  const [modalConfigAlvo, setModalConfigAlvo] = useState<{
    origem: 'funcionario' | 'apuracao' | 'conciliacao';
    idAlvo: string;
    nome: string;
    salarioBase: number;
    config: DPConfigPontoFuncionario;
  } | null>(null);

  // Filtros do Histórico
  const [filtroHistEmpresa, setFiltroHistEmpresa] = useState<string>('todas');
  const [filtroHistStatus, setFiltroHistStatus] = useState<string>('todos');
  const [confirmExcluirHistId, setConfirmExcluirHistId] = useState<string | null>(null);

  // Aba Feriados & Regras
  const [anoFeriados, setAnoFeriados] = useState<number>(() => new Date().getFullYear());
  const [novoFerData, setNovoFerData] = useState('');
  const [novoFerNome, setNovoFerNome] = useState('');
  const [novoFerAbrangencia, setNovoFerAbrangencia] = useState<'Estadual' | 'Municipal' | 'CCT'>('Municipal');
  const [novoFerEmpresa, setNovoFerEmpresa] = useState<string>('todas');

  const empresaAtual = useMemo(
    () => clientes.find(c => c.id === empresaIdSelecionada) || empresasDisponiveis[0],
    [clientes, empresasDisponiveis, empresaIdSelecionada]
  );

  const funcionariosEmpresa = useMemo(() => {
    const empId = empresaAtual?.id;
    if (!empId) return dpFuncionarios;
    return dpFuncionarios.filter(f => f.empresa_id === empId);
  }, [dpFuncionarios, empresaAtual]);

  const apuracaoAtiva: PontoApuracaoFuncionario | undefined = useMemo(() => {
    if (!fechamentoAtivo || fechamentoAtivo.apuracoes.length === 0) return undefined;
    return (
      fechamentoAtivo.apuracoes.find(a => a.id === apuracaoSelecionadaId) ||
      fechamentoAtivo.apuracoes[0]
    );
  }, [fechamentoAtivo, apuracaoSelecionadaId]);

  // Estado de validação rápida do gestor (Luiz Gustavo / Igor) para folgas trabalhadas e faltas
  const [gestorValidador, setGestorValidador] = useState<string>('Luiz Gustavo');
  const [datasTrocaDraft, setDatasTrocaDraft] = useState<Record<string, string>>({});

  // Auto-alimenta de forma segura e não-destrutiva a Escala Cíclica The Black V1 para Letícia e Samira (NUNCA toca em Luara)
  const theBlackAutoAplicadoRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (dpFuncionarios.length === 0 || clientes.length === 0) return;
    for (const f of dpFuncionarios) {
      if (theBlackAutoAplicadoRef.current.has(f.id)) continue;
      const emp = clientes.find(c => c.id === f.empresa_id);
      const perfil = detectarPerfilTheBlackV1(f, emp?.nome);
      if (!perfil) continue;
      theBlackAutoAplicadoRef.current.add(f.id);
      if (f.config_ponto?.ciclo_escala?.ativo) continue;

      const novaConfig =
        perfil === 'leticia'
          ? criarConfigEscalaTheBlackLeticia(f.config_ponto)
          : criarConfigEscalaTheBlackSamira(f.config_ponto);

      updateDPFuncionario(
        f.id,
        { config_ponto: novaConfig },
        {
          alterado_por: 'GestUp Escala The Black V1',
          motivo:
            perfil === 'leticia'
              ? 'Aplicação da Escala 5×2 Cíclica The Black V1 (Letícia — 4 sem A–D, 1h pausa, Sex/Sáb +30m)'
              : 'Aplicação da Escala Horista Cíclica The Black V1 (Samira — 4 sem A–D, 1h pausa, Sex/Sáb +30m)'
        }
      );
    }
  }, [dpFuncionarios, clientes, updateDPFuncionario]);

  const handleAplicarEscalaTheBlackManual = () => {
    let aplicadas = 0;
    const nomes: string[] = [];
    for (const f of dpFuncionarios) {
      const emp = clientes.find(c => c.id === f.empresa_id);
      const perfil = detectarPerfilTheBlackV1(f, emp?.nome);
      if (!perfil) continue;
      const novaConfig =
        perfil === 'leticia'
          ? criarConfigEscalaTheBlackLeticia(f.config_ponto)
          : criarConfigEscalaTheBlackSamira(f.config_ponto);
      updateDPFuncionario(
        f.id,
        { config_ponto: novaConfig },
        {
          alterado_por: gestorValidador || 'Luiz Gustavo',
          motivo: 'Aplicação manual da Escala Cíclica The Black V1 (PDF oficial: Letícia e Samira)'
        }
      );
      aplicadas += 1;
      nomes.push(f.nome_completo);
    }
    if (aplicadas > 0) {
      mostrarToast(`Escala The Black V1 aplicada com sucesso para: ${nomes.join(', ')}!`);
    } else {
      mostrarToast('Nenhuma funcionária Letícia ou Samira encontrada vinculada à empresa The Black.', 'erro');
    }
  };

  // Validação direta do gestor (Luiz Gustavo / Igor) sobre folga trabalhada, troca de folga ou falta
  const aplicarValidacaoGestorNoDia = (params: {
    apuracaoId: string;
    dataDia: string;
    decisaoFolga?: PontoAjusteManual['decisao_folga'];
    folgaTrocadaParaData?: string;
    decisaoFalta?: PontoAjusteManual['decisao_falta'];
    justificativa: string;
  }) => {
    if (!fechamentoAtivo) return;
    const responsavel = gestorValidador.trim() || 'Luiz Gustavo';

    const atualizado: DPFechamentoPonto = {
      ...fechamentoAtivo,
      apuracoes: fechamentoAtivo.apuracoes.map(ap => {
        if (ap.id !== params.apuracaoId) return ap;
        const novosDiasImp = ap.dias_importados.map(d => {
          if (d.data !== params.dataDia) return d;
          const prevAj = d.ajuste_manual;
          const novoAjuste: PontoAjusteManual = {
            batidas_editadas: prevAj?.batidas_editadas,
            horario_combinado_sem_falta: prevAj?.horario_combinado_sem_falta,
            forcar_vr: prevAj?.forcar_vr || 'padrao',
            desconsiderar_dia: prevAj?.desconsiderar_dia,
            decisao_folga: params.decisaoFolga ?? prevAj?.decisao_folga,
            folga_trocada_para_data:
              params.decisaoFolga === 'folga_trocada'
                ? params.folgaTrocadaParaData
                : params.decisaoFolga === 'confirmada_he_folga'
                ? undefined
                : prevAj?.folga_trocada_para_data,
            decisao_falta: params.decisaoFalta ?? prevAj?.decisao_falta,
            validado_por: responsavel,
            justificativa: params.justificativa,
            alterado_por: responsavel,
            data_hora: new Date().toISOString()
          };
          return { ...d, ajuste_manual: novoAjuste };
        });

        const func = dpFuncionarios.find(f => f.id === ap.funcionario_id);
        const { diasApurados, resumo } = apurarCompetenciaFuncionario({
          diasImportados: novosDiasImp,
          config: ap.config_aplicada,
          funcionario: func,
          feriadosCustom: dpFeriados,
          empresaId: fechamentoAtivo.empresa_id
        });
        return {
          ...ap,
          dias_importados: novosDiasImp,
          dias_apurados: diasApurados,
          resumo
        };
      }),
      updated_at: new Date().toISOString()
    };

    setFechamentoAtivo(atualizado);
    setAlteracoesNaoSalvas(true);
    mostrarToast(`Validação registrada por ${responsavel} em ${formatarDataBR(params.dataDia)} e ponto recalculado!`);
  };

  // Auto-abre fechamento específico quando acessado via link direto do robô (?tab=fechamento-ponto&fechamento=<id>)
  const deepLinkAplicadoRef = useRef<string | null>(null);
  useEffect(() => {
    if (typeof window === 'undefined' || dpFechamentosPonto.length === 0) return;
    const params = new URLSearchParams(window.location.search);
    const fechId = params.get('fechamento');
    if (!fechId || deepLinkAplicadoRef.current === fechId) return;
    const alvo = dpFechamentosPonto.find(fp => fp.id === fechId);
    if (alvo) {
      deepLinkAplicadoRef.current = fechId;
      setFechamentoAtivo(alvo);
      setApuracaoSelecionadaId(alvo.apuracoes[0]?.id || '');
      setAlteracoesNaoSalvas(false);
      setSubTab('conferencia');
    }
  }, [dpFechamentosPonto]);

  // =================== HANDLERS DE IMPORTAÇÃO PONTOMAIS ===================

  const processarArquivoUpload = async (file: File) => {
    setErroImportacao(null);
    setArquivoNome(file.name);

    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    if (!['xlsx', 'xls', 'csv', 'txt'].includes(ext)) {
      setErroImportacao('Formato não suportado. Envie uma planilha .xlsx, .xls ou .csv exportada do Pontomais.');
      return;
    }

    try {
      const buffer = await file.arrayBuffer();
      const resultado = parseArquivoPontomais(buffer, file.name);

      if (!resultado.sucesso || resultado.colaboradores.length === 0) {
        setErroImportacao(resultado.erro || 'Nenhum registro de ponto encontrado na planilha.');
        setItensConciliacao([]);
        return;
      }

      if (resultado.periodoDetectado?.competencia) {
        setCompetencia(resultado.periodoDetectado.competencia);
      }
      setPeriodoDetectado({
        inicio: resultado.periodoDetectado?.inicio,
        fim: resultado.periodoDetectado?.fim
      });

      // Concilia primeiro nos funcionários da empresa selecionada; se não achar, tenta na base geral
      const baseBusca = funcionariosEmpresa.length > 0 ? funcionariosEmpresa : dpFuncionarios;
      const novosItens: ConciliacaoItem[] = resultado.colaboradores.map((col, idx) => {
        const matchEmp = conciliarColaboradorAutomatico(col.nomePlanilha, baseBusca);
        const matchGeral =
          !matchEmp && baseBusca !== dpFuncionarios
            ? conciliarColaboradorAutomatico(col.nomePlanilha, dpFuncionarios)
            : null;
        const matchFinal = matchEmp || matchGeral;

        return {
          key: `conc-${idx}-${Date.now()}`,
          importado: col,
          funcionarioId: matchFinal?.funcionarioId || '',
          confiancaAuto: matchFinal?.confianca
        };
      });

      setItensConciliacao(novosItens);
      mostrarToast(
        `${novosItens.length} colaborador(es) lido(s) com sucesso de "${file.name}". Confira a conciliação abaixo.`
      );
    } catch (err) {
      setErroImportacao(
        `Erro inesperado ao processar o arquivo: ${err instanceof Error ? err.message : 'verifique o arquivo'}.`
      );
    }
  };

  const baixarModeloPontomaisCSV = () => {
    const nomeExemplo = funcionariosEmpresa[0]?.nome_completo || 'Samira Silva (Exemplo Horista)';
    const ano = new Date().getFullYear();
    const csv = [
      `Colaborador:;${nomeExemplo}`,
      `Período:;01/11/${ano} a 30/11/${ano}`,
      'Data;1ª Entrada;1ª Saída;H. intervalo;H. faltantes;Horas normais;Horas extras fator 1 (50%);Horas extras fator 2 (100%);Adicional noturno',
      `18/11/${ano};10:02;17:01;00:00;00:00;05:55;00:49;00:00;00:00`,
      `19/11/${ano};10:00;15:55;00:00;00:00;05:40;00:00;00:00;00:00`,
      `20/11/${ano};10:02;16:30;00:00;00:00;00:00;00:00;06:13;00:00`,
      `21/11/${ano};13:16;18:28;00:00;03:16;02:39;00:00;02:33;00:00`,
      `24/11/${ano};09:57;16:00;00:00;00:00;05:48;00:00;00:00;00:00`
    ].join('\n');

    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Modelo_Pontomais_Jornada_${ano}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const gerarFechamentoEAbrirConferencia = () => {
    if (itensConciliacao.length === 0) return;

    const empId = empresaAtual?.id || 'avulsa';
    const empNome = empresaAtual?.nome || 'Empresa Não Vinculada';

    const apuracoes: PontoApuracaoFuncionario[] = itensConciliacao.map((item, idx) => {
      const func = dpFuncionarios.find(f => f.id === item.funcionarioId);
      const config = item.configOverride || criarConfigPontoPadrao(func);

      const { diasApurados, resumo } = apurarCompetenciaFuncionario({
        diasImportados: item.importado.dias,
        config,
        funcionario: func,
        feriadosCustom: dpFeriados,
        empresaId: func?.empresa_id || empId
      });

      return {
        id: `ap-${Date.now()}-${idx}`,
        funcionario_id: func?.id || `avulso-${idx}`,
        funcionario_nome: func?.nome_completo || item.importado.nomePlanilha,
        nome_planilha_pontomais: item.importado.nomePlanilha,
        config_aplicada: config,
        dias_importados: item.importado.dias,
        dias_apurados: diasApurados,
        resumo
      };
    });

    const agora = new Date().toISOString();
    const novoFechamento: DPFechamentoPonto = {
      id: `fp-${Date.now()}`,
      empresa_id: empId,
      empresa_nome: empNome,
      competencia: competencia || competenciaAtual(),
      periodo_inicio: periodoDetectado.inicio,
      periodo_fim: periodoDetectado.fim,
      status: 'Em Conferência',
      arquivo_origem_nome: arquivoNome || undefined,
      apuracoes,
      created_at: agora,
      updated_at: agora
    };

    setFechamentoAtivo(novoFechamento);
    setApuracaoSelecionadaId(apuracoes[0]?.id || '');
    setAlteracoesNaoSalvas(true);
    setFiltroDias('todos');
    setSubTab('conferencia');
    mostrarToast('Apuração CLT determinística concluída! Revise alertas e salve o fechamento.');
  };

  // =================== HANDLERS DA CONFERÊNCIA & RECÁLCULO ===================

  const recalcularFechamento = (
    base: DPFechamentoPonto,
    feriadosOverride?: DPFeriado[]
  ): DPFechamentoPonto => {
    const feriadosUsar = feriadosOverride ?? dpFeriados;
    const apuracoesRecalc = base.apuracoes.map(ap => {
      const func = dpFuncionarios.find(f => f.id === ap.funcionario_id);
      const { diasApurados, resumo } = apurarCompetenciaFuncionario({
        diasImportados: ap.dias_importados,
        config: ap.config_aplicada,
        funcionario: func,
        feriadosCustom: feriadosUsar,
        empresaId: base.empresa_id
      });
      return {
        ...ap,
        dias_apurados: diasApurados,
        resumo
      };
    });

    return {
      ...base,
      apuracoes: apuracoesRecalc,
      updated_at: new Date().toISOString()
    };
  };

  const handleSalvarFechamento = () => {
    if (!fechamentoAtivo) return;
    const atualizado: DPFechamentoPonto = {
      ...fechamentoAtivo,
      updated_at: new Date().toISOString(),
      fechado_em: fechamentoAtivo.status === 'Fechado' ? new Date().toISOString() : fechamentoAtivo.fechado_em,
      fechado_por:
        fechamentoAtivo.status === 'Fechado'
          ? userRole === 'operacional_dp'
            ? 'Auxiliar DP'
            : 'Sócio / Admin'
          : fechamentoAtivo.fechado_por
    };
    salvarDPFechamentoPonto(atualizado);
    setFechamentoAtivo(atualizado);
    setAlteracoesNaoSalvas(false);
    mostrarToast(`Fechamento ${atualizado.competencia} (${atualizado.status}) salvo na nuvem!`);
  };

  const handleAlterarStatusFechamento = (novoStatus: DPStatusFechamentoPonto) => {
    if (!fechamentoAtivo) return;
    const criticosTotal = fechamentoAtivo.apuracoes.reduce(
      (acc, a) => acc + a.resumo.qtd_alertas_criticos,
      0
    );
    if (novoStatus === 'Fechado' && criticosTotal > 0) {
      mostrarToast(
        `Atenção: há ${criticosTotal} alerta(s) crítico(s) em aberto. Recomenda-se revisar antes de finalizar.`,
        'erro'
      );
    }
    const atualizado: DPFechamentoPonto = {
      ...fechamentoAtivo,
      status: novoStatus,
      updated_at: new Date().toISOString()
    };
    setFechamentoAtivo(atualizado);
    setAlteracoesNaoSalvas(true);
  };

  // Modal Ajuste Manual do Dia
  const abrirModalAjusteDia = (apuracaoId: string, diaImportado: PontoDiaImportado) => {
    const aj = diaImportado.ajuste_manual;
    setModalAjusteDia({ apuracaoId, diaImportado });
    setAjusteBatidasTxt((aj?.batidas_editadas ?? diaImportado.batidas_originais).join('  '));
    setAjusteHorarioCombinado(Boolean(aj?.horario_combinado_sem_falta));
    setAjusteForcarVr(aj?.forcar_vr || 'padrao');
    setAjusteDesconsiderar(Boolean(aj?.desconsiderar_dia));
    setAjusteJustificativa(aj?.justificativa || '');
    setAjusteErro(null);
  };

  const aplicarAjusteManual = () => {
    if (!modalAjusteDia || !fechamentoAtivo) return;
    if (!ajusteJustificativa.trim() || ajusteJustificativa.trim().length < 4) {
      setAjusteErro('Informe uma justificativa clara (mínimo 4 caracteres) para a trilha de auditoria.');
      return;
    }

    // Parseia batidas digitadas
    const tokens = ajusteBatidasTxt
      .split(/[\s,;|]+/)
      .map(t => t.trim())
      .filter(Boolean);

    const batidasValidas: string[] = [];
    for (const tk of tokens) {
      const norm = normalizarHorarioHHMM(tk);
      if (!norm) {
        setAjusteErro(`Horário inválido: "${tk}". Use o formato HH:MM (ex: 10:00 15:55).`);
        return;
      }
      batidasValidas.push(norm);
    }

    const ajuste: PontoAjusteManual = {
      batidas_editadas: batidasValidas,
      horario_combinado_sem_falta: ajusteHorarioCombinado,
      forcar_vr: ajusteForcarVr,
      desconsiderar_dia: ajusteDesconsiderar,
      justificativa: ajusteJustificativa.trim(),
      alterado_por: ajusteResponsavel.trim() || 'Operador DP',
      data_hora: new Date().toISOString()
    };

    const atualizado: DPFechamentoPonto = {
      ...fechamentoAtivo,
      apuracoes: fechamentoAtivo.apuracoes.map(ap => {
        if (ap.id !== modalAjusteDia.apuracaoId) return ap;
        const novosDiasImp = ap.dias_importados.map(d =>
          d.data === modalAjusteDia.diaImportado.data ? { ...d, ajuste_manual: ajuste } : d
        );
        const func = dpFuncionarios.find(f => f.id === ap.funcionario_id);
        const { diasApurados, resumo } = apurarCompetenciaFuncionario({
          diasImportados: novosDiasImp,
          config: ap.config_aplicada,
          funcionario: func,
          feriadosCustom: dpFeriados,
          empresaId: fechamentoAtivo.empresa_id
        });
        return {
          ...ap,
          dias_importados: novosDiasImp,
          dias_apurados: diasApurados,
          resumo
        };
      }),
      updated_at: new Date().toISOString()
    };

    setFechamentoAtivo(atualizado);
    setAlteracoesNaoSalvas(true);
    setModalAjusteDia(null);
    mostrarToast(`Ajuste aplicado em ${formatarDataBR(modalAjusteDia.diaImportado.data)} e jornada recalculada.`);
  };

  const removerAjusteManual = () => {
    if (!modalAjusteDia || !fechamentoAtivo) return;
    const atualizado: DPFechamentoPonto = {
      ...fechamentoAtivo,
      apuracoes: fechamentoAtivo.apuracoes.map(ap => {
        if (ap.id !== modalAjusteDia.apuracaoId) return ap;
        const novosDiasImp = ap.dias_importados.map(d =>
          d.data === modalAjusteDia.diaImportado.data ? { ...d, ajuste_manual: undefined } : d
        );
        const func = dpFuncionarios.find(f => f.id === ap.funcionario_id);
        const { diasApurados, resumo } = apurarCompetenciaFuncionario({
          diasImportados: novosDiasImp,
          config: ap.config_aplicada,
          funcionario: func,
          feriadosCustom: dpFeriados,
          empresaId: fechamentoAtivo.empresa_id
        });
        return {
          ...ap,
          dias_importados: novosDiasImp,
          dias_apurados: diasApurados,
          resumo
        };
      }),
      updated_at: new Date().toISOString()
    };
    setFechamentoAtivo(atualizado);
    setAlteracoesNaoSalvas(true);
    setModalAjusteDia(null);
    mostrarToast('Ajuste manual removido. Valores restaurados para as batidas originais.');
  };

  // Salvar Modal de Configuração de Regras de Ponto
  const handleSalvarConfigModal = () => {
    if (!modalConfigAlvo) return;
    const { origem, idAlvo, config } = modalConfigAlvo;

    if (origem === 'funcionario') {
      updateDPFuncionario(
        idAlvo,
        { config_ponto: config },
        {
          alterado_por: userRole === 'operacional_dp' ? 'Auxiliar DP' : 'Sócio / Admin',
          motivo: 'Atualização de regras de fechamento de ponto (CLT / VR / HE)'
        }
      );
      // Se o funcionário estiver no fechamento ativo, atualiza e recalcula também!
      if (fechamentoAtivo && fechamentoAtivo.apuracoes.some(a => a.funcionario_id === idAlvo)) {
        const atualizado = recalcularFechamento({
          ...fechamentoAtivo,
          apuracoes: fechamentoAtivo.apuracoes.map(ap =>
            ap.funcionario_id === idAlvo ? { ...ap, config_aplicada: config } : ap
          )
        });
        setFechamentoAtivo(atualizado);
        setAlteracoesNaoSalvas(true);
      }
      mostrarToast('Regras de ponto salvas no cadastro do funcionário (com histórico de auditoria)!');
    } else if (origem === 'apuracao' && fechamentoAtivo) {
      const apAlvo = fechamentoAtivo.apuracoes.find(a => a.id === idAlvo);
      const funcCadastrado = apAlvo
        ? dpFuncionarios.find(f => f.id === apAlvo.funcionario_id)
        : undefined;

      if (funcCadastrado) {
        updateDPFuncionario(
          funcCadastrado.id,
          { config_ponto: config },
          {
            alterado_por: userRole === 'operacional_dp' ? 'Auxiliar DP' : 'Sócio / Admin',
            motivo: 'Ajuste de regra de ponto durante conferência mensal'
          }
        );
      }

      const atualizado = recalcularFechamento({
        ...fechamentoAtivo,
        apuracoes: fechamentoAtivo.apuracoes.map(ap =>
          ap.id === idAlvo ? { ...ap, config_aplicada: config } : ap
        )
      });
      setFechamentoAtivo(atualizado);
      setAlteracoesNaoSalvas(true);
      mostrarToast('Regras atualizadas e fechamento recalculado deterministicamente!');
    } else if (origem === 'conciliacao') {
      setItensConciliacao(prev =>
        prev.map(it => (it.key === idAlvo ? { ...it, configOverride: config } : it))
      );
      mostrarToast('Regra personalizada aplicada para a importação.');
    }

    setModalConfigAlvo(null);
  };

  // =================== HANDLERS DE FERIADOS ===================

  const feriadosAnoLista = useMemo(() => {
    const nacionais = gerarFeriadosNacionaisBrasil(anoFeriados);
    const customAno = dpFeriados.filter(f => f.data.startsWith(`${anoFeriados}-`));
    return {
      nacionais,
      customAno,
      consolidado: obterFeriadosAplicaveis(anoFeriados, dpFeriados, empresaAtual?.id)
    };
  }, [anoFeriados, dpFeriados, empresaAtual]);

  const handleAdicionarFeriado = (e: React.FormEvent) => {
    e.preventDefault();
    if (!novoFerData || !novoFerNome.trim()) return;
    const novo: DPFeriado = {
      id: `fer-${Date.now()}`,
      data: novoFerData,
      nome: novoFerNome.trim(),
      abrangencia: novoFerAbrangencia,
      empresa_id: novoFerEmpresa === 'todas' ? undefined : novoFerEmpresa,
      fator_he: 100
    };
    addDPFeriado(novo);
    setNovoFerData('');
    setNovoFerNome('');
    const anoNovo = parseInt(novo.data.slice(0, 4), 10);
    if (!isNaN(anoNovo)) setAnoFeriados(anoNovo);
    mostrarToast(`Feriado "${novo.nome}" (${formatarDataBR(novo.data)}) cadastrado!`);
  };

  // =================== DIAS FILTRADOS NA CONFERÊNCIA ===================

  const mapaDiasImportados = useMemo(() => {
    const m = new Map<string, PontoDiaImportado>();
    if (apuracaoAtiva) {
      for (const d of apuracaoAtiva.dias_importados) m.set(d.data, d);
    }
    return m;
  }, [apuracaoAtiva]);

  const diasFiltrados = useMemo(() => {
    if (!apuracaoAtiva) return [];
    return apuracaoAtiva.dias_apurados.filter(dia => {
      const imp = mapaDiasImportados.get(dia.data);
      if (filtroDias === 'alertas') return dia.alertas.length > 0;
      if (filtroDias === 'divergencias') return dia.divergencia_pontomais;
      if (filtroDias === 'vr') return dia.vr_devido;
      if (filtroDias === 'ajustados') return Boolean(imp?.ajuste_manual);
      return true;
    });
  }, [apuracaoAtiva, filtroDias, mapaDiasImportados]);

  const fechamentosHistoricoFiltrados = useMemo(() => {
    return dpFechamentosPonto.filter(fp => {
      if (filtroHistEmpresa !== 'todas' && fp.empresa_id !== filtroHistEmpresa) return false;
      if (filtroHistStatus !== 'todos' && fp.status !== filtroHistStatus) return false;
      return true;
    });
  }, [dpFechamentosPonto, filtroHistEmpresa, filtroHistStatus]);

  const totalAlertasAtivo = useMemo(() => {
    if (!fechamentoAtivo) return { criticos: 0, atencao: 0 };
    return fechamentoAtivo.apuracoes.reduce(
      (acc, a) => ({
        criticos: acc.criticos + a.resumo.qtd_alertas_criticos,
        atencao: acc.atencao + a.resumo.qtd_alertas_atencao
      }),
      { criticos: 0, atencao: 0 }
    );
  }, [fechamentoAtivo]);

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
              <ShieldCheck className="w-3.5 h-3.5" />
              MOTOR CLT 100% DETERMINÍSTICO • MINUTOS INTEIROS
            </div>
            <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight">
              Fechamento de Ponto &amp; Auditoria Pontomais
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              Importe relatórios do Pontomais (.xlsx / .csv), apure horistas flexíveis pela batida real sem distorções
              de grade fixa, controle gatilho de VR, feriados e gere relatórios oficiais em PDF e Excel.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2 sm:gap-3 shrink-0">
            <div className="bg-white/10 backdrop-blur-xs border border-white/15 rounded-2xl px-2.5 sm:px-3.5 py-2.5 min-w-0">
              <p className="text-[10px] uppercase tracking-wider text-slate-300 font-semibold truncate">Fechamentos</p>
              <p className="text-lg sm:text-xl font-extrabold text-white mt-0.5">{dpFechamentosPonto.length}</p>
            </div>
            <div className="bg-white/10 backdrop-blur-xs border border-white/15 rounded-2xl px-2.5 sm:px-3.5 py-2.5 min-w-0">
              <p className="text-[10px] uppercase tracking-wider text-slate-300 font-semibold truncate">Equipe DP</p>
              <p className="text-lg sm:text-xl font-extrabold text-emerald-300 mt-0.5">{dpFuncionarios.length}</p>
            </div>
            <div className="bg-white/10 backdrop-blur-xs border border-white/15 rounded-2xl px-2.5 sm:px-3.5 py-2.5 min-w-0">
              <p className="text-[10px] uppercase tracking-wider text-slate-300 font-semibold truncate">Feriados</p>
              <p className="text-lg sm:text-xl font-extrabold text-sky-300 mt-0.5">{dpFeriados.length}</p>
            </div>
          </div>
        </div>
      </div>

      {/* BARRA DE SUB-ABAS */}
      <div className="bg-white border border-slate-200 rounded-2xl p-1.5 shadow-subtle flex items-center gap-1.5 overflow-x-auto">
        <button
          type="button"
          onClick={() => setSubTab('importar')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
            subTab === 'importar'
              ? 'bg-brand-blue text-white shadow-sm'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          <Upload className="w-4 h-4" />
          <span>1. Importar Pontomais</span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('conferencia')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
            subTab === 'conferencia'
              ? 'bg-brand-blue text-white shadow-sm'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          <GitCompare className="w-4 h-4" />
          <span>2. Conferência &amp; Auditoria</span>
          {fechamentoAtivo && (
            <span
              className={`text-[10px] px-2 py-0.5 rounded-full font-extrabold ${
                totalAlertasAtivo.criticos > 0
                  ? 'bg-red-500 text-white'
                  : subTab === 'conferencia'
                  ? 'bg-white/20 text-white'
                  : 'bg-emerald-100 text-emerald-800'
              }`}
            >
              {totalAlertasAtivo.criticos > 0
                ? `${totalAlertasAtivo.criticos} crítico`
                : fechamentoAtivo.competencia}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setSubTab('historico')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
            subTab === 'historico'
              ? 'bg-brand-blue text-white shadow-sm'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          <History className="w-4 h-4" />
          <span>3. Histórico de Fechamentos</span>
          {dpFechamentosPonto.length > 0 && (
            <span
              className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${
                subTab === 'historico' ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
              }`}
            >
              {dpFechamentosPonto.length}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setSubTab('feriados')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
            subTab === 'feriados'
              ? 'bg-brand-blue text-white shadow-sm'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          <Calendar className="w-4 h-4" />
          <span>4. Feriados &amp; Regras CLT</span>
        </button>
      </div>

      {/* ==================== ABA 1: IMPORTAR PONTOMAIS & CONCILIAÇÃO ==================== */}
      {subTab === 'importar' && (
        <div className="space-y-5">
          {/* Card Seleção Empresa + Competência + Upload */}
          <div className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 shadow-subtle space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">Importar Relatório de Jornada do Pontomais</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Aceita exportação individual ou em lote (.xlsx, .xls ou .csv). O sistema extrai as batidas reais e
                  recalcula tudo em minutos inteiros.
                </p>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                {empresaAtual?.nome.toLowerCase().includes('black') && (
                  <button
                    type="button"
                    onClick={handleAplicarEscalaTheBlackManual}
                    className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold shadow-sm transition-all shrink-0"
                    title="Aplica o ciclo contínuo 4 semanas A–D (PDF V1) apenas para Letícia e Samira"
                  >
                    <Repeat className="w-3.5 h-3.5" />
                    <span>Escala The Black V1 (Letícia &amp; Samira)</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={baixarModeloPontomaisCSV}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold border border-slate-200 transition-all shrink-0"
                >
                  <Download className="w-3.5 h-3.5 text-brand-blue" />
                  <span>Baixar Modelo Pontomais (.csv)</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-700 mb-1.5">Empresa Cliente</label>
                <select
                  value={empresaAtual?.id || ''}
                  onChange={(e) => setEmpresaIdSelecionada(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-blue/20 font-medium text-slate-800"
                >
                  {empresasDisponiveis.map(c => {
                    const qtdFunc = dpFuncionarios.filter(f => f.empresa_id === c.id).length;
                    return (
                      <option key={c.id} value={c.id}>
                        {c.nome} {qtdFunc > 0 ? `(${qtdFunc} func. DP)` : ''}
                      </option>
                    );
                  })}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">Competência (MM/AAAA)</label>
                <input
                  type="text"
                  value={competencia}
                  onChange={(e) => setCompetencia(e.target.value)}
                  placeholder="11/2026"
                  className="w-full px-3.5 py-2.5 text-sm font-mono bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-blue/20 font-semibold text-slate-800"
                />
              </div>
            </div>

            {/* Zona Drag & Drop */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragAtivo(true);
              }}
              onDragLeave={() => setDragAtivo(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragAtivo(false);
                const f = e.dataTransfer.files?.[0];
                if (f) void processarArquivoUpload(f);
              }}
              onClick={() => fileInputRef.current?.click()}
              className={`border-2 border-dashed rounded-2xl p-8 text-center cursor-pointer transition-all ${
                dragAtivo
                  ? 'border-brand-blue bg-brand-blue-light/40 scale-[1.01]'
                  : 'border-slate-300 bg-slate-50/70 hover:border-brand-blue/60 hover:bg-blue-50/30'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv,.txt"
                className="hidden"
                data-testid="pontomais-file-input"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void processarArquivoUpload(f);
                  e.target.value = '';
                }}
              />
              <div className="w-12 h-12 rounded-2xl bg-brand-blue/10 text-brand-blue flex items-center justify-center mx-auto mb-3">
                <FileSpreadsheet className="w-6 h-6" />
              </div>
              <p className="text-sm font-bold text-slate-800">
                Arraste o relatório do Pontomais aqui ou clique para selecionar
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Suporta <strong>.xlsx</strong>, <strong>.xls</strong> e <strong>.csv</strong> (Relatório de Jornada
                com 1ª/2ª/3ª Entrada e Saída, H. intervalo, H. faltantes, HE 50%/100% e Adic. Noturno)
              </p>
              {arquivoNome && (
                <div className="mt-3 inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 text-xs font-bold">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Arquivo carregado: {arquivoNome}
                </div>
              )}
            </div>

            {erroImportacao && (
              <div className="p-4 rounded-2xl bg-red-50 border border-red-200 flex items-start gap-3 text-xs text-red-800">
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">Não foi possível importar o arquivo</p>
                  <p className="mt-0.5 text-red-700">{erroImportacao}</p>
                </div>
              </div>
            )}
          </div>

          {/* Card de Conciliação de Colaboradores & Pré-Visualização */}
          {itensConciliacao.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 shadow-subtle space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                    <UserCheck className="w-5 h-5 text-brand-green" />
                    Conciliação de Colaboradores ({itensConciliacao.length})
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Vincule cada nome lido da planilha ao funcionário cadastrado no GestUp para herdar salário, valor-hora
                    e regras de ponto/VR.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={gerarFechamentoEAbrirConferencia}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-brand-blue hover:bg-brand-blue-hover text-white text-xs font-bold shadow-sm transition-all"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>Processar Apuração CLT &amp; Abrir Conferência</span>
                </button>
              </div>

              <div className="overflow-x-auto border border-slate-200 rounded-2xl">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500">
                      <th className="py-3 px-4 font-bold">Nome na Planilha Pontomais</th>
                      <th className="py-3 px-4 font-bold">Dias / Batidas</th>
                      <th className="py-3 px-4 font-bold">Funcionário Vinculado no GestUp</th>
                      <th className="py-3 px-4 font-bold">Regra Aplicada</th>
                      <th className="py-3 px-4 font-bold text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {itensConciliacao.map(item => {
                      const func = dpFuncionarios.find(f => f.id === item.funcionarioId);
                      const cfg = item.configOverride || criarConfigPontoPadrao(func);
                      const diasComBatida = item.importado.dias.filter(d => d.batidas_originais.length > 0).length;

                      return (
                        <tr key={item.key} className="hover:bg-slate-50/70">
                          <td className="py-3 px-4">
                            <p className="font-bold text-slate-900">{item.importado.nomePlanilha}</p>
                            {item.confiancaAuto && item.funcionarioId && (
                              <span className="inline-flex items-center gap-1 mt-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                                Match {item.confiancaAuto}
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 font-mono text-slate-700">
                            <strong>{item.importado.dias.length}</strong> dias ({diasComBatida} c/ batida)
                          </td>
                          <td className="py-3 px-4 min-w-[240px]">
                            <select
                              value={item.funcionarioId}
                              onChange={(e) => {
                                const novoId = e.target.value;
                                setItensConciliacao(prev =>
                                  prev.map(it =>
                                    it.key === item.key
                                      ? { ...it, funcionarioId: novoId, confiancaAuto: 'manual' }
                                      : it
                                  )
                                );
                              }}
                              className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-blue/20"
                            >
                              <option value="">— Avulso (usar regra padrão / customizada) —</option>
                              {funcionariosEmpresa.length > 0 && (
                                <optgroup label={`Funcionários de ${empresaAtual?.nome || 'Empresa'}`}>
                                  {funcionariosEmpresa.map(f => (
                                    <option key={f.id} value={f.id}>
                                      {f.nome_completo} ({f.cargo})
                                    </option>
                                  ))}
                                </optgroup>
                              )}
                              {dpFuncionarios.filter(f => f.empresa_id !== empresaAtual?.id).length > 0 && (
                                <optgroup label="Outras Empresas">
                                  {dpFuncionarios
                                    .filter(f => f.empresa_id !== empresaAtual?.id)
                                    .map(f => (
                                      <option key={f.id} value={f.id}>
                                        {f.nome_completo} ({f.cargo})
                                      </option>
                                    ))}
                                </optgroup>
                              )}
                            </select>
                          </td>
                          <td className="py-3 px-4">
                            <div className="space-y-0.5 text-[11px] text-slate-600">
                              <p className="font-bold text-slate-800">
                                {cfg.tipo_jornada === 'horista_flexivel' ? 'Horista Flexível' : 'Mensalista Fixa'} •{' '}
                                {formatarMinutosParaHHMM(cfg.jornada_diaria_minutos)}
                              </p>
                              <p>
                                Pausa {cfg.pausa_padrao_minutos}m • VR{' '}
                                {cfg.regra_vr.ativo
                                  ? `> ${formatarMinutosParaHHMM(cfg.regra_vr.gatilho_minutos)} (${cfg.regra_vr.base_calculo})`
                                  : 'Off'}
                              </p>
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right">
                            <button
                              type="button"
                              onClick={() =>
                                setModalConfigAlvo({
                                  origem: 'conciliacao',
                                  idAlvo: item.key,
                                  nome: func?.nome_completo || item.importado.nomePlanilha,
                                  salarioBase: func?.salario_base || 0,
                                  config: cfg
                                })
                              }
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs transition-all"
                            >
                              <Settings2 className="w-3.5 h-3.5 text-brand-blue" />
                              Regra
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ==================== ABA 2: PAINEL DE AUDITORIA & CONFERÊNCIA ==================== */}
      {subTab === 'conferencia' && (
        <div className="space-y-5">
          {!fechamentoAtivo || !apuracaoAtiva ? (
            <div className="bg-white border border-slate-200 rounded-3xl p-10 text-center space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
                <Clock className="w-7 h-7" />
              </div>
              <div className="max-w-md mx-auto">
                <h3 className="text-base font-bold text-slate-900">Nenhum fechamento em conferência</h3>
                <p className="text-xs text-slate-500 mt-1">
                  Importe um relatório do Pontomais na aba 1 ou reabra um fechamento salvo no Histórico.
                </p>
              </div>
              <div className="flex items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => setSubTab('importar')}
                  className="px-4 py-2.5 rounded-xl bg-brand-blue text-white text-xs font-bold shadow-sm hover:bg-brand-blue-hover transition-all"
                >
                  Importar Pontomais
                </button>
                <button
                  type="button"
                  onClick={() => setSubTab('historico')}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold hover:bg-slate-200 transition-all"
                >
                  Ver Histórico ({dpFechamentosPonto.length})
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Cabeçalho do Fechamento Ativo + Exportadores + Status */}
              <div className="bg-white border border-slate-200 rounded-3xl p-4 sm:p-5 shadow-subtle space-y-4">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-base sm:text-lg font-extrabold text-slate-900">
                        {fechamentoAtivo.empresa_nome}
                      </h3>
                      <span className="px-2.5 py-0.5 rounded-full bg-brand-blue-light text-brand-blue text-xs font-extrabold font-mono">
                        {fechamentoAtivo.competencia}
                      </span>
                      {alteracoesNaoSalvas && (
                        <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[11px] font-bold">
                          Alterações não salvas
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500">
                      Origem: {fechamentoAtivo.arquivo_origem_nome || 'Planilha Pontomais'} •{' '}
                      {fechamentoAtivo.apuracoes.length} colaborador(es) na competência
                    </p>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <select
                      value={fechamentoAtivo.status}
                      onChange={(e) =>
                        handleAlterarStatusFechamento(e.target.value as DPStatusFechamentoPonto)
                      }
                      className={`px-3 py-2 rounded-xl text-xs font-bold border focus:outline-none ${
                        fechamentoAtivo.status === 'Fechado'
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                          : fechamentoAtivo.status === 'Em Conferência'
                          ? 'bg-blue-50 text-brand-blue border-blue-200'
                          : 'bg-slate-100 text-slate-700 border-slate-200'
                      }`}
                    >
                      <option value="Rascunho">Status: Rascunho</option>
                      <option value="Em Conferência">Status: Em Conferência</option>
                      <option value="Fechado">Status: Fechado</option>
                    </select>

                    <button
                      type="button"
                      onClick={() => {
                        setFechamentoAtivo(recalcularFechamento(fechamentoAtivo));
                        setAlteracoesNaoSalvas(true);
                        mostrarToast('Apuração recalculada com as regras e feriados atuais.');
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-all"
                      title="Recalcular com feriados e regras mais recentes"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Recalcular</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleSalvarFechamento}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-brand-blue hover:bg-brand-blue-hover text-white text-xs font-bold shadow-sm transition-all"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>Salvar na Nuvem</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        const emp = clientes.find(c => c.id === fechamentoAtivo.empresa_id);
                        const func = dpFuncionarios.find(f => f.id === apuracaoAtiva.funcionario_id);
                        exportarRelatorioAuditoriaEscalaPDF({
                          fechamento: fechamentoAtivo,
                          apuracao: apuracaoAtiva,
                          empresa: emp,
                          funcionario: func
                        });
                        mostrarToast(`Relatório de Auditoria de Escala (PDF) gerado para ${apuracaoAtiva.funcionario_nome}!`);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold transition-all shadow-sm"
                      title="Gera PDF de Auditoria com faltas/DSR, folgas trabalhadas e trocas validadas"
                    >
                      <ClipboardCheck className="w-3.5 h-3.5" />
                      <span>Auditoria PDF</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        const emp = clientes.find(c => c.id === fechamentoAtivo.empresa_id);
                        const func = dpFuncionarios.find(f => f.id === apuracaoAtiva.funcionario_id);
                        exportarRelatorioPontoPDF({
                          fechamento: fechamentoAtivo,
                          apuracao: apuracaoAtiva,
                          empresa: emp,
                          funcionario: func
                        });
                        mostrarToast(`PDF gerado para ${apuracaoAtiva.funcionario_nome}!`);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition-all"
                    >
                      <FileText className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Espelho PDF</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        exportarFechamentoPontoExcel(fechamentoAtivo);
                        mostrarToast('Planilha Excel (.xlsx) para folha exportada!');
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-all"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                      <span>Excel</span>
                    </button>
                  </div>
                </div>

                {/* Seletor de Colaboradores (quando há lote) */}
                {fechamentoAtivo.apuracoes.length > 1 && (
                  <div className="flex items-center gap-2 overflow-x-auto pt-2 border-t border-slate-100">
                    <span className="text-[11px] font-bold uppercase text-slate-400 shrink-0 mr-1">
                      Colaboradores:
                    </span>
                    {fechamentoAtivo.apuracoes.map(ap => {
                      const ativo = ap.id === apuracaoAtiva.id;
                      return (
                        <button
                          key={ap.id}
                          type="button"
                          onClick={() => setApuracaoSelecionadaId(ap.id)}
                          className={`flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all border ${
                            ativo
                              ? 'bg-slate-900 text-white border-slate-900'
                              : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          <span>{ap.funcionario_nome}</span>
                          {ap.resumo.qtd_alertas_criticos > 0 && (
                            <span className="px-1.5 py-0.2 rounded-full bg-red-500 text-white text-[10px]">
                              {ap.resumo.qtd_alertas_criticos}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Faixa de Regra Aplicada ao Colaborador Atual */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-700">
                    <span className="font-extrabold text-slate-900">{apuracaoAtiva.funcionario_nome}</span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-brand-blue-light text-brand-blue font-bold text-[11px]">
                      <Scale className="w-3 h-3" />
                      {obterLabelEscalaPonto(apuracaoAtiva.config_aplicada.escala_tipo)}
                    </span>
                    <span>
                      Meta: <strong className="font-mono">{formatarMinutosParaHHMM(apuracaoAtiva.config_aplicada.jornada_diaria_minutos)}</strong>
                    </span>
                    <span>
                      Folgas: <strong>{apuracaoAtiva.config_aplicada.folgas_minimas_semana ?? 1}/sem</strong>
                    </span>
                    <span>
                      Pausa: <strong>{apuracaoAtiva.config_aplicada.pausa_padrao_minutos}m</strong>
                    </span>
                    <span>
                      VR:{' '}
                      <strong>
                        {apuracaoAtiva.config_aplicada.regra_vr.ativo
                          ? `> ${formatarMinutosParaHHMM(apuracaoAtiva.config_aplicada.regra_vr.gatilho_minutos)} (${apuracaoAtiva.config_aplicada.regra_vr.base_calculo}${apuracaoAtiva.config_aplicada.regra_vr.aplicar_tolerancia_clt_vr ? ' c/ Tol.' : ''}) • ${fmtBRL(apuracaoAtiva.config_aplicada.regra_vr.valor_unitario)}`
                          : 'Desativado'}
                      </strong>
                    </span>
                    <span>
                      Valor-Hora: <strong className="text-brand-blue">{fmtBRL(apuracaoAtiva.resumo.valor_hora_base)}</strong>
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      const func = dpFuncionarios.find(f => f.id === apuracaoAtiva.funcionario_id);
                      setModalConfigAlvo({
                        origem: 'apuracao',
                        idAlvo: apuracaoAtiva.id,
                        nome: apuracaoAtiva.funcionario_nome,
                        salarioBase: func?.salario_base || 0,
                        config: apuracaoAtiva.config_aplicada
                      });
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white hover:bg-brand-blue hover:text-white text-slate-700 border border-slate-200 text-xs font-bold transition-all shrink-0"
                  >
                    <Settings2 className="w-3.5 h-3.5" />
                    <span>Configurar Regras</span>
                  </button>
                </div>
              </div>

              {/* CARDS DE KPI + PRÉVIA FINANCEIRA (COM DSR LEI 605/49 & SÚMULA 172 TST) */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7 gap-3">
                <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-subtle">
                  <p className="text-[11px] font-bold uppercase text-slate-400">Horas Normais</p>
                  <p className="text-xl font-extrabold font-mono text-slate-900 mt-1">
                    {formatarMinutosParaHHMM(apuracaoAtiva.resumo.total_normais_min)}
                  </p>
                  <p className="text-xs font-semibold text-slate-500 mt-0.5">
                    {fmtBRL(apuracaoAtiva.resumo.valor_normais)}
                  </p>
                </div>

                <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-subtle">
                  <p className="text-[11px] font-bold uppercase text-blue-600">
                    HE {apuracaoAtiva.config_aplicada.regra_he.percentual_he_1}%
                  </p>
                  <p className="text-xl font-extrabold font-mono text-brand-blue mt-1">
                    {formatarMinutosParaHHMM(apuracaoAtiva.resumo.total_he_50_min)}
                  </p>
                  <p className="text-xs font-semibold text-slate-500 mt-0.5">
                    {fmtBRL(apuracaoAtiva.resumo.valor_he_50)}
                  </p>
                </div>

                <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-subtle">
                  <p className="text-[11px] font-bold uppercase text-purple-600">
                    HE {apuracaoAtiva.config_aplicada.regra_he.percentual_he_2}%
                  </p>
                  <p className="text-xl font-extrabold font-mono text-purple-700 mt-1">
                    {formatarMinutosParaHHMM(apuracaoAtiva.resumo.total_he_100_min)}
                  </p>
                  <p className="text-xs font-semibold text-slate-500 mt-0.5">
                    {fmtBRL(apuracaoAtiva.resumo.valor_he_100)}
                  </p>
                </div>

                <div
                  className="bg-emerald-50/60 border border-emerald-200 rounded-2xl p-4 shadow-subtle"
                  title={`Calendário do mês: ${apuracaoAtiva.resumo.dias_uteis_mes ?? '-'} dias úteis / ${apuracaoAtiva.resumo.domingos_feriados_mes ?? '-'} domingos e feriados (Lei 605/49 + Súmula 172 TST)`}
                >
                  <p className="text-[11px] font-bold uppercase text-emerald-700">DSR + Reflexos</p>
                  <p className="text-lg font-extrabold text-emerald-900 mt-1">
                    {fmtBRL(
                      (apuracaoAtiva.resumo.valor_dsr_normais || 0) +
                        (apuracaoAtiva.resumo.valor_dsr_reflexo || 0)
                    )}
                  </p>
                  <p className="text-[10px] font-semibold text-emerald-800/80 mt-0.5 leading-tight">
                    {(apuracaoAtiva.resumo.valor_dsr_normais || 0) > 0
                      ? `Hor.: ${fmtBRL(apuracaoAtiva.resumo.valor_dsr_normais || 0)} • `
                      : ''}
                    Refl.: {fmtBRL(apuracaoAtiva.resumo.valor_dsr_reflexo || 0)}
                    {apuracaoAtiva.resumo.dias_uteis_mes
                      ? ` (${apuracaoAtiva.resumo.domingos_feriados_mes}/${apuracaoAtiva.resumo.dias_uteis_mes})`
                      : ''}
                  </p>
                </div>

                <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-subtle">
                  <p className="text-[11px] font-bold uppercase text-amber-600">Vale-Refeição</p>
                  <p className="text-xl font-extrabold font-mono text-amber-700 mt-1">
                    {apuracaoAtiva.resumo.total_vrs} <span className="text-xs font-sans font-bold">VRs</span>
                  </p>
                  <p className="text-xs font-semibold text-slate-500 mt-0.5">
                    {fmtBRL(apuracaoAtiva.resumo.valor_vr_total)}
                  </p>
                </div>

                <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-subtle">
                  <p className="text-[11px] font-bold uppercase text-indigo-600">Noturno / Faltas</p>
                  <p className="text-sm font-extrabold font-mono text-indigo-700 mt-1">
                    Not: {formatarMinutosParaHHMM(apuracaoAtiva.resumo.total_noturno_min)}
                  </p>
                  <p className="text-sm font-extrabold font-mono text-red-600">
                    Fal: {formatarMinutosParaHHMM(apuracaoAtiva.resumo.total_faltas_min)}
                  </p>
                </div>

                <div className="bg-gradient-to-br from-slate-900 to-[#0F2C59] text-white rounded-2xl p-4 shadow-sm col-span-2 sm:col-span-1">
                  <p className="text-[11px] font-bold uppercase text-emerald-300">Prévia Estimada</p>
                  <p className="text-lg sm:text-xl font-extrabold text-white mt-1">
                    {fmtBRL(apuracaoAtiva.resumo.valor_total_estimado)}
                  </p>
                  <p className="text-[11px] text-slate-300 mt-0.5">
                    {apuracaoAtiva.resumo.total_dias_trabalhados} dia(s) • c/ DSR + VR
                  </p>
                </div>
              </div>

              {/* ALERTA DE PASSIVO TRABALHISTA — INTRAJORNADA SUPRIMIDA (ART. 71 §4º CLT) */}
              {(apuracaoAtiva.resumo.total_intrajornada_suprimida_min || 0) > 0 && (
                <div className="p-4 rounded-2xl bg-red-50 border border-red-300 text-red-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <ShieldAlert className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
                    <div className="text-xs">
                      <p className="font-extrabold text-red-900">
                        ⚠️ Passivo Trabalhista Detectado — Intervalo Intrajornada Suprimido (Art. 71 §4º CLT)
                      </p>
                      <p className="text-[11px] text-red-800 mt-0.5">
                        Total de{' '}
                        <strong className="font-mono">
                          {formatarMinutosParaHHMM(apuracaoAtiva.resumo.total_intrajornada_suprimida_min || 0)}
                        </strong>{' '}
                        de intervalo obrigatório não usufruído na competência (ex.: jornada &gt; 6h sem 1h de almoço).
                        Valor informativo não somado à folha normal; regularize ou lance verba indenizatória (+50%).
                      </p>
                    </div>
                  </div>
                  <div className="px-3 py-2 rounded-xl bg-white border border-red-200 text-right shrink-0">
                    <span className="block text-[10px] font-bold uppercase text-red-600">
                      Indenização Estimada (+50%)
                    </span>
                    <span className="text-base font-extrabold text-red-700 font-mono">
                      {fmtBRL(apuracaoAtiva.resumo.passivo_intrajornada_estimado || 0)}
                    </span>
                  </div>
                </div>
              )}

              {/* FAIXA DE AUDITORIA (ALERTAS CRÍTICOS, ATENÇÃO E DIVERGÊNCIAS PONTOMAIS) */}
              {(apuracaoAtiva.resumo.qtd_alertas_criticos > 0 ||
                apuracaoAtiva.resumo.qtd_alertas_atencao > 0 ||
                apuracaoAtiva.resumo.qtd_divergencias_pontomais > 0) && (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div
                    className={`p-3.5 rounded-2xl border flex items-center gap-3 ${
                      apuracaoAtiva.resumo.qtd_alertas_criticos > 0
                        ? 'bg-red-50 border-red-200 text-red-900'
                        : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    }`}
                  >
                    <ShieldAlert
                      className={`w-5 h-5 shrink-0 ${
                        apuracaoAtiva.resumo.qtd_alertas_criticos > 0 ? 'text-red-600' : 'text-emerald-600'
                      }`}
                    />
                    <div className="text-xs">
                      <p className="font-extrabold">
                        🔴 {apuracaoAtiva.resumo.qtd_alertas_criticos} Alerta(s) Crítico(s)
                      </p>
                      <p className="text-[11px] opacity-80">
                        Batida ímpar, intrajornada Art. 71, 7º dia OJ 410 ou interjornada &lt; 11h
                      </p>
                    </div>
                  </div>

                  <div className="p-3.5 rounded-2xl border bg-amber-50 border-amber-200 text-amber-900 flex items-center gap-3">
                    <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
                    <div className="text-xs">
                      <p className="font-extrabold">
                        🟡 {apuracaoAtiva.resumo.qtd_alertas_atencao} Ponto(s) de Atenção
                      </p>
                      <p className="text-[11px] opacity-80">
                        Folgas semanais, casos-limite VR, feriados trabalhados e horários combinados
                      </p>
                    </div>
                  </div>

                  <div className="p-3.5 rounded-2xl border bg-blue-50 border-blue-200 text-blue-950 flex items-center gap-3">
                    <GitCompare className="w-5 h-5 text-brand-blue shrink-0" />
                    <div className="text-xs">
                      <p className="font-extrabold">
                        {apuracaoAtiva.resumo.qtd_divergencias_pontomais} Divergência(s) Pontomais Corrigida(s)
                      </p>
                      <p className="text-[11px] opacity-80">
                        Recalculado pela batida real CLT sem distorções de grade fixa
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* PAINEL DE AUDITORIA SEMANAL (FOLGAS 5x2 / 6x1, CARGA SEMANAL & DOMINGOS) */}
              {apuracaoAtiva.resumo.semanas_auditoria &&
                apuracaoAtiva.resumo.semanas_auditoria.length > 0 && (
                  <div className="bg-white border border-slate-200 rounded-3xl p-4 sm:p-5 shadow-subtle space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <CalendarDays className="w-4 h-4 text-brand-blue shrink-0" />
                        <div>
                          <h4 className="text-xs sm:text-sm font-extrabold text-slate-900">
                            Auditoria Semanal de Folgas, Carga &amp; Domingos (CLT / Lei 605/49)
                          </h4>
                          <p className="text-[11px] text-slate-500">
                            Valida automaticamente 1 ou 2 folgas por semana, 7º dia consecutivo (OJ 410 TST) e descanso dominical
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 flex-wrap text-[11px] font-bold">
                        <span className="px-2.5 py-1 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800">
                          Domingos Folgados: {apuracaoAtiva.resumo.domingos_folgados_mes ?? 0}
                        </span>
                        <span
                          className={`px-2.5 py-1 rounded-xl border ${
                            (apuracaoAtiva.resumo.domingos_trabalhados_mes || 0) > 0
                              ? 'bg-purple-50 border-purple-200 text-purple-800'
                              : 'bg-slate-50 border-slate-200 text-slate-600'
                          }`}
                        >
                          Domingos Trabalhados: {apuracaoAtiva.resumo.domingos_trabalhados_mes ?? 0}
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                      {apuracaoAtiva.resumo.semanas_auditoria.map((sem, idx) => {
                        const critico = sem.teve_setimo_dia || (sem.folga_insuficiente && sem.dias_trabalhados >= 7);
                        const atencao = !critico && (sem.folga_insuficiente || sem.teve_falta);
                        return (
                          <div
                            key={`${sem.semana_inicio}-${idx}`}
                            className={`p-3 rounded-2xl border text-xs space-y-1.5 ${
                              critico
                                ? 'bg-red-50/70 border-red-300'
                                : atencao
                                ? 'bg-amber-50/70 border-amber-300'
                                : 'bg-slate-50/70 border-slate-200'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="font-mono font-extrabold text-slate-900 text-[11px]">
                                {sem.label || `${formatarDataBR(sem.semana_inicio).slice(0, 5)} – ${formatarDataBR(sem.semana_fim).slice(0, 5)}`}
                              </span>
                              <span
                                className={`px-1.5 py-0.5 rounded-md text-[10px] font-extrabold ${
                                  critico
                                    ? 'bg-red-600 text-white'
                                    : atencao
                                    ? 'bg-amber-500 text-white'
                                    : 'bg-emerald-100 text-emerald-800'
                                }`}
                              >
                                {critico ? 'Crítico' : atencao ? 'Atenção' : '✓ OK'}
                              </span>
                            </div>

                            <div className="flex items-center justify-between text-[11px] text-slate-600">
                              <span>Trab.: <strong className="text-slate-900">{sem.dias_trabalhados}d</strong></span>
                              <span>
                                Folgas:{' '}
                                <strong
                                  className={
                                    sem.folga_insuficiente ? 'text-red-700' : 'text-emerald-700'
                                  }
                                >
                                  {sem.folgas_cumpridas}/{sem.folgas_exigidas}
                                </strong>
                              </span>
                            </div>

                            <div className="flex items-center justify-between text-[11px] text-slate-600">
                              <span>Carga:</span>
                              <span className="font-mono font-bold text-slate-800">
                                {formatarMinutosParaHHMM(sem.total_liquido_min)} / {formatarMinutosParaHHMM(sem.carga_semanal_meta_min)}
                              </span>
                            </div>

                            {sem.alerta_resumo && (
                              <p className="text-[10px] font-semibold text-red-800 leading-tight pt-1 border-t border-black/5">
                                {sem.alerta_resumo}
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

              {/* PAINEL INTERATIVO: AUDITORIA DE ESCALA & VALIDAÇÃO DO GESTOR (LUIZ / IGOR) */}
              {(() => {
                const ocorrenciasEscala = apuracaoAtiva.dias_apurados.filter(
                  d =>
                    d.status_auditoria_escala &&
                    d.status_auditoria_escala !== 'conforme'
                );
                const temCiclo = Boolean(apuracaoAtiva.config_aplicada.ciclo_escala?.ativo);
                if (!temCiclo && ocorrenciasEscala.length === 0) return null;

                const pendencias = apuracaoAtiva.resumo.qtd_pendencias_gestor || 0;

                return (
                  <div className="bg-white border-2 border-orange-200 rounded-3xl p-4 sm:p-5 shadow-subtle space-y-4">
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                      <div className="flex items-start gap-2.5">
                        <div className="w-9 h-9 rounded-2xl bg-orange-100 text-orange-700 flex items-center justify-center shrink-0">
                          <ClipboardCheck className="w-5 h-5" />
                        </div>
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <h4 className="text-sm font-extrabold text-slate-900">
                              Auditoria de Escala &amp; Validação do Gestor
                            </h4>
                            {pendencias > 0 ? (
                              <span className="px-2.5 py-0.5 rounded-full bg-orange-600 text-white text-[11px] font-extrabold">
                                {pendencias} aguardando validação
                              </span>
                            ) : (
                              <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-extrabold">
                                ✓ Tudo validado
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-500 mt-0.5">
                            Confirme trabalhos em dia de folga (HE vs. folga trocada + data destino) e faltas em dia de trabalho (perda de DSR — Art. 6º Lei 605/49) antes de emitir o Relatório de Auditoria.
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[11px] font-bold text-slate-500">Validando como:</span>
                        {['Luiz Gustavo', 'Igor'].map(nomeG => (
                          <button
                            key={nomeG}
                            type="button"
                            onClick={() => setGestorValidador(nomeG)}
                            className={`px-2.5 py-1.5 rounded-xl text-xs font-bold border transition-all ${
                              gestorValidador === nomeG
                                ? 'bg-slate-900 text-white border-slate-900'
                                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                            }`}
                          >
                            {nomeG}
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() => {
                            const emp = clientes.find(c => c.id === fechamentoAtivo.empresa_id);
                            const func = dpFuncionarios.find(f => f.id === apuracaoAtiva.funcionario_id);
                            exportarRelatorioAuditoriaEscalaPDF({
                              fechamento: fechamentoAtivo,
                              apuracao: apuracaoAtiva,
                              empresa: emp,
                              funcionario: func
                            });
                            mostrarToast(`Relatório de Auditoria (PDF) gerado!`);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold shadow-sm transition-all"
                        >
                          <ClipboardCheck className="w-3.5 h-3.5" />
                          <span>Gerar Relatório de Auditoria (PDF)</span>
                        </button>
                      </div>
                    </div>

                    {ocorrenciasEscala.length === 0 ? (
                      <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 font-semibold flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span>
                          Nenhuma divergência entre a escala programada ({apuracaoAtiva.config_aplicada.ciclo_escala?.nome || 'Escala'}) e as batidas importadas neste período.
                        </span>
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {ocorrenciasEscala.map(dia => {
                          const ehOcorrenciaFolga =
                            dia.status_auditoria_escala === 'folga_trabalhada_pendente' ||
                            dia.status_auditoria_escala === 'folga_trabalhada_confirmada' ||
                            dia.status_auditoria_escala === 'folga_trocada_origem';

                          const keyDraft = `${apuracaoAtiva.id}:${dia.data}`;
                          const dataTrocaAtual =
                            datasTrocaDraft[keyDraft] ?? dia.folga_trocada_relacionada_data ?? '';

                          return (
                            <div
                              key={dia.data}
                              className={`p-3.5 rounded-2xl border flex flex-col xl:flex-row xl:items-center justify-between gap-3 ${
                                dia.status_auditoria_escala === 'folga_trabalhada_pendente' ||
                                dia.status_auditoria_escala === 'falta_pendente_validacao'
                                  ? 'bg-amber-50/70 border-amber-300'
                                  : dia.status_auditoria_escala === 'falta_injustificada_dsr'
                                  ? 'bg-red-50/70 border-red-300'
                                  : 'bg-emerald-50/50 border-emerald-200'
                              }`}
                            >
                              <div className="space-y-1 text-xs">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-mono font-extrabold text-slate-900">
                                    {formatarDataBR(dia.data)} ({obterNomeDiaSemanaCurto(dia.data)})
                                  </span>
                                  {dia.semana_ciclo_label && (
                                    <span className="px-2 py-0.5 rounded-md bg-slate-900 text-white text-[10px] font-bold">
                                      {dia.semana_ciclo_label}
                                    </span>
                                  )}
                                  {ehOcorrenciaFolga ? (
                                    <span className="px-2 py-0.5 rounded-md bg-orange-100 text-orange-900 text-[10px] font-extrabold">
                                      Programado: FOLGA • Trabalhou {dia.batidas_efetivas.join('–')} ({formatarMinutosParaHHMM(dia.tempo_liquido_min)})
                                    </span>
                                  ) : (
                                    <span className="px-2 py-0.5 rounded-md bg-red-100 text-red-900 text-[10px] font-extrabold">
                                      Programado: TRABALHA (Meta {formatarMinutosParaHHMM(dia.meta_dia_min || 0)}) • Sem batidas
                                    </span>
                                  )}
                                </div>

                                <p className="text-[11px] text-slate-700 font-medium">
                                  {dia.status_auditoria_escala === 'folga_trabalhada_pendente' && (
                                    <>Este dia estava programado como <strong>FOLGA</strong>. Realmente trabalhou na folga (pagar HE) ou a folga foi trocada para outro dia?</>
                                  )}
                                  {dia.status_auditoria_escala === 'folga_trabalhada_confirmada' && (
                                    <span className="text-emerald-800 font-bold">
                                      ✓ Validado por {dia.validado_por || 'Gestor'}: Trabalhou na folga (não foi trocada) — HE aplicada.
                                    </span>
                                  )}
                                  {dia.status_auditoria_escala === 'folga_trocada_origem' && (
                                    <span className="text-blue-800 font-bold">
                                      ⇄ Validado por {dia.validado_por || 'Gestor'}: Folga trocada para{' '}
                                      {dia.folga_trocada_relacionada_data
                                        ? formatarDataBR(dia.folga_trocada_relacionada_data)
                                        : 'outra data'}{' '}
                                      — apurado como dia normal (sem HE de folga).
                                    </span>
                                  )}
                                  {dia.status_auditoria_escala === 'falta_pendente_validacao' && (
                                    <>Faltou em dia previsto como <strong>TRABALHA</strong>. <strong>Aviso de perda de DSR (Art. 6º Lei 605/49)</strong> caso seja falta injustificada.</>
                                  )}
                                  {dia.status_auditoria_escala === 'falta_injustificada_dsr' && (
                                    <span className="text-red-800 font-bold">
                                      ✗ Confirmado por {dia.validado_por || 'Gestor'}: Falta injustificada — PERDA DE DSR (Art. 6º Lei 605/49).
                                    </span>
                                  )}
                                  {dia.status_auditoria_escala === 'falta_justificada' && (
                                    <span className="text-emerald-800 font-bold">
                                      📄 Validado por {dia.validado_por || 'Gestor'}: Falta justificada / Atestado — DSR preservado.
                                    </span>
                                  )}
                                  {dia.status_auditoria_escala === 'folga_trocada_destino' && (
                                    <span className="text-blue-800 font-bold">
                                      ⇄ Compensada automaticamente por troca de folga (trabalhou em{' '}
                                      {dia.folga_trocada_relacionada_data
                                        ? formatarDataBR(dia.folga_trocada_relacionada_data)
                                        : 'outro dia'}
                                      ) — sem falta e DSR preservado.
                                    </span>
                                  )}
                                </p>
                              </div>

                              {/* Botões de Ação Rápida do Gestor */}
                              <div className="flex items-center gap-2 flex-wrap shrink-0">
                                {ehOcorrenciaFolga ? (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        aplicarValidacaoGestorNoDia({
                                          apuracaoId: apuracaoAtiva.id,
                                          dataDia: dia.data,
                                          decisaoFolga: 'confirmada_he_folga',
                                          justificativa: `Gestor (${gestorValidador}) confirmou: era folga e trabalhou sem troca`
                                        })
                                      }
                                      className={`px-3 py-1.5 rounded-xl text-[11px] font-bold transition-all border ${
                                        dia.status_auditoria_escala === 'folga_trabalhada_confirmada'
                                          ? 'bg-emerald-600 text-white border-emerald-700'
                                          : 'bg-white hover:bg-emerald-600 hover:text-white text-slate-800 border-slate-300'
                                      }`}
                                    >
                                      ✓ Sim, trabalhou na folga (HE)
                                    </button>

                                    <div className="inline-flex items-center gap-1.5 bg-white border border-slate-300 rounded-xl px-2 py-1">
                                      <ArrowLeftRight className="w-3.5 h-3.5 text-brand-blue shrink-0" />
                                      <span className="text-[10px] font-bold text-slate-600">Trocada p/:</span>
                                      <input
                                        type="date"
                                        value={dataTrocaAtual}
                                        onChange={(e) =>
                                          setDatasTrocaDraft(prev => ({
                                            ...prev,
                                            [keyDraft]: e.target.value
                                          }))
                                        }
                                        className="text-[11px] font-mono border-none bg-transparent focus:outline-none text-slate-900 font-bold"
                                      />
                                      <button
                                        type="button"
                                        onClick={() => {
                                          if (!dataTrocaAtual) {
                                            mostrarToast('Selecione para qual data a folga foi trocada.', 'erro');
                                            return;
                                          }
                                          aplicarValidacaoGestorNoDia({
                                            apuracaoId: apuracaoAtiva.id,
                                            dataDia: dia.data,
                                            decisaoFolga: 'folga_trocada',
                                            folgaTrocadaParaData: dataTrocaAtual,
                                            justificativa: `Gestor (${gestorValidador}) validou troca de folga para ${formatarDataBR(dataTrocaAtual)}`
                                          });
                                        }}
                                        className="px-2 py-1 rounded-lg bg-brand-blue hover:bg-brand-blue-hover text-white text-[10px] font-extrabold transition-all"
                                      >
                                        Confirmar Troca
                                      </button>
                                    </div>
                                  </>
                                ) : (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        aplicarValidacaoGestorNoDia({
                                          apuracaoId: apuracaoAtiva.id,
                                          dataDia: dia.data,
                                          decisaoFalta: 'falta_injustificada_perde_dsr',
                                          justificativa: `Gestor (${gestorValidador}) confirmou falta injustificada (Perda de DSR — Art. 6º Lei 605/49)`
                                        })
                                      }
                                      className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold transition-all border ${
                                        dia.status_auditoria_escala === 'falta_injustificada_dsr'
                                          ? 'bg-red-600 text-white border-red-700'
                                          : 'bg-white hover:bg-red-600 hover:text-white text-red-700 border-red-300'
                                      }`}
                                    >
                                      ✗ Falta Injustificada (Perde DSR)
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        aplicarValidacaoGestorNoDia({
                                          apuracaoId: apuracaoAtiva.id,
                                          dataDia: dia.data,
                                          decisaoFalta: 'falta_justificada_atestado',
                                          justificativa: `Gestor (${gestorValidador}) validou falta justificada / atestado (DSR preservado)`
                                        })
                                      }
                                      className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold transition-all border ${
                                        dia.status_auditoria_escala === 'falta_justificada'
                                          ? 'bg-emerald-600 text-white border-emerald-700'
                                          : 'bg-white hover:bg-emerald-600 hover:text-white text-slate-700 border-slate-300'
                                      }`}
                                    >
                                      📄 Atestado / Justificada
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        aplicarValidacaoGestorNoDia({
                                          apuracaoId: apuracaoAtiva.id,
                                          dataDia: dia.data,
                                          decisaoFalta: 'folga_compensada_troca',
                                          justificativa: `Gestor (${gestorValidador}) validou dia como folga compensada por troca`
                                        })
                                      }
                                      className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold transition-all border ${
                                        dia.status_auditoria_escala === 'folga_trocada_destino'
                                          ? 'bg-brand-blue text-white border-blue-700'
                                          : 'bg-white hover:bg-brand-blue hover:text-white text-slate-700 border-slate-300'
                                      }`}
                                    >
                                      ⇄ Folga Trocada
                                    </button>
                                  </>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* TABELA ANALÍTICA DIA A DIA */}
              <div className="bg-white border border-slate-200 rounded-3xl shadow-subtle overflow-hidden">
                {/* Barra de Filtros da Tabela */}
                <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <Filter className="w-4 h-4 text-slate-400 mr-1" />
                    {(
                      [
                        { id: 'todos', label: `Todos (${apuracaoAtiva.dias_apurados.length})` },
                        {
                          id: 'alertas',
                          label: `Alertas (${apuracaoAtiva.dias_apurados.filter(d => d.alertas.length > 0).length})`
                        },
                        {
                          id: 'divergencias',
                          label: `Divergências Pontomais (${apuracaoAtiva.resumo.qtd_divergencias_pontomais})`
                        },
                        { id: 'vr', label: `Com VR (${apuracaoAtiva.resumo.total_vrs})` },
                        {
                          id: 'ajustados',
                          label: `Ajustados (${apuracaoAtiva.dias_importados.filter(d => Boolean(d.ajuste_manual)).length})`
                        }
                      ] as { id: FiltroDiaConferencia; label: string }[]
                    ).map(f => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setFiltroDias(f.id)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                          filtroDias === f.id
                            ? 'bg-slate-900 text-white'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>

                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer shrink-0">
                    <input
                      type="checkbox"
                      checked={mostrarComparativoPontomais}
                      onChange={(e) => setMostrarComparativoPontomais(e.target.checked)}
                      className="rounded border-slate-300 text-brand-blue"
                    />
                    Comparativo Pontomais × Motor CLT
                  </label>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse min-w-[1020px]">
                    <thead>
                      <tr className="bg-slate-900 text-white text-[11px] uppercase tracking-wider">
                        <th className="py-3 px-3.5 font-bold">Data / Dia</th>
                        <th className="py-3 px-3 font-bold">Batidas Efetivas</th>
                        <th className="py-3 px-2.5 font-bold text-center">Bruto</th>
                        <th className="py-3 px-2.5 font-bold text-center">Pausa</th>
                        <th className="py-3 px-2.5 font-bold text-center">Líquido</th>
                        <th className="py-3 px-2.5 font-bold text-center">Normal</th>
                        <th className="py-3 px-2.5 font-bold text-center">HE 50%</th>
                        <th className="py-3 px-2.5 font-bold text-center">HE 100%</th>
                        <th className="py-3 px-2.5 font-bold text-center">Not.</th>
                        <th className="py-3 px-2.5 font-bold text-center">Faltas</th>
                        <th className="py-3 px-2.5 font-bold text-center">VR</th>
                        <th className="py-3 px-3 font-bold">Auditoria &amp; Comparativo</th>
                        <th className="py-3 px-3 font-bold text-right">Ação</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {diasFiltrados.map(dia => {
                        const imp = mapaDiasImportados.get(dia.data);
                        const temCritico = dia.alertas.some(a => a.nivel === 'critico');
                        const temAtencao = dia.alertas.some(a => a.nivel === 'atencao');

                        return (
                          <tr
                            key={dia.data}
                            className={`transition-colors ${
                              temCritico
                                ? 'bg-red-50/70 hover:bg-red-50'
                                : dia.eh_feriado
                                ? 'bg-purple-50/40 hover:bg-purple-50/70'
                                : temAtencao
                                ? 'bg-amber-50/35 hover:bg-amber-50/60'
                                : 'hover:bg-slate-50/80'
                            }`}
                          >
                            {/* Data / Dia / Feriado */}
                            <td className="py-3 px-3.5 whitespace-nowrap">
                              <div className="flex items-center gap-1.5">
                                <span className="font-mono font-bold text-slate-900">
                                  {formatarDataBR(dia.data)}
                                </span>
                                <span
                                  className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md ${
                                    dia.eh_domingo
                                      ? 'bg-purple-100 text-purple-700'
                                      : 'bg-slate-100 text-slate-600'
                                  }`}
                                >
                                  {obterNomeDiaSemanaCurto(dia.data)}
                                </span>
                              </div>
                              {dia.eh_feriado && (
                                <p className="text-[10px] font-bold text-purple-700 mt-0.5 truncate max-w-[155px]" title={dia.feriado_nome}>
                                  ★ {dia.feriado_nome}
                                </p>
                              )}
                              <div className="flex items-center gap-1 flex-wrap mt-0.5">
                                {dia.semana_ciclo_label && (
                                  <span className="px-1.5 py-0.2 rounded bg-slate-800 text-white text-[9px] font-extrabold">
                                    {dia.semana_ciclo_label.replace('Semana ', 'Sem ')}
                                  </span>
                                )}
                                {dia.previsto_escala === 'trabalho' && (dia.meta_dia_min || 0) > 0 && (
                                  <span className="px-1.5 py-0.2 rounded bg-blue-50 text-blue-800 text-[9px] font-mono font-bold">
                                    Meta {formatarMinutosParaHHMM(dia.meta_dia_min || 0)}
                                  </span>
                                )}
                                {dia.tipo_dia === 'folga_escala' && (
                                  <span className="px-1.5 py-0.2 rounded bg-emerald-100 text-emerald-800 text-[9px] font-extrabold">
                                    Folga Escala
                                  </span>
                                )}
                                {dia.tipo_dia === 'dsr' && !dia.eh_feriado && (
                                  <span className="px-1.5 py-0.2 rounded bg-slate-200 text-slate-700 text-[9px] font-extrabold">
                                    DSR
                                  </span>
                                )}
                                {dia.status_auditoria_escala === 'folga_trocada_origem' && (
                                  <span className="px-1.5 py-0.2 rounded bg-blue-100 text-blue-800 text-[9px] font-extrabold">
                                    ⇄ Trocada p/ {dia.folga_trocada_relacionada_data ? formatarDataBR(dia.folga_trocada_relacionada_data).slice(0, 5) : '?'}
                                  </span>
                                )}
                                {dia.status_auditoria_escala === 'folga_trocada_destino' && (
                                  <span className="px-1.5 py-0.2 rounded bg-blue-100 text-blue-800 text-[9px] font-extrabold">
                                    ⇄ Comp. Troca
                                  </span>
                                )}
                                {(dia.dias_consecutivos_trabalhados || 0) >= 7 && (
                                  <span className="px-1.5 py-0.2 rounded bg-red-600 text-white text-[9px] font-extrabold">
                                    {dia.dias_consecutivos_trabalhados}º dia!
                                  </span>
                                )}
                              </div>
                            </td>

                            {/* Batidas */}
                            <td className="py-3 px-3">
                              <div className="flex flex-wrap gap-1">
                                {dia.batidas_efetivas.length > 0 ? (
                                  dia.batidas_efetivas.map((b, i) => (
                                    <span
                                      key={i}
                                      className={`px-1.5 py-0.5 rounded-md font-mono text-[11px] font-bold ${
                                        dia.batida_impar
                                          ? 'bg-red-100 text-red-800 border border-red-300'
                                          : 'bg-slate-100 text-slate-800'
                                      }`}
                                    >
                                      {b}
                                    </span>
                                  ))
                                ) : (
                                  <span className="text-slate-400 italic">Sem batidas</span>
                                )}
                              </div>
                              {imp?.ajuste_manual && (
                                <p className="text-[10px] text-brand-blue font-semibold mt-1">
                                  ✎ Ajustado ({imp.ajuste_manual.alterado_por}): {imp.ajuste_manual.justificativa}
                                </p>
                              )}
                            </td>

                            {/* Bruto / Pausa / Líquido */}
                            <td className="py-3 px-2.5 text-center font-mono text-slate-700">
                              {formatarMinutosParaHHMM(dia.tempo_bruto_min)}
                            </td>
                            <td className="py-3 px-2.5 text-center font-mono text-slate-600">
                              <span>{formatarMinutosParaHHMM(dia.pausa_descontada_min)}</span>
                              {dia.origem_pausa !== 'nenhuma' && (
                                <span className="block text-[9px] font-sans uppercase text-slate-400">
                                  {dia.origem_pausa}
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-2.5 text-center font-mono font-bold text-slate-900">
                              {formatarMinutosParaHHMM(dia.tempo_liquido_min)}
                            </td>

                            {/* Classificação CLT */}
                            <td className="py-3 px-2.5 text-center font-mono font-semibold text-slate-800">
                              {formatarMinutosParaHHMM(dia.horas_normais_min)}
                            </td>
                            <td
                              className={`py-3 px-2.5 text-center font-mono font-bold ${
                                dia.he_50_min > 0 ? 'text-brand-blue' : 'text-slate-300'
                              }`}
                            >
                              {formatarMinutosParaHHMM(dia.he_50_min)}
                            </td>
                            <td
                              className={`py-3 px-2.5 text-center font-mono font-bold ${
                                dia.he_100_min > 0 ? 'text-purple-700' : 'text-slate-300'
                              }`}
                            >
                              {formatarMinutosParaHHMM(dia.he_100_min)}
                            </td>
                            <td
                              className={`py-3 px-2.5 text-center font-mono font-bold ${
                                dia.adicional_noturno_min > 0 ? 'text-indigo-700' : 'text-slate-300'
                              }`}
                            >
                              {formatarMinutosParaHHMM(dia.adicional_noturno_min)}
                            </td>
                            <td
                              className={`py-3 px-2.5 text-center font-mono font-bold ${
                                dia.faltas_min > 0 ? 'text-red-600' : 'text-slate-300'
                              }`}
                            >
                              {formatarMinutosParaHHMM(dia.faltas_min)}
                            </td>

                            {/* VR */}
                            <td className="py-3 px-2.5 text-center" title={dia.vr_motivo}>
                              {dia.vr_devido ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-extrabold">
                                  <Utensils className="w-2.5 h-2.5" /> SIM
                                </span>
                              ) : (
                                <span className="text-slate-300 font-bold">—</span>
                              )}
                            </td>

                            {/* Auditoria & Comparativo Pontomais */}
                            <td className="py-3 px-3 max-w-[300px] space-y-1">
                              {dia.alertas.map(al => (
                                <div
                                  key={al.id}
                                  title={al.detalhe}
                                  className={`px-2 py-1 rounded-lg text-[10px] font-bold leading-tight ${
                                    al.nivel === 'critico'
                                      ? 'bg-red-100 text-red-800 border border-red-200'
                                      : 'bg-amber-100 text-amber-900 border border-amber-200'
                                  }`}
                                >
                                  {al.nivel === 'critico' ? '🔴 ' : '🟡 '}
                                  {al.titulo}
                                </div>
                              ))}

                              {mostrarComparativoPontomais && imp && dia.divergencia_pontomais && (
                                <div className="px-2 py-1 rounded-lg bg-blue-50 border border-blue-200 text-[10px] text-blue-900">
                                  <span className="font-bold">Pontomais dizia:</span>{' '}
                                  Falta {formatarMinutosParaHHMM(imp.pontomais_original.faltantes_min)} • HE50{' '}
                                  {formatarMinutosParaHHMM(imp.pontomais_original.he_50_min)} • HE100{' '}
                                  {formatarMinutosParaHHMM(imp.pontomais_original.he_100_min)}
                                </div>
                              )}

                              {dia.alertas.length === 0 && !dia.divergencia_pontomais && (
                                <span className="text-[11px] text-emerald-600 font-semibold">✓ Conferido</span>
                              )}
                            </td>

                            {/* Botão Ajustar */}
                            <td className="py-3 px-3 text-right whitespace-nowrap">
                              {imp && (
                                <button
                                  type="button"
                                  onClick={() => abrirModalAjusteDia(apuracaoAtiva.id, imp)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-brand-blue hover:text-white text-slate-700 text-[11px] font-bold transition-all"
                                >
                                  <Edit3 className="w-3 h-3" />
                                  <span>Ajustar</span>
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}

                      {diasFiltrados.length === 0 && (
                        <tr>
                          <td colSpan={13} className="py-8 text-center text-xs text-slate-500">
                            Nenhum dia corresponde ao filtro selecionado.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* ==================== ABA 3: HISTÓRICO DE FECHAMENTOS ==================== */}
      {subTab === 'historico' && (
        <div className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 shadow-subtle space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-slate-900">Histórico de Fechamentos de Ponto</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Todos os fechamentos ficam sincronizados em nuvem (PostgreSQL) com trilha de ajustes preservada.
              </p>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <select
                value={filtroHistEmpresa}
                onChange={(e) => setFiltroHistEmpresa(e.target.value)}
                className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl font-medium"
              >
                <option value="todas">Todas as Empresas</option>
                {empresasDisponiveis.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
              </select>

              <select
                value={filtroHistStatus}
                onChange={(e) => setFiltroHistStatus(e.target.value)}
                className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl font-medium"
              >
                <option value="todos">Todos os Status</option>
                <option value="Rascunho">Rascunho</option>
                <option value="Em Conferência">Em Conferência</option>
                <option value="Fechado">Fechado</option>
              </select>
            </div>
          </div>

          {fechamentosHistoricoFiltrados.length === 0 ? (
            <div className="py-12 text-center space-y-2 border border-dashed border-slate-200 rounded-2xl bg-slate-50/50">
              <History className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="text-sm font-bold text-slate-700">Nenhum fechamento salvo ainda</p>
              <p className="text-xs text-slate-500">
                Importe uma planilha do Pontomais e clique em &ldquo;Salvar na Nuvem&rdquo; para criar seu histórico.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {fechamentosHistoricoFiltrados.map(fp => {
                const totalEst = fp.apuracoes.reduce((acc, a) => acc + a.resumo.valor_total_estimado, 0);
                const totalVrs = fp.apuracoes.reduce((acc, a) => acc + a.resumo.total_vrs, 0);
                const totalCriticos = fp.apuracoes.reduce((acc, a) => acc + a.resumo.qtd_alertas_criticos, 0);

                return (
                  <div
                    key={fp.id}
                    className="p-4 rounded-2xl border border-slate-200 hover:border-brand-blue/40 transition-all bg-slate-50/40 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="text-sm font-extrabold text-slate-900">{fp.empresa_nome}</h4>
                          <span className="px-2 py-0.5 rounded-full bg-brand-blue-light text-brand-blue text-[11px] font-mono font-bold">
                            {fp.competencia}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          Atualizado em {new Date(fp.updated_at).toLocaleString('pt-BR')} • {fp.apuracoes.length}{' '}
                          colaborador(es)
                        </p>
                      </div>

                      <span
                        className={`px-2.5 py-1 rounded-full text-[10px] font-extrabold shrink-0 ${
                          fp.status === 'Fechado'
                            ? 'bg-emerald-100 text-emerald-800'
                            : fp.status === 'Em Conferência'
                            ? 'bg-blue-100 text-brand-blue'
                            : 'bg-slate-200 text-slate-700'
                        }`}
                      >
                        {fp.status}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-center bg-white border border-slate-200/80 rounded-xl p-2.5">
                      <div>
                        <p className="text-[10px] text-slate-400 font-bold uppercase">Prévia Total</p>
                        <p className="text-xs font-extrabold text-slate-900">{fmtBRL(totalEst)}</p>
                      </div>
                      <div>
                        <p className="text-[10px] text-slate-400 font-bold uppercase">Total VRs</p>
                        <p className="text-xs font-extrabold text-amber-700">{totalVrs} VRs</p>
                      </div>
                      <div>
                        <p className="text-[10px] text-slate-400 font-bold uppercase">Críticos</p>
                        <p
                          className={`text-xs font-extrabold ${
                            totalCriticos > 0 ? 'text-red-600' : 'text-emerald-600'
                          }`}
                        >
                          {totalCriticos > 0 ? `${totalCriticos} pend.` : '0 ok'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setFechamentoAtivo(fp);
                            setApuracaoSelecionadaId(fp.apuracoes[0]?.id || '');
                            setAlteracoesNaoSalvas(false);
                            setSubTab('conferencia');
                          }}
                          className="px-3 py-1.5 rounded-xl bg-brand-blue hover:bg-brand-blue-hover text-white text-xs font-bold transition-all"
                        >
                          Abrir Conferência
                        </button>
                        <button
                          type="button"
                          onClick={() => exportarFechamentoPontoExcel(fp)}
                          className="px-3 py-1.5 rounded-xl bg-white hover:bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-bold transition-all"
                        >
                          Excel
                        </button>
                      </div>

                      {confirmExcluirHistId === fp.id ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              deleteDPFechamentoPonto(fp.id);
                              if (fechamentoAtivo?.id === fp.id) setFechamentoAtivo(null);
                              setConfirmExcluirHistId(null);
                              mostrarToast('Fechamento excluído do histórico.');
                            }}
                            className="px-2.5 py-1 rounded-lg bg-red-600 text-white text-[11px] font-bold"
                          >
                            Confirmar
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmExcluirHistId(null)}
                            className="px-2 py-1 rounded-lg bg-slate-200 text-slate-700 text-[11px] font-bold"
                          >
                            Cancelar
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmExcluirHistId(fp.id)}
                          className="p-1.5 rounded-xl text-slate-400 hover:text-red-600 hover:bg-red-50 transition-all"
                          title="Excluir fechamento"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ==================== ABA 4: FERIADOS & REGRAS POR FUNCIONÁRIO ==================== */}
      {subTab === 'feriados' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          {/* Coluna Esquerda: Calendário de Feriados */}
          <div className="xl:col-span-5 bg-white border border-slate-200 rounded-3xl p-5 shadow-subtle space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-brand-blue" />
                  Feriados Nacionais &amp; Municipais
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Nacionais (incluindo 20/11 Consciência Negra) são automáticos. Cadastre municipais/estaduais/CCT.
                </p>
              </div>
              <input
                type="number"
                min="2020"
                max="2040"
                value={anoFeriados}
                onChange={(e) => setAnoFeriados(parseInt(e.target.value || String(new Date().getFullYear()), 10))}
                className="w-20 px-2.5 py-1.5 text-xs font-mono font-bold bg-slate-50 border border-slate-200 rounded-xl text-center"
              />
            </div>

            {/* Form Novo Feriado Customizado */}
            <form onSubmit={handleAdicionarFeriado} className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                + Cadastrar Feriado Estadual / Municipal / CCT
              </p>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Data</label>
                  <input
                    type="date"
                    required
                    value={novoFerData}
                    onChange={(e) => setNovoFerData(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Abrangência</label>
                  <select
                    value={novoFerAbrangencia}
                    onChange={(e) =>
                      setNovoFerAbrangencia(e.target.value as 'Estadual' | 'Municipal' | 'CCT')
                    }
                    className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-xl"
                  >
                    <option value="Municipal">Municipal</option>
                    <option value="Estadual">Estadual</option>
                    <option value="CCT">CCT / Sindicato</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Nome do Feriado</label>
                  <input
                    type="text"
                    required
                    value={novoFerNome}
                    onChange={(e) => setNovoFerNome(e.target.value)}
                    placeholder="Ex: Revolução Constitucionalista"
                    className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Aplicar para</label>
                  <select
                    value={novoFerEmpresa}
                    onChange={(e) => setNovoFerEmpresa(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-xl"
                  >
                    <option value="todas">Todas as Empresas</option>
                    {empresasDisponiveis.map(c => (
                      <option key={c.id} value={c.id}>
                        {c.nome}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-brand-blue hover:bg-brand-blue-hover text-white text-xs font-bold transition-all"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Adicionar Feriado</span>
              </button>
            </form>

            {/* Lista de Feriados do Ano */}
            <div className="space-y-1.5 max-h-[380px] overflow-y-auto pr-1">
              {feriadosAnoLista.consolidado.map(f => {
                const ehCustom = !f.id.startsWith('nac-');
                const empNome = f.empresa_id
                  ? clientes.find(c => c.id === f.empresa_id)?.nome
                  : 'Todas';
                return (
                  <div
                    key={f.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50 border border-slate-100 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-slate-900">{formatarDataBR(f.data)}</span>
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md ${
                            ehCustom
                              ? 'bg-purple-100 text-purple-800'
                              : 'bg-blue-100 text-brand-blue'
                          }`}
                        >
                          {f.abrangencia}
                        </span>
                      </div>
                      <p className="text-slate-700 font-medium truncate mt-0.5">{f.nome}</p>
                      {ehCustom && (
                        <p className="text-[10px] text-slate-400">Escopo: {empNome}</p>
                      )}
                    </div>
                    {ehCustom && (
                      <button
                        type="button"
                        onClick={() => {
                          deleteDPFeriado(f.id);
                          mostrarToast(`Feriado "${f.nome}" removido.`);
                        }}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-all shrink-0"
                        title="Remover feriado customizado"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Coluna Direita: Regras de Ponto por Funcionário */}
          <div className="xl:col-span-7 bg-white border border-slate-200 rounded-3xl p-5 shadow-subtle space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                  <Users className="w-4 h-4 text-brand-blue" />
                  Regras de Ponto &amp; VR por Funcionário
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Toda alteração fica salva no cadastro do funcionário e registrada no Histórico de Alterações do DP.
                </p>
              </div>
              <select
                value={empresaAtual?.id || ''}
                onChange={(e) => setEmpresaIdSelecionada(e.target.value)}
                className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl font-semibold max-w-xs"
              >
                {empresasDisponiveis.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
              </select>
            </div>

            {funcionariosEmpresa.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-2xl">
                Nenhum funcionário cadastrado em DP &amp; SST para esta empresa ainda.
              </div>
            ) : (
              <div className="space-y-2.5">
                {funcionariosEmpresa.map(func => {
                  const cfg = criarConfigPontoPadrao(func);
                  const vh = calcularValorHoraBase(cfg, func.salario_base);
                  return (
                    <div
                      key={func.id}
                      className="p-3.5 rounded-2xl border border-slate-200 bg-slate-50/50 hover:border-brand-blue/40 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="text-xs font-extrabold text-slate-900">{func.nome_completo}</p>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white border border-slate-200 text-slate-600">
                            {func.cargo}
                          </span>
                          {func.config_ponto ? (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                              Configurado
                            </span>
                          ) : (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-200 text-slate-600">
                              Padrão Automático
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-slate-600">
                          <span>
                            <strong>{cfg.tipo_jornada === 'horista_flexivel' ? 'Horista Flexível' : 'Mensalista'}</strong>
                          </span>
                          <span>Meta: {formatarMinutosParaHHMM(cfg.jornada_diaria_minutos)}</span>
                          <span>Pausa: {cfg.pausa_padrao_minutos}m</span>
                          <span>
                            VR:{' '}
                            {cfg.regra_vr.ativo
                              ? `> ${formatarMinutosParaHHMM(cfg.regra_vr.gatilho_minutos)} (${cfg.regra_vr.base_calculo}) • ${fmtBRL(cfg.regra_vr.valor_unitario)}`
                              : 'Off'}
                          </span>
                          <span className="font-bold text-brand-blue">{fmtBRL(vh)}/h</span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          setModalConfigAlvo({
                            origem: 'funcionario',
                            idAlvo: func.id,
                            nome: func.nome_completo,
                            salarioBase: func.salario_base,
                            config: cfg
                          })
                        }
                        className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-brand-blue hover:text-white text-slate-700 border border-slate-200 text-xs font-bold transition-all shrink-0"
                      >
                        <Settings2 className="w-3.5 h-3.5" />
                        <span>Configurar Ponto</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== MODAL: AJUSTE MANUAL AUDITÁVEL DO DIA ==================== */}
      {modalAjusteDia && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setModalAjusteDia(null)}
        >
          <div
            className="bg-white rounded-3xl border border-slate-200 shadow-2xl max-w-lg w-full overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
              <div>
                <h3 className="text-sm font-extrabold">
                  Ajuste Manual Auditável — {formatarDataBR(modalAjusteDia.diaImportado.data)}
                </h3>
                <p className="text-[11px] text-slate-400">
                  Batidas originais Pontomais:{' '}
                  {modalAjusteDia.diaImportado.batidas_originais.join(' | ') || 'Nenhuma'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalAjusteDia(null)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              {ajusteErro && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700">
                  {ajusteErro}
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Batidas Efetivas (HH:MM separadas por espaço)
                </label>
                <input
                  type="text"
                  value={ajusteBatidasTxt}
                  onChange={(e) => setAjusteBatidasTxt(e.target.value)}
                  placeholder="Ex: 10:00 15:55  ou  08:00 12:00 13:00 17:00"
                  className="w-full px-3.5 py-2.5 text-sm font-mono bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-blue/20"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Ideal para incluir batida esquecida (corrigindo batida ímpar) ou retificar horário comprovado.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Vale-Refeição no Dia</label>
                  <select
                    value={ajusteForcarVr}
                    onChange={(e) =>
                      setAjusteForcarVr(e.target.value as 'padrao' | 'pagar' | 'nao_pagar')
                    }
                    className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl font-medium"
                  >
                    <option value="padrao">Regra Automática do Motor</option>
                    <option value="pagar">Forçar Pagar 1 VR</option>
                    <option value="nao_pagar">Forçar Não Pagar VR</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Responsável pelo Ajuste</label>
                  <input
                    type="text"
                    value={ajusteResponsavel}
                    onChange={(e) => setAjusteResponsavel(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={ajusteHorarioCombinado}
                    onChange={(e) => setAjusteHorarioCombinado(e.target.checked)}
                    className="rounded border-slate-300 text-brand-blue"
                  />
                  <span>Marcar como <strong>Horário Combinado / Sem Falta</strong></span>
                </label>

                <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={ajusteDesconsiderar}
                    onChange={(e) => setAjusteDesconsiderar(e.target.checked)}
                    className="rounded border-slate-300 text-brand-blue"
                  />
                  <span>Desconsiderar dia (folga, atestado abonado ou erro de importação)</span>
                </label>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Justificativa da Alteração <span className="text-red-500">*</span>
                </label>
                <textarea
                  rows={3}
                  value={ajusteJustificativa}
                  onChange={(e) => setAjusteJustificativa(e.target.value)}
                  placeholder="Ex: Colaboradora esqueceu de registrar saída às 15:55; confirmado pela gestora via WhatsApp."
                  className="w-full px-3.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-blue/20"
                />
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                {modalAjusteDia.diaImportado.ajuste_manual ? (
                  <button
                    type="button"
                    onClick={removerAjusteManual}
                    className="px-3 py-2 rounded-xl text-xs font-bold text-red-600 hover:bg-red-50 transition-all"
                  >
                    Restaurar Original
                  </button>
                ) : (
                  <div />
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setModalAjusteDia(null)}
                    className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={aplicarAjusteManual}
                    className="px-4 py-2 rounded-xl bg-brand-blue hover:bg-brand-blue-hover text-white text-xs font-bold shadow-sm"
                  >
                    Aplicar &amp; Recalcular
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL: CONFIGURAÇÃO DE REGRAS DE PONTO ==================== */}
      {modalConfigAlvo && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setModalConfigAlvo(null)}
        >
          <div
            className="bg-white rounded-3xl border border-slate-200 shadow-2xl max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between shrink-0">
              <div>
                <h3 className="text-sm font-extrabold flex items-center gap-2">
                  <Settings2 className="w-4 h-4 text-emerald-400" />
                  Regras de Ponto, Jornada &amp; VR — {modalConfigAlvo.nome}
                </h3>
                <p className="text-[11px] text-slate-400">
                  Cálculo 100% determinístico em minutos inteiros • Alterações auditadas no DP
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalConfigAlvo(null)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 sm:p-6 overflow-y-auto flex-1">
              <ConfigPontoEditor
                value={modalConfigAlvo.config}
                salarioBase={modalConfigAlvo.salarioBase}
                onChange={(next) =>
                  setModalConfigAlvo(prev => (prev ? { ...prev, config: next } : null))
                }
              />
            </div>

            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setModalConfigAlvo(null)}
                className="px-4 py-2 rounded-xl bg-white border border-slate-200 text-slate-700 text-xs font-bold hover:bg-slate-100"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSalvarConfigModal}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-brand-blue hover:bg-brand-blue-hover text-white text-xs font-bold shadow-sm"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Salvar Regras &amp; Recalcular</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
