import {
  DPConfigPontoFuncionario,
  DPFeriado,
  DPFuncionario,
  PontoAlertaDia,
  PontoDiaApurado,
  PontoDiaImportado,
  PontoResumoFinanceiro,
  PontoSemanaAuditoria
} from '@/types';
import { buscarFeriadoNaData, calcularCalendarioDSRMes } from './feriadosBrasil';
import {
  adicionarDiasISO,
  arredondarMoeda,
  diferencaDiasISO,
  formatarDataBR,
  formatarMinutosParaHHMM,
  normalizarConfigPonto,
  obterDiaSemanaNumero,
  obterSemanaCicloParaData,
  parseHorarioParaMinutos
} from './timeUtils';

const TOLERANCIA_BATIDA_CLT_MIN = 5;
const TOLERANCIA_DIARIA_CLT_MIN = 10;
const INTERJORNADA_MINIMA_CLT_MIN = 660; // 11h (Art. 66 CLT)
const JORNADA_MAXIMA_CLT_MIN = 600; // 10h (Art. 59 CLT)
const JORNADA_MAXIMA_12X36_MIN = 720; // 12h (Art. 59-A CLT)
const FATOR_HORA_NOTURNA_REDUZIDA = 60 / 52.5; // 8 / 7 (52m30s -> 60m)

interface SegmentoTrabalhado {
  inicioAbs: number; // Minutos absolutos a partir de 00:00 do dia (pode passar de 1440 na virada)
  fimAbs: number;
}

/**
 * Constrói pares (entrada, saída) em minutos absolutos, tratando virada de meia-noite.
 */
function construirSegmentos(batidas: string[]): {
  segmentos: SegmentoTrabalhado[];
  batidaImpar: boolean;
  pausaBatidaMin: number;
} {
  const minutosValidos: number[] = [];
  for (const b of batidas) {
    const m = parseHorarioParaMinutos(b);
    if (m !== null) minutosValidos.push(m);
  }

  if (minutosValidos.length === 0) {
    return { segmentos: [], batidaImpar: false, pausaBatidaMin: 0 };
  }

  const batidaImpar = minutosValidos.length % 2 !== 0;
  if (batidaImpar) {
    return { segmentos: [], batidaImpar: true, pausaBatidaMin: 0 };
  }

  const segmentos: SegmentoTrabalhado[] = [];
  let cursorOffset = 0;
  let ultimoMinAbs = -1;

  for (let i = 0; i < minutosValidos.length; i += 2) {
    let ent = minutosValidos[i] + cursorOffset;
    if (ultimoMinAbs !== -1 && ent < ultimoMinAbs) {
      cursorOffset += 1440;
      ent = minutosValidos[i] + cursorOffset;
    }

    let sai = minutosValidos[i + 1] + cursorOffset;
    if (sai < ent) {
      cursorOffset += 1440;
      sai = minutosValidos[i + 1] + cursorOffset;
    }

    segmentos.push({ inicioAbs: ent, fimAbs: sai });
    ultimoMinAbs = sai;
  }

  let pausaBatidaMin = 0;
  for (let i = 1; i < segmentos.length; i++) {
    pausaBatidaMin += Math.max(0, segmentos[i].inicioAbs - segmentos[i - 1].fimAbs);
  }

  return { segmentos, batidaImpar: false, pausaBatidaMin };
}

/**
 * Calcula interseção em minutos inteiros entre um segmento [a, b] e uma janela [wStart, wEnd].
 */
function intersecaoMinutos(a: number, b: number, wStart: number, wEnd: number): number {
  const start = Math.max(a, wStart);
  const end = Math.min(b, wEnd);
  return end > start ? end - start : 0;
}

/**
 * Calcula minutos noturnos (relógio e reduzidos 52m30s) sobre todos os segmentos do dia,
 * respeitando a janela configurada (padrão 22:00 às 05:00) e prorrogação pós-05h (Súmula 60, II, TST).
 */
export function calcularAdicionalNoturno(
  segmentos: SegmentoTrabalhado[],
  config: DPConfigPontoFuncionario
): { noturnoRelogioMin: number; noturnoComputadoMin: number } {
  if (!config.adicional_noturno.ativo || segmentos.length === 0) {
    return { noturnoRelogioMin: 0, noturnoComputadoMin: 0 };
  }

  const inicioNot = config.adicional_noturno.inicio_minutos; // ex: 1320 (22:00)
  const fimNot = config.adicional_noturno.fim_minutos; // ex: 300 (05:00)

  // Janelas noturnas cobrindo madrugada do próprio dia (00:00..05:00) e noite -> madrugada seguinte (22:00..29:00)
  const janelas: Array<[number, number]> =
    inicioNot > fimNot
      ? [
          [0, fimNot],
          [inicioNot, 1440 + fimNot],
          [1440 + inicioNot, 2880 + fimNot]
        ]
      : [
          [inicioNot, fimNot],
          [1440 + inicioNot, 1440 + fimNot]
        ];

  let noturnoRelogioMin = 0;
  for (const seg of segmentos) {
    for (const [ws, we] of janelas) {
      noturnoRelogioMin += intersecaoMinutos(seg.inicioAbs, seg.fimAbs, ws, we);
    }
  }

  // Prorrogação após 05:00 (Súmula 60, II, TST): se trabalhou integralmente no período noturno
  // (entrou <= 22:00 ou entrou de madrugada e seguiu além das 05:00)
  if (config.adicional_noturno.prorrogacao_pos_05h && noturnoRelogioMin > 0 && inicioNot > fimNot) {
    const primeiraEnt = segmentos[0].inicioAbs;
    const ultimaSai = segmentos[segmentos.length - 1].fimAbs;

    // Caso 1: entrou antes ou às 22:00 e passou das 05:00 do dia seguinte (1440 + fimNot)
    const fimJanelaNoite = 1440 + fimNot;
    if (primeiraEnt <= inicioNot && ultimaSai > fimJanelaNoite) {
      for (const seg of segmentos) {
        noturnoRelogioMin += intersecaoMinutos(seg.inicioAbs, seg.fimAbs, fimJanelaNoite, ultimaSai);
      }
    }
    // Caso 2: entrou de madrugada (<= 00:00? não, entrou em 00:00..04:59 e seguiu após 05:00)
    else if (primeiraEnt < fimNot && ultimaSai > fimNot && ultimaSai < inicioNot) {
      // Só aplica prorrogação diurna se cumpriu pelo menos 4h na madrugada
      if (noturnoRelogioMin >= 240) {
        for (const seg of segmentos) {
          noturnoRelogioMin += intersecaoMinutos(seg.inicioAbs, seg.fimAbs, fimNot, ultimaSai);
        }
      }
    }
  }

  const noturnoComputadoMin = config.adicional_noturno.reducao_hora_noturna
    ? Math.round(noturnoRelogioMin * FATOR_HORA_NOTURNA_REDUZIDA)
    : noturnoRelogioMin;

  return { noturnoRelogioMin, noturnoComputadoMin };
}

/**
 * Calcula o valor-hora base (R$/h) a partir dos dados do colaborador e config de ponto.
 */
export function calcularValorHoraBase(
  config: DPConfigPontoFuncionario,
  salarioBaseCadastro = 0
): number {
  if (config.tipo_remuneracao === 'horista') {
    if (config.valor_hora && config.valor_hora > 0) return config.valor_hora;
    if (salarioBaseCadastro > 0 && salarioBaseCadastro <= 200) return salarioBaseCadastro;
  }
  const divisor = config.divisor_mensal > 0 ? config.divisor_mensal : 220;
  const salario = Number(salarioBaseCadastro) || 0;
  return salario > 0 ? salario / divisor : (config.valor_hora || 0);
}

