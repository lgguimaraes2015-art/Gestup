import * as XLSX from 'xlsx';
import { DPFuncionario, PontoDiaImportado } from '@/types';
import {
  normalizarDataISO,
  normalizarHorarioHHMM,
  normalizarTextoBusca,
  obterNomeDiaSemanaCurto,
  parseDuracaoParaMinutos
} from './timeUtils';

export interface ColaboradorImportadoPontomais {
  nomePlanilha: string;
  periodoInicio?: string;
  periodoFim?: string;
  dias: PontoDiaImportado[];
  avisos: string[];
}

export interface ResultadoParsePontomais {
  sucesso: boolean;
  erro?: string;
  colaboradores: ColaboradorImportadoPontomais[];
  periodoDetectado?: { inicio?: string; fim?: string; competencia?: string };
}

interface MapaColunas {
  colaborador?: number;
  data: number;
  batidasCols: number[]; // Colunas 1ª Entrada, 1ª Saída, 2ª Entrada, 2ª Saída...
  batidasUnicaCol?: number; // Caso venha coluna única "Marcações" / "Batidas"
  intervalo?: number;
  faltantes?: number;
  normais?: number;
  he50?: number;
  he100?: number;
  noturno?: number;
  observacao?: number;
}

function extrairNomeColaboradorDeLinha(cells: unknown[]): string | null {
  for (let i = 0; i < cells.length; i++) {
    const raw = String(cells[i] ?? '').trim();
    if (!raw) continue;
    const norm = normalizarTextoBusca(raw);

    // Padrão "Colaborador: João da Silva" ou "Funcionário: Maria" na mesma célula
    const inlineMatch = raw.match(/^(?:colaborador|funcion[aá]rio|empregado|nome)\s*[:\-]\s*(.+)$/i);
    if (inlineMatch && inlineMatch[1].trim().length >= 2) {
      return inlineMatch[1].trim().replace(/\s*-\s*CPF.*$/i, '').trim();
    }

    // Padrão label numa célula e valor na próxima célula não-vazia
    if (
      norm === 'colaborador' ||
      norm === 'funcionario' ||
      norm === 'empregado' ||
      norm === 'nome' ||
      norm === 'nome do colaborador' ||
      norm === 'nome do funcionario'
    ) {
      for (let j = i + 1; j < Math.min(cells.length, i + 4); j++) {
        const val = String(cells[j] ?? '').trim();
        if (val && normalizarTextoBusca(val) !== 'periodo' && normalizarTextoBusca(val) !== 'data') {
          return val.replace(/\s*-\s*CPF.*$/i, '').trim();
        }
      }
    }
  }
  return null;
}

function extrairPeriodoDeLinha(cells: unknown[]): { inicio?: string; fim?: string } | null {
  const joined = cells.map(c => String(c ?? '').trim()).filter(Boolean).join(' ');
  if (!joined) return null;
  const norm = normalizarTextoBusca(joined);
  if (!norm.includes('periodo') && !norm.includes('competencia') && !/\d{2}\/\d{2}\/\d{4}\s*(?:a|ate|-)\s*\d{2}\/\d{2}\/\d{4}/.test(joined)) {
    return null;
  }
  const matches = joined.match(/\d{2}\/\d{2}\/\d{4}/g);
  if (matches && matches.length >= 2) {
    return {
      inicio: normalizarDataISO(matches[0]) || undefined,
      fim: normalizarDataISO(matches[1]) || undefined
    };
  }
  return null;
}

