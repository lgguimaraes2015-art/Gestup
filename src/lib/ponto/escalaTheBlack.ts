import {
  DPCicloEscalaConfig,
  DPConfigPontoFuncionario,
  DPFuncionario
} from '@/types';
import { normalizarTextoBusca } from './timeUtils';

/**
 * Âncora padrão da Semana A do ciclo contínuo de 4 semanas da The Black (V1).
 * Segunda-feira 30/11/2026 (início da 1ª semana de Dez/2026) — 100% editável na tela de configuração.
 */
export const DATA_INICIO_SEMANA_A_THE_BLACK = '2026-11-30';

/**
 * Meta líquida do turno The Black com intervalo obrigatório de 60 min (Art. 71 CLT):
 * - Dom a Qui: 16:30 às 23:00 = 06:30 bruto - 01:00 pausa = 05:30 líquido (330 min)
 * - Sex e Sáb: 16:30 às 23:30 = 07:00 bruto - 01:00 pausa = 06:00 líquido (360 min -> +30 min!)
 */
export const META_DOM_QUI_THE_BLACK_MIN = 330; // 05:30 líquido
export const META_SEX_SAB_THE_BLACK_MIN = 360; // 06:00 líquido (+30 min)

/**
 * Ciclo oficial de 4 semanas (A -> B -> C -> D -> A...) da LETÍCIA (Cozinha) conforme PDF V1 The Black:
 * - Semana A: folgas seg, dom
 * - Semana B: folgas seg, qui
 * - Semana C: folgas seg, ter
 * - Semana D: folgas seg, qui
 */
export function criarCicloTheBlackLeticia(
  dataInicioSemanaA = DATA_INICIO_SEMANA_A_THE_BLACK
): DPCicloEscalaConfig {
  const N = META_DOM_QUI_THE_BLACK_MIN;
  const F = META_SEX_SAB_THE_BLACK_MIN;
  return {
    ativo: true,
    nome: 'The Black — Letícia (5×2 Ciclo 4 Semanas V1)',
    data_inicio_semana_a: dataInicioSemanaA,
    semanas: [
      { label: 'Semana A', grade: { 0: 0, 1: 0, 2: N, 3: N, 4: N, 5: F, 6: F } }, // folgas: seg, dom
      { label: 'Semana B', grade: { 0: N, 1: 0, 2: N, 3: N, 4: 0, 5: F, 6: F } }, // folgas: seg, qui
      { label: 'Semana C', grade: { 0: N, 1: 0, 2: 0, 3: N, 4: N, 5: F, 6: F } }, // folgas: seg, ter
      { label: 'Semana D', grade: { 0: N, 1: 0, 2: N, 3: N, 4: 0, 5: F, 6: F } }  // folgas: seg, qui
    ]
  };
}

/**
 * Ciclo oficial de 4 semanas (A -> B -> C -> D -> A...) da SAMIRA (Salão · Horista) conforme PDF V1 The Black:
 * - Semana A: folgas seg, qua
 * - Semana B: folgas qua, dom
 * - Semana C: folgas seg, qua
 * - Semana D: folgas seg, qua
 */
export function criarCicloTheBlackSamira(
  dataInicioSemanaA = DATA_INICIO_SEMANA_A_THE_BLACK
): DPCicloEscalaConfig {
  const N = META_DOM_QUI_THE_BLACK_MIN;
  const F = META_SEX_SAB_THE_BLACK_MIN;
  return {
    ativo: true,
    nome: 'The Black — Samira Horista (5×2 Ciclo 4 Semanas V1)',
    data_inicio_semana_a: dataInicioSemanaA,
    semanas: [
      { label: 'Semana A', grade: { 0: N, 1: 0, 2: N, 3: 0, 4: N, 5: F, 6: F } }, // folgas: seg, qua
      { label: 'Semana B', grade: { 0: 0, 1: N, 2: N, 3: 0, 4: N, 5: F, 6: F } }, // folgas: qua, dom
      { label: 'Semana C', grade: { 0: N, 1: 0, 2: N, 3: 0, 4: N, 5: F, 6: F } }, // folgas: seg, qua
      { label: 'Semana D', grade: { 0: N, 1: 0, 2: N, 3: 0, 4: N, 5: F, 6: F } }  // folgas: seg, qua
    ]
  };
}

/**
 * Configuração completa CLT + Escala Cíclica The Black V1 para a LETÍCIA (Cozinha — Mensalista 5×2 Cíclica).
 * Preserva valor_hora, VR e adicionais personalizados se já existirem no cadastro.
 */