/**
 * Determina a meta diária (em minutos inteiros) e a classificação legal do dia conforme a escala do colaborador
 * (suportando Escala Cíclica contínua A/B/C/D com data-âncora, Grade Fixa 5x2/6x1 e escalas rotativas/horistas).
 */
function classificarDiaNaEscala(params: {
  dataISO: string;
  diaSemanaNum: number; // 0=Dom .. 6=Sáb
  ehFeriado: boolean;
  config: DPConfigPontoFuncionario;
}): {
  tipoDia: 'util' | 'folga_escala' | 'dsr' | 'feriado';
  metaDiaMin: number;
  usaGradeFixa: boolean;
  usaCicloEscala: boolean;
  semanaCicloLabel?: string;
  previstoEscala?: 'trabalho' | 'folga';
  metaTrabalhoPadraoDiaMin: number; // Meta aplicável se o colaborador trabalhar num dia de folga trocada
} {
  const { dataISO, diaSemanaNum, ehFeriado, config } = params;
  const ehDomingo = diaSemanaNum === 0;
  const escala = config.escala_tipo;

  // 1. Escala Cíclica Contínua (ex.: The Black 4 semanas A->B->C->D com data-âncora)
  const infoCiclo = obterSemanaCicloParaData(dataISO, config.ciclo_escala);
  if (infoCiclo) {
    // Descobre a meta padrão daquele dia da semana no ciclo (ex.: Sex/Sáb 360 min, Dom–Qui 330 min)
    // caso o dia atual seja folga trocada pelo gestor.
    const key = diaSemanaNum as 0 | 1 | 2 | 3 | 4 | 5 | 6;
    const metaPadraoDiaCiclo =
      config.ciclo_escala?.semanas
        .map((s) => Number(s.grade[key] || 0))
        .find((m) => m > 0) || Math.max(0, config.jornada_diaria_minutos);

    if (ehFeriado) {
      return {
        tipoDia: 'feriado',
        metaDiaMin: 0,
        usaGradeFixa: true,
        usaCicloEscala: true,
        semanaCicloLabel: infoCiclo.semana.label,
        previstoEscala: infoCiclo.ehFolgaPrevista ? 'folga' : 'trabalho',
        metaTrabalhoPadraoDiaMin: metaPadraoDiaCiclo
      };
    }

    if (infoCiclo.ehFolgaPrevista) {
      return {
        tipoDia: ehDomingo ? 'dsr' : 'folga_escala',
        metaDiaMin: 0,
        usaGradeFixa: true,
        usaCicloEscala: true,
        semanaCicloLabel: infoCiclo.semana.label,
        previstoEscala: 'folga',
        metaTrabalhoPadraoDiaMin: metaPadraoDiaCiclo
      };
    }

    return {
      tipoDia: 'util',
      metaDiaMin: infoCiclo.metaDiaMin,
      usaGradeFixa: true,
      usaCicloEscala: true,
      semanaCicloLabel: infoCiclo.semana.label,
      previstoEscala: 'trabalho',
      metaTrabalhoPadraoDiaMin: infoCiclo.metaDiaMin
    };
  }

  // 2. Grade Semanal Fixa (5x2 fixa / 6x1 fixa)
  const usaGradeFixa =
    Boolean(config.grade_semanal_minutos) &&
    (escala === '5x2_fixa' || escala === '6x1_fixa');

  if (ehFeriado) {
    return {
      tipoDia: 'feriado',
      metaDiaMin: 0,
      usaGradeFixa,
      usaCicloEscala: false,
      metaTrabalhoPadraoDiaMin: Math.max(0, config.jornada_diaria_minutos)
    };
  }

  if (usaGradeFixa && config.grade_semanal_minutos) {
    const key = diaSemanaNum as 0 | 1 | 2 | 3 | 4 | 5 | 6;
    const metaGrade = Math.max(0, Math.round(config.grade_semanal_minutos[key] || 0));
    if (metaGrade === 0) {
      return {
        tipoDia: ehDomingo ? 'dsr' : 'folga_escala',
        metaDiaMin: 0,
        usaGradeFixa: true,
        usaCicloEscala: false,
        previstoEscala: 'folga',
        metaTrabalhoPadraoDiaMin: Math.max(0, config.jornada_diaria_minutos)
      };
    }
    return {
      tipoDia: 'util',
      metaDiaMin: metaGrade,
      usaGradeFixa: true,
      usaCicloEscala: false,
      previstoEscala: 'trabalho',
      metaTrabalhoPadraoDiaMin: metaGrade
    };
  }

  if (ehDomingo && config.regra_he.domingo_he_100) {
    return {
      tipoDia: 'dsr',
      metaDiaMin: 0,
      usaGradeFixa: false,
      usaCicloEscala: false,
      previstoEscala: 'folga',
      metaTrabalhoPadraoDiaMin: Math.max(0, config.jornada_diaria_minutos)
    };
  }

  return {
    tipoDia: 'util',
    metaDiaMin: Math.max(0, config.jornada_diaria_minutos),
    usaGradeFixa: false,
    usaCicloEscala: false,
    metaTrabalhoPadraoDiaMin: Math.max(0, config.jornada_diaria_minutos)
  };
}

/**
 * Motor 100% determinístico de apuração de um único dia trabalhado (em minutos inteiros).
 */
