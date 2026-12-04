import { NextRequest, NextResponse } from 'next/server';
import { ensureGestupSchema, getDbPool, isDatabaseConfigured } from '@/lib/db';
import { exigirAutomacaoSecret } from '@/lib/automacao/auth';
import { encontrarTarefaCompativel } from '@/lib/automacao/guiasHelpers';
import { lerTarefasDoBanco, salvarTarefasNoBanco } from '@/lib/automacao/stateRepo';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

interface ConfirmarItemInput {
  id?: string;
  drive_file_id?: string;
  sucesso?: boolean;
  erro_log?: string;
  email_destinatario?: string;
}

export async function POST(req: NextRequest) {
  const authError = exigirAutomacaoSecret(req);
  if (authError) return authError;

  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { ok: false, error: 'Banco PostgreSQL não configurado.' },
      { status: 503 }
    );
  }

  let body: (ConfirmarItemInput & { itens?: ConfirmarItemInput[] }) | null = null;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: 'Payload JSON inválido.' }, { status: 400 });
  }

  const lista: ConfirmarItemInput[] = Array.isArray(body?.itens)
    ? body.itens
    : body?.id || body?.drive_file_id
    ? [body]
    : [];

  if (lista.length === 0) {
    return NextResponse.json(
      { ok: false, error: 'Informe "id", "drive_file_id" ou uma lista em "itens".' },
      { status: 400 }
    );
  }

  try {
    await ensureGestupSchema();
    const pool = getDbPool();
    const client = await pool.connect();

    try {
      await client.query('BEGIN');

      const tarefas = await lerTarefasDoBanco(client);
      let tarefasModificadas = false;
      const agoraIso = new Date().toISOString();
      const hojeIso = agoraIso.slice(0, 10);
      const resultados: { id: string; status: string; tarefa_concluida_id: string | null }[] = [];

      for (const entrada of lista) {
        const lookupRes = entrada.id
          ? await client.query(`SELECT * FROM automacao_fila_guias WHERE id = $1 LIMIT 1`, [entrada.id])
          : await client.query(`SELECT * FROM automacao_fila_guias WHERE drive_file_id = $1 LIMIT 1`, [
              entrada.drive_file_id
            ]);

        const row = lookupRes.rows[0];
        if (!row) continue;

        const sucesso = entrada.sucesso !== false;

        if (!sucesso) {
          const erroTexto = String(entrada.erro_log || 'Falha no envio de e-mail via Google Apps Script');
          await client.query(
            `UPDATE automacao_fila_guias
             SET status = 'erro', erro_log = $1, updated_at = NOW()
             WHERE id = $2`,
            [erroTexto, row.id]
          );
          resultados.push({ id: row.id, status: 'erro', tarefa_concluida_id: null });
          continue;
        }

        // Busca tarefa vinculada (ou tenta localizar caso não vinculada antes)
        let tarefaIdAlvo: string | null = row.tarefa_id || null;
        if (!tarefaIdAlvo && row.cliente_id && row.competencia) {
          const match = encontrarTarefaCompativel(
            tarefas,
            row.cliente_id,
            row.competencia,
            row.tipo_imposto
          );
          if (match) tarefaIdAlvo = match.id;
        }

        let tarefaConcluidaId: string | null = null;
        if (tarefaIdAlvo) {
          const idx = tarefas.findIndex(t => t.id === tarefaIdAlvo);
          if (idx >= 0) {
            const t = tarefas[idx];
            tarefas[idx] = {
              ...t,
              status: 'Concluída',
              data_conclusao: hojeIso,
              eh_pagamento: true,
              guia_pagamento: {
                ...(t.guia_pagamento || {
                  arquivo_nome: row.nome_arquivo,
                  arquivo_url: row.drive_file_url,
                  data_vencimento: t.data_prazo_legal || '',
                  enviado_email: true,
                  enviado_whatsapp: Boolean(row.whatsapp_enviado_em),
                  data_envio: agoraIso
                }),
                arquivo_nome: t.guia_pagamento?.arquivo_nome || row.nome_arquivo,
                arquivo_url: t.guia_pagamento?.arquivo_url || row.drive_file_url,
                enviado_email: true,
                email_destinatario:
                  entrada.email_destinatario || t.guia_pagamento?.email_destinatario,
                data_envio: agoraIso
              }
            };
            tarefasModificadas = true;
            tarefaConcluidaId = t.id;
          }
        }

        const novoStatus = row.whatsapp_enviado_em ? 'concluido' : 'enviado_email';
        await client.query(
          `UPDATE automacao_fila_guias
           SET status = $1,
               tarefa_id = COALESCE($2, tarefa_id),
               erro_log = NULL,
               enviado_em = NOW(),
               updated_at = NOW()
           WHERE id = $3`,
          [novoStatus, tarefaIdAlvo, row.id]
        );

        resultados.push({
          id: row.id,
          status: novoStatus,
          tarefa_concluida_id: tarefaConcluidaId
        });
      }

      if (tarefasModificadas) {
        await salvarTarefasNoBanco(client, tarefas);
      }

      await client.query('COMMIT');
      return NextResponse.json({
        ok: true,
        processados: resultados.length,
        resultados
      });
    } catch (txErr) {
      await client.query('ROLLBACK');
      throw txErr;
    } finally {
      client.release();
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro ao confirmar envio de guia.';
    console.error('[API /api/automacao/confirmar-envio] Erro:', message);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