export function criarConfigEscalaTheBlackLeticia(
  atual?: Partial<DPConfigPontoFuncionario>,
  dataInicioSemanaA = DATA_INICIO_SEMANA_A_THE_BLACK
): DPConfigPontoFuncionario {
  return {
    escala_tipo: '5x2_ciclica',
    tipo_jornada: 'mensalista_fixa',
    tipo_remuneracao: atual?.tipo_remuneracao ?? 'mensal',
    valor_hora: atual?.valor_hora,
    divisor_mensal: atual?.divisor_mensal || 220,
    jornada_diaria_minutos: META_DOM_QUI_THE_BLACK_MIN, // 05:30 (Sex/Sáb = 06:00 pela grade do ciclo)
    pausa_padrao_minutos: 60, // 1h janta padrão CLT Art. 71
    descontar_pausa_sem_batida: true,
    jornada_minima_para_pausa_minutos: 360,
    tolerancia_clt_ativa: true,
    horario_habitual_entrada: '16:30',
    horario_habitual_saida: '23:00',
    folgas_minimas_semana: 2,
    carga_semanal_minutos: 1710, // 28h30/sem líquidas (3x 05:30 + 2x 06:00)
    fator_he_folga_compensada: 100,
    setimo_dia_he_100: true,
    intervalo_minimo_acima_6h_min: 60,
    calcular_dsr_horista: false,
    calcular_reflexo_dsr_he: true,
    grade_semanal_minutos: undefined,
    ciclo_escala: criarCicloTheBlackLeticia(dataInicioSemanaA),
    regra_vr: {
      ativo: atual?.regra_vr?.ativo ?? true,
      gatilho_minutos: atual?.regra_vr?.gatilho_minutos ?? 360,
      base_calculo: atual?.regra_vr?.base_calculo ?? 'liquido',
      aplicar_tolerancia_clt_vr: atual?.regra_vr?.aplicar_tolerancia_clt_vr ?? true,
      valor_unitario: atual?.regra_vr?.valor_unitario ?? 25
    },
    regra_he: {
      percentual_he_1: atual?.regra_he?.percentual_he_1 ?? 50,
      percentual_he_2: atual?.regra_he?.percentual_he_2 ?? 100,
      limite_diario_he_1_minutos: atual?.regra_he?.limite_diario_he_1_minutos,
      domingo_he_100: false, // Domingo previsto como trabalho na 5x2 é compensado por folga semanal; domingo de folga paga HE 100%
      feriado_he_100: true
    },
    adicional_noturno: {
      ativo: true,
      percentual: atual?.adicional_noturno?.percentual ?? 20,
      inicio_minutos: 1320, // 22:00
      fim_minutos: 300, // 05:00
      reducao_hora_noturna: true,
      prorrogacao_pos_05h: true
    }
  };
}

/**
 * Configuração completa CLT + Escala Cíclica The Black V1 para a SAMIRA (Salão · Horista).
 * Mantém prevalência horista + DSR Horista (Lei 605/49) + Reflexo DSR + Ciclo exato de folgas A/B/C/D!
 */
export function criarConfigEscalaTheBlackSamira(
  atual?: Partial<DPConfigPontoFuncionario>,
  dataInicioSemanaA = DATA_INICIO_SEMANA_A_THE_BLACK
): DPConfigPontoFuncionario {
  return {
    escala_tipo: 'horista_flexivel',
    tipo_jornada: 'horista_flexivel',
    tipo_remuneracao: atual?.tipo_remuneracao ?? 'horista',
    valor_hora: atual?.valor_hora,
    divisor_mensal: atual?.divisor_mensal || 180,
    jornada_diaria_minutos: META_DOM_QUI_THE_BLACK_MIN, // 05:30 (Sex/Sáb = 06:00 pela grade do ciclo)
    pausa_padrao_minutos: 60, // 1h janta padrão CLT Art. 71
    descontar_pausa_sem_batida: true,
    jornada_minima_para_pausa_minutos: 360,
    tolerancia_clt_ativa: true,
    horario_habitual_entrada: '16:30',
    horario_habitual_saida: '23:00',
    folgas_minimas_semana: 2,
    carga_semanal_minutos: 1710, // 28h30/sem líquidas
    fator_he_folga_compensada: 100,
    setimo_dia_he_100: true,
    intervalo_minimo_acima_6h_min: 60,
    calcular_dsr_horista: true,
    calcular_reflexo_dsr_he: true,
    grade_semanal_minutos: undefined,
    ciclo_escala: criarCicloTheBlackSamira(dataInicioSemanaA),
    regra_vr: {
      ativo: atual?.regra_vr?.ativo ?? true,
      gatilho_minutos: atual?.regra_vr?.gatilho_minutos ?? 360,
      base_calculo: atual?.regra_vr?.base_calculo ?? 'bruto',
      aplicar_tolerancia_clt_vr: atual?.regra_vr?.aplicar_tolerancia_clt_vr ?? false,
      valor_unitario: atual?.regra_vr?.valor_unitario ?? 25
    },
    regra_he: {
      percentual_he_1: atual?.regra_he?.percentual_he_1 ?? 50,
      percentual_he_2: atual?.regra_he?.percentual_he_2 ?? 100,
      limite_diario_he_1_minutos: atual?.regra_he?.limite_diario_he_1_minutos,
      domingo_he_100: false, // Domingo de trabalho (Sem A/C/D) é normal; domingo de folga (Sem B) paga HE 100%
      feriado_he_100: true
    },
    adicional_noturno: {
      ativo: true,
      percentual: atual?.adicional_noturno?.percentual ?? 20,
      inicio_minutos: 1320, // 22:00
      fim_minutos: 300, // 05:00
      reducao_hora_noturna: true,
      prorrogacao_pos_05h: true
    }
  };
}

/**
 * Identifica com segurança se um funcionário da The Black corresponde à Letícia ou à Samira.
 * IMPORTANTE: Nunca casa com "Luara" ou outros colaboradores que não estejam na escala V1.
 */
export function detectarPerfilTheBlackV1(
  funcionario: Pick<DPFuncionario, 'nome_completo'>,
  empresaNome?: string
): 'leticia' | 'samira' | null {
  if (empresaNome) {
    const empNorm = normalizarTextoBusca(empresaNome);
    if (!empNorm.includes('black') && !empNorm.includes('dblack')) {
      return null;
    }
  }
  const nomeNorm = normalizarTextoBusca(funcionario.nome_completo);
  const primeiroNome = nomeNorm.split(' ')[0] || '';
  if (primeiroNome === 'leticia') return 'leticia';
  if (primeiroNome === 'samira') return 'samira';
  return null;
}
