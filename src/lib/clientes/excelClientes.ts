import * as XLSX from 'xlsx';
import { Cliente } from '@/types';

export const COLUNAS_CONFERENCIA_CLIENTES = [
  'id',
  'nome',
  'cnpj_cpf',
  'email',
  'telefone',
  'whatsapp',
  'drive_pasta_nome',
  'receber_guias_whatsapp'
] as const;

export type CampoEditavelClienteExcel = Exclude<
  (typeof COLUNAS_CONFERENCIA_CLIENTES)[number],
  'id'
>;

export const LABELS_CAMPOS_EXCEL: Record<CampoEditavelClienteExcel, string> = {
  nome: 'Nome / Razão Social',
  cnpj_cpf: 'CNPJ / CPF',
  email: 'E-mail',
  telefone: 'Telefone',
  whatsapp: 'WhatsApp',
  drive_pasta_nome: 'Pasta no Google Drive',
  receber_guias_whatsapp: 'Receber Guias WhatsApp'
};

export interface DiffCampoCliente {
  campo: CampoEditavelClienteExcel;
  label: string;
  antes: string;
  depois: string;
}

export interface AlteracaoClienteImportacao {
  id: string;
  clienteAtual: Cliente;
  updates: Partial<Cliente>;
  diffs: DiffCampoCliente[];
  motivoResumo: string;
}

export interface LinhaIdIgnorado {
  linha: number;
  id: string;
  nomePlanilha: string;
}

export interface ResultadoAnaliseImportacaoClientes {
  sucesso: boolean;
  erro?: string;
  totalLinhasLidas: number;
  totalSemAlteracao: number;
  alteracoes: AlteracaoClienteImportacao[];
  idsIgnorados: LinhaIdIgnorado[];
}

function normalizarHeader(h: string): string {
  return (h || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '');
}

function parseSimNao(valor: unknown): boolean | null {
  const txt = String(valor ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase();
  if (!txt) return null;
  if (['SIM', 'S', 'YES', 'TRUE', '1', 'ATIVO'].includes(txt)) return true;
  if (['NAO', 'N', 'NO', 'FALSE', '0', 'INATIVO'].includes(txt)) return false;
  return null;
}

/**
 * Gera planilha .xlsx com aba "Clientes" (colunas exatas) e aba "INSTRUCOES".
 */
export function montarWorkbookConferenciaClientes(clientes: Cliente[]): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();

  const ordenados = [...clientes].sort((a, b) => (a.nome || '').localeCompare(b.nome || ''));
  const linhasClientes = ordenados.map(c => ({
    id: c.id,
    nome: c.nome || '',
    cnpj_cpf: c.cnpj_cpf || '',
    email: c.email || '',
    telefone: c.telefone || '',
    whatsapp: c.whatsapp || c.telefone || '',
    drive_pasta_nome: c.drive_pasta_nome || '',
    receber_guias_whatsapp: c.receber_guias_whatsapp === false ? 'NAO' : 'SIM'
  }));

  const wsClientes = XLSX.utils.json_to_sheet(linhasClientes, {
    header: [...COLUNAS_CONFERENCIA_CLIENTES]
  });
  wsClientes['!cols'] = [
    { wch: 24 }, // id
    { wch: 36 }, // nome
    { wch: 20 }, // cnpj_cpf
    { wch: 30 }, // email
    { wch: 18 }, // telefone
    { wch: 18 }, // whatsapp
    { wch: 28 }, // drive_pasta_nome
    { wch: 22 }  // receber_guias_whatsapp
  ];
  XLSX.utils.book_append_sheet(wb, wsClientes, 'Clientes');

  const linhasInstrucoes = [
    ['INSTRUÇÕES DE CONFERÊNCIA E ATUALIZAÇÃO EM LOTE — GESTUP v2.0'],
    [''],
    ['1. NÃO ALTERE A COLUNA "id":', 'A coluna "id" é a chave única de vínculo com o cadastro no GestUp. Se alterada, a linha será ignorada para evitar clientes duplicados ou fantasmas.'],
    ['2. APENAS CAMPOS PREENCHIDOS SÃO ATUALIZADOS:', 'Células deixadas em branco não apagam informações já salvas no sistema. Preencha ou corrija apenas o que deseja atualizar.'],
    ['3. COLUNA "drive_pasta_nome":', 'Informe o nome exato da pasta do cliente dentro de "01 - CLIENTES" no Google Drive (ex.: ADEGA LK).'],
    ['4. COLUNA "receber_guias_whatsapp":', 'Use exatamente SIM ou NAO.'],
    ['5. DADOS PROTEGIDOS (NUNCA SOBRESCRITOS):', 'Honorário mensal, regime tributário, declarações vinculadas, tarefas da empresa, documentos legais e credenciais do portal permanecem 100% preservados.'],
    ['6. PRÉ-VISUALIZAÇÃO OBRIGATÓRIA:', 'Ao importar esta planilha de volta no GestUp, você verá um comparativo "Antes -> Depois" de cada cliente modificado antes de confirmar o salvamento.']
  ];
  const wsInstrucoes = XLSX.utils.aoa_to_sheet(linhasInstrucoes);
  wsInstrucoes['!cols'] = [{ wch: 44 }, { wch: 95 }];
  XLSX.utils.book_append_sheet(wb, wsInstrucoes, 'INSTRUCOES');

  return wb;
}

export function exportarClientesConferenciaExcel(clientes: Cliente[]): void {
  const wb = montarWorkbookConferenciaClientes(clientes);
  const dataHoje = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `GestUp_Clientes_Conferencia_${dataHoje}.xlsx`);
}

