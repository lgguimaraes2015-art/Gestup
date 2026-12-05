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
 * Normaliza pasta_ano e pasta_mes vindos do Google Drive.
 * Suporta:
 * - pasta_ano="2026", pasta_mes="112026" (MMAAAA - 6 dígitos) -> "11/2026"
 * - pasta_ano="2026", pasta_mes="11" ou "10 - Outubro" ou "Novembro" -> "11/2026"
 * Detecta também incoerência interna se o ano dentro de MMAAAA divergir de pasta_ano (ex: pasta 2026/112025).
 */
export function normalizarPastaAnoMes(
  pastaAno?: string | number | null,
  pastaMes?: string | number | null
): (CompetenciaExtraida & { labelPasta: string; divergenciaInternaPasta?: string }) | null {
  const anoStr = String(pastaAno ?? '').trim();
  const mesStr = String(pastaMes ?? '').trim();
  if (!mesStr && !anoStr) return null;

  const anoMatch = anoStr.match(/(20\d{2})/) || anoStr.match(/^([2-4]\d)$/);
  const anoPasta = anoMatch
    ? anoMatch[1].length === 2
      ? `20${anoMatch[1]}`
      : anoMatch[1]
    : null;

  // Caso 1: pasta_mes no formato MMAAAA (6 dígitos, ex: "112026", "012026")
  const mmAaaaMatch = mesStr.match(/^(0[1-9]|1[0-2])(20\d{2})$/);
  if (mmAaaaMatch) {
    const mes = mmAaaaMatch[1];
    const anoNoMes = mmAaaaMatch[2];
    const labelPasta = anoPasta ? `${anoPasta}/${mesStr}` : mesStr;
    const divergenciaInternaPasta =
      anoPasta && anoPasta !== anoNoMes
        ? `Pasta do mês "${mesStr}" (${mes}/${anoNoMes}) diverge da pasta do ano "${anoPasta}".`
        : undefined;

    return {
      mes,
      ano: anoNoMes,
      competencia: `${mes}/${anoNoMes}`,
      labelPasta,
      divergenciaInternaPasta
    };
  }

  if (!anoPasta || !mesStr) return null;

  // Caso 2: pasta_mes com 1 ou 2 dígitos (ex: "11", "01", "10 - Outubro") ou nome do mês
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
  return {
    mes,
    ano: anoPasta,
    competencia: `${mes}/${anoPasta}`,
    labelPasta: `${anoPasta}/${mes}`
  };
}

/**
 * Executa a Dupla Conferência entre a competência extraída do nome do arquivo e a pasta (AAAA / MMAAAA ou MM) do Drive.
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
    if (compPasta.divergenciaInternaPasta) {
      return {
        competencia: compArquivo.competencia,
        alertaDivergencia: `Divergência na estrutura de pastas: ${compPasta.divergenciaInternaPasta} (arquivo "${params.nomeArquivo}" indica ${compArquivo.competencia}).`,
        competenciaArquivo: compArquivo,
        competenciaPasta: compPasta
      };
    }

    if (compArquivo.competencia !== compPasta.competencia) {
      return {
        competencia: compArquivo.competencia,
        alertaDivergencia: `Divergência de competência: arquivo "${params.nomeArquivo}" indica ${compArquivo.competencia}, mas foi salvo na pasta ${compPasta.labelPasta} (${compPasta.competencia}).`,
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
      alertaDivergencia: `Competência não identificada no nome do arquivo "${params.nomeArquivo}"; adotada a pasta ${compPasta.labelPasta} (${compPasta.competencia}) para conferência.`,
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
 * Define o tipo_imposto padronizado:
 * - Pasta "INSS+FGTS": separa pelo prefixo do nome do arquivo (INSS/DARF -> "INSS"; FGTS -> "FGTS")
 * - Pasta "SIMPLES NACIONAL": retorna "Simples Nacional"
 * - Demais pastas ou nome do arquivo: normaliza mantendo o rótulo canônico.
 */