function detectarCabecalhoTabela(cells: unknown[]): MapaColunas | null {
  const norms = cells.map(c => normalizarTextoBusca(String(c ?? '')));
  const dataIdx = norms.findIndex(n => n === 'data' || n === 'dia' || n === 'data da jornada');
  if (dataIdx === -1) return null;

  const batidasCols: number[] = [];
  let batidasUnicaCol: number | undefined;
  let colaborador: number | undefined;
  let intervalo: number | undefined;
  let faltantes: number | undefined;
  let normais: number | undefined;
  let he50: number | undefined;
  let he100: number | undefined;
  let noturno: number | undefined;
  let observacao: number | undefined;

  norms.forEach((n, idx) => {
    if (!n || idx === dataIdx) return;

    if (n === 'colaborador' || n === 'funcionario' || n === 'nome' || n === 'empregado') {
      colaborador = idx;
      return;
    }

    // Colunas de batidas: "1a entrada", "1 entrada", "entrada 1", "1a saida", "saida 1", "entrada", "saida"
    if (
      /^\d+[ao]?\s*(entrada|saida)$/.test(n) ||
      /^(entrada|saida)\s*\d+$/.test(n) ||
      n === 'entrada' ||
      n === 'saida'
    ) {
      batidasCols.push(idx);
      return;
    }

    if (n === 'batidas' || n === 'marcacoes' || n === 'pontos' || n === 'registros') {
      batidasUnicaCol = idx;
      return;
    }

    if (n.includes('intervalo') || n === 'h intervalo' || n === 'pausa') {
      intervalo = idx;
      return;
    }

    if (n.includes('faltante') || n === 'h faltantes' || n === 'faltas' || n === 'h falta' || n === 'horas faltas') {
      faltantes = idx;
      return;
    }

    if (n.includes('normais') || n === 'h normais' || n === 'horas normais' || n === 'trabalhadas') {
      if (normais === undefined) normais = idx;
      return;
    }

    if (
      n.includes('fator 1') ||
      n.includes('extra 50') ||
      n.includes('extras 50') ||
      n.includes('he 50') ||
      n.includes('50')
    ) {
      if (n.includes('extra') || n.includes('he') || n.includes('fator')) {
        he50 = idx;
        return;
      }
    }

    if (
      n.includes('fator 2') ||
      n.includes('extra 100') ||
      n.includes('extras 100') ||
      n.includes('he 100') ||
      n.includes('100')
    ) {
      if (n.includes('extra') || n.includes('he') || n.includes('fator')) {
        he100 = idx;
        return;
      }
    }

    if (n.includes('noturn')) {
      noturno = idx;
      return;
    }

    if (n.includes('observac') || n.includes('justific') || n.includes('motivo') || n === 'obs') {
      observacao = idx;
    }
  });

  // Precisa ao menos de coluna Data + alguma coluna de batida ou horas
  if (batidasCols.length === 0 && batidasUnicaCol === undefined && normais === undefined) {
    return null;
  }

  return {
    colaborador,
    data: dataIdx,
    batidasCols,
    batidasUnicaCol,
    intervalo,
    faltantes,
    normais,
    he50,
    he100,
    noturno,
    observacao
  };
}

function extrairBatidasDeLinha(cells: unknown[], mapa: MapaColunas): string[] {
  const batidas: string[] = [];

  if (mapa.batidasCols.length > 0) {
    for (const colIdx of mapa.batidasCols) {
      const hhmm = normalizarHorarioHHMM(cells[colIdx]);
      if (hhmm) batidas.push(hhmm);
    }
  } else if (mapa.batidasUnicaCol !== undefined) {
    const bruto = String(cells[mapa.batidasUnicaCol] ?? '').trim();
    if (bruto) {
      const tokens = bruto.match(/\d{1,2}[:hH]\d{2}(?::\d{2})?/g) || [];
      for (const tk of tokens) {
        const hhmm = normalizarHorarioHHMM(tk);
        if (hhmm) batidas.push(hhmm);
      }
    }
  }

  return batidas;
}

/**
 * Faz o parse de uma matriz 2D (linhas x colunas) exportada do Pontomais (`.xlsx` ou `.csv`).
 * Suporta relatórios individuais ou em lote (múltiplos colaboradores no mesmo arquivo).
 */
