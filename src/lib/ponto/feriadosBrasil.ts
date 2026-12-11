import { DPFeriado } from '@/types';

/**
 * Calcula a data da Páscoa pelo algoritmo de Meeus/Jones/Butcher (Calendário Gregoriano).
 */
function calcularPascoaUTC(ano: number): Date {
  const a = ano % 19;
  const b = Math.floor(ano / 100);
  const c = ano % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(ano, mes - 1, dia));
}

function somarDiasUTC(base: Date, dias: number): string {
  const dt = new Date(base.getTime() + dias * 86400000);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Retorna todos os feriados nacionais oficiais do Brasil para um ano específico
 * (incluindo 20/11 - Dia Nacional de Zumbi e da Consciência Negra, Lei 14.759/2023).
 */
export function gerarFeriadosNacionaisBrasil(ano: number): DPFeriado[] {
  const pascoa = calcularPascoaUTC(ano);
  const fixa = (mmdd: string) => `${ano}-${mmdd}`;

  return [
    { id: `nac-${ano}-01-01`, data: fixa('01-01'), nome: 'Confraternização Universal', abrangencia: 'Nacional', fator_he: 100 },
    { id: `nac-${ano}-sexta-santa`, data: somarDiasUTC(pascoa, -2), nome: 'Sexta-Feira Santa (Paixão de Cristo)', abrangencia: 'Nacional', fator_he: 100 },
    { id: `nac-${ano}-04-21`, data: fixa('04-21'), nome: 'Tiradentes', abrangencia: 'Nacional', fator_he: 100 },
    { id: `nac-${ano}-05-01`, data: fixa('05-01'), nome: 'Dia do Trabalhador', abrangencia: 'Nacional', fator_he: 100 },
    { id: `nac-${ano}-09-07`, data: fixa('09-07'), nome: 'Independência do Brasil', abrangencia: 'Nacional', fator_he: 100 },
    { id: `nac-${ano}-10-12`, data: fixa('10-12'), nome: 'Nossa Senhora Aparecida', abrangencia: 'Nacional', fator_he: 100 },
    { id: `nac-${ano}-11-02`, data: fixa('11-02'), nome: 'Finados', abrangencia: 'Nacional', fator_he: 100 },
    { id: `nac-${ano}-11-15`, data: fixa('11-15'), nome: 'Proclamação da República', abrangencia: 'Nacional', fator_he: 100 },
    { id: `nac-${ano}-11-20`, data: fixa('11-20'), nome: 'Dia Nacional de Zumbi e da Consciência Negra', abrangencia: 'Nacional', fator_he: 100 },
    { id: `nac-${ano}-12-25`, data: fixa('12-25'), nome: 'Natal', abrangencia: 'Nacional', fator_he: 100 }
  ];
}

/**
 * Consolida os feriados nacionais do ano + feriados customizados (estaduais, municipais ou CCT)
 * aplicáveis à empresa informada.
 */
export function obterFeriadosAplicaveis(
  ano: number,
  feriadosCustom: DPFeriado[] = [],
  empresaId?: string
): DPFeriado[] {
  const nacionais = gerarFeriadosNacionaisBrasil(ano);
  const customFiltrados = feriadosCustom.filter(
    f =>
      f.data.startsWith(`${ano}-`) &&
      (!f.empresa_id || !empresaId || f.empresa_id === empresaId)
  );

  // Evita duplicação na mesma data (customizado prevalece sobre nacional se houver override de CCT)
  const porData = new Map<string, DPFeriado>();
  for (const n of nacionais) porData.set(n.data, n);
  for (const c of customFiltrados) porData.set(c.data, c);

  return Array.from(porData.values()).sort((a, b) => a.data.localeCompare(b.data));
}

/**
 * Verifica se uma data ISO ("YYYY-MM-DD") é feriado (nacional ou customizado da empresa).
 */
export function buscarFeriadoNaData(
  dataIso: string,
  feriadosCustom: DPFeriado[] = [],
  empresaId?: string
): DPFeriado | undefined {
  const ano = parseInt((dataIso || '').slice(0, 4), 10);
  if (isNaN(ano)) return undefined;

  const customMatch = feriadosCustom.find(
    f => f.data === dataIso && (!f.empresa_id || !empresaId || f.empresa_id === empresaId)
  );
  if (customMatch) return customMatch;

  return gerarFeriadosNacionaisBrasil(ano).find(f => f.data === dataIso);
}

/**
 * Calcula exatamente os Dias Úteis e Domingos/Feriados de um mês civil (Lei 605/1949 Art. 7º e Súmula 172 TST)
 * para apuração matemática do DSR do horista e reflexo de DSR sobre horas extras/noturno.
 * Nota trabalhista: Sábado é contado como dia útil para efeito de divisor de DSR (jurisprudência consolidada TST).
 */
export function calcularCalendarioDSRMes(
  ano: number,
  mes: number, // 1..12
  feriadosCustom: DPFeriado[] = [],
  empresaId?: string
): { diasUteis: number; domingosEFeriados: number; totalDiasMes: number } {
  const ultimoDia = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  const feriadosAno = obterFeriadosAplicaveis(ano, feriadosCustom, empresaId);
  const setFeriados = new Set(feriadosAno.map(f => f.data));

  let diasUteis = 0;
  let domingosEFeriados = 0;

  for (let dia = 1; dia <= ultimoDia; dia++) {
    const dt = new Date(Date.UTC(ano, mes - 1, dia));
    const diaSem = dt.getUTCDay(); // 0 = Domingo
    const iso = `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
    if (diaSem === 0 || setFeriados.has(iso)) {
      domingosEFeriados++;
    } else {
      diasUteis++;
    }
  }

  return {
    diasUteis: Math.max(1, diasUteis),
    domingosEFeriados,
    totalDiasMes: ultimoDia
  };
}