export function inferirTipoImposto(tipoInformado?: string | null, nomeArquivo?: string): string {
  const limpo = String(tipoInformado ?? '').trim();
  const normTipo = normalizarTextoAutomacao(limpo);
  const normArq = normalizarTextoAutomacao(nomeArquivo || '');

  // Regra obrigatória: separação de pasta combinada INSS+FGTS pelo nome do arquivo
  if (normTipo.includes('inss') && normTipo.includes('fgts')) {
    if (/^(inss|darf)\b/.test(normArq) || normArq.includes('inss') || normArq.includes('darf') || normArq.includes('dctfweb') || normArq.includes('gps')) {
      return 'INSS';
    }
    if (/^(fgts|gfd)\b/.test(normArq) || normArq.includes('fgts') || normArq.includes('gfd')) {
      return 'FGTS';
    }
    return 'INSS+FGTS';
  }

  if (normTipo) {
    if (normTipo.includes('simples') || normTipo === 'das' || normTipo.includes('pgdas')) {
      return 'Simples Nacional';
    }
    if (normTipo === 'inss' || normTipo.includes('dctfweb')) return 'INSS';
    if (normTipo === 'fgts' || normTipo.includes('fgts')) return 'FGTS';
    if (normTipo === 'darf') return 'DARF';
    if (normTipo === 'iss' || normTipo === 'issqn') return 'ISS';
    if (normTipo === 'icms') return 'ICMS';
    return limpo;
  }

  if (normArq.includes('das') || normArq.includes('simples') || normArq.includes('pgdas')) return 'Simples Nacional';
  if (normArq.includes('inss') || normArq.includes('gps') || normArq.includes('dctfweb')) return 'INSS';
  if (normArq.includes('fgts') || normArq.includes('gfd')) return 'FGTS';
  if (normArq.includes('darf') || normArq.includes('irrf') || normArq.includes('pis') || normArq.includes('cofins') || normArq.includes('irpj') || normArq.includes('csll')) return 'DARF';
  if (normArq.includes('iss')) return 'ISS';
  if (normArq.includes('icms') || normArq.includes('dare') || normArq.includes('gnre')) return 'ICMS';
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
  'simples nacional': ['simples nacional', 'simples', 'das', 'pgdas', 'pgdas d', 'sn'],
  das: ['das', 'simples nacional', 'simples', 'pgdas', 'sn'],
  inss: ['inss', 'dctfweb', 'darf previdenciario', 'darf inss', 'previdenci', 'gps', 'inss fgts'],
  fgts: ['fgts', 'fgts digital', 'gfd', 'sefip', 'inss fgts'],
  darf: ['darf', 'pis', 'cofins', 'irpj', 'csll', 'irrf', 'retencoes', 'federal'],
  iss: ['iss', 'issqn', 'prefeitura', 'municipal'],
  icms: ['icms', 'dare', 'gnre', 'difal', 'estadual']
};

/**
 * Converte qualquer representação de competência ("11/2026", "2026-11", "112026", "2026/11", "11-2026")
 * em { mes: "11", ano: "2026", competencia: "11/2026" }.
 */
export function normalizarCompetenciaGenerica(valor?: string | null): CompetenciaExtraida | null {
  const txt = String(valor ?? '').trim();
  if (!txt) return null;

  // MM/AAAA, MM-AAAA, MM.AAAA
  const mmAaaaSep = txt.match(/^(0?[1-9]|1[0-2])[\/\-.\s](20\d{2})$/);
  if (mmAaaaSep) {
    const mes = mmAaaaSep[1].padStart(2, '0');
    const ano = mmAaaaSep[2];
    return { mes, ano, competencia: `${mes}/${ano}` };
  }

  // AAAA-MM, AAAA/MM, AAAA-MM-DD (data ISO)
  const aaaaMm = txt.match(/^(20\d{2})[\/\-.](0?[1-9]|1[0-2])(?:[\/\-.]\d{1,2})?$/);
  if (aaaaMm) {
    const ano = aaaaMm[1];
    const mes = aaaaMm[2].padStart(2, '0');
    return { mes, ano, competencia: `${mes}/${ano}` };
  }

  // DD/MM/AAAA (data BR)
  const brData = txt.match(/^\d{1,2}\/(0?[1-9]|1[0-2])\/(20\d{2})$/);
  if (brData) {
    const mes = brData[1].padStart(2, '0');
    const ano = brData[2];
    return { mes, ano, competencia: `${mes}/${ano}` };
  }

  // MMAAAA (6 dígitos)
  const mmAaaa = txt.match(/^(0[1-9]|1[0-2])(20\d{2})$/);
  if (mmAaaa) {
    return { mes: mmAaaa[1], ano: mmAaaa[2], competencia: `${mmAaaa[1]}/${mmAaaa[2]}` };
  }

  // MMAA (4 dígitos)
  const mmAa = txt.match(/^(0[1-9]|1[0-2])([2-4]\d)$/);
  if (mmAa) {
    const ano = `20${mmAa[2]}`;
    return { mes: mmAa[1], ano, competencia: `${mmAa[1]}/${ano}` };
  }

  return null;
}

/**
 * Regra contábil de apuração por competência no GestUp:
 * As obrigações/tarefas são lançadas no MÊS DE APURAÇÃO/ENTREGA (M+1).
 * Ex.: guia de competência 11/2026 -> obrigação em 12/2026;
 *      guia de competência 12/2026 -> obrigação em 01/2027;
 *      guia de competência 01/2027 -> obrigação em 02/2027.
 */
export function calcularMesApuracaoDaCompetencia(competenciaGuia?: string | null): string | null {
  const comp = normalizarCompetenciaGenerica(competenciaGuia);
  if (!comp) return null;
  const m = parseInt(comp.mes, 10);
  const a = parseInt(comp.ano, 10);
  if (m === 12) return `01/${a + 1}`;
  return `${String(m + 1).padStart(2, '0')}/${a}`;
}