export function apurarDiaCLT(params: {
  dia: PontoDiaImportado;
  config: DPConfigPontoFuncionario;
  feriadosCustom?: DPFeriado[];
  empresaId?: string;
  diaAnteriorInfo?: { data: string; ultimaSaidaAbs: number } | null;
  diasConsecutivosTrabalhados?: number;
  trocaRecebidaDe?: { origemData: string; validadoPor?: string } | null;
}): { apurado: PontoDiaApurado; ultimaSaidaAbs: number | null } {
  const {
    dia,
    feriadosCustom = [],
    empresaId,
    diaAnteriorInfo,
    diasConsecutivosTrabalhados = 0,
    trocaRecebidaDe = null
  } = params;
  const config = normalizarConfigPonto(params.config);
  const ajuste = dia.ajuste_manual;

  const diaSemanaNum = obterDiaSemanaNumero(dia.data);
  const ehDomingo = diaSemanaNum === 0;
  const feriadoObj = buscarFeriadoNaData(dia.data, feriadosCustom, empresaId);
  const ehFeriado = Boolean(feriadoObj);
  const {
    tipoDia,
    metaDiaMin,
    usaGradeFixa,
    usaCicloEscala,
    semanaCicloLabel,
    previstoEscala,
    metaTrabalhoPadraoDiaMin
  } = classificarDiaNaEscala({
    dataISO: dia.data,
    diaSemanaNum,
    ehFeriado,
    config
  });
  const alertas: PontoAlertaDia[] = [];

  const batidasEfetivas =
    ajuste?.desconsiderar_dia
      ? []
      : ajuste?.batidas_editadas && ajuste.batidas_editadas.length > 0
      ? ajuste.batidas_editadas
      : dia.batidas_originais;

  const { segmentos, batidaImpar, pausaBatidaMin } = construirSegmentos(batidasEfetivas);

  // Caso especial: Batida ímpar (erro crítico que bloqueia apuração até conferência)
  if (batidaImpar) {
    alertas.push({
      id: `${dia.data}-batida-impar`,
      nivel: 'critico',
      codigo: 'BATIDA_IMPAR',
      titulo: 'Batida ímpar (esqueceu entrada ou saída)',
      detalhe: `Foram registradas ${batidasEfetivas.length} marcação(ões) (${batidasEfetivas.join(', ')}). Ajuste manualmente antes de fechar.`
    });

    return {
      apurado: {
        data: dia.data,
        eh_domingo: ehDomingo,
        eh_feriado: ehFeriado,
        feriado_nome: feriadoObj?.nome,
        tipo_dia: tipoDia,
        semana_ciclo_label: semanaCicloLabel,
        previsto_escala: previstoEscala,
        status_auditoria_escala: 'conforme',
        meta_dia_min: metaDiaMin,
        intrajornada_suprimida_min: 0,
        dias_consecutivos_trabalhados: diasConsecutivosTrabalhados,
        batidas_efetivas: batidasEfetivas,
        batida_impar: true,
        tempo_bruto_min: 0,
        pausa_descontada_min: 0,
        origem_pausa: 'nenhuma',
        tempo_liquido_min: 0,
        horas_normais_min: 0,
        he_50_min: 0,
        he_100_min: 0,
        faltas_min: 0,
        adicional_noturno_min: 0,
        adicional_noturno_relogio_min: 0,
        vr_devido: false,
        vr_motivo: 'Bloqueado: batida ímpar pendente de ajuste',
        divergencia_pontomais: true,
        resumo_divergencia: 'Batida ímpar impede cálculo automático',
        alertas
      },
      ultimaSaidaAbs: null
    };
  }

  // Dia sem batidas (folga da escala, DSR, feriado não trabalhado ou falta em dia previsto como TRABALHA)
  if (segmentos.length === 0) {
    let faltaDia = 0;
    let statusAuditoriaEscala: PontoDiaApurado['status_auditoria_escala'] = 'conforme';
    let folgaTrocadaRelacionadaData: string | undefined;
    let validadoPor: string | undefined = ajuste?.validado_por;

    const ehDiaTrabalhoPrevisto =
      tipoDia === 'util' &&
      !ehFeriado &&
      ((usaGradeFixa && metaDiaMin > 0) ||
        (config.tipo_jornada === 'mensalista_fixa' &&
          !ehDomingo &&
          dia.pontomais_original.faltantes_min > 0 &&
          config.escala_tipo !== '12x36'));

    const monitoraFaltaNaEscala =
      ehDiaTrabalhoPrevisto &&
      (config.tipo_jornada === 'mensalista_fixa' || usaCicloEscala);

    if (monitoraFaltaNaEscala) {
      if (trocaRecebidaDe || ajuste?.decisao_falta === 'folga_compensada_troca') {
        // Dia útil virou folga compensada pela troca validada pelo gestor
        faltaDia = 0;
        statusAuditoriaEscala = 'folga_trocada_destino';
        folgaTrocadaRelacionadaData = trocaRecebidaDe?.origemData;
        validadoPor = trocaRecebidaDe?.validadoPor || ajuste?.validado_por || ajuste?.alterado_por;
      } else if (
        ajuste?.decisao_falta === 'falta_justificada_atestado' ||
        ajuste?.horario_combinado_sem_falta ||
        ajuste?.desconsiderar_dia
      ) {
        faltaDia = 0;
        statusAuditoriaEscala = 'falta_justificada';
        validadoPor = ajuste?.validado_por || ajuste?.alterado_por;
      } else if (ajuste?.decisao_falta === 'falta_injustificada_perde_dsr') {
        // Para mensalista desconta horas da meta; para horista não desconta em duplicidade (já recebe 0h no dia), apenas sinaliza perda de DSR!
        faltaDia = config.tipo_jornada === 'mensalista_fixa' ? metaDiaMin : 0;
        statusAuditoriaEscala = 'falta_injustificada_dsr';
        validadoPor = ajuste?.validado_por || ajuste?.alterado_por;
        alertas.push({
          id: `${dia.data}-falta-injustificada-dsr`,
          nivel: 'atencao',
          codigo: 'FALTA_DIA_UTIL',
          titulo: `Falta injustificada confirmada (${validadoPor || 'Gestor'}) — Perda de DSR (Art. 6º Lei 605/49)`,
          detalhe: `Previsto como TRABALHA (${semanaCicloLabel || 'Escala'}, meta ${formatarMinutosParaHHMM(metaDiaMin)}). Falta injustificada confirmada gera impacto no DSR da semana.`
        });
      } else {
        // Pendente de validação do gestor
        faltaDia = config.tipo_jornada === 'mensalista_fixa' ? metaDiaMin : 0;
        statusAuditoriaEscala = 'falta_pendente_validacao';
        alertas.push({
          id: `${dia.data}-falta-dia-util`,
          nivel: 'atencao',
          codigo: 'FALTA_DIA_UTIL',
          titulo: `Falta em dia de TRABALHA (${semanaCicloLabel || 'Escala'}) — Aviso de perda de DSR`,
          detalhe: `Dia previsto como TRABALHA (meta ${formatarMinutosParaHHMM(metaDiaMin)}) sem batidas registradas. Valide se é falta injustificada (perda de DSR — Art. 6º Lei 605/49), atestado médico ou folga trocada.`
        });
      }
    }

    return {
      apurado: {
        data: dia.data,
        eh_domingo: ehDomingo,
        eh_feriado: ehFeriado,
        feriado_nome: feriadoObj?.nome,
        tipo_dia: statusAuditoriaEscala === 'folga_trocada_destino' ? 'folga_escala' : tipoDia,
        semana_ciclo_label: semanaCicloLabel,
        previsto_escala: previstoEscala,
        status_auditoria_escala: statusAuditoriaEscala,
        folga_trocada_relacionada_data: folgaTrocadaRelacionadaData,
        validado_por: validadoPor,
        meta_dia_min: metaDiaMin,
        intrajornada_suprimida_min: 0,
        dias_consecutivos_trabalhados: 0,
        batidas_efetivas: [],
        batida_impar: false,
        tempo_bruto_min: 0,
        pausa_descontada_min: 0,
        origem_pausa: 'nenhuma',
        tempo_liquido_min: 0,
        horas_normais_min: 0,
        he_50_min: 0,
        he_100_min: 0,
        faltas_min: faltaDia,
        adicional_noturno_min: 0,
        adicional_noturno_relogio_min: 0,
        vr_devido: ajuste?.forcar_vr === 'pagar',
        vr_motivo:
          ajuste?.forcar_vr === 'pagar'
            ? 'VR liberado manualmente (ajuste)'
            : statusAuditoriaEscala === 'folga_trocada_destino'
            ? `Folga compensada por troca (${folgaTrocadaRelacionadaData ? formatarDataBR(folgaTrocadaRelacionadaData) : 'validada'})`
            : tipoDia === 'folga_escala'
            ? 'Folga da escala'
            : tipoDia === 'dsr'
            ? 'DSR (Descanso Semanal Remunerado)'
            : 'Sem jornada trabalhada no dia',
        divergencia_pontomais: false,
        alertas
      },
      ultimaSaidaAbs: null
    };
  }

  const primeiraEntradaAbs = segmentos[0].inicioAbs;
  const ultimaSaidaAbs = segmentos[segmentos.length - 1].fimAbs;

  // Tempo total entre 1ª entrada e última saída (para referência de tempo bruto)
  const tempoTotalSpanMin = ultimaSaidaAbs - primeiraEntradaAbs;
  const somaSegmentosMin = segmentos.reduce((acc, s) => acc + (s.fimAbs - s.inicioAbs), 0);

  // Tratamento de intervalo intrajornada (em minutos inteiros):
  let tempoBrutoMin = tempoTotalSpanMin;
  let pausaDescontadaMin = 0;
  let origemPausa: PontoDiaApurado['origem_pausa'] = 'nenhuma';
  let tempoLiquidoMin = somaSegmentosMin;

  if (segmentos.length > 1) {
    pausaDescontadaMin = pausaBatidaMin;
    origemPausa = 'batida';
    tempoLiquidoMin = somaSegmentosMin;
  } else {
    tempoBrutoMin = somaSegmentosMin;
    if (dia.intervalo_informado_min && dia.intervalo_informado_min > 0 && dia.intervalo_informado_min < tempoBrutoMin) {
      pausaDescontadaMin = dia.intervalo_informado_min;
      origemPausa = 'planilha';
    } else if (
      config.descontar_pausa_sem_batida &&
      config.pausa_padrao_minutos > 0 &&
      tempoBrutoMin >= config.jornada_minima_para_pausa_minutos
    ) {
      pausaDescontadaMin = config.pausa_padrao_minutos;
      origemPausa = 'automatica';
    }
    tempoLiquidoMin = Math.max(0, tempoBrutoMin - pausaDescontadaMin);
  }

  // Checagem de Interjornada mínima de 11h (Art. 66 CLT)
  let interjornadaAnteriorMin: number | undefined;
  if (diaAnteriorInfo && diaAnteriorInfo.ultimaSaidaAbs !== null) {
    const diffDias = diferencaDiasISO(diaAnteriorInfo.data, dia.data);
    if (diffDias === 1) {
      interjornadaAnteriorMin = 1440 + primeiraEntradaAbs - diaAnteriorInfo.ultimaSaidaAbs;
      if (interjornadaAnteriorMin >= 0 && interjornadaAnteriorMin < INTERJORNADA_MINIMA_CLT_MIN) {
        alertas.push({
          id: `${dia.data}-interjornada`,
          nivel: 'critico',
          codigo: 'INTERJORNADA_CURTA',
          titulo: `Interjornada inferior a 11h (${formatarMinutosParaHHMM(interjornadaAnteriorMin)})`,
          detalhe: `Descanso entre a saída de ${formatarDataBR(diaAnteriorInfo.data)} e a entrada de ${formatarDataBR(dia.data)} ficou abaixo do mínimo legal de 11:00 (Art. 66 CLT).`
        });
      }
    }
  }

  // Checagem de Jornada diária máxima (Art. 59 CLT: 10h | Art. 59-A CLT 12x36: 12h)
  const limiteDiarioLegalMin =
    config.escala_tipo === '12x36' ? JORNADA_MAXIMA_12X36_MIN : JORNADA_MAXIMA_CLT_MIN;
  if (tempoLiquidoMin > limiteDiarioLegalMin) {
    alertas.push({
      id: `${dia.data}-jornada-max`,
      nivel: 'critico',
      codigo: 'JORNADA_ACIMA_10H',
      titulo: `Jornada líquida acima de ${formatarMinutosParaHHMM(limiteDiarioLegalMin)} (${formatarMinutosParaHHMM(tempoLiquidoMin)})`,
      detalhe:
        config.escala_tipo === '12x36'
          ? 'Ultrapassou o limite legal de 12:00 da escala 12×36 (Art. 59-A CLT — risco de descaracterização da escala).'
          : 'Ultrapassou o limite diário legal de 10:00 (8h normais + 2h extras — Art. 59 CLT).'
    });
  }

  // Checagem de Intervalo Intrajornada Mínimo Legal (Art. 71, caput, §1º e §4º CLT)
  let intrajornadaSuprimidaMin = 0;
  const minimoAcima6h = config.intervalo_minimo_acima_6h_min ?? 60;
  if (tempoLiquidoMin > 360) {
    if (pausaDescontadaMin < minimoAcima6h) {
      intrajornadaSuprimidaMin = minimoAcima6h - pausaDescontadaMin;
      alertas.push({
        id: `${dia.data}-intrajornada-6h`,
        nivel: 'critico',
        codigo: 'INTRAJORNADA_SUPRIMIDA',
        titulo: `Intrajornada abaixo de ${formatarMinutosParaHHMM(minimoAcima6h)} (pausa ${formatarMinutosParaHHMM(pausaDescontadaMin)})`,
        detalhe: `Jornada líquida (${formatarMinutosParaHHMM(tempoLiquidoMin)}) excedeu 06:00 exigindo intervalo mínimo de ${minimoAcima6h} min (Art. 71, caput e §4º CLT). Supressão de ${intrajornadaSuprimidaMin} min gera risco de indenização com +50%.`
      });
    }
  } else if (tempoLiquidoMin > 240 && pausaDescontadaMin < 15) {
    intrajornadaSuprimidaMin = 15 - pausaDescontadaMin;
    alertas.push({
      id: `${dia.data}-intrajornada-4h`,
      nivel: 'critico',
      codigo: 'INTRAJORNADA_SUPRIMIDA',
      titulo: `Intrajornada abaixo de 15 min (pausa ${formatarMinutosParaHHMM(pausaDescontadaMin)})`,
      detalhe: `Jornada acima de 04:00 até 06:00 exige intervalo mínimo obrigatório de 15 min (Art. 71 §1º e §4º CLT). Faltam ${intrajornadaSuprimidaMin} min.`
    });
  }

  // Checagem de 7º Dia Consecutivo Trabalhado sem Folga (OJ 410 SDI-1 TST / Art. 67 CLT)
  const ehSetimoDiaConsecutivo = diasConsecutivosTrabalhados >= 7;
  if (ehSetimoDiaConsecutivo) {
    alertas.push({
      id: `${dia.data}-setimo-dia`,
      nivel: 'critico',
      codigo: 'SETIMO_DIA_CONSECUTIVO',
      titulo: `${diasConsecutivosTrabalhados}º dia consecutivo trabalhado sem folga (OJ 410 TST)`,
      detalhe: config.setimo_dia_he_100
        ? 'Violação do descanso semanal após o 6º dia consecutivo (Art. 67 CLT / OJ 410 SDI-1 TST). Horas alocadas automaticamente em HE 100%.'
        : 'Violação do descanso semanal após o 6º dia consecutivo (Art. 67 CLT / OJ 410 SDI-1 TST). Risco de condenação em dobro.'
    });
  }

  // Alerta informativo: Feriado trabalhado
  if (ehFeriado) {
    alertas.push({
      id: `${dia.data}-feriado`,
      nivel: 'atencao',
      codigo: 'FERIADO_TRABALHADO',
      titulo: `Feriado trabalhado (${feriadoObj?.nome || 'Feriado'})`,
      detalhe: config.regra_he.feriado_he_100
        ? `Todas as ${formatarMinutosParaHHMM(tempoLiquidoMin)} líquidas foram alocadas em HE ${config.regra_he.percentual_he_2}% (Súmula 146 TST).`
        : 'Feriado trabalhado registrado na competência (compensado pela escala configurada).'
    });
  }

  // Auditoria de trabalho em dia de folga da escala (ou domingo de folga no ciclo A/B/C/D) + Decisão do Gestor (Luiz/Igor)
  const eraFolgaPrevista =
    tipoDia === 'folga_escala' || (tipoDia === 'dsr' && usaGradeFixa);
  let statusAuditoriaEscala: PontoDiaApurado['status_auditoria_escala'] = 'conforme';
  let folgaTrocadaRelacionadaData: string | undefined;
  let validadoPor: string | undefined = ajuste?.validado_por;
  let trabalhouEmFolgaEfetiva = false;
  let ehDomingoFolgaEfetiva = false;
  let metaEfetivaDoDiaMin = metaDiaMin;

  if (eraFolgaPrevista) {
    if (ajuste?.decisao_folga === 'folga_trocada') {
      // Gestor confirmou que a folga foi trocada para outra data -> apura como dia normal (sem HE de folga!)
      statusAuditoriaEscala = 'folga_trocada_origem';
      folgaTrocadaRelacionadaData = ajuste.folga_trocada_para_data;
      validadoPor = ajuste.validado_por || ajuste.alterado_por;
      trabalhouEmFolgaEfetiva = false;
      metaEfetivaDoDiaMin = metaTrabalhoPadraoDiaMin;
    } else if (ajuste?.decisao_folga === 'confirmada_he_folga') {
      statusAuditoriaEscala = 'folga_trabalhada_confirmada';
      validadoPor = ajuste.validado_por || ajuste.alterado_por;
      trabalhouEmFolgaEfetiva = true;
      ehDomingoFolgaEfetiva = ehDomingo;
      const fatorFolga = ehDomingo ? config.regra_he.percentual_he_2 || 100 : (config.fator_he_folga_compensada ?? 50);
      alertas.push({
        id: `${dia.data}-folga-trabalhada-ok`,
        nivel: 'atencao',
        codigo: 'FOLGA_TRABALHADA',
        titulo: `Folga trabalhada confirmada por ${validadoPor || 'Gestor'} (HE ${fatorFolga}%)`,
        detalhe: `Confirmado que era dia de folga (${semanaCicloLabel || config.escala_tipo}) e não houve troca. Todas as ${formatarMinutosParaHHMM(tempoLiquidoMin)} líquidas alocadas em HE ${fatorFolga}%.`
      });
    } else {
      statusAuditoriaEscala = 'folga_trabalhada_pendente';
      trabalhouEmFolgaEfetiva = true;
      ehDomingoFolgaEfetiva = ehDomingo;
      const fatorFolga = ehDomingo ? config.regra_he.percentual_he_2 || 100 : (config.fator_he_folga_compensada ?? 50);
      alertas.push({
        id: `${dia.data}-folga-trabalhada`,
        nivel: 'atencao',
        codigo: 'FOLGA_TRABALHADA',
        titulo: `Trabalhou na folga (${semanaCicloLabel || 'Escala'}) — Validar se houve troca (HE ${fatorFolga}%)`,
        detalhe: `Dia programado como FOLGA (${semanaCicloLabel || config.escala_tipo}). Valide no painel de auditoria se ela realmente trabalhou na folga (HE ${fatorFolga}%) ou se a folga foi trocada para outro dia.`
      });
    }
  }

  // Alerta informativo: Horário Combinado (desvio > 30 min da rotina habitual de entrada)
  const entHabitualMin = parseHorarioParaMinutos(config.horario_habitual_entrada);
  if (entHabitualMin !== null && Math.abs(primeiraEntradaAbs - entHabitualMin) > 30) {
    alertas.push({
      id: `${dia.data}-horario-combinado`,
      nivel: 'atencao',
      codigo: 'HORARIO_COMBINADO',
      titulo: `Horário fora da rotina habitual (${batidasEfetivas[0]}–${batidasEfetivas[batidasEfetivas.length - 1]})`,
      detalhe:
        config.tipo_jornada === 'horista_flexivel'
          ? `Rotina habitual inicia às ${config.horario_habitual_entrada}. No modo Horista Flexível, apurado pelas batidas reais sem gerar falta ou HE 100% indevida.`
          : `Entrada divergiu mais de 30 min da rotina habitual (${config.horario_habitual_entrada}). Confira se foi horário combinado.`
    });
  }

  // ================= CLASSIFICAÇÃO DETERMINÍSTICA DE HORAS (MINUTOS INTEIROS) =================
  let horasNormaisMin = 0;
  let he50Min = 0;
  let he100Min = 0;
  let faltasMin = 0;

  const vaiTudoParaHE100 =
    (ehFeriado && config.regra_he.feriado_he_100) ||
    (ehDomingo && config.regra_he.domingo_he_100 && statusAuditoriaEscala !== 'folga_trocada_origem') ||
    ehDomingoFolgaEfetiva ||
    (ehSetimoDiaConsecutivo && config.setimo_dia_he_100 !== false) ||
    (trabalhouEmFolgaEfetiva && config.fator_he_folga_compensada === 100);

  const vaiTudoParaHE50 =
    !vaiTudoParaHE100 && trabalhouEmFolgaEfetiva && config.fator_he_folga_compensada !== 100;

  if (vaiTudoParaHE100) {
    he100Min = tempoLiquidoMin;
  } else if (vaiTudoParaHE50) {
    const limiteHe1 = config.regra_he.limite_diario_he_1_minutos;
    if (limiteHe1 && limiteHe1 > 0 && tempoLiquidoMin > limiteHe1) {
      he50Min = limiteHe1;
      he100Min = tempoLiquidoMin - limiteHe1;
    } else {
      he50Min = tempoLiquidoMin;
    }
  } else {
    const metaDiariaMin = Math.max(0, metaEfetivaDoDiaMin);
    const diferenca = tempoLiquidoMin - metaDiariaMin;

    // Tolerância Art. 58 §1º da CLT (5 min por batida, limite 10 min diários)
    const absorvidoPelaTolerancia =
      config.tolerancia_clt_ativa &&
      Math.abs(diferenca) <= TOLERANCIA_DIARIA_CLT_MIN;

    if (diferenca > 0) {
      if (absorvidoPelaTolerancia) {
        horasNormaisMin = config.tipo_jornada === 'horista_flexivel' ? tempoLiquidoMin : metaDiariaMin;
      } else {
        horasNormaisMin = metaDiariaMin;
        const excedente = diferenca;
        const limiteHe1 = config.regra_he.limite_diario_he_1_minutos;
        if (limiteHe1 && limiteHe1 > 0 && excedente > limiteHe1) {
          he50Min = limiteHe1;
          he100Min = excedente - limiteHe1;
        } else {
          he50Min = excedente;
        }
      }
    } else if (diferenca < 0) {
      if (config.tipo_jornada === 'horista_flexivel' || ajuste?.horario_combinado_sem_falta) {
        horasNormaisMin = tempoLiquidoMin;
        faltasMin = 0;
      } else {
        if (absorvidoPelaTolerancia) {
          horasNormaisMin = metaDiariaMin;
          faltasMin = 0;
        } else {
          horasNormaisMin = tempoLiquidoMin;
          faltasMin = Math.abs(diferenca);
        }
      }
    } else {
      horasNormaisMin = tempoLiquidoMin;
    }
  }

  // ================= ADICIONAL NOTURNO =================
  const { noturnoRelogioMin, noturnoComputadoMin } = calcularAdicionalNoturno(segmentos, config);

  // ================= REGRA DE VALE-REFEIÇÃO (VR) =================
  let vrDevido = false;
  let vrMotivo = 'Regra de VR desativada';

  if (ajuste?.forcar_vr === 'pagar') {
    vrDevido = true;
    vrMotivo = `VR forçado manualmente (${ajuste.justificativa})`;
  } else if (ajuste?.forcar_vr === 'nao_pagar') {
    vrDevido = false;
    vrMotivo = `VR bloqueado manualmente (${ajuste.justificativa})`;
  } else if (config.regra_vr.ativo) {
    const baseVrMin = config.regra_vr.base_calculo === 'bruto' ? tempoBrutoMin : tempoLiquidoMin;
    const gatilhoMin = config.regra_vr.gatilho_minutos; // Ex: 360 (06:00)
    const nomeBase = config.regra_vr.base_calculo === 'bruto' ? 'Bruto' : 'Líquido';

    // Verifica proximidade de caso limite (±10 min do gatilho, ex: 05:55..06:10)
    if (Math.abs(baseVrMin - gatilhoMin) <= TOLERANCIA_DIARIA_CLT_MIN) {
      alertas.push({
        id: `${dia.data}-limite-vr`,
        nivel: 'atencao',
        codigo: 'CASO_LIMITE_VR',
        titulo: `Caso limite de VR (${nomeBase} ${formatarMinutosParaHHMM(baseVrMin)} vs gatilho ${formatarMinutosParaHHMM(gatilhoMin)})`,
        detalhe: `Jornada ficou a ${Math.abs(baseVrMin - gatilhoMin)} min do gatilho de VR. Confira se a regra (${nomeBase}${config.regra_vr.aplicar_tolerancia_clt_vr ? ' + tolerância CLT' : ''}) atende à CCT.`
      });
    }

    if (baseVrMin > gatilhoMin) {
      const excessoSobreGatilho = baseVrMin - gatilhoMin;
      if (config.regra_vr.aplicar_tolerancia_clt_vr && excessoSobreGatilho <= TOLERANCIA_DIARIA_CLT_MIN) {
        // Verifica se a entrada/saída também está dentro da tolerância ou excesso diário <= 10 min
        vrDevido = false;
        vrMotivo = `${nomeBase} ${formatarMinutosParaHHMM(baseVrMin)} excedeu apenas ${excessoSobreGatilho} min do gatilho ${formatarMinutosParaHHMM(gatilhoMin)} (absorvido pela tolerância CLT ≤ ${TOLERANCIA_DIARIA_CLT_MIN} min)`;
      } else {
        vrDevido = true;
        vrMotivo = `${nomeBase} ${formatarMinutosParaHHMM(baseVrMin)} > gatilho ${formatarMinutosParaHHMM(gatilhoMin)}`;
      }
    } else {
      vrDevido = false;
      vrMotivo = `${nomeBase} ${formatarMinutosParaHHMM(baseVrMin)} ≤ gatilho ${formatarMinutosParaHHMM(gatilhoMin)}`;
    }
  }

  // ================= COMPARATIVO PONTOMAIS × MOTOR CLT =================
  const pm = dia.pontomais_original;
  const temDadosPontomais =
    pm.normais_min > 0 || pm.he_50_min > 0 || pm.he_100_min > 0 || pm.faltantes_min > 0;

  const divergencias: string[] = [];
  if (temDadosPontomais) {
    if (Math.abs(pm.he_100_min - he100Min) > TOLERANCIA_BATIDA_CLT_MIN) {
      divergencias.push(
        `HE 100%: Pontomais ${formatarMinutosParaHHMM(pm.he_100_min)} → Motor ${formatarMinutosParaHHMM(he100Min)}`
      );
    }
    if (Math.abs(pm.he_50_min - he50Min) > TOLERANCIA_BATIDA_CLT_MIN) {
      divergencias.push(
        `HE 50%: Pontomais ${formatarMinutosParaHHMM(pm.he_50_min)} → Motor ${formatarMinutosParaHHMM(he50Min)}`
      );
    }
    if (Math.abs(pm.faltantes_min - faltasMin) > TOLERANCIA_BATIDA_CLT_MIN) {
      divergencias.push(
        `Faltas: Pontomais ${formatarMinutosParaHHMM(pm.faltantes_min)} → Motor ${formatarMinutosParaHHMM(faltasMin)}`
      );
    }
  }

  const divergenciaPontomais = divergencias.length > 0;
  const resumoDivergencia = divergenciaPontomais ? divergencias.join(' | ') : undefined;

  if (divergenciaPontomais) {
    alertas.push({
      id: `${dia.data}-div-pm`,
      nivel: 'atencao',
      codigo: 'DIVERGENCIA_PONTOMAIS',
      titulo: 'Divergência corrigida em relação ao Pontomais',
      detalhe: resumoDivergencia || ''
    });
  }

  return {
    apurado: {
      data: dia.data,
      eh_domingo: ehDomingo,
      eh_feriado: ehFeriado,
      feriado_nome: feriadoObj?.nome,
      tipo_dia: statusAuditoriaEscala === 'folga_trocada_origem' ? 'util' : tipoDia,
      semana_ciclo_label: semanaCicloLabel,
      previsto_escala: previstoEscala,
      status_auditoria_escala: statusAuditoriaEscala,
      folga_trocada_relacionada_data: folgaTrocadaRelacionadaData,
      validado_por: validadoPor,
      meta_dia_min: metaEfetivaDoDiaMin,
      intrajornada_suprimida_min: intrajornadaSuprimidaMin,
      dias_consecutivos_trabalhados: diasConsecutivosTrabalhados,
      batidas_efetivas: batidasEfetivas,
      batida_impar: false,
      tempo_bruto_min: tempoBrutoMin,
      pausa_descontada_min: pausaDescontadaMin,
      origem_pausa: origemPausa,
      tempo_liquido_min: tempoLiquidoMin,
      horas_normais_min: horasNormaisMin,
      he_50_min: he50Min,
      he_100_min: he100Min,
      faltas_min: faltasMin,
      adicional_noturno_min: noturnoComputadoMin,
      adicional_noturno_relogio_min: noturnoRelogioMin,
      vr_devido: vrDevido,
      vr_motivo: vrMotivo,
      interjornada_anterior_min: interjornadaAnteriorMin,
      divergencia_pontomais: divergenciaPontomais,
      resumo_divergencia: resumoDivergencia,
      alertas
    },
    ultimaSaidaAbs
  };
}

