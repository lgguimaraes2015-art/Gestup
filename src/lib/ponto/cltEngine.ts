import {
  DPConfigPontoFuncionario,
  DPFeriado,
  DPFuncionario,
  PontoAlertaDia,
  PontoDiaApurado,
  PontoDiaImportado,
  PontoResumoFinanceiro
} from '@/types';
import { buscarFeriadoNaData } from './feriadosBrasil';
import {
  arredondarMoeda,
  diferencaDiasISO,
  formatarDataBR,
  formatarMinutosParaHHMM,
  obterDiaSemanaNumero,
  parseHorarioParaMinutos
} from './timeUtils';

const TOLERANCIA_BATIDA_CLT_MIN = 5;
const TOLERANCIA_DIARIA_CLT_MIN = 10;
const INTERJORNADA_MINIMA_CLT_MIN = 660; // 11h (Art. 66 CLT)
const JORNADA_MAXIMA_CLT_MIN = 600; // 10h (Art. 59 CLT)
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
 * Motor 100% determinístico de apuração de um único dia trabalhado (em minutos inteiros).
 */
export function apurarDiaCLT(params: {
  dia: PontoDiaImportado;
  config: DPConfigPontoFuncionario;
  feriadosCustom?: DPFeriado[];
  empresaId?: string;
  diaAnteriorInfo?: { data: string; ultimaSaidaAbs: number } | null;
}): { apurado: PontoDiaApurado; ultimaSaidaAbs: number | null } {
  const { dia, config, feriadosCustom = [], empresaId, diaAnteriorInfo } = params;
  const ajuste = dia.ajuste_manual;

  const diaSemanaNum = obterDiaSemanaNumero(dia.data);
  const ehDomingo = diaSemanaNum === 0;
  const feriadoObj = buscarFeriadoNaData(dia.data, feriadosCustom, empresaId);
  const ehFeriado = Boolean(feriadoObj);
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

  // Dia sem batidas (folga, feriado não trabalhado ou falta de mensalista)
  if (segmentos.length === 0) {
    const faltaDia =
      !ajuste?.desconsiderar_dia &&
      !ajuste?.horario_combinado_sem_falta &&
      config.tipo_jornada === 'mensalista_fixa' &&
      !ehDomingo &&
      !ehFeriado &&
      dia.pontomais_original.faltantes_min > 0
        ? config.jornada_diaria_minutos
        : 0;

    return {
      apurado: {
        data: dia.data,
        eh_domingo: ehDomingo,
        eh_feriado: ehFeriado,
        feriado_nome: feriadoObj?.nome,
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
        vr_motivo: ajuste?.forcar_vr === 'pagar' ? 'VR liberado manualmente (ajuste)' : 'Sem jornada trabalhada no dia',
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
  // - Com 2+ pares de batidas: pausa efetivamente batida já está fora de somaSegmentosMin.
  // - Com 1 par de batidas: usa H. intervalo da planilha (se > 0) OU pausa padrão automática quando configurada.
  let tempoBrutoMin = tempoTotalSpanMin;
  let pausaDescontadaMin = 0;
  let origemPausa: PontoDiaApurado['origem_pausa'] = 'nenhuma';
  let tempoLiquidoMin = somaSegmentosMin;

  if (segmentos.length > 1) {
    pausaDescontadaMin = pausaBatidaMin;
    origemPausa = 'batida';
    tempoLiquidoMin = somaSegmentosMin;
  } else {
    // 1 único par de batidas (Entrada -> Saída contínua)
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

  // Checagem de Jornada diária acima de 10h (Art. 59 CLT)
  if (tempoLiquidoMin > JORNADA_MAXIMA_CLT_MIN) {
    alertas.push({
      id: `${dia.data}-jornada-10h`,
      nivel: 'critico',
      codigo: 'JORNADA_ACIMA_10H',
      titulo: `Jornada líquida acima de 10h (${formatarMinutosParaHHMM(tempoLiquidoMin)})`,
      detalhe: 'Ultrapassou o limite diário legal de 10:00 (8h normais + 2h extras - Art. 59 CLT).'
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
        ? `Todas as ${formatarMinutosParaHHMM(tempoLiquidoMin)} líquidas foram alocadas em HE ${config.regra_he.percentual_he_2}%.`
        : 'Feriado trabalhado registrado na competência.'
    });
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
    (ehDomingo && config.regra_he.domingo_he_100);

  if (vaiTudoParaHE100) {
    he100Min = tempoLiquidoMin;
  } else {
    // Jornada líquida esperada para o dia (em minutos inteiros):
    // Ex.: rotina 10:00–15:55 (355 min) com pausa 15 min?
    // ATENÇÃO: Na configuração do usuário, jornada_diaria_minutos representa a carga contratual do dia (ex: 355 = 05:55 ou 360 = 06:00).
    // Para calcular HE em dias normais, comparamos o tempoLiquidoMin contra jornada_diaria_minutos.
    const metaDiariaMin = Math.max(0, config.jornada_diaria_minutos);
    const diferenca = tempoLiquidoMin - metaDiariaMin;

    // Verifica tolerância Art. 58 §1º da CLT (5 min por batida, limite 10 min diários)
    const absorvidoPelaTolerancia =
      config.tolerancia_clt_ativa &&
      Math.abs(diferenca) <= TOLERANCIA_DIARIA_CLT_MIN;

    if (diferenca > 0) {
      if (absorvidoPelaTolerancia) {
        // Excedente dentro da tolerância CLT (<= 10 min): não gera HE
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
        // Horista Flexível (ou dia marcado como Horário Combinado): recebe exatamente o líquido trabalhado, sem falta!
        horasNormaisMin = tempoLiquidoMin;
        faltasMin = 0;
      } else {
        // Mensalista / Grade Fixa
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

/**
 * Apura toda a competência de um colaborador (ordenando dias cronologicamente para validar interjornada)
 * e consolida os totais de horas + prévia financeira (R$).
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
  const { diasImportados, config, funcionario, feriadosCustom = [], empresaId } = params;
  const ordenados = [...diasImportados].sort((a, b) => a.data.localeCompare(b.data));

  const diasApurados: PontoDiaApurado[] = [];
  let diaAnteriorInfo: { data: string; ultimaSaidaAbs: number } | null = null;

  for (const dia of ordenados) {
    const { apurado, ultimaSaidaAbs } = apurarDiaCLT({
      dia,
      config,
      feriadosCustom,
      empresaId: empresaId || funcionario?.empresa_id,
      diaAnteriorInfo
    });
    diasApurados.push(apurado);
    diaAnteriorInfo = ultimaSaidaAbs !== null ? { data: dia.data, ultimaSaidaAbs } : null;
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

  const valorTotalEstimado = arredondarMoeda(
    valorNormais + valorHe50 + valorHe100 + valorNoturno + valorVrTotal - valorDescontoFaltas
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
      qtd_alertas_criticos: qtdAlertasCriticos,
      qtd_alertas_atencao: qtdAlertasAtencao,
      qtd_divergencias_pontomais: qtdDivergenciasPontomais
    }
  };
}
