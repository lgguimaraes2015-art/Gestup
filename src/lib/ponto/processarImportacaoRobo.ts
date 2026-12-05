import {
  Cliente,
  DPFechamentoPonto,
  DPFeriado,
  DPFuncionario,
  PontoApuracaoFuncionario
} from '@/types';
import {
  conciliarColaboradorAutomatico,
  parseArquivoPontomais
} from './pontomaisParser';
import { apurarCompetenciaFuncionario } from './cltEngine';
import {
  arredondarMoeda,
  criarConfigPontoPadrao,
  formatarMinutosParaHHMM,
  normalizarTextoBusca
} from './timeUtils';

export interface ResumoImportacaoRobo {
  total_colaboradores: number;
  conciliados_automaticamente: number;
  sem_vinculo_cadastro: number;
  total_normais_hhmm: string;
  total_he_50_hhmm: string;
  total_he_100_hhmm: string;
  total_noturno_hhmm: string;
  total_faltas_hhmm: string;
  total_vrs: number;
  qtd_alertas_criticos: number;
  qtd_alertas_atencao: number;
  qtd_divergencias_pontomais: number;
  valor_total_estimado: number;
}

export interface ResultadoProcessamentoRobo {
  sucesso: boolean;
  erro?: string;
  fechamento?: DPFechamentoPonto;
  estatisticas?: ResumoImportacaoRobo;
  colaboradores?: {
    nome_planilha: string;
    funcionario_nome: string;
    conciliado: boolean;
    confianca?: string;
    dias_trabalhados: number;
    normais: string;
    he_50: string;
    he_100: string;
    vrs: number;
    alertas_criticos: number;
  }[];
}

/**
 * Reaproveita integralmente o parser Pontomais e o motor CLT determinístico (em minutos inteiros)
 * para transformar uma planilha .xlsx/.csv enviada pelo robô local em um DPFechamentoPonto (status "Rascunho").
 */
