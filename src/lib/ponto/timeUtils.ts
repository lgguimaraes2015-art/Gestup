import {
  DPCicloEscalaConfig,
  DPCicloSemanaGrade,
  DPConfigPontoFuncionario,
  DPEscalaPonto,
  DPFuncionario,
  DPGradeSemanalMinutos
} from '@/types';

/**
 * Converte um horário de relógio ("10:02", "10:02:00", "10h02", ou fração decimal do Excel 0..1)
 * para minutos inteiros desde 00:00 (0..1439). Retorna null se vazio ou inválido.
 */
export function parseHorarioParaMinutos(valor: unknown): number | null {
  if (valor === null || valor === undefined) return null;

  // Fração numérica de dia vinda do Excel (ex: 0.4180555... = 10:02)
  if (typeof valor === 'number' && isFinite(valor)) {
    if (valor < 0) return null;
    // Se vier um serial com data + hora (ex: 46346.418), pega só a parte fracionária
    const frac = valor >= 1 ? valor - Math.floor(valor) : valor;
    if (frac === 0 && valor === 0) return null;
    const totalMin = Math.round(frac * 1440);
    return totalMin % 1440;
  }

  const texto = String(valor).trim();
  if (!texto || texto === '-' || texto === '--:--' || texto === '--' || texto.toLowerCase() === 'n/a') {
    return null;
  }

  const match = texto.match(/^(\d{1,2})[:hH](\d{2})(?::(\d{2}))?$/);
  if (!match) return null;

  const horas = parseInt(match[1], 10);
  const minutos = parseInt(match[2], 10);
  const segundos = match[3] ? parseInt(match[3], 10) : 0;

  if (isNaN(horas) || isNaN(minutos) || horas < 0 || horas > 23 || minutos < 0 || minutos > 59) {
    return null;
  }

  // Ignora segundos se < 30 ou arredonda ao minuto mais próximo se >= 30 (padrão de cartão de ponto)
  const extraMin = segundos >= 30 ? 1 : 0;
  return (horas * 60 + minutos + extraMin) % 1440;
}

/**
 * Converte uma duração acumulada ("06:44", "120:15", "-00:30", fração de dia Excel)
 * para minutos inteiros. Sempre retorna inteiro (0 se vazio/inválido).
 */
export function parseDuracaoParaMinutos(valor: unknown): number {
  if (valor === null || valor === undefined) return 0;

  if (typeof valor === 'number' && isFinite(valor)) {
    // Em planilhas Excel, durações como 06:44 são armazenadas como fração de dia (0.280555...)
    return Math.round(valor * 1440);
  }

  const texto = String(valor).trim();
  if (!texto || texto === '-' || texto === '--:--' || texto === '0' || texto === '00:00' || texto === '00:00:00') {
    return 0;
  }

  const negativo = texto.startsWith('-');
  const limpo = texto.replace(/^[+-]/, '').trim();

  const match = limpo.match(/^(\d{1,4})[:hH](\d{2})(?::(\d{2}))?$/);
  if (match) {
    const h = parseInt(match[1], 10);
    const m = parseInt(match[2], 10);
    const s = match[3] ? parseInt(match[3], 10) : 0;
    const total = h * 60 + m + (s >= 30 ? 1 : 0);
    return negativo ? -total : total;
  }

  // Caso venha número decimal em string (raro)
  const num = Number(limpo.replace(',', '.'));
  if (!isNaN(num) && isFinite(num)) {
    const total = Math.round(num * 60);
    return negativo ? -total : total;
  }

  return 0;
}

/**
 * Formata minutos inteiros para string "HH:MM" (suporta valores > 24h e negativos).
 */
