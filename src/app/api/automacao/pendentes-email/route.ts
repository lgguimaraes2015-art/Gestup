import { NextRequest, NextResponse } from 'next/server';
import { ensureGestupSchema, getDbPool, isDatabaseConfigured } from '@/lib/db';
import { exigirAutomacaoSecret } from '@/lib/automacao/auth';
import { lerClientesDoBanco } from '@/lib/automacao/stateRepo';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

const NO_CACHE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
  Pragma: 'no-cache',
  Expires: '0'
};

export async function GET(req: NextRequest) {
  const authError = exigirAutomacaoSecret(req);
  if (authError) return authError;

  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { ok: false, error: 'Banco PostgreSQL não configurado.' },
      { status: 503, headers: NO_CACHE_HEADERS }
    );
  }

  try {
    await ensureGestupSchema();
    const pool = getDbPool();
    const client = await pool.connect();

    try {
      const [rowsRes, clientes] = await Promise.all([
        client.query(
          `SELECT * FROM automacao_fila_guias
           WHERE status = 'aprovado_email'
           ORDER BY created_at ASC
           LIMIT 100`
        ),
        lerClientesDoBanco(client)
      ]);

      const mapaClientes = new Map(clientes.map(c => [c.id, c]));

      const pendentes = rowsRes.rows.map(row => {
        const cli = row.cliente_id ? mapaClientes.get(row.cliente_id) : undefined;
        return {
          id: row.id,
          drive_file_id: row.drive_file_id,
          drive_file_url: row.drive_file_url,
          nome_arquivo: row.nome_arquivo,
          caminho_pasta: row.caminho_pasta,
          pasta_cliente_nome: row.pasta_cliente_nome,
          cliente_id: row.cliente_id,
          cliente_nome: cli?.nome || row.pasta_cliente_nome,
          cliente_email: cli?.email || null,
          cliente_whatsapp: cli?.whatsapp || cli?.telefone || null,
          tipo_imposto: row.tipo_imposto,
          competencia: row.competencia,
          tarefa_id: row.tarefa_id,
          status: row.status,
          created_at: row.created_at
        };
      });

      return NextResponse.json(
        {
          ok: true,
          total: pendentes.length,
          itens: pendentes
        },
        { status: 200, headers: NO_CACHE_HEADERS }
      );
    } finally {
      client.release();
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro ao listar pendentes de e-mail.';
    console.error('[API /api/automacao/pendentes-email] Erro:', message);
    return NextResponse.json({ ok: false, error: message }, { status: 500, headers: NO_CACHE_HEADERS });
  }
}
