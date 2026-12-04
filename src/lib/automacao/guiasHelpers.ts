import { Cliente, Tarefa } from '@/types';

const MESES_PT: Record<string, string> = {
  jan: '01', janeiro: '01',
  fev: '02', fevereiro: '02',
  mar: '03', marco: '03',
  abr: '04', abril: '04',
  mai: '05', maio: '05',
  jun: '06', junho: '06',
  jul: '07', julho: '07',
  ago: '08', agosto: '08',
  set: '09', setembro: '09',
  out: '10', outubro: '10',
  nov: '11', novembro: '11',
  dez: '12', dezembro: '12'
};

const SUFIXOS_EMPRESA = new Set([
  'ltda', 'me', 'epp', 'eireli', 'sa', 's', 'a', 'ss', 'slu', 'mei',
  'comercio', 'servicos', 'industria', 'de', 'da', 'do', 'dos', 'das', 'e'
]);

/**
 * Normaliza texto para comparação robusta (sem acentos, minúsculo, sem pontuação).
 */
export function normalizarTextoAutomacao(str: string): string {
  return (str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface CompetenciaExtraida {
  mes: string; // "01".."12"
  ano: string; // "2026"
  competencia: string; // "11/2026"
}

/**
 * Extrai competência MM/AAAA do nome de arquivo de guia contábil.
 * Suporta padrões reais:
 * - DAS1126.pdf, INSS1126.pdf, DARF1126.pdf, FGTS1126.pdf, ISS1126.pdf (MMYY -> 11/2026)
 * - DAS_11_2026.pdf, FGTS-11-2026.pdf, DARF 11.2026.pdf (MM/YYYY)
 * - DAS_2026_11.pdf, INSS-2026-11.pdf (YYYY/MM)
 * - DAS112026.pdf (MMYYYY)
 */
export function extrairCompetenciaDeArquivo(nomeArquivo: string): CompetenciaExtraida | null {
  if (!nomeArquivo) return null;
  const base = nomeArquivo.replace(/\.[^.]+$/, '').trim();

  // 1. Padrão explícito MM[-_./ ]YYYY (ex: DAS_11_2026, FGTS-11-2026)
  const mmYyyySep = base.match(/(?:^|[^0-9])(0?[1-9]|1[0-2])[\-_./\s](20\d{2})(?:$|[^0-9])/);
  if (mmYyyySep) {
    const mes = mmYyyySep[1].padStart(2, '0');
    const ano = mmYyyySep[2];
    return { mes, ano, competencia: `${mes}/${ano}` };
  }

  // 2. Padrão explícito YYYY[-_./ ]MM (ex: DAS_2026_11, INSS-2026-11)
  const yyyyMmSep = base.match(/(?:^|[^0-9])(20\d{2})[\-_./\s](0?[1-9]|1[0-2])(?:$|[^0-9])/);
  if (yyyyMmSep) {
    const ano = yyyyMmSep[1];
    const mes = yyyyMmSep[2].padStart(2, '0');
    return { mes, ano, competencia: `${mes}/${ano}` };
  }

  // 3. Padrão compacto MMYYYY (6 dígitos colados, ex: DAS112026)
  const mmYyyyCompact = base.match(/(?:^|[^0-9])(0[1-9]|1[0-2])(20\d{2})(?:$|[^0-9])/);
  if (mmYyyyCompact) {
    const mes = mmYyyyCompact[1];
    const ano = mmYyyyCompact[2];
    return { mes, ano, competencia: `${mes}/${ano}` };
  }

  // 4. Padrão clássico contábil MMYY (4 dígitos, ex: DAS1126, INSS1126, DARF1126, FGTS1126)
  // Aceita anos de 2020 a 2049 (20..49) para não confundir com outros códigos
  const mmYyCompact = base.match(/(?:^|[^0-9])(0[1-9]|1[0-2])([2-4]\d)(?:$|[^0-9])/);
  if (mmYyCompact) {
    const mes = mmYyCompact[1];
    const ano = `20${mmYyCompact[2]}`;
    return { mes, ano, competencia: `${mes}/${ano}` };
  }

  return null;
}

/**
 * Normaliza pasta_ano e pasta_mes vindos do Google Drive (ex: "2026" + "10 - Outubro" -> "10/2026").
 */
export function normalizarPastaAnoMes(
  pastaAno?: string | number | null,
  pastaMes?: string | number | null
): CompetenciaExtraida | null {
  const anoStr = String(pastaAno ?? '').trim();
  const mesStr = String(pastaMes ?? '').trim();
  if (!anoStr || !mesStr) return null;

  const anoMatch = anoStr.match(/(20\d{2})/) || anoStr.match(/^([2-4]\d)$/);
  if (!anoMatch) return null;
  const ano = anoMatch[1].length === 2 ? `20${anoMatch[1]}` : anoMatch[1];

  let mes: string | null = null;
  const mesNumMatch = mesStr.match(/(?:^|[^0-9])(0?[1-9]|1[0-2])(?:$|[^0-9])/);
  if (mesNumMatch) {
    mes = mesNumMatch[1].padStart(2, '0');
  } else {
    const normMes = normalizarTextoAutomacao(mesStr);
    for (const [chave, valor] of Object.entries(MESES_PT)) {
      if (normMes === chave || normMes.includes(chave)) {
        mes = valor;
        break;
      }
    }
  }

  if (!mes) return null;
  return { mes, ano, competencia: `${mes}/${ano}` };
}

/**
 * Executa a Dupla Conferência entre a competência extraída do nome do arquivo e a pasta (ano/mês) do Drive.
 */
export function verificarDivergenciaCompetencia(params: {
  nomeArquivo: string;
  pastaAno?: string | number | null;
  pastaMes?: string | number | null;
}): {
  competencia: string;
  alertaDivergencia: string | null;
  competenciaArquivo: CompetenciaExtraida | null;
  competenciaPasta: CompetenciaExtraida | null;
} {
  const compArquivo = extrairCompetenciaDeArquivo(params.nomeArquivo);
  const compPasta = normalizarPastaAnoMes(params.pastaAno, params.pastaMes);

  if (compArquivo && compPasta) {
    if (compArquivo.competencia !== compPasta.competencia) {
      return {
        competencia: compArquivo.competencia,
        alertaDivergencia: `Divergência de competência: arquivo "${params.nomeArquivo}" indica ${compArquivo.competencia}, mas foi salvo na pasta ${compPasta.ano}/${compPasta.mes} (${compPasta.competencia}).`,
        competenciaArquivo: compArquivo,
        competenciaPasta: compPasta
      };
    }
    return {
      competencia: compArquivo.competencia,
      alertaDivergencia: null,
      competenciaArquivo: compArquivo,
      competenciaPasta: compPasta
    };
  }

  if (compArquivo) {
    return {
      competencia: compArquivo.competencia,
      alertaDivergencia: null,
      competenciaArquivo: compArquivo,
      competenciaPasta: null
    };
  }

  if (compPasta) {
    return {
      competencia: compPasta.competencia,
      alertaDivergencia: `Competência não identificada no nome do arquivo "${params.nomeArquivo}"; adotada a pasta ${compPasta.ano}/${compPasta.mes} (${compPasta.competencia}) para conferência.`,
      competenciaArquivo: null,
      competenciaPasta: compPasta
    };
  }

  return {
    competencia: '',
    alertaDivergencia: `Não foi possível identificar a competência no arquivo "${params.nomeArquivo}" nem na pasta informada.`,
    competenciaArquivo: null,
    competenciaPasta: null
  };
}

/**
 * Garante um tipo de imposto padronizado usando o informado pelo Apps Script ou inferindo do nome do arquivo.
 */
export function inferirTipoImposto(tipoInformado?: string | null, nomeArquivo?: string): string {
  const limpo = String(tipoInformado ?? '').trim();
  if (limpo) return limpo;

  const norm = normalizarTextoAutomacao(nomeArquivo || '');
  if (norm.includes('das') || norm.includes('simples') || norm.includes('pgdas')) return 'Simples Nacional';
  if (norm.includes('inss') || norm.includes('gps') || norm.includes('dctfweb')) return 'INSS';
  if (norm.includes('fgts') || norm.includes('gfd')) return 'FGTS';
  if (norm.includes('darf') || norm.includes('irrf') || norm.includes('pis') || norm.includes('cofins') || norm.includes('irpj') || norm.includes('csll')) return 'DARF';
  if (norm.includes('iss')) return 'ISS';
  if (norm.includes('icms') || norm.includes('dare') || norm.includes('gnre')) return 'ICMS';
  return 'Guia Fiscal';
}

/**
 * Busca cliente em gestup_v2_clientes:
 * 1) Match exato normalizado em `drive_pasta_nome`
 * 2) Match exato normalizado em `nome`
 * 3) Match por contenção / tokens relevantes (ignorando LTDA, ME, EPP etc.)
 */
export function vincularClienteAutomatico(
  pastaClienteNome: string,
  clientes: Cliente[]
): Cliente | null {
  const alvo = normalizarTextoAutomacao(pastaClienteNome);
  if (!alvo || clientes.length === 0) return null;

  // 1. Match exato por drive_pasta_nome
  const porPastaExato = clientes.find(
    c => c.drive_pasta_nome && normalizarTextoAutomacao(c.drive_pasta_nome) === alvo
  );
  if (porPastaExato) return porPastaExato;

  // 2. Match exato por nome
  const porNomeExato = clientes.find(c => normalizarTextoAutomacao(c.nome) === alvo);
  if (porNomeExato) return porNomeExato;

  // 3. Contenção em drive_pasta_nome ou nome (com pelo menos 4 caracteres para evitar falso positivo)
  if (alvo.length >= 4) {
    const porContencaoPasta = clientes.find(c => {
      if (!c.drive_pasta_nome) return false;
      const p = normalizarTextoAutomacao(c.drive_pasta_nome);
      return p.length >= 4 && (p.includes(alvo) || alvo.includes(p));
    });
    if (porContencaoPasta) return porContencaoPasta;

    const porContencaoNome = clientes.find(c => {
      const n = normalizarTextoAutomacao(c.nome);
      return n.length >= 4 && (n.includes(alvo) || alvo.includes(n));
    });
    if (porContencaoNome) return porContencaoNome;
  }

  // 4. Match por tokens significativos
  const tokensAlvo = alvo.split(' ').filter(t => t.length > 1 && !SUFIXOS_EMPRESA.has(t));
  if (tokensAlvo.length === 0) return null;

  let melhor: Cliente | null = null;
  let melhorScore = 0;

  for (const c of clientes) {
    const candidatos = [c.drive_pasta_nome, c.nome].filter(Boolean) as string[];
    for (const cand of candidatos) {
      const tokensCand = normalizarTextoAutomacao(cand)
        .split(' ')
        .filter(t => t.length > 1 && !SUFIXOS_EMPRESA.has(t));
      if (tokensCand.length === 0) continue;

      let acertos = 0;
      for (const tk of tokensAlvo) {
        if (tokensCand.includes(tk)) acertos++;
      }

      const score = acertos / Math.min(tokensAlvo.length, tokensCand.length);
      if (score > melhorScore) {
        melhorScore = score;
        melhor = c;
      }
    }
  }

  return melhor && melhorScore >= 0.75 ? melhor : null;
}

const SINONIMOS_IMPOSTO: Record<string, string[]> = {
  'simples nacional': ['simples nacional', 'simples', 'das', 'pgdas', 'pgdas d'],
  das: ['das', 'simples nacional', 'simples', 'pgdas'],
  inss: ['inss', 'dctfweb', 'darf previdenciario', 'previdencia', 'gps'],
  fgts: ['fgts', 'fgts digital', 'gfd', 'sefip'],
  darf: ['darf', 'pis', 'cofins', 'irpj', 'csll', 'irrf', 'retencoes', 'federal'],
  iss: ['iss', 'issqn', 'prefeitura', 'municipal'],
  icms: ['icms', 'dare', 'gnre', 'difal', 'estadual']
};

/**
 * Procura em gestup_v2_tarefas uma tarefa em aberto compatível com cliente_id, competência e tipo_imposto.
 */
export function encontrarTarefaCompativel(
  tarefas: Tarefa[],
  clienteId: string,
  competencia: string,
  tipoImposto: string
): Tarefa | null {
  if (!clienteId || !competencia || !tipoImposto) return null;

  const normImposto = normalizarTextoAutomacao(tipoImposto);
  const palavrasChave = new Set<string>([normImposto]);

  for (const [chave, syns] of Object.entries(SINONIMOS_IMPOSTO)) {
    if (normImposto === chave || normImposto.includes(chave) || syns.includes(normImposto)) {
      for (const s of syns) palavrasChave.add(s);
    }
  }

  const candidatas = tarefas.filter(
    t =>
      t.cliente_id === clienteId &&
      t.competencia === competencia &&
      t.status !== 'Concluída'
  );

  if (candidatas.length === 0) return null;

  // Prioriza match exato de sinônimo no título ou descrição
  for (const tarefa of candidatas) {
    const texto = normalizarTextoAutomacao(`${tarefa.titulo} ${tarefa.descricao || ''}`);
    for (const kw of Array.from(palavrasChave)) {
      if (kw && texto.includes(kw)) {
        return tarefa;
      }
    }
  }

  return null;
}

/**
 * Sanitiza número brasileiro e gera link de 1 clique do WhatsApp com mensagem personalizada da guia.
 */
export function montarLinkWhatsAppGuia(params: {
  clienteNome: string;
  telefone?: string | null;
  tipoImposto: string;
  competencia: string;
  driveFileUrl: string;
}): string | null {
  const digitos = String(params.telefone || '').replace(/\D/g, '');
  if (digitos.length < 10) return null;

  const numeroComDdi = digitos.startsWith('55') && digitos.length >= 12 ? digitos : `55${digitos}`;
  const mensagem = `Olá ${params.clienteNome}, a guia de ${params.tipoImposto} ref. ${params.competencia} já foi apurada e está disponível aqui: ${params.driveFileUrl}`;

  return `https://wa.me/${numeroComDdi}?text=${encodeURIComponent(mensagem)}`;
}
