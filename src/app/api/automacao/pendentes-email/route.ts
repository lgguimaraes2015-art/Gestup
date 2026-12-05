import { NextRequest, NextResponse } from 'next/server';
import { ensureGestupSchema, getDbPool, isDatabaseConfigured } from '@/lib/db';
import { exigirAutomacaoSecret } from '@/lib/automacao/auth';
import {
  lerClientesDoBanco,
  lerTemplatesEmailDoBanco
} from '@/lib/automacao/stateRepo';
import { renderizarEmailGuia } from '@/lib/automacao/emailTemplates';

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
      const [rowsRes, clientes, templatesConfig] = await Promise.all([
        client.query(
          `SELECT * FROM automacao_fila_guias
           WHERE status = 'aprovado_email'
           ORDER BY created_at ASC
           LIMIT 100`
        ),
        lerClientesDoBanco(client),
        lerTemplatesEmailDoBanco(client)
      ]);

      const mapaClientes = new Map(clientes.map(c => [c.id, c]));

      const pendentes = rowsRes.rows.map(row => {
        const cli = row.cliente_id ? mapaClientes.get(row.cliente_id) : undefined;
        const clienteNome = cli?.nome || row.pasta_cliente_nome || 'Cliente';
        const tipoImposto = row.tipo_imposto || 'Guia Fiscal';
        const competencia = row.competencia || 'atual';
        const nomeArquivo = row.nome_arquivo || 'Guia.pdf';
        const driveUrl = row.drive_file_url || '';

        const renderizado = renderizarEmailGuia(templatesConfig, {
          cliente: clienteNome,
          imposto: tipoImposto,
          competencia,
          arquivo: nomeArquivo,
          link_drive: driveUrl
        });

        return {
          id: row.id,
          drive_file_id: row.drive_file_id,
          drive_file_url: driveUrl,
          nome_arquivo: nomeArquivo,
          caminho_pasta: row.caminho_pasta,
          pasta_cliente_nome: row.pasta_cliente_nome,
          cliente_id: row.cliente_id,
          cliente_nome: clienteNome,
          cliente_email: cli?.email || null,
          cliente_whatsapp: cli?.whatsapp || cli?.telefone || null,
          tipo_imposto: tipoImposto,
          competencia,
          tarefa_id: row.tarefa_id,
          status: row.status,
          created_at: row.created_at,
          // Conteúdo renderizado pelo motor de templates do GestUp (pronto para GmailApp.sendEmail)
          template_usado: renderizado.template_usado,
          email_assunto: renderizado.email_assunto,
          email_corpo_texto: renderizado.email_corpo_texto,
          email_corpo_html: renderizado.email_corpo_html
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