function textoContemPalavraChave(textoNorm: string, kw: string): boolean {
  if (!kw) return false;
  // Tokens muito curtos (ex: "sn", "das") usam fronteira de palavra para evitar falsos positivos
  if (kw.length <= 3) {
    const re = new RegExp(`(?:^|\\s)${kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:$|\\s)`);
    return re.test(textoNorm);
  }
  return textoNorm.includes(kw);
}

/**
 * Procura em gestup_v2_tarefas uma tarefa em aberto compatível com cliente_id, competência da guia e tipo_imposto.
 *
 * REGRA CONTÁBIL OBRIGATÓRIA (Mês de Apuração = Competência + 1 mês):
 * - Guia ref. 11/2026 (ex: DAS 112026.pdf) -> busca PRIORITARIAMENTE a obrigação lançada em 12/2026.
 * - Guia ref. 12/2026 -> busca PRIORITARIAMENTE a obrigação lançada em 01/2027.
 * - Guia ref. 01/2027 -> busca PRIORITARIAMENTE a obrigação lançada em 02/2027.
 * - Somente se não houver tarefa em M+1, aceita fallback na própria competência M.
 */
export function encontrarTarefaCompativel(
  tarefas: Tarefa[],
  clienteId: string,
  competencia: string,
  tipoImposto: string
): Tarefa | null {
  if (!clienteId || !competencia || !tipoImposto) return null;

  const compGuia = normalizarCompetenciaGenerica(competencia);
  if (!compGuia) return null;
  const mesApuracaoEsperado = calcularMesApuracaoDaCompetencia(compGuia.competencia);
  if (!mesApuracaoEsperado) return null;

  const normImposto = normalizarTextoAutomacao(tipoImposto);
  const palavrasChaveEspecificas = new Set<string>([normImposto]);
  const palavrasChaveCombinadas = new Set<string>();

  for (const [chave, syns] of Object.entries(SINONIMOS_IMPOSTO)) {
    if (normImposto === chave || normImposto.includes(chave) || syns.includes(normImposto)) {
      for (const s of syns) {
        if (s === 'inss fgts') {
          palavrasChaveCombinadas.add(s);
        } else {
          palavrasChaveEspecificas.add(s);
        }
      }
    }
  }

  const abertasDoCliente = tarefas.filter(
    t => t.cliente_id === clienteId && t.status !== 'Concluída'
  );
  if (abertasDoCliente.length === 0) return null;

  let melhorTarefa: Tarefa | null = null;
  let melhorScore = 0;

  for (const tarefa of abertasDoCliente) {
    // 1. Avalia match de competência PRIORIZANDO M+1 (mês em que a obrigação é apurada/lançada no GestUp)
    let scoreComp = 0;
    const compTarefa = normalizarCompetenciaGenerica(tarefa.competencia);

    if (compTarefa) {
      if (compTarefa.competencia === mesApuracaoEsperado) {
        // Match exato com o mês de apuração (ex: guia 11/2026 -> tarefa 12/2026)
        scoreComp = 50;
      } else if (compTarefa.competencia === compGuia.competencia) {
        // Fallback secundário (caso alguma tarefa manual tenha sido cadastrada com o próprio mês da competência)
        scoreComp = 15;
      }
    }

    // Fallback pela data de vencimento / prazo legal (ex: vencimento em 20/12/2026 -> mês apuração 12/2026)
    if (scoreComp === 0) {
      const datasRef = [
        tarefa.data_prazo_legal,
        tarefa.data_prazo_meta,
        tarefa.guia_pagamento?.data_vencimento
      ];
      for (const dt of datasRef) {
        const compDt = normalizarCompetenciaGenerica(dt);
        if (!compDt) continue;
        if (compDt.competencia === mesApuracaoEsperado) {
          scoreComp = Math.max(scoreComp, 40);
        } else if (compDt.competencia === compGuia.competencia && !compTarefa) {
          scoreComp = Math.max(scoreComp, 10);
        }
      }
    }

    if (scoreComp === 0) continue;

    // 2. Avalia match de imposto no título / descrição
    const texto = normalizarTextoAutomacao(`${tarefa.titulo} ${tarefa.descricao || ''}`);
    let scoreImposto = 0;

    for (const kw of Array.from(palavrasChaveEspecificas)) {
      if (textoContemPalavraChave(texto, kw)) {
        scoreImposto = 20;
        break;
      }
    }

    if (scoreImposto === 0) {
      for (const kw of Array.from(palavrasChaveCombinadas)) {
        if (textoContemPalavraChave(texto, kw)) {
          scoreImposto = 12;
          break;
        }
      }
    }

    if (scoreImposto === 0) continue;

    const scoreTotal = scoreComp + scoreImposto;
    if (scoreTotal > melhorScore) {
      melhorScore = scoreTotal;
      melhorTarefa = tarefa;
    }
  }

  return melhorTarefa;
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