export function parseLinhasPontomais(
  matriz: unknown[][],
  nomeArquivoFallback = 'Colaborador Importado'
): ResultadoParsePontomais {
  const blocosMap = new Map<string, ColaboradorImportadoPontomais>();

  let colaboradorAtual = '';
  let periodoGlobal: { inicio?: string; fim?: string } = {};
  let mapaAtual: MapaColunas | null = null;

  const obterOuCriarBloco = (nome: string): ColaboradorImportadoPontomais => {
    const chave = normalizarTextoBusca(nome) || 'colaborador';
    let bloco = blocosMap.get(chave);
    if (!bloco) {
      bloco = {
        nomePlanilha: nome,
        periodoInicio: periodoGlobal.inicio,
        periodoFim: periodoGlobal.fim,
        dias: [],
        avisos: []
      };
      blocosMap.set(chave, bloco);
    }
    return bloco;
  };

  for (let rowIdx = 0; rowIdx < matriz.length; rowIdx++) {
    const row = matriz[rowIdx] || [];
    const temConteudo = row.some(c => String(c ?? '').trim() !== '');
    if (!temConteudo) continue;

    // 1. Verifica se é linha de cabeçalho de período
    const per = extrairPeriodoDeLinha(row);
    if (per) {
      periodoGlobal = per;
    }

    // 2. Verifica se é linha de cabeçalho de tabela (Data | 1ª Entrada | 1ª Saída...)
    const possivelMapa = detectarCabecalhoTabela(row);
    if (possivelMapa) {
      mapaAtual = possivelMapa;
      continue;
    }

    // 3. Verifica se é linha de identificação de colaborador (fora de linha de dados)
    const dataNaLinha = mapaAtual ? normalizarDataISO(row[mapaAtual.data]) : null;
    if (!dataNaLinha) {
      const nomeEncontrado = extrairNomeColaboradorDeLinha(row);
      if (nomeEncontrado) {
        colaboradorAtual = nomeEncontrado;
        obterOuCriarBloco(colaboradorAtual);
      }
      continue;
    }

    // 4. Linha de dados de jornada com data válida!
    if (!mapaAtual) continue;

    // Ignora linhas de resumo/totalização que porventura tenham data
    const primeiraCelulaNorm = normalizarTextoBusca(String(row[0] ?? ''));
    if (primeiraCelulaNorm.startsWith('total') || primeiraCelulaNorm.startsWith('resumo')) {
      continue;
    }

    const nomeLinha =
      mapaAtual.colaborador !== undefined
        ? String(row[mapaAtual.colaborador] ?? '').trim()
        : '';

    const nomeEfetivo =
      nomeLinha ||
      colaboradorAtual ||
      nomeArquivoFallback.replace(/\.(xlsx|xls|csv)$/i, '').replace(/[_-]+/g, ' ').trim();

    const bloco = obterOuCriarBloco(nomeEfetivo);
    if (periodoGlobal.inicio && !bloco.periodoInicio) bloco.periodoInicio = periodoGlobal.inicio;
    if (periodoGlobal.fim && !bloco.periodoFim) bloco.periodoFim = periodoGlobal.fim;

    const batidasOriginais = extrairBatidasDeLinha(row, mapaAtual);
    const intervaloMin =
      mapaAtual.intervalo !== undefined ? Math.max(0, parseDuracaoParaMinutos(row[mapaAtual.intervalo])) : 0;
    const faltantesMin =
      mapaAtual.faltantes !== undefined ? Math.max(0, parseDuracaoParaMinutos(row[mapaAtual.faltantes])) : 0;
    const normaisMin =
      mapaAtual.normais !== undefined ? Math.max(0, parseDuracaoParaMinutos(row[mapaAtual.normais])) : 0;
    const he50Min =
      mapaAtual.he50 !== undefined ? Math.max(0, parseDuracaoParaMinutos(row[mapaAtual.he50])) : 0;
    const he100Min =
      mapaAtual.he100 !== undefined ? Math.max(0, parseDuracaoParaMinutos(row[mapaAtual.he100])) : 0;
    const noturnoMin =
      mapaAtual.noturno !== undefined ? Math.max(0, parseDuracaoParaMinutos(row[mapaAtual.noturno])) : 0;
    const obsPlanilha =
      mapaAtual.observacao !== undefined ? String(row[mapaAtual.observacao] ?? '').trim() : '';

    // Se já existe um dia com a mesma data no bloco, mescla batidas (alguns relatórios quebram linha)
    const existente = bloco.dias.find(d => d.data === dataNaLinha);
    if (existente) {
      existente.batidas_originais = [...existente.batidas_originais, ...batidasOriginais];
      if (intervaloMin > 0) existente.intervalo_informado_min = intervaloMin;
      if (obsPlanilha) {
        existente.observacao_planilha = existente.observacao_planilha
          ? `${existente.observacao_planilha} | ${obsPlanilha}`
          : obsPlanilha;
      }
    } else {
      bloco.dias.push({
        data: dataNaLinha,
        dia_semana: obterNomeDiaSemanaCurto(dataNaLinha),
        batidas_originais: batidasOriginais,
        intervalo_informado_min: intervaloMin > 0 ? intervaloMin : undefined,
        pontomais_original: {
          intervalo_min: intervaloMin,
          faltantes_min: faltantesMin,
          normais_min: normaisMin,
          he_50_min: he50Min,
          he_100_min: he100Min,
          noturno_min: noturnoMin
        },
        observacao_planilha: obsPlanilha || undefined
      });
    }
  }

  const colaboradores = Array.from(blocosMap.values())
    .filter(b => b.dias.length > 0)
    .map(b => ({
      ...b,
      dias: [...b.dias].sort((a, b2) => a.data.localeCompare(b2.data))
    }));

  if (colaboradores.length === 0) {
    return {
      sucesso: false,
      erro: 'Não encontramos colunas de jornada válidas (Data, 1ª Entrada, 1ª Saída) neste arquivo. Verifique se o arquivo é um Relatório de Jornada do Pontomais (.xlsx ou .csv).',
      colaboradores: []
    };
  }

  // Infere período e competência a partir das datas lidas
  const todasDatas = colaboradores.flatMap(c => c.dias.map(d => d.data)).sort();
  const inicio = periodoGlobal.inicio || todasDatas[0];
  const fim = periodoGlobal.fim || todasDatas[todasDatas.length - 1];
  const refComp = fim || inicio;
  const competencia = refComp ? `${refComp.slice(5, 7)}/${refComp.slice(0, 4)}` : undefined;

  return {
    sucesso: true,
    colaboradores,
    periodoDetectado: { inicio, fim, competencia }
  };
}