/**
 * Lê um arquivo .xlsx enviado pelo usuário e gera o diff seguro (estritamente por `id`).
 * Nunca cria novos clientes; ignora linhas cujo `id` não existe e preserva todos os campos fora da lista permitida.
 */
export function analisarImportacaoClientesExcel(
  buffer: ArrayBuffer,
  clientesAtuais: Cliente[]
): ResultadoAnaliseImportacaoClientes {
  try {
    const wb = XLSX.read(buffer, { type: 'array' });
    const nomeAba =
      wb.SheetNames.find(n => normalizarHeader(n) === 'clientes') || wb.SheetNames[0];
    if (!nomeAba) {
      return {
        sucesso: false,
        erro: 'Nenhuma aba encontrada na planilha.',
        totalLinhasLidas: 0,
        totalSemAlteracao: 0,
        alteracoes: [],
        idsIgnorados: []
      };
    }

    const sheet = wb.Sheets[nomeAba];
    const rowsRaw = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
    if (rowsRaw.length === 0) {
      return {
        sucesso: false,
        erro: 'A planilha está vazia.',
        totalLinhasLidas: 0,
        totalSemAlteracao: 0,
        alteracoes: [],
        idsIgnorados: []
      };
    }

    // Normaliza cabeçalhos da primeira linha para garantir que existe coluna "id"
    const primeiraChaves = Object.keys(rowsRaw[0]).map(normalizarHeader);
    if (!primeiraChaves.includes('id')) {
      return {
        sucesso: false,
        erro: 'Coluna obrigatória "id" não encontrada. Exporte primeiro pelo botão "Exportar Conferência (.xlsx)".',
        totalLinhasLidas: 0,
        totalSemAlteracao: 0,
        alteracoes: [],
        idsIgnorados: []
      };
    }

    const mapaClientes = new Map<string, Cliente>(clientesAtuais.map(c => [c.id, c]));
    const alteracoes: AlteracaoClienteImportacao[] = [];
    const idsIgnorados: LinhaIdIgnorado[] = [];
    const idsProcessados = new Set<string>();
    let totalSemAlteracao = 0;
    let totalLinhasLidas = 0;

    rowsRaw.forEach((rawRow, idx) => {
      // Mapeia colunas normalizadas
      const row: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(rawRow)) {
        row[normalizarHeader(k)] = v;
      }

      const id = String(row.id ?? '').trim();
      const nomePlanilha = String(row.nome ?? '').trim();

      // Ignora linhas totalmente vazias
      const algumConteudo = Object.values(row).some(v => String(v ?? '').trim() !== '');
      if (!algumConteudo) return;

      totalLinhasLidas++;

      if (!id || !mapaClientes.has(id)) {
        idsIgnorados.push({
          linha: idx + 2, // linha 1 = cabeçalho
          id: id || '(vazio)',
          nomePlanilha: nomePlanilha || '(sem nome)'
        });
        return;
      }

      // Se houver id duplicado na mesma planilha, usa apenas a última ou evita duplicação
      if (idsProcessados.has(id)) return;
      idsProcessados.add(id);

      const clienteAtual = mapaClientes.get(id)!;
      const updates: Partial<Cliente> = {};
      const diffs: DiffCampoCliente[] = [];

      const camposTexto: Exclude<CampoEditavelClienteExcel, 'receber_guias_whatsapp'>[] = [
        'nome',
        'cnpj_cpf',
        'email',
        'telefone',
        'whatsapp',
        'drive_pasta_nome'
      ];

      for (const campo of camposTexto) {
        if (!(campo in row)) continue;
        const novoVal = String(row[campo] ?? '').trim();
        // Regra de merge seguro: apenas campos preenchidos na planilha são atualizados
        if (!novoVal) continue;

        const atualVal = String(clienteAtual[campo] ?? '').trim();
        if (novoVal !== atualVal) {
          updates[campo] = novoVal;
          diffs.push({
            campo,
            label: LABELS_CAMPOS_EXCEL[campo],
            antes: atualVal || '(vazio)',
            depois: novoVal
          });
        }
      }

      if ('receber_guias_whatsapp' in row) {
        const novoBool = parseSimNao(row.receber_guias_whatsapp);
        if (novoBool !== null) {
          const atualBool = clienteAtual.receber_guias_whatsapp !== false;
          if (novoBool !== atualBool) {
            updates.receber_guias_whatsapp = novoBool;
            diffs.push({
              campo: 'receber_guias_whatsapp',
              label: LABELS_CAMPOS_EXCEL.receber_guias_whatsapp,
              antes: atualBool ? 'SIM' : 'NAO',
              depois: novoBool ? 'SIM' : 'NAO'
            });
          }
        }
      }

      if (diffs.length > 0) {
        const resumoCampos = diffs.map(d => `${d.label}: ${d.antes} → ${d.depois}`).join(' | ');
        alteracoes.push({
          id,
          clienteAtual,
          updates,
          diffs,
          motivoResumo: `Atualização em lote (.xlsx): ${resumoCampos}`
        });
      } else {
        totalSemAlteracao++;
      }
    });

    return {
      sucesso: true,
      totalLinhasLidas,
      totalSemAlteracao,
      alteracoes,
      idsIgnorados
    };
  } catch (err) {
    return {
      sucesso: false,
      erro: `Falha ao ler arquivo Excel: ${err instanceof Error ? err.message : 'formato inválido'}.`,
      totalLinhasLidas: 0,
      totalSemAlteracao: 0,
      alteracoes: [],
      idsIgnorados: []
    };
  }
}
