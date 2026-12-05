import { NextRequest, NextResponse } from 'next/server';
import { ensureGestupSchema, getDbPool, isDatabaseConfigured } from '@/lib/db';
import { exigirAutomacaoSecret } from '@/lib/automacao/auth';
import {
  lerClientesDoBanco,
  lerDPFechamentosPontoDoBanco,
  lerDPFeriadosDoBanco,
  lerDPFuncionariosDoBanco,
  salvarDPFechamentosPontoNoBanco
} from '@/lib/automacao/stateRepo';
import { montarFechamentoPontoRobo } from '@/lib/ponto/processarImportacaoRobo';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const NO_CACHE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
  Pragma: 'no-cache',
  Expires: '0'
};

/**
 * GET /api/ponto/importar-robo (protegido por x-automacao-secret)
 * Lista as empresas cadastradas no GestUp para facilitar seleção interativa no robô local.
 */
export async function GET(req: NextRequest) {
  const authError = exigirAutomacaoSecret(req);
  if (authError) return authError;

  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { ok: false, error: 'Banco PostgreSQL não configurado (DATABASE_URL / POSTGRES_URL).' },
      { status: 503, headers: NO_CACHE_HEADERS }
    );
  }

  try {
    await ensureGestupSchema();
    const pool = getDbPool();
    const client = await pool.connect();

    try {
      const [clientes, funcionarios] = await Promise.all([
        lerClientesDoBanco(client),
        lerDPFuncionariosDoBanco(client)
      ]);

      const empresas = clientes
        .filter(c => c.status === 'Ativo')
        .map(c => ({
          id: c.id,
          nome: c.nome,
          cnpj_cpf: c.cnpj_cpf,
          drive_pasta_nome: c.drive_pasta_nome || null,
          qtd_funcionarios_dp: funcionarios.filter(f => f.empresa_id === c.id).length
        }))
        .sort((a, b) => b.qtd_funcionarios_dp - a.qtd_funcionarios_dp || a.nome.localeCompare(b.nome));

      return NextResponse.json({ ok: true, empresas }, { status: 200, headers: NO_CACHE_HEADERS });
    } finally {
      client.release();
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro ao listar empresas.';
    return NextResponse.json({ ok: false, error: message }, { status: 500, headers: NO_CACHE_HEADERS });
  }
}

/**
 * POST /api/ponto/importar-robo (protegido por x-automacao-secret)
 * Recebe multipart/form-data com:
 *   - arquivo (ou file): planilha .xlsx / .xls / .csv exportada do Pontomais
 *   - empresa_id: ID (ou nome) da empresa cliente no GestUp
 *   - competencia: MM/AAAA (opcional; auto-detectada da planilha se omitida)
 */
export async function POST(req: NextRequest) {
  const authError = exigirAutomacaoSecret(req);
  if (authError) return authError;

  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { ok: false, error: 'Banco PostgreSQL não configurado (DATABASE_URL / POSTGRES_URL).' },
      { status: 503, headers: NO_CACHE_HEADERS }
    );
  }

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return NextResponse.json(
      { ok: false, error: 'Envie os dados como multipart/form-data contendo o campo "arquivo".' },
      { status: 400, headers: NO_CACHE_HEADERS }
    );
  }

  const arquivoEntry = formData.get('arquivo') || formData.get('file');
  const empresaId = String(formData.get('empresa_id') || '').trim();
  const competencia = String(formData.get('competencia') || '').trim();

  if (!arquivoEntry || typeof arquivoEntry === 'string') {
    return NextResponse.json(
      { ok: false, error: 'Campo obrigatório "arquivo" (.xlsx, .xls ou .csv) ausente no multipart/form-data.' },
      { status: 400, headers: NO_CACHE_HEADERS }
    );
  }

  const nomeArquivo = arquivoEntry.name || 'Relatorio_Jornada_Pontomais.xlsx';
  const ext = nomeArquivo.split('.').pop()?.toLowerCase() || '';
  if (!['xlsx', 'xls', 'csv', 'txt'].includes(ext)) {
    return NextResponse.json(
      { ok: false, error: `Extensão ".${ext}" não suportada. Envie um arquivo .xlsx, .xls ou .csv.` },
      { status: 400, headers: NO_CACHE_HEADERS }
    );
  }

  if (!empresaId) {
    return NextResponse.json(
      { ok: false, error: 'Campo obrigatório "empresa_id" ausente no multipart/form-data.' },
      { status: 400, headers: NO_CACHE_HEADERS }
    );
  }

  const buffer = await arquivoEntry.arrayBuffer();
  if (buffer.byteLength === 0) {
    return NextResponse.json(
      { ok: false, error: 'O arquivo enviado está vazio (0 bytes).' },
      { status: 400, headers: NO_CACHE_HEADERS }
    );
  }

  try {
    await ensureGestupSchema();
    const pool = getDbPool();
    const client = await pool.connect();

    try {
      await client.query('BEGIN');

      const [clientes, funcionarios, feriados, fechamentosAtuais] = await Promise.all([
        lerClientesDoBanco(client),
        lerDPFuncionariosDoBanco(client),
        lerDPFeriadosDoBanco(client),
        lerDPFechamentosPontoDoBanco(client)
      ]);

      const resultado = montarFechamentoPontoRobo({
        buffer,
        nomeArquivo,
        empresaId,
        competenciaInformada: competencia,
        clientes,
        funcionarios,
        feriados
      });

      if (!resultado.sucesso || !resultado.fechamento) {
        await client.query('ROLLBACK');
        return NextResponse.json(
          { ok: false, error: resultado.erro || 'Falha ao processar planilha do Pontomais.' },
          { status: 422, headers: NO_CACHE_HEADERS }
        );
      }

      const fechamento = resultado.fechamento;
      const novaLista = [fechamento, ...fechamentosAtuais];
      await salvarDPFechamentosPontoNoBanco(client, novaLista);

      await client.query('COMMIT');

      const conferenciaPath = `/?tab=fechamento-ponto&fechamento=${encodeURIComponent(fechamento.id)}`;

      return NextResponse.json(
        {
          ok: true,
          fechamento_id: fechamento.id,
          empresa_id: fechamento.empresa_id,
          empresa_nome: fechamento.empresa_nome,
          competencia: fechamento.competencia,
          status: fechamento.status,
          arquivo_origem: nomeArquivo,
          conferencia_path: conferenciaPath,
          estatisticas: resultado.estatisticas,
          colaboradores: resultado.colaboradores
        },
        { status: 201, headers: NO_CACHE_HEADERS }
      );
    } catch (txErr) {
      await client.query('ROLLBACK');
      throw txErr;
    } finally {
      client.release();
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro interno ao importar ponto do robô.';
    console.error('[API /api/ponto/importar-robo] Erro:', message);
    return NextResponse.json({ ok: false, error: message }, { status: 500, headers: NO_CACHE_HEADERS });
  }
}