export function montarFechamentoPontoRobo(params: {
  buffer: ArrayBuffer;
  nomeArquivo: string;
  empresaId: string;
  competenciaInformada?: string;
  clientes: Cliente[];
  funcionarios: DPFuncionario[];
  feriados: DPFeriado[];
}): ResultadoProcessamentoRobo {
  const {
    buffer,
    nomeArquivo,
    empresaId,
    competenciaInformada,
    clientes,
    funcionarios,
    feriados
  } = params;

  const parse = parseArquivoPontomais(buffer, nomeArquivo);
  if (!parse.sucesso || parse.colaboradores.length === 0) {
    return {
      sucesso: false,
      erro: parse.erro || 'Nenhum colaborador ou batida de ponto encontrado na planilha enviada.'
    };
  }

  // Localiza empresa por ID exato ou por nome / drive_pasta_nome como fallback
  const empresaAlvoNorm = normalizarTextoBusca(empresaId);
  const empresa =
    clientes.find(c => c.id === empresaId) ||
    clientes.find(
      c =>
        (c.drive_pasta_nome && normalizarTextoBusca(c.drive_pasta_nome) === empresaAlvoNorm) ||
        normalizarTextoBusca(c.nome) === empresaAlvoNorm
    );

  const empresaIdFinal = empresa?.id || empresaId || 'empresa-nao-vinculada';
  const empresaNomeFinal = empresa?.nome || empresaId || 'Empresa (Robô Pontomais)';

  const funcionariosEmpresa = empresa
    ? funcionarios.filter(f => f.empresa_id === empresa.id)
    : [];
  const baseConciliacao = funcionariosEmpresa.length > 0 ? funcionariosEmpresa : funcionarios;

  const agora = new Date();
  const compFallback = `${String(agora.getMonth() + 1).padStart(2, '0')}/${agora.getFullYear()}`;
  const competenciaFinal =
    (competenciaInformada || '').trim() ||
    parse.periodoDetectado?.competencia ||
    compFallback;

  const timestamp = Date.now();
  const apuracoes: PontoApuracaoFuncionario[] = [];
  const resumoColaboradores: NonNullable<ResultadoProcessamentoRobo['colaboradores']> = [];

  let conciliadosAuto = 0;
  let totalNormaisMin = 0;
  let totalHe50Min = 0;
  let totalHe100Min = 0;
  let totalNoturnoMin = 0;
  let totalFaltasMin = 0;
  let totalVrs = 0;
  let qtdAlertasCriticos = 0;
  let qtdAlertasAtencao = 0;
  let qtdDivergencias = 0;
  let valorTotalEstimado = 0;

  parse.colaboradores.forEach((col, idx) => {
    const matchEmp = conciliarColaboradorAutomatico(col.nomePlanilha, baseConciliacao);
    const matchGeral =
      !matchEmp && baseConciliacao !== funcionarios
        ? conciliarColaboradorAutomatico(col.nomePlanilha, funcionarios)
        : null;
    const match = matchEmp || matchGeral;

    const func = match ? funcionarios.find(f => f.id === match.funcionarioId) : undefined;
    if (func) conciliadosAuto++;

    const config = criarConfigPontoPadrao(func);
    const { diasApurados, resumo } = apurarCompetenciaFuncionario({
      diasImportados: col.dias,
      config,
      funcionario: func,
      feriadosCustom: feriados,
      empresaId: func?.empresa_id || empresaIdFinal
    });

    totalNormaisMin += resumo.total_normais_min;
    totalHe50Min += resumo.total_he_50_min;
    totalHe100Min += resumo.total_he_100_min;
    totalNoturnoMin += resumo.total_noturno_min;
    totalFaltasMin += resumo.total_faltas_min;
    totalVrs += resumo.total_vrs;
    qtdAlertasCriticos += resumo.qtd_alertas_criticos;
    qtdAlertasAtencao += resumo.qtd_alertas_atencao;
    qtdDivergencias += resumo.qtd_divergencias_pontomais;
    valorTotalEstimado += resumo.valor_total_estimado;

    apuracoes.push({
      id: `ap-robo-${timestamp}-${idx}`,
      funcionario_id: func?.id || `avulso-${timestamp}-${idx}`,
      funcionario_nome: func?.nome_completo || col.nomePlanilha,
      nome_planilha_pontomais: col.nomePlanilha,
      config_aplicada: config,
      dias_importados: col.dias,
      dias_apurados: diasApurados,
      resumo
    });

    resumoColaboradores.push({
      nome_planilha: col.nomePlanilha,
      funcionario_nome: func?.nome_completo || col.nomePlanilha,
      conciliado: Boolean(func),
      confianca: match?.confianca,
      dias_trabalhados: resumo.total_dias_trabalhados,
      normais: formatarMinutosParaHHMM(resumo.total_normais_min),
      he_50: formatarMinutosParaHHMM(resumo.total_he_50_min),
      he_100: formatarMinutosParaHHMM(resumo.total_he_100_min),
      vrs: resumo.total_vrs,
      alertas_criticos: resumo.qtd_alertas_criticos
    });
  });

  const agoraIso = agora.toISOString();
  const fechamento: DPFechamentoPonto = {
    id: `fp-robo-${timestamp}`,
    empresa_id: empresaIdFinal,
    empresa_nome: empresaNomeFinal,
    competencia: competenciaFinal,
    periodo_inicio: parse.periodoDetectado?.inicio,
    periodo_fim: parse.periodoDetectado?.fim,
    status: 'Rascunho',
    arquivo_origem_nome: nomeArquivo,
    apuracoes,
    created_at: agoraIso,
    updated_at: agoraIso
  };

  return {
    sucesso: true,
    fechamento,
    colaboradores: resumoColaboradores,
    estatisticas: {
      total_colaboradores: apuracoes.length,
      conciliados_automaticamente: conciliadosAuto,
      sem_vinculo_cadastro: apuracoes.length - conciliadosAuto,
      total_normais_hhmm: formatarMinutosParaHHMM(totalNormaisMin),
      total_he_50_hhmm: formatarMinutosParaHHMM(totalHe50Min),
      total_he_100_hhmm: formatarMinutosParaHHMM(totalHe100Min),
      total_noturno_hhmm: formatarMinutosParaHHMM(totalNoturnoMin),
      total_faltas_hhmm: formatarMinutosParaHHMM(totalFaltasMin),
      total_vrs: totalVrs,
      qtd_alertas_criticos: qtdAlertasCriticos,
      qtd_alertas_atencao: qtdAlertasAtencao,
      qtd_divergencias_pontomais: qtdDivergencias,
      valor_total_estimado: arredondarMoeda(valorTotalEstimado)
    }
  };
}