/**
 * Faz o parse de um CSV texto (detecta automaticamente delimitador `;`, `,` ou `\t`).
 */
export function parseCSVTextoPontomais(
  textoCSV: string,
  nomeArquivo = 'relatorio_pontomais.csv'
): ResultadoParsePontomais {
  const limpo = textoCSV.replace(/^\uFEFF/, ''); // Remove BOM UTF-8
  const linhasTexto = limpo.split(/\r?\n/);

  // Detecta delimitador dominante nas primeiras 25 linhas
  const amostra = linhasTexto.slice(0, 25).join('\n');
  const countSemi = (amostra.match(/;/g) || []).length;
  const countComma = (amostra.match(/,/g) || []).length;
  const countTab = (amostra.match(/\t/g) || []).length;
  const sep = countSemi >= countComma && countSemi >= countTab ? ';' : countTab > countComma ? '\t' : ',';

  const matriz: string[][] = linhasTexto.map(linha => {
    const cols: string[] = [];
    let atual = '';
    let dentroAspas = false;
    for (let i = 0; i < linha.length; i++) {
      const ch = linha[i];
      if (ch === '"') {
        if (dentroAspas && linha[i + 1] === '"') {
          atual += '"';
          i++;
        } else {
          dentroAspas = !dentroAspas;
        }
      } else if (ch === sep && !dentroAspas) {
        cols.push(atual.trim());
        atual = '';
      } else {
        atual += ch;
      }
    }
    cols.push(atual.trim());
    return cols;
  });

  return parseLinhasPontomais(matriz, nomeArquivo);
}

/**
 * Lê um ArrayBuffer de arquivo `.xlsx`, `.xls` ou `.csv` exportado do Pontomais.
 */