export function formatarMinutosParaHHMM(minutos: number): string {
  const inteiro = Math.round(minutos || 0);
  const sinal = inteiro < 0 ? '-' : '';
  const abs = Math.abs(inteiro);
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  return `${sinal}${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * Normaliza horário de entrada para "HH:MM" ou retorna null se inválido.
 */
export function normalizarHorarioHHMM(valor: unknown): string | null {
  const mins = parseHorarioParaMinutos(valor);
  if (mins === null) return null;
  return formatarMinutosParaHHMM(mins);
}

/**
 * Converte data em diversos formatos (DD/MM/AAAA, "20/11/2026 - Sex", AAAA-MM-DD, serial Excel)
 * para "YYYY-MM-DD". Retorna null se não for uma data válida.
 */
export function normalizarDataISO(valor: unknown): string | null {
  if (valor === null || valor === undefined) return null;

  // Serial numérico de data do Excel (ex: 46346 = 2026-11-20)
  if (typeof valor === 'number' && isFinite(valor) && valor > 20000 && valor < 80000) {
    // Epoch Excel (1899-12-30 em UTC para corrigir o bug histórico de 1900)
    const utcMs = Math.round((Math.floor(valor) - 25569) * 86400 * 1000);
    const dt = new Date(utcMs);
    if (!isNaN(dt.getTime())) {
      const y = dt.getUTCFullYear();
      const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
      const d = String(dt.getUTCDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    }
  }

  const texto = String(valor).trim();
  if (!texto) return null;

  // YYYY-MM-DD (opcionalmente seguido de hora ou texto)
  const isoMatch = texto.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    const [, y, m, d] = isoMatch;
    const mi = parseInt(m, 10);
    const di = parseInt(d, 10);
    if (mi >= 1 && mi <= 12 && di >= 1 && di <= 31) {
      return `${y}-${m}-${d}`;
    }
  }

  // DD/MM/AAAA (comum no Pontomais: "20/11/2026" ou "Sex, 20/11/2026" ou "20/11/2026 - Sex")
  const brMatch = texto.match(/(\d{2})\/(\d{2})\/(\d{4})/);
  if (brMatch) {
    const [, d, m, y] = brMatch;
    const mi = parseInt(m, 10);
    const di = parseInt(d, 10);
    if (mi >= 1 && mi <= 12 && di >= 1 && di <= 31) {
      return `${y}-${m}-${d}`;
    }
  }

  return null;
}

/**
 * Formata "YYYY-MM-DD" para "DD/MM/AAAA".
 */
export function formatarDataBR(dataIso: string): string {
  const parts = (dataIso || '').split('-');
  if (parts.length !== 3) return dataIso;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

/**
 * Retorna o dia da semana em UTC estável (0 = Domingo, 6 = Sábado), sem risco de fuso horário.
 */
export function obterDiaSemanaNumero(dataIso: string): number {
  const [y, m, d] = dataIso.split('-').map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1)).getUTCDay();
}

export function obterNomeDiaSemanaCurto(dataIso: string): string {
  const dias = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
  return dias[obterDiaSemanaNumero(dataIso)] || '';
}

/**
 * Diferença em dias inteiros entre duas datas ISO (b - a).
 */
export function diferencaDiasISO(dataA: string, dataB: string): number {
  const [ya, ma, da] = dataA.split('-').map(Number);
  const [yb, mb, db] = dataB.split('-').map(Number);
  const msA = Date.UTC(ya, ma - 1, da);
  const msB = Date.UTC(yb, mb - 1, db);
  return Math.round((msB - msA) / 86400000);
}

/**
 * Normaliza texto para comparação tolerante (remove acentos, pontuação e espaços duplicados).
 */
export function normalizarTextoBusca(str: string): string {
  return (str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Arredonda valor financeiro para 2 casas decimais (centavos).
 */
export function arredondarMoeda(valor: number): number {
  return Math.round((valor + Number.EPSILON) * 100) / 100;
}

export const LABELS_ESCALA_PONTO: Record<DPEscalaPonto, string> = {
  horista_flexivel: 'Horista Flexível (< 6h/dia)',
  horista_8h: 'Horista 7h–8h (c/ Almoço 1h)',
  '5x2_fixa': 'Mensalista 5×2 Fixa (2 folgas: Sáb/Dom)',
  '5x2_rotativa': 'Mensalista 5×2 Folga Móvel (2 folgas/sem)',
  '5x2_ciclica': 'Escala 5×2 Cíclica (A/B/C/D Contínua)',
  '6x1_fixa': 'Mensalista 6×1 Fixa (grade por dia, 1 folga)',
  '6x1_rotativa': 'Mensalista 6×1 Rotativa (1 folga/sem)',
  '12x36': 'Escala 12×36 (Art. 59-A CLT)'
};

/**
 * Soma (ou subtrai) dias inteiros em uma data ISO YYYY-MM-DD usando UTC estável.
 */
export function adicionarDiasISO(dataISO: string, deltaDias: number): string {
  const [y, m, d] = dataISO.split('-').map(Number);
  const dt = new Date(Date.UTC(y || 2026, (m || 1) - 1, (d || 1) + deltaDias));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

/**
 * Dada uma data YYYY-MM-DD e uma configuração de ciclo contínuo (A/B/C/D),
 * retorna a semana exata do ciclo, o índice (0..N-1) e a meta diária em minutos (0 = folga prevista).
 */
export function obterSemanaCicloParaData(
  dataISO: string,
  ciclo?: DPCicloEscalaConfig
): {
  indiceSemana: number;
  semana: DPCicloSemanaGrade;
  metaDiaMin: number;
  ehFolgaPrevista: boolean;
} | null {
  if (!ciclo?.ativo || !ciclo.semanas || ciclo.semanas.length === 0 || !ciclo.data_inicio_semana_a) {
    return null;
  }
  const dowAncora = obterDiaSemanaNumero(ciclo.data_inicio_semana_a);
  const offsetSegAncora = dowAncora === 0 ? 6 : dowAncora - 1;
  const segundaAncora = adicionarDiasISO(ciclo.data_inicio_semana_a, -offsetSegAncora);
  const diffDias = diferencaDiasISO(segundaAncora, dataISO);
  const semanasPassadas = Math.floor(diffDias / 7);
  const totalSemanas = ciclo.semanas.length;
  const indiceSemana = ((semanasPassadas % totalSemanas) + totalSemanas) % totalSemanas;
  const semana = ciclo.semanas[indiceSemana];
  const dowData = obterDiaSemanaNumero(dataISO) as keyof DPGradeSemanalMinutos;
  const metaDiaMin = Math.max(0, Number(semana.grade[dowData] ?? 0));
  return {
    indiceSemana,
    semana,
    metaDiaMin,
    ehFolgaPrevista: metaDiaMin === 0
  };
}

export function criarCicloEscalaPadrao5x2(): DPCicloEscalaConfig {
  const baseDia: DPGradeSemanalMinutos = { 0: 330, 1: 0, 2: 330, 3: 330, 4: 0, 5: 360, 6: 360 };
  return {
    ativo: true,
    nome: 'Escala 5×2 Cíclica (4 Semanas A–D)',
    data_inicio_semana_a: '2026-11-30',
    semanas: [
      { label: 'Semana A', grade: { 0: 0, 1: 0, 2: 330, 3: 330, 4: 330, 5: 360, 6: 360 } },
      { label: 'Semana B', grade: { ...baseDia } },
      { label: 'Semana C', grade: { 0: 330, 1: 0, 2: 0, 3: 330, 4: 330, 5: 360, 6: 360 } },
      { label: 'Semana D', grade: { ...baseDia } }
    ]
  };
}

export function obterLabelEscalaPonto(escala?: DPEscalaPonto): string {
  if (!escala) return 'Horista / Padrão';
  return LABELS_ESCALA_PONTO[escala] || escala;
}

export function criarGradeSemanalPadrao(escala: DPEscalaPonto): DPGradeSemanalMinutos | undefined {
  if (escala === '5x2_fixa') {
    // Seg–Sex 08:48 (528 min) = 44h/sem compensando Sábado; Sáb e Dom = folga (0)
    return { 0: 0, 1: 528, 2: 528, 3: 528, 4: 528, 5: 528, 6: 0 };
  }
  if (escala === '6x1_fixa') {
    // Seg–Sex 08:00 (480 min) + Sáb 04:00 (240 min) = 44h/sem; Dom = DSR (0)
    return { 0: 0, 1: 480, 2: 480, 3: 480, 4: 480, 5: 480, 6: 240 };
  }
  return undefined;
}

/**
 * Aplica um preset juridicamente calibrado para qualquer escala CLT/Horista mantendo valores personalizados de VR/valor-hora.
 */
export function criarPresetEscalaPonto(
  escala: DPEscalaPonto,
  atual?: Partial<DPConfigPontoFuncionario>
): DPConfigPontoFuncionario {
  const vrAtual = atual?.regra_vr;
  const heAtual = atual?.regra_he;
  const notAtual = atual?.adicional_noturno;

  const baseComum = {
    tolerancia_clt_ativa: true,
    setimo_dia_he_100: true,
    intervalo_minimo_acima_6h_min: 60,
    calcular_reflexo_dsr_he: true,
    regra_vr: {
      ativo: vrAtual?.ativo ?? true,
      gatilho_minutos: vrAtual?.gatilho_minutos ?? 360,
      base_calculo: vrAtual?.base_calculo ?? ('bruto' as const),
      aplicar_tolerancia_clt_vr: vrAtual?.aplicar_tolerancia_clt_vr ?? false,
      valor_unitario: vrAtual?.valor_unitario ?? 25
    },
    regra_he: {
      percentual_he_1: heAtual?.percentual_he_1 ?? 50,
      percentual_he_2: heAtual?.percentual_he_2 ?? 100,
      limite_diario_he_1_minutos: heAtual?.limite_diario_he_1_minutos,
      domingo_he_100: true,
      feriado_he_100: true
    },
    adicional_noturno: {
      ativo: notAtual?.ativo ?? true,
      percentual: notAtual?.percentual ?? 20,
      inicio_minutos: notAtual?.inicio_minutos ?? 1320,
      fim_minutos: notAtual?.fim_minutos ?? 300,
      reducao_hora_noturna: notAtual?.reducao_hora_noturna ?? true,
      prorrogacao_pos_05h: notAtual?.prorrogacao_pos_05h ?? true
    }
  };

  switch (escala) {
    case 'horista_flexivel':
      return {
        ...baseComum,
        escala_tipo: 'horista_flexivel',
        tipo_jornada: 'horista_flexivel',
        tipo_remuneracao: atual?.tipo_remuneracao ?? 'horista',
        valor_hora: atual?.valor_hora,
        divisor_mensal: 180,
        jornada_diaria_minutos: 355, // 05:55
        pausa_padrao_minutos: 15,
        descontar_pausa_sem_batida: true,
        jornada_minima_para_pausa_minutos: 240,
        horario_habitual_entrada: '10:00',
        horario_habitual_saida: '15:55',
        folgas_minimas_semana: 1,
        carga_semanal_minutos: 2160, // 36h
        fator_he_folga_compensada: 50,
        calcular_dsr_horista: true,
        grade_semanal_minutos: undefined
      };

    case 'horista_8h':
      return {
        ...baseComum,
        escala_tipo: 'horista_8h',
        tipo_jornada: 'horista_flexivel',
        tipo_remuneracao: atual?.tipo_remuneracao ?? 'horista',
        valor_hora: atual?.valor_hora,
        divisor_mensal: 220,
        jornada_diaria_minutos: 480, // 08:00
        pausa_padrao_minutos: 60, // 1h almoço obrigatório Art. 71 CLT
        descontar_pausa_sem_batida: true,
        jornada_minima_para_pausa_minutos: 360,
        horario_habitual_entrada: '08:00',
        horario_habitual_saida: '17:00',
        folgas_minimas_semana: 1,
        carga_semanal_minutos: 2640, // 44h
        fator_he_folga_compensada: 50,
        calcular_dsr_horista: true,
        grade_semanal_minutos: undefined
      };

    case '5x2_fixa':
      return {
        ...baseComum,
        escala_tipo: '5x2_fixa',
        tipo_jornada: 'mensalista_fixa',
        tipo_remuneracao: 'mensal',
        valor_hora: undefined,
        divisor_mensal: 220,
        jornada_diaria_minutos: 528, // 08:48 (Seg-Sex = 44h)
        pausa_padrao_minutos: 60,
        descontar_pausa_sem_batida: true,
        jornada_minima_para_pausa_minutos: 360,
        horario_habitual_entrada: '08:00',
        horario_habitual_saida: '17:48',
        folgas_minimas_semana: 2,
        carga_semanal_minutos: 2640,
        fator_he_folga_compensada: 50, // Configurável p/ 100% conforme CCT
        calcular_dsr_horista: false,
        grade_semanal_minutos: criarGradeSemanalPadrao('5x2_fixa'),
        regra_vr: { ...baseComum.regra_vr, base_calculo: 'liquido', aplicar_tolerancia_clt_vr: true }
      };

    case '5x2_rotativa':
      return {
        ...baseComum,
        escala_tipo: '5x2_rotativa',
        tipo_jornada: 'mensalista_fixa',
        tipo_remuneracao: 'mensal',
        valor_hora: undefined,
        divisor_mensal: 220,
        jornada_diaria_minutos: 528, // 08:48 (ou 08:00 p/ 40h)
        pausa_padrao_minutos: 60,
        descontar_pausa_sem_batida: true,
        jornada_minima_para_pausa_minutos: 360,
        horario_habitual_entrada: '08:00',
        horario_habitual_saida: '17:48',
        folgas_minimas_semana: 2,
        carga_semanal_minutos: 2640,
        fator_he_folga_compensada: 50,
        calcular_dsr_horista: false,
        grade_semanal_minutos: undefined,
        ciclo_escala: undefined,
        regra_he: { ...baseComum.regra_he, domingo_he_100: false }, // Domingo compensado por folga na semana
        regra_vr: { ...baseComum.regra_vr, base_calculo: 'liquido', aplicar_tolerancia_clt_vr: true }
      };

    case '5x2_ciclica':
      return {
        ...baseComum,
        escala_tipo: '5x2_ciclica',
        tipo_jornada: 'mensalista_fixa',
        tipo_remuneracao: atual?.tipo_remuneracao ?? 'mensal',
        valor_hora: atual?.valor_hora,
        divisor_mensal: atual?.divisor_mensal || 220,
        jornada_diaria_minutos: 330, // 05:30 líquido (16:30–23:00 c/ 1h pausa; Sex/Sáb 06:00 na grade do ciclo)
        pausa_padrao_minutos: 60,
        descontar_pausa_sem_batida: true,
        jornada_minima_para_pausa_minutos: 360,
        horario_habitual_entrada: '16:30',
        horario_habitual_saida: '23:00',
        folgas_minimas_semana: 2,
        carga_semanal_minutos: 1710, // 28h30 líquidas/sem (3x 05:30 + 2x 06:00)
        fator_he_folga_compensada: 100,
        calcular_dsr_horista: atual?.tipo_remuneracao === 'horista',
        grade_semanal_minutos: undefined,
        ciclo_escala: atual?.ciclo_escala?.ativo ? atual.ciclo_escala : criarCicloEscalaPadrao5x2(),
        regra_he: { ...baseComum.regra_he, domingo_he_100: false }, // Domingo previsto como trabalho é normal; domingo de folga paga HE 100%
        regra_vr: { ...baseComum.regra_vr, base_calculo: 'liquido', aplicar_tolerancia_clt_vr: true }
      };

    case '6x1_fixa':
      return {
        ...baseComum,
        escala_tipo: '6x1_fixa',
        tipo_jornada: 'mensalista_fixa',
        tipo_remuneracao: 'mensal',
        valor_hora: undefined,
        divisor_mensal: 220,
        jornada_diaria_minutos: 480, // 08:00 seg-sex (sábado 04:00 na grade)
        pausa_padrao_minutos: 60,
        descontar_pausa_sem_batida: true,
        jornada_minima_para_pausa_minutos: 360,
        horario_habitual_entrada: '08:00',
        horario_habitual_saida: '17:00',
        folgas_minimas_semana: 1,
        carga_semanal_minutos: 2640,
        fator_he_folga_compensada: 100,
        calcular_dsr_horista: false,
        grade_semanal_minutos: criarGradeSemanalPadrao('6x1_fixa'),
        regra_vr: { ...baseComum.regra_vr, base_calculo: 'liquido', aplicar_tolerancia_clt_vr: true }
      };

    case '6x1_rotativa':
      return {
        ...baseComum,
        escala_tipo: '6x1_rotativa',
        tipo_jornada: 'mensalista_fixa',
        tipo_remuneracao: 'mensal',
        valor_hora: undefined,
        divisor_mensal: 220,
        jornada_diaria_minutos: 440, // 07:20 x 6 = 44h/sem
        pausa_padrao_minutos: 60,
        descontar_pausa_sem_batida: true,
        jornada_minima_para_pausa_minutos: 360,
        horario_habitual_entrada: '08:00',
        horario_habitual_saida: '16:20',
        folgas_minimas_semana: 1,
        carga_semanal_minutos: 2640,
        fator_he_folga_compensada: 100,
        calcular_dsr_horista: false,
        grade_semanal_minutos: undefined,
        regra_he: { ...baseComum.regra_he, domingo_he_100: false }, // Folga semanal rotativa (comércio/academia)
        regra_vr: { ...baseComum.regra_vr, base_calculo: 'liquido', aplicar_tolerancia_clt_vr: true }
      };

    case '12x36':
      return {
        ...baseComum,
        escala_tipo: '12x36',
        tipo_jornada: 'mensalista_fixa',
        tipo_remuneracao: 'mensal',
        valor_hora: undefined,
        divisor_mensal: 220,
        jornada_diaria_minutos: 720, // 12:00 (Art. 59-A CLT)
        pausa_padrao_minutos: 60,
        descontar_pausa_sem_batida: true,
        jornada_minima_para_pausa_minutos: 360,
        horario_habitual_entrada: '07:00',
        horario_habitual_saida: '19:00',
        folgas_minimas_semana: 3,
        carga_semanal_minutos: 2640,
        fator_he_folga_compensada: 100,
        calcular_dsr_horista: false,
        grade_semanal_minutos: undefined,
        regra_he: {
          ...baseComum.regra_he,
          domingo_he_100: false, // Art. 59-A § único CLT: domingos e feriados compensados na 12x36
          feriado_he_100: false
        },
        regra_vr: { ...baseComum.regra_vr, base_calculo: 'liquido', aplicar_tolerancia_clt_vr: true }
      };
  }
}

/**
 * Garante defaults legais seguros em configurações legadas já salvas no banco (retrocompatibilidade 100%).
 */
export function normalizarConfigPonto(config: DPConfigPontoFuncionario): DPConfigPontoFuncionario {
  const escalaInferida: DPEscalaPonto =
    config.escala_tipo ||
    (config.tipo_jornada === 'horista_flexivel'
      ? config.jornada_diaria_minutos >= 420
        ? 'horista_8h'
        : 'horista_flexivel'
      : '5x2_fixa');

  const ehHorista =
    config.tipo_jornada === 'horista_flexivel' ||
    config.tipo_remuneracao === 'horista' ||
    escalaInferida === 'horista_flexivel' ||
    escalaInferida === 'horista_8h';

  return {
    ...config,
    escala_tipo: escalaInferida,
    folgas_minimas_semana:
      config.folgas_minimas_semana ??
      (escalaInferida === '5x2_fixa' || escalaInferida === '5x2_rotativa' || escalaInferida === '5x2_ciclica'
        ? 2
        : escalaInferida === '12x36'
        ? 3
        : 1),
    carga_semanal_minutos: config.carga_semanal_minutos ?? (ehHorista && config.jornada_diaria_minutos <= 360 ? 2160 : 2640),
    fator_he_folga_compensada: config.fator_he_folga_compensada ?? 50,
    setimo_dia_he_100: config.setimo_dia_he_100 !== false,
    intervalo_minimo_acima_6h_min: config.intervalo_minimo_acima_6h_min ?? 60,
    calcular_dsr_horista: config.calcular_dsr_horista ?? ehHorista,
    calcular_reflexo_dsr_he: config.calcular_reflexo_dsr_he ?? true,
    regra_vr: { ...config.regra_vr },
    regra_he: { ...config.regra_he },
    adicional_noturno: { ...config.adicional_noturno },
    grade_semanal_minutos: config.grade_semanal_minutos
      ? { ...config.grade_semanal_minutos }
      : undefined,
    ciclo_escala: config.ciclo_escala
      ? {
          ...config.ciclo_escala,
          semanas: config.ciclo_escala.semanas.map((s) => ({
            ...s,
            grade: { ...s.grade }
          }))
        }
      : undefined
  };
}

/**
 * Gera configuração padrão de ponto a partir dos dados já existentes do funcionário.
 */
export function criarConfigPontoPadrao(func?: Partial<DPFuncionario>): DPConfigPontoFuncionario {
  if (func?.config_ponto) {
    return normalizarConfigPonto(func.config_ponto);
  }

  const jornadaTexto = (func?.jornada_trabalho || '').toLowerCase();
  const eh12x36 = jornadaTexto.includes('12x36') || jornadaTexto.includes('12 x 36');
  if (eh12x36) return criarPresetEscalaPonto('12x36');

  const eh6x1 = jornadaTexto.includes('6x1') || jornadaTexto.includes('6 x 1') || jornadaTexto.includes('sabado') || jornadaTexto.includes('sábado');
  const ehHorista =
    func?.tipo_contrato === 'Intermitente' ||
    jornadaTexto.includes('horista') ||
    jornadaTexto.includes('05:55') ||
    jornadaTexto.includes('5h55') ||
    jornadaTexto.includes('6h') ||
    jornadaTexto.includes('36h');

  const salario = Number(func?.salario_base) || 0;
  const valorHoraDetectado = ehHorista && salario > 0 && salario <= 150 ? salario : undefined;

  if (ehHorista) {
    const ehHorista8h = jornadaTexto.includes('8h') || jornadaTexto.includes('7h') || jornadaTexto.includes('44h');
    return criarPresetEscalaPonto(ehHorista8h ? 'horista_8h' : 'horista_flexivel', {
      tipo_remuneracao: valorHoraDetectado ? 'horista' : 'mensal',
      valor_hora: valorHoraDetectado
    });
  }

  if (eh6x1) {
    return criarPresetEscalaPonto('6x1_fixa');
  }

  return criarPresetEscalaPonto('5x2_fixa');
}