function obterSemanaSegDom(dataISO: string): { inicio: string; fim: string } {
  const dow = obterDiaSemanaNumero(dataISO); // 0=Dom..6=Sab
  const offsetSeg = dow === 0 ? 6 : dow - 1;
  const inicio = adicionarDiasISO(dataISO, -offsetSeg);
  const fim = adicionarDiasISO(inicio, 6);
  return { inicio, fim };
}

/**
 * Apura toda a competência de um colaborador (ordenando dias cronologicamente para validar interjornada,
 * 7º dia consecutivo, folgas semanais, intrajornada e DSR) e consolida os totais de horas + prévia financeira (R$).
 */
export function apurarCompetenciaFuncionario(params: {
  diasImportados: PontoDiaImportado[];
  config: DPConfigPontoFuncionario;
  funcionario?: Partial<DPFuncionario>;
  feriadosCustom?: DPFeriado[];
  empresaId?: string;
}): {
  diasApurados: PontoDiaApurado[];
  resumo: PontoResumoFinanceiro;
} {
  const { diasImportados, funcionario, feriadosCustom = [], empresaId } = params;
  const config = normalizarConfigPonto(params.config);
  const empresaEfetiva = empresaId || funcionario?.empresa_id;
  const ordenados = [...diasImportados].sort((a, b) => a.data.localeCompare(b.data));

  // Mapeia trocas de folga validadas pelo gestor (origem -> data destino) para compensação automática no dia destino
  const mapaFolgasTrocadasDestino = new Map<string, { origemData: string; validadoPor?: string }>();
  for (const d of ordenados) {
    if (d.ajuste_manual?.decisao_folga === 'folga_trocada' && d.ajuste_manual.folga_trocada_para_data) {
      mapaFolgasTrocadasDestino.set(d.ajuste_manual.folga_trocada_para_data, {
        origemData: d.data,
        validadoPor: d.ajuste_manual.validado_por || d.ajuste_manual.alterado_por
      });
    }
  }

  const diasApurados: PontoDiaApurado[] = [];
  let diaAnteriorInfo: { data: string; ultimaSaidaAbs: number } | null = null;
  let consecutivosTrabalhados = 0;
  let ultimoDiaTrabalhadoData: string | null = null;

  for (const dia of ordenados) {
    const batidasPrev =
      dia.ajuste_manual?.batidas_editadas && dia.ajuste_manual.batidas_editadas.length > 0
        ? dia.ajuste_manual.batidas_editadas
        : dia.batidas_originais;
    const vaiTrabalhar =
      !dia.ajuste_manual?.desconsiderar_dia &&
      batidasPrev.length >= 2 &&
      batidasPrev.length % 2 === 0;

    if (vaiTrabalhar) {
      if (ultimoDiaTrabalhadoData && diferencaDiasISO(ultimoDiaTrabalhadoData, dia.data) === 1) {
        consecutivosTrabalhados += 1;
      } else {
        consecutivosTrabalhados = 1;
      }
      ultimoDiaTrabalhadoData = dia.data;
    } else {
      consecutivosTrabalhados = 0;
      ultimoDiaTrabalhadoData = null;
    }

    const { apurado, ultimaSaidaAbs } = apurarDiaCLT({
      dia,
      config,
      feriadosCustom,
      empresaId: empresaEfetiva,
      diaAnteriorInfo,
      diasConsecutivosTrabalhados: vaiTrabalhar ? consecutivosTrabalhados : 0,
      trocaRecebidaDe: mapaFolgasTrocadasDestino.get(dia.data) || null
    });
    diasApurados.push(apurado);
    diaAnteriorInfo = ultimaSaidaAbs !== null ? { data: dia.data, ultimaSaidaAbs } : null;
  }

  // ================= AUDITORIA SEMANAL (FOLGAS, CARGA SEMANAL, 7º DIA E DOMINGOS) =================
  // Determina mês/ano predominante da competência
  let anoComp = new Date().getFullYear();
  let mesComp = new Date().getMonth() + 1;
  if (ordenados.length > 0) {
    const contagemMeses = new Map<string, number>();
    for (const d of ordenados) {
      const chave = d.data.slice(0, 7);
      contagemMeses.set(chave, (contagemMeses.get(chave) || 0) + 1);
    }
    let melhorChave = ordenados[0].data.slice(0, 7);
    let maxCont = 0;
    for (const [k, v] of Array.from(contagemMeses.entries())) {
      if (v > maxCont) {
        maxCont = v;
        melhorChave = k;
      }
    }
    const [aStr, mStr] = melhorChave.split('-');
    anoComp = parseInt(aStr, 10) || anoComp;
    mesComp = parseInt(mStr, 10) || mesComp;
  }

  const ultimoDiaMes = new Date(anoComp, mesComp, 0).getDate();
  const primeiroDiaMesISO = `${anoComp}-${String(mesComp).padStart(2, '0')}-01`;
  const ultimoDiaMesISO = `${anoComp}-${String(mesComp).padStart(2, '0')}-${String(ultimoDiaMes).padStart(2, '0')}`;

  // Agrupa dias apurados por semana calendário (Seg–Dom)
  const mapaSemanas = new Map<string, { inicio: string; fim: string; dias: PontoDiaApurado[] }>();
  for (const d of diasApurados) {
    const { inicio, fim } = obterSemanaSegDom(d.data);
    const existente = mapaSemanas.get(inicio);
    if (existente) {
      existente.dias.push(d);
    } else {
      mapaSemanas.set(inicio, { inicio, fim, dias: [d] });
    }
  }

  const folgasExigidas = config.folgas_minimas_semana ?? 1;
  const limiteSemanalMin = config.carga_semanal_minutos ?? 2640;
  const semanasAuditoria: PontoSemanaAuditoria[] = [];

  for (const sem of Array.from(mapaSemanas.values()).sort((a, b) => a.inicio.localeCompare(b.inicio))) {
    // Quantos dias dessa semana pertencem ao mês da competência
    const inicioVisivel = sem.inicio < primeiroDiaMesISO ? primeiroDiaMesISO : sem.inicio;
    const fimVisivel = sem.fim > ultimoDiaMesISO ? ultimoDiaMesISO : sem.fim;
    const diasNoMesNaSemana = Math.max(
      sem.dias.length,
      Math.min(7, diferencaDiasISO(inicioVisivel, fimVisivel) + 1)
    );

    const diasTrabalhadosSem = sem.dias.filter((d) => d.tempo_liquido_min > 0).length;
    const diasComFaltaSem = sem.dias.filter(
      (d) =>
        (d.faltas_min > 0 ||
          d.status_auditoria_escala === 'falta_injustificada_dsr' ||
          d.status_auditoria_escala === 'falta_pendente_validacao') &&
        d.tempo_liquido_min === 0
    ).length;
    const folgasCumpridas = Math.max(0, diasNoMesNaSemana - diasTrabalhadosSem - diasComFaltaSem);
    const folgaInsuficiente = diasTrabalhadosSem > 7 - folgasExigidas;
    const horasSemanaisMin = sem.dias.reduce((acc, d) => acc + d.tempo_liquido_min, 0);
    const houveSetimoDia = sem.dias.some((d) => (d.dias_consecutivos_trabalhados || 0) >= 7);
    const teveFalta = sem.dias.some(
      (d) =>
        d.faltas_min > 0 ||
        d.status_auditoria_escala === 'falta_injustificada_dsr' ||
        d.status_auditoria_escala === 'falta_pendente_validacao'
    );

    const motivosAlerta: string[] = [];
    if (houveSetimoDia) motivosAlerta.push('7º dia consecutivo (OJ 410 TST)');
    if (folgaInsuficiente) {
      motivosAlerta.push(
        `Apenas ${folgasCumpridas}/${folgasExigidas} folga(s) cumprida(s) na escala`
      );
      // Anexa alerta no último dia trabalhado da semana para visibilidade na tabela diária
      const ultimoTrabalhado = [...sem.dias].reverse().find((d) => d.tempo_liquido_min > 0);
      if (ultimoTrabalhado && !houveSetimoDia) {
        ultimoTrabalhado.alertas.push({
          id: `${sem.inicio}-folgas-insuf`,
          nivel: diasTrabalhadosSem >= 7 ? 'critico' : 'atencao',
          codigo: 'FOLGAS_SEMANAIS_INSUFICIENTES',
          titulo: `Folgas semanais insuficientes (${folgasCumpridas}/${folgasExigidas} na semana)`,
          detalhe: `Na semana de ${formatarDataBR(inicioVisivel)} a ${formatarDataBR(fimVisivel)}, houve ${diasTrabalhadosSem} dia(s) trabalhado(s), abaixo do mínimo de ${folgasExigidas} folga(s) prevista(s) na escala.`
        });
      }
    }
    if (teveFalta) motivosAlerta.push('Falta na semana (verificar perda de DSR — Art. 6º Lei 605/49)');

    semanasAuditoria.push({
      semana_inicio: inicioVisivel,
      semana_fim: fimVisivel,
      label: `${formatarDataBR(inicioVisivel).slice(0, 5)} a ${formatarDataBR(fimVisivel).slice(0, 5)}`,
      dias_no_periodo: diasNoMesNaSemana,
      dias_trabalhados: diasTrabalhadosSem,
      folgas_cumpridas: folgasCumpridas,
      folgas_exigidas: folgasExigidas,
      total_liquido_min: horasSemanaisMin,
      carga_semanal_meta_min: limiteSemanalMin,
      teve_falta: teveFalta,
      folga_insuficiente: folgaInsuficiente,
      teve_setimo_dia: houveSetimoDia,
      alerta_resumo: motivosAlerta.length > 0 ? motivosAlerta.join(' • ') : undefined
    });
  }

  // Contagem de domingos trabalhados vs. folgados no mês (Portaria 671 / Lei 10.101/00)
  const datasTrabalhadasSet = new Set(
    diasApurados.filter((d) => d.tempo_liquido_min > 0).map((d) => d.data)
  );
  let domingosTrabalhadosMes = 0;
  let domingosFolgadosMes = 0;
  for (let diaNum = 1; diaNum <= ultimoDiaMes; diaNum++) {
    const iso = `${anoComp}-${String(mesComp).padStart(2, '0')}-${String(diaNum).padStart(2, '0')}`;
    if (obterDiaSemanaNumero(iso) === 0) {
      if (datasTrabalhadasSet.has(iso)) domingosTrabalhadosMes += 1;
      else domingosFolgadosMes += 1;
    }
  }

  // Soma 100% em minutos inteiros!
  let totalBrutoMin = 0;
  let totalLiquidoMin = 0;
  let totalNormaisMin = 0;
  let totalHe50Min = 0;
  let totalHe100Min = 0;
  let totalNoturnoMin = 0;
  let totalFaltasMin = 0;
  let totalDiasTrabalhados = 0;
  let totalVrs = 0;
  let totalIntrajornadaSuprimidaMin = 0;
  let qtdPendenciasGestor = 0;
  let qtdFaltasPerdaDsr = 0;
  let qtdFolgasTrabalhadasConfirmadas = 0;
  let qtdFolgasTrocadas = 0;
  let qtdAlertasCriticos = 0;
  let qtdAlertasAtencao = 0;
  let qtdDivergenciasPontomais = 0;

  for (const d of diasApurados) {
    totalBrutoMin += d.tempo_bruto_min;
    totalLiquidoMin += d.tempo_liquido_min;
    totalNormaisMin += d.horas_normais_min;
    totalHe50Min += d.he_50_min;
    totalHe100Min += d.he_100_min;
    totalNoturnoMin += d.adicional_noturno_min;
    totalFaltasMin += d.faltas_min;
    totalIntrajornadaSuprimidaMin += d.intrajornada_suprimida_min || 0;
    if (
      d.status_auditoria_escala === 'folga_trabalhada_pendente' ||
      d.status_auditoria_escala === 'falta_pendente_validacao'
    ) {
      qtdPendenciasGestor += 1;
    }
    if (
      d.status_auditoria_escala === 'falta_injustificada_dsr' ||
      d.status_auditoria_escala === 'falta_pendente_validacao'
    ) {
      qtdFaltasPerdaDsr += 1;
    }
    if (d.status_auditoria_escala === 'folga_trabalhada_confirmada') {
      qtdFolgasTrabalhadasConfirmadas += 1;
    }
    if (d.status_auditoria_escala === 'folga_trocada_origem') {
      qtdFolgasTrocadas += 1;
    }
    if (d.tempo_liquido_min > 0) totalDiasTrabalhados += 1;
    if (d.vr_devido) totalVrs += 1;
    if (d.divergencia_pontomais) qtdDivergenciasPontomais += 1;
    for (const al of d.alertas) {
      if (al.nivel === 'critico') qtdAlertasCriticos += 1;
      else qtdAlertasAtencao += 1;
    }
  }

  // Conversão financeira apenas na etapa final
  const valorHoraBase = calcularValorHoraBase(config, funcionario?.salario_base || 0);
  const multHe1 = 1 + (config.regra_he.percentual_he_1 || 50) / 100;
  const multHe2 = 1 + (config.regra_he.percentual_he_2 || 100) / 100;
  const percNoturno = (config.adicional_noturno.percentual || 20) / 100;

  const valorNormais = arredondarMoeda((totalNormaisMin / 60) * valorHoraBase);
  const valorHe50 = arredondarMoeda((totalHe50Min / 60) * valorHoraBase * multHe1);
  const valorHe100 = arredondarMoeda((totalHe100Min / 60) * valorHoraBase * multHe2);
  const valorNoturno = arredondarMoeda((totalNoturnoMin / 60) * valorHoraBase * percNoturno);
  const valorDescontoFaltas = arredondarMoeda((totalFaltasMin / 60) * valorHoraBase);
  const valorVrTotal = arredondarMoeda(totalVrs * (config.regra_vr.valor_unitario || 0));

  // DSR (Lei 605/49 Art. 7º + Súmula 172 TST)
  const { diasUteis, domingosEFeriados } = calcularCalendarioDSRMes(
    anoComp,
    mesComp,
    feriadosCustom,
    empresaEfetiva
  );
  const fatorDsr = diasUteis > 0 ? domingosEFeriados / diasUteis : 0;
  const valorDsrNormais = config.calcular_dsr_horista
    ? arredondarMoeda(valorNormais * fatorDsr)
    : 0;
  const valorDsrReflexo = config.calcular_reflexo_dsr_he
    ? arredondarMoeda((valorHe50 + valorHe100 + valorNoturno) * fatorDsr)
    : 0;

  // Passivo informativo de intrajornada suprimida (Art. 71 §4º CLT — indenizatório +50%, NÃO entra na folha normal)
  const passivoIntrajornadaEstimado = arredondarMoeda(
    (totalIntrajornadaSuprimidaMin / 60) * valorHoraBase * 1.5
  );

  const valorTotalEstimado = arredondarMoeda(
    valorNormais +
      valorDsrNormais +
      valorHe50 +
      valorHe100 +
      valorNoturno +
      valorDsrReflexo +
      valorVrTotal -
      valorDescontoFaltas
  );

  return {
    diasApurados,
    resumo: {
      valor_hora_base: arredondarMoeda(valorHoraBase),
      total_bruto_min: totalBrutoMin,
      total_liquido_min: totalLiquidoMin,
      total_normais_min: totalNormaisMin,
      total_he_50_min: totalHe50Min,
      total_he_100_min: totalHe100Min,
      total_noturno_min: totalNoturnoMin,
      total_faltas_min: totalFaltasMin,
      total_dias_trabalhados: totalDiasTrabalhados,
      total_vrs: totalVrs,
      valor_normais: valorNormais,
      valor_he_50: valorHe50,
      valor_he_100: valorHe100,
      valor_noturno: valorNoturno,
      valor_desconto_faltas: valorDescontoFaltas,
      valor_vr_total: valorVrTotal,
      valor_total_estimado: valorTotalEstimado,
      dias_uteis_mes: diasUteis,
      domingos_feriados_mes: domingosEFeriados,
      valor_dsr_normais: valorDsrNormais,
      valor_dsr_reflexo: valorDsrReflexo,
      total_intrajornada_suprimida_min: totalIntrajornadaSuprimidaMin,
      passivo_intrajornada_estimado: passivoIntrajornadaEstimado,
      domingos_trabalhados_mes: domingosTrabalhadosMes,
      domingos_folgados_mes: domingosFolgadosMes,
      qtd_pendencias_gestor: qtdPendenciasGestor,
      qtd_faltas_perda_dsr: qtdFaltasPerdaDsr,
      qtd_folgas_trabalhadas_confirmadas: qtdFolgasTrabalhadasConfirmadas,
      qtd_folgas_trocadas: qtdFolgasTrocadas,
      semanas_auditoria: semanasAuditoria,
      qtd_alertas_criticos: qtdAlertasCriticos,
      qtd_alertas_atencao: qtdAlertasAtencao,
      qtd_divergencias_pontomais: qtdDivergenciasPontomais
    }
  };
}
