import { DPConfigPontoFuncionario, DPFuncionario } from '@/types';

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

/**
 * Gera configuração padrão de ponto a partir dos dados já existentes do funcionário.
 */
export function criarConfigPontoPadrao(func?: Partial<DPFuncionario>): DPConfigPontoFuncionario {
  if (func?.config_ponto) {
    return {
      ...func.config_ponto,
      regra_vr: { ...func.config_ponto.regra_vr },
      regra_he: { ...func.config_ponto.regra_he },
      adicional_noturno: { ...func.config_ponto.adicional_noturno }
    };
  }

  const jornadaTexto = (func?.jornada_trabalho || '').toLowerCase();
  const ehHorista =
    func?.tipo_contrato === 'Intermitente' ||
    jornadaTexto.includes('horista') ||
    jornadaTexto.includes('05:55') ||
    jornadaTexto.includes('5h55') ||
    jornadaTexto.includes('6h') ||
    jornadaTexto.includes('36h');

  const salario = Number(func?.salario_base) || 0;
  const divisor = ehHorista ? 180 : 220;

  return {
    tipo_jornada: ehHorista ? 'horista_flexivel' : 'mensalista_fixa',
    tipo_remuneracao: ehHorista && salario > 0 && salario <= 150 ? 'horista' : 'mensal',
    valor_hora: ehHorista && salario > 0 && salario <= 150 ? salario : undefined,
    divisor_mensal: divisor,
    jornada_diaria_minutos: ehHorista ? 355 : 480, // 05:55 para horista 6h / 08:00 para mensalista 44h
    pausa_padrao_minutos: ehHorista ? 15 : 60,
    descontar_pausa_sem_batida: true,
    jornada_minima_para_pausa_minutos: 240, // 04:00 (Art. 71 §1º CLT: pausa 15 min acima de 4h)
    tolerancia_clt_ativa: true,
    horario_habitual_entrada: ehHorista ? '10:00' : '08:00',
    horario_habitual_saida: ehHorista ? '15:55' : '17:00',
    regra_vr: {
      ativo: true,
      gatilho_minutos: 360, // > 06:00 gera 1 VR
      base_calculo: 'bruto',
      aplicar_tolerancia_clt_vr: false,
      valor_unitario: 25
    },
    regra_he: {
      percentual_he_1: 50,
      percentual_he_2: 100,
      limite_diario_he_1_minutos: undefined,
      domingo_he_100: true,
      feriado_he_100: true
    },
    adicional_noturno: {
      ativo: true,
      percentual: 20,
      inicio_minutos: 1320, // 22:00
      fim_minutos: 300, // 05:00
      reducao_hora_noturna: true, // 52m30s
      prorrogacao_pos_05h: true
    }
  };
}