export function parseArquivoPontomais(
  buffer: ArrayBuffer,
  nomeArquivo: string
): ResultadoParsePontomais {
  const lower = (nomeArquivo || '').toLowerCase();

  if (lower.endsWith('.csv') || lower.endsWith('.txt')) {
    // Tenta decodificar UTF-8; se houver caractere de substituição (arquivo ISO-8859-1 do Excel PT-BR), usa latin1
    const bytes = new Uint8Array(buffer);
    let texto = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    if (texto.includes('\uFFFD')) {
      texto = new TextDecoder('iso-8859-1').decode(bytes);
    }
    return parseCSVTextoPontomais(texto, nomeArquivo);
  }

  try {
    const workbook = XLSX.read(buffer, { type: 'array', cellDates: false });
    const todosColaboradores: ColaboradorImportadoPontomais[] = [];
    let periodoDetectado: ResultadoParsePontomais['periodoDetectado'];

    for (const sheetName of workbook.SheetNames) {
      const sheet = workbook.Sheets[sheetName];
      if (!sheet) continue;
      const matriz = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
        header: 1,
        defval: '',
        raw: true
      });
      if (!matriz || matriz.length === 0) continue;

      const resSheet = parseLinhasPontomais(matriz, sheetName || nomeArquivo);
      if (resSheet.sucesso) {
        todosColaboradores.push(...resSheet.colaboradores);
        if (!periodoDetectado && resSheet.periodoDetectado) {
          periodoDetectado = resSheet.periodoDetectado;
        }
      }
    }

    if (todosColaboradores.length === 0) {
      return {
        sucesso: false,
        erro: 'Nenhuma aba da planilha continha colunas reconhecíveis do Relatório de Jornada do Pontomais (Data, 1ª Entrada, 1ª Saída).',
        colaboradores: []
      };
    }

    return {
      sucesso: true,
      colaboradores: todosColaboradores,
      periodoDetectado
    };
  } catch (err) {
    return {
      sucesso: false,
      erro: `Falha ao ler arquivo Excel: ${err instanceof Error ? err.message : 'arquivo corrompido ou formato não suportado'}.`,
      colaboradores: []
    };
  }
}

/**
 * Concilia automaticamente o nome vindo da planilha do Pontomais com um funcionário cadastrado no GestUp.
 * Retorna o ID do funcionário com maior similaridade (>= 0.65) ou null para conciliação manual.
 */
export function conciliarColaboradorAutomatico(
  nomePlanilha: string,
  funcionarios: DPFuncionario[]
): { funcionarioId: string; confianca: 'exata' | 'alta' | 'media' } | null {
  const alvo = normalizarTextoBusca(nomePlanilha);
  if (!alvo || funcionarios.length === 0) return null;

  // 1. Match exato normalizado
  const exato = funcionarios.find(f => normalizarTextoBusca(f.nome_completo) === alvo);
  if (exato) return { funcionarioId: exato.id, confianca: 'exata' };

  // 2. Contém integralmente (ex: "Samira Silva" vs "Samira da Silva dos Santos")
  const contem = funcionarios.find(f => {
    const fn = normalizarTextoBusca(f.nome_completo);
    return fn.includes(alvo) || alvo.includes(fn);
  });
  if (contem) return { funcionarioId: contem.id, confianca: 'alta' };

  // 3. Similaridade por tokens (ignorando preposições da/de/do/dos/das)
  const stopwords = new Set(['da', 'de', 'do', 'dos', 'das', 'e']);
  const tokensAlvo = alvo.split(' ').filter(t => t.length > 1 && !stopwords.has(t));
  if (tokensAlvo.length === 0) return null;

  let melhorId: string | null = null;
  let melhorScore = 0;

  for (const f of funcionarios) {
    const tokensFunc = normalizarTextoBusca(f.nome_completo)
      .split(' ')
      .filter(t => t.length > 1 && !stopwords.has(t));
    if (tokensFunc.length === 0) continue;

    let acertos = 0;
    for (const tk of tokensAlvo) {
      if (tokensFunc.includes(tk)) acertos++;
    }

    const score = acertos / Math.min(tokensAlvo.length, tokensFunc.length);
    if (score > melhorScore) {
      melhorScore = score;
      melhorId = f.id;
    }
  }

  if (melhorId && melhorScore >= 0.65) {
    return { funcionarioId: melhorId, confianca: melhorScore >= 0.9 ? 'alta' : 'media' };
  }

  return null;
}
