import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { ensureGestupSchema, getDbPool, isDatabaseConfigured } from '@/lib/db';
import { exigirAutomacaoSecret } from '@/lib/automacao/auth';
import {
  encontrarTarefaCompativel,
  inferirTipoImposto,
  verificarDivergenciaCompetencia,
  vincularClienteAutomatico
} from '@/lib/automacao/guiasHelpers';
import {
  lerClientesDoBanco,
  lerTarefasDoBanco,
  salvarTarefasNoBanco
} from '@/lib/automacao/stateRepo';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

interface DriveWebhookPayload {
  drive_file_id?: string;
  drive_file_url?: string;
  nome_arquivo?: string;
  caminho_pasta?: string;
  pasta_cliente_nome?: string;
  tipo_imposto?: string;
  pasta_ano?: string | number;
  pasta_mes?: string | number;
}

export async function POST(req: NextRequest) {
  const authError = exigirAutomacaoSecret(req);
  if (authError) return authError;

  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { ok: false, error: 'Banco PostgreSQL não configurado (DATABASE_URL / POSTGRES_URL).' },
      { status: 503 }
    );
  }

  let body: DriveWebhookPayload | null = null;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: 'Payload JSON inválido.' }, { status: 400 });
  }

  const driveFileId = String(body?.drive_file_id || '').trim();
  const nomeArquivo = String(body?.nome_arquivo || '').trim();
  const driveFileUrl =
    String(body?.drive_file_url || '').trim() ||
    (driveFileId ? `https://drive.google.com/file/d/${driveFileId}/view` : '');
  const caminhoPasta = String(body?.caminho_pasta || '').trim();
  const pastaClienteNome = String(body?.pasta_cliente_nome || '').trim();

  if (!driveFileId || !nomeArquivo) {
    return NextResponse.json(
      { ok: false, error: 'Campos obrigatórios: drive_file_id e nome_arquivo.' },
      { status: 400 }
    );
  }

  try {
    await ensureGestupSchema();
    const pool = getDbPool();
    const client = await pool.connect();

    try {
      await client.query('BEGIN');

      // 1. Trava anti-duplicidade por drive_file_id
      const existenteRes = await client.query(
        `SELECT * FROM automacao_fila_guias WHERE drive_file_id = $1 LIMIT 1`,
        [driveFileId]
      );
      if (existenteRes.rows.length > 0) {
        await client.query('COMMIT');
        return NextResponse.json(
          {
            ok: true,
            duplicado: true,
            item: existenteRes.rows[0]
          },
          { status: 200 }
        );
      }

      // 2. Extração de competência + Dupla Conferência (arquivo vs pasta_ano/pasta_mes)
      const { competencia, alertaDivergencia } = verificarDivergenciaCompetencia({
        nomeArquivo,
        pastaAno: body?.pasta_ano,
        pastaMes: body?.pasta_mes
      });

      const tipoImposto = inferirTipoImposto(body?.tipo_imposto, nomeArquivo);

      // 3. Vínculo automático de cliente (drive_pasta_nome -> nome normalizado)
      const clientes = await lerClientesDoBanco(client);
      const clienteEncontrado = vincularClienteAutomatico(pastaClienteNome, clientes);

      // 4. Se encontrou cliente e NÃO há divergência, vincula tarefa em aberto e move para "Aguardando Envio"
      let tarefaIdVinculada: string | null = null;
      if (clienteEncontrado && !alertaDivergencia && competencia) {
        const tarefas = await lerTarefasDoBanco(client);
        const tarefaMatch = encontrarTarefaCompativel(
          tarefas,
          clienteEncontrado.id,
          competencia,
          tipoImposto
        );

        if (tarefaMatch) {
          tarefaIdVinculada = tarefaMatch.id;
          const agoraIso = new Date().toISOString();
          const tarefasAtualizadas = tarefas.map(t => {
            if (t.id !== tarefaMatch.id) return t;
            const anexosAtuais = Array.isArray(t.arquivos_anexos) ? t.arquivos_anexos : [];
            const jaAnexado = anexosAtuais.some(a => a.url === driveFileUrl);
            const novosAnexos = jaAnexado
              ? anexosAtuais
              : [
                  ...anexosAtuais,
                  {
                    id: `drive-${driveFileId}`,
                    nome: nomeArquivo,
                    url: driveFileUrl,
                    data_upload: agoraIso
                  }
                ];

            return {
              ...t,
              status: 'Aguardando Envio' as const,
              eh_pagamento: true,
              guia_pagamento: {
                ...(t.guia_pagamento || {
                  data_vencimento: t.data_prazo_legal || '',
                  enviado_email: false,
                  enviado_whatsapp: false,
                  data_envio: ''
                }),
                arquivo_nome: nomeArquivo,
                arquivo_url: driveFileUrl,
                email_destinatario: clienteEncontrado.email || t.guia_pagamento?.email_destinatario,
                telefone_destinatario:
                  clienteEncontrado.whatsapp ||
                  clienteEncontrado.telefone ||
                  t.guia_pagamento?.telefone_destinatario
              },
              arquivos_anexos: novosAnexos
            };
          });

          await salvarTarefasNoBanco(client, tarefasAtualizadas);
        }
      }

      // 5. Inserção na fila relacional dedicada
      const novoId = crypto.randomUUID();
      const insertRes = await client.query(
        `INSERT INTO automacao_fila_guias (
          id,
          drive_file_id,
          drive_file_url,
          nome_arquivo,
          caminho_pasta,
          pasta_cliente_nome,
          cliente_id,
          tipo_imposto,
          competencia,
          alerta_divergencia,
          tarefa_id,
          status
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'pendente_aprovacao')
        ON CONFLICT (drive_file_id) DO NOTHING
        RETURNING *`,
        [
          novoId,
          driveFileId,
          driveFileUrl,
          nomeArquivo,
          caminhoPasta,
          pastaClienteNome,
          clienteEncontrado?.id || null,
          tipoImposto,
          competencia,
          alertaDivergencia,
          tarefaIdVinculada
        ]
      );

      await client.query('COMMIT');

      const inserted = insertRes.rows[0] || null;
      return NextResponse.json(
        {
          ok: true,
          duplicado: !inserted,
          item: inserted,
          cliente_vinculado: Boolean(clienteEncontrado),
          tarefa_vinculada: Boolean(tarefaIdVinculada),
          alerta_divergencia: alertaDivergencia
        },
        { status: inserted ? 201 : 200 }
      );
    } catch (txErr) {
      await client.query('ROLLBACK');
      throw txErr;
    } finally {
      client.release();
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro interno ao processar webhook do Drive.';
    console.error('[API /api/automacao/drive-webhook] Erro:', message);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
