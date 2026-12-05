import { NextRequest, NextResponse } from 'next/server';
import { ensureGestupSchema, getDbPool, isDatabaseConfigured } from '@/lib/db';
import { exigirSecretOuMesmaOrigem } from '@/lib/automacao/auth';
import { encontrarTarefaCompativel } from '@/lib/automacao/guiasHelpers';
import {
  lerClientesDoBanco,
  lerTarefasDoBanco,
  salvarTarefasNoBanco
} from '@/lib/automacao/stateRepo';
import { AutomacaoFilaGuia } from '@/types';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

const NO_CACHE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
  Pragma: 'no-cache',
  Expires: '0'
};

interface RowFilaDB {
  id: string;
  drive_file_id: string;
  drive_file_url: string;
  nome_arquivo: string;
  caminho_pasta: string;
  pasta_cliente_nome: string;
  cliente_id: string | null;
  tipo_imposto: string;
  competencia: string;
  alerta_divergencia: string | null;
  tarefa_id: string | null;
  status: AutomacaoFilaGuia['status'];
  erro_log: string | null;
  whatsapp_enviado_em: Date | null;
  created_at: Date;
  updated_at: Date;
  enviado_em: Date | null;
}

export async function GET(req: NextRequest) {
  const authError = exigirSecretOuMesmaOrigem(req);
  if (authError) return authError;

  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      {
        ok: true,
        configured: false,
        itens: [],
        competencias_disponiveis: [],
        resumo: {
          pendentes_aprovacao: 0,
          alertas_divergencia: 0,
          aprovados_email: 0,
          concluidos_mes: 0
        }
      },
      { status: 200, headers: NO_CACHE_HEADERS }
    );
  }

  try {
    await ensureGestupSchema();
    const pool = getDbPool();
    const client = await pool.connect();

    try {
      const { searchParams } = new URL(req.url);
      const statusFiltro = (searchParams.get('status') || 'todos').trim();
      const competenciaFiltro = (searchParams.get('competencia') || '').trim();
      const incluirDescartados = searchParams.get('incluir_descartados') === 'true';

      const [rowsRes, clientes, tarefas] = await Promise.all([
        client.query<RowFilaDB>(
          `SELECT * FROM automacao_fila_guias ORDER BY created_at DESC LIMIT 500`
        ),
        lerClientesDoBanco(client),
        lerTarefasDoBanco(client)
      ]);

      const mapaClientes = new Map(clientes.map(c => [c.id, c]));
      const mapaTarefas = new Map(tarefas.map(t => [t.id, t]));

      const agora = new Date();
      const mesAtual = agora.getMonth();
      const anoAtual = agora.getFullYear();

      const todosEnriquecidos: AutomacaoFilaGuia[] = rowsRes.rows.map(row => {
        const cli = row.cliente_id ? mapaClientes.get(row.cliente_id) : undefined;
        const tar = row.tarefa_id ? mapaTarefas.get(row.tarefa_id) : undefined;
        const whatsappPrincipal =
          cli?.whatsapp ||
          cli?.telefone ||
          cli?.contatos_notificacao?.find(ct => ct.principal)?.telefoneOuGrupo ||
          cli?.contatos_notificacao?.[0]?.telefoneOuGrupo ||
          null;

        const whatsappEnviado = Boolean(row.whatsapp_enviado_em || row.status === 'enviado_whatsapp');
        const emailEnviado = Boolean(
          row.enviado_em || row.status === 'enviado_email' || row.status === 'concluido'
        );

        return {
          id: row.id,
          drive_file_id: row.drive_file_id,
          drive_file_url: row.drive_file_url,
          nome_arquivo: row.nome_arquivo,
          caminho_pasta: row.caminho_pasta,
          pasta_cliente_nome: row.pasta_cliente_nome,
          cliente_id: row.cliente_id,
          tipo_imposto: row.tipo_imposto,
          competencia: row.competencia,
          alerta_divergencia: row.alerta_divergencia,
          tarefa_id: row.tarefa_id,
          status: row.status,
          erro_log: row.erro_log,
          whatsapp_enviado_em: row.whatsapp_enviado_em ? new Date(row.whatsapp_enviado_em).toISOString() : null,
          whatsapp_enviado: whatsappEnviado,
          email_enviado: emailEnviado,
          created_at: new Date(row.created_at).toISOString(),
          updated_at: new Date(row.updated_at).toISOString(),
          enviado_em: row.enviado_em ? new Date(row.enviado_em).toISOString() : null,
          cliente_nome: cli?.nome || null,
          cliente_email: cli?.email || null,
          cliente_whatsapp: whatsappPrincipal,
          tarefa_titulo: tar?.titulo || null,
          tarefa_status: tar?.status || null
        };
      });

      const ativos = todosEnriquecidos.filter(i => i.status !== 'descartado');

      const resumo = {
        pendentes_aprovacao: ativos.filter(i => i.status === 'pendente_aprovacao').length,
        alertas_divergencia: ativos.filter(
          i => Boolean(i.alerta_divergencia) && i.status === 'pendente_aprovacao'
        ).length,
        aprovados_email: ativos.filter(i => i.status === 'aprovado_email').length,
        concluidos_mes: ativos.filter(i => {
          if (!i.email_enviado && !i.whatsapp_enviado) return false;
          const refDate = new Date(i.enviado_em || i.whatsapp_enviado_em || i.updated_at);
          return refDate.getMonth() === mesAtual && refDate.getFullYear() === anoAtual;
        }).length
      };

      const competenciasSet = new Set<string>();
      for (const item of ativos) {
        if (item.competencia) competenciasSet.add(item.competencia);
      }

      const filtrados = todosEnriquecidos.filter(item => {
        if (!incluirDescartados && item.status === 'descartado' && statusFiltro !== 'descartado') {
          return false;
        }
        if (competenciaFiltro && item.competencia !== competenciaFiltro) {
          return false;
        }
        if (statusFiltro && statusFiltro !== 'todos') {
          if (statusFiltro === 'divergencia') {
            return Boolean(item.alerta_divergencia);
          }
          if (statusFiltro === 'concluidos') {
            return Boolean(item.email_enviado || item.whatsapp_enviado);
          }
          return item.status === statusFiltro;
        }
        return true;
      });

      return NextResponse.json(
        {
          ok: true,
          configured: true,
          itens: filtrados,
          competencias_disponiveis: Array.from(competenciasSet).sort().reverse(),
          resumo
        },
        { status: 200, headers: NO_CACHE_HEADERS }
      );
    } finally {
      client.release();
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro ao consultar fila de envios.';
    console.error('[API /api/automacao/fila GET] Erro:', message);
    return NextResponse.json({ ok: false, error: message }, { status: 500, headers: NO_CACHE_HEADERS });
  }
}

interface PatchFilaPayload {
  acao?:
    | 'vincular_cliente'
    | 'vincular_tarefa'
    | 'reconciliar_tarefas'
    | 'aprovar_email'
    | 'marcar_whatsapp'
    | 'descartar'
    | 'resolver_divergencia';
  id?: string;
  ids?: string[];
  cliente_id?: string | null;
  tarefa_id?: string | null;
  baixar_tarefa?: boolean;
  confirmar_divergentes?: boolean;
  nova_competencia?: string;
}

export async function PATCH(req: NextRequest) {
  const authError = exigirSecretOuMesmaOrigem(req);
  if (authError) return authError;

  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { ok: false, error: 'Banco PostgreSQL não configurado.' },
      { status: 503, headers: NO_CACHE_HEADERS }
    );
  }

  let body: PatchFilaPayload | null = null;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: 'Payload JSON inválido.' }, { status: 400 });
  }

  const acao = body?.acao;
  if (!acao) {
    return NextResponse.json({ ok: false, error: 'Campo "acao" é obrigatório.' }, { status: 400 });
  }

  try {
    await ensureGestupSchema();
    const pool = getDbPool();
    const client = await pool.connect();

    try {
      await client.query('BEGIN');

      if (acao === 'vincular_cliente') {
        const id = String(body?.id || '').trim();
        const clienteId = body?.cliente_id ? String(body.cliente_id).trim() : null;
        if (!id) {
          await client.query('ROLLBACK');
          return NextResponse.json({ ok: false, error: 'Campo "id" é obrigatório.' }, { status: 400 });
        }

        const itemRes = await client.query<RowFilaDB>(
          `SELECT * FROM automacao_fila_guias WHERE id = $1 LIMIT 1`,
          [id]
        );
        const item = itemRes.rows[0];
        if (!item) {
          await client.query('ROLLBACK');
          return NextResponse.json({ ok: false, error: 'Item não encontrado na fila.' }, { status: 404 });
        }

        let tarefaId = item.tarefa_id;

        // Se vinculou um cliente e não há divergência, tenta vincular automaticamente a tarefa correspondente
        if (clienteId && !item.alerta_divergencia && item.competencia) {
          const [clientes, tarefas] = await Promise.all([
            lerClientesDoBanco(client),
            lerTarefasDoBanco(client)
          ]);
          const cli = clientes.find(c => c.id === clienteId);
          const tarefaMatch = encontrarTarefaCompativel(
            tarefas,
            clienteId,
            item.competencia,
            item.tipo_imposto
          );

          if (tarefaMatch) {
            tarefaId = tarefaMatch.id;
            const agoraIso = new Date().toISOString();
            const tarefasAtualizadas = tarefas.map(t => {
              if (t.id !== tarefaMatch.id) return t;
              const anexosAtuais = Array.isArray(t.arquivos_anexos) ? t.arquivos_anexos : [];
              const jaAnexado = anexosAtuais.some(a => a.url === item.drive_file_url);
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
                  arquivo_nome: item.nome_arquivo,
                  arquivo_url: item.drive_file_url,
                  email_destinatario: cli?.email || t.guia_pagamento?.email_destinatario,
                  telefone_destinatario:
                    cli?.whatsapp || cli?.telefone || t.guia_pagamento?.telefone_destinatario
                },
                arquivos_anexos: jaAnexado
                  ? anexosAtuais
                  : [
                      ...anexosAtuais,
                      {
                        id: `drive-${item.drive_file_id}`,
                        nome: item.nome_arquivo,
                        url: item.drive_file_url,
                        data_upload: agoraIso
                      }
                    ]
              };
            });
            await salvarTarefasNoBanco(client, tarefasAtualizadas);
          }
        } else if (!clienteId) {
          tarefaId = null;
        }

        const updRes = await client.query(
          `UPDATE automacao_fila_guias
           SET cliente_id = $1, tarefa_id = $2, updated_at = NOW()
           WHERE id = $3
           RETURNING *`,
          [clienteId, tarefaId, id]
        );

        await client.query('COMMIT');
        return NextResponse.json({ ok: true, item: updRes.rows[0] }, { headers: NO_CACHE_HEADERS });
      }

      if (acao === 'aprovar_email') {
        const ids = Array.isArray(body?.ids)
          ? body.ids.filter(Boolean)
          : body?.id
          ? [body.id]
          : [];

        if (ids.length === 0) {
          await client.query('ROLLBACK');
          return NextResponse.json(
            { ok: false, error: 'Informe ao menos um item em "ids" para aprovação.' },
            { status: 400 }
          );
        }

        const itensRes = await client.query<RowFilaDB>(
          `SELECT * FROM automacao_fila_guias WHERE id = ANY($1::text[])`,
          [ids]
        );

        const semCliente = itensRes.rows.filter(r => !r.cliente_id);
        if (semCliente.length > 0) {
          await client.query('ROLLBACK');
          return NextResponse.json(
            {
              ok: false,
              error: `Vincule um cliente antes de aprovar: ${semCliente.map(s => s.nome_arquivo).join(', ')}.`
            },
            { status: 400 }
          );
        }

        const divergentes = itensRes.rows.filter(r => Boolean(r.alerta_divergencia));
        if (divergentes.length > 0 && !body?.confirmar_divergentes) {
          await client.query('ROLLBACK');
          return NextResponse.json(
            {
              ok: false,
              requer_confirmacao_divergencia: true,
              error: 'Existem itens com alerta de divergência que exigem confirmação manual explícita.',
              itens_divergentes: divergentes.map(d => ({
                id: d.id,
                nome_arquivo: d.nome_arquivo,
                alerta_divergencia: d.alerta_divergencia
              }))
            },
            { status: 409 }
          );
        }

        const updRes = await client.query(
          `UPDATE automacao_fila_guias
           SET status = 'aprovado_email', erro_log = NULL, updated_at = NOW()
           WHERE id = ANY($1::text[])
           RETURNING id, status`,
          [ids]
        );

        await client.query('COMMIT');
        return NextResponse.json(
          {
            ok: true,
            aprovados_count: updRes.rowCount || 0,
            itens: updRes.rows
          },
          { headers: NO_CACHE_HEADERS }
        );
      }

      if (acao === 'vincular_tarefa') {
        const id = String(body?.id || '').trim();
        const tarefaId = body?.tarefa_id ? String(body.tarefa_id).trim() : null;
        if (!id) {
          await client.query('ROLLBACK');
          return NextResponse.json({ ok: false, error: 'Campo "id" é obrigatório.' }, { status: 400 });
        }

        const itemRes = await client.query<RowFilaDB>(
          `SELECT * FROM automacao_fila_guias WHERE id = $1 LIMIT 1`,
          [id]
        );
        const item = itemRes.rows[0];
        if (!item) {
          await client.query('ROLLBACK');
          return NextResponse.json({ ok: false, error: 'Item não encontrado na fila.' }, { status: 404 });
        }

        if (tarefaId) {
          const [clientes, tarefas] = await Promise.all([
            lerClientesDoBanco(client),
            lerTarefasDoBanco(client)
          ]);
          const cli = item.cliente_id ? clientes.find(c => c.id === item.cliente_id) : undefined;
          const idx = tarefas.findIndex(t => t.id === tarefaId);
          if (idx >= 0) {
            const agoraIso = new Date().toISOString();
            const hojeIso = agoraIso.slice(0, 10);
            const atual = tarefas[idx];
            const jaEnviadoEmail = Boolean(
              item.enviado_em || item.status === 'enviado_email' || item.status === 'concluido'
            );
            const jaEnviadoWhats = Boolean(item.whatsapp_enviado_em || item.status === 'enviado_whatsapp');
            const anexosAtuais = Array.isArray(atual.arquivos_anexos) ? atual.arquivos_anexos : [];
            const jaAnexado = anexosAtuais.some(a => a.url === item.drive_file_url);

            const atualizadas = [...tarefas];
            atualizadas[idx] = {
              ...atual,
              status:
                jaEnviadoEmail || jaEnviadoWhats
                  ? 'Concluída'
                  : atual.status === 'Concluída'
                  ? 'Concluída'
                  : 'Aguardando Envio',
              data_conclusao:
                jaEnviadoEmail || jaEnviadoWhats ? atual.data_conclusao || hojeIso : atual.data_conclusao,
              eh_pagamento: true,
              guia_pagamento: {
                ...(atual.guia_pagamento || {
                  data_vencimento: atual.data_prazo_legal || '',
                  enviado_email: jaEnviadoEmail,
                  enviado_whatsapp: jaEnviadoWhats,
                  data_envio: jaEnviadoEmail || jaEnviadoWhats ? agoraIso : ''
                }),
                arquivo_nome: item.nome_arquivo,
                arquivo_url: item.drive_file_url,
                enviado_email: atual.guia_pagamento?.enviado_email || jaEnviadoEmail,
                enviado_whatsapp: atual.guia_pagamento?.enviado_whatsapp || jaEnviadoWhats,
                email_destinatario: cli?.email || atual.guia_pagamento?.email_destinatario,
                telefone_destinatario:
                  cli?.whatsapp || cli?.telefone || atual.guia_pagamento?.telefone_destinatario
              },
              arquivos_anexos: jaAnexado
                ? anexosAtuais
                : [
                    ...anexosAtuais,
                    {
                      id: `drive-${item.drive_file_id}`,
                      nome: item.nome_arquivo,
                      url: item.drive_file_url,
                      data_upload: agoraIso
                    }
                  ]
            };
            await salvarTarefasNoBanco(client, atualizadas);
          }
        }

        const updRes = await client.query(
          `UPDATE automacao_fila_guias
           SET tarefa_id = $1, updated_at = NOW()
           WHERE id = $2
           RETURNING *`,
          [tarefaId, id]
        );

        await client.query('COMMIT');
        return NextResponse.json({ ok: true, item: updRes.rows[0] }, { headers: NO_CACHE_HEADERS });
      }

      if (acao === 'reconciliar_tarefas') {
        const [rowsRes, clientes, tarefas] = await Promise.all([
          client.query<RowFilaDB>(
            `SELECT * FROM automacao_fila_guias
             WHERE status <> 'descartado'
               AND cliente_id IS NOT NULL
               AND (alerta_divergencia IS NULL OR alerta_divergencia = '')
             ORDER BY created_at DESC
             LIMIT 300`
          ),
          lerClientesDoBanco(client),
          lerTarefasDoBanco(client)
        ]);

        const mapaClientes = new Map(clientes.map(c => [c.id, c]));
        let vinculadas = 0;
        let baixadas = 0;
        let tarefasAlteradas = false;
        const agoraIso = new Date().toISOString();
        const hojeIso = agoraIso.slice(0, 10);

        for (const row of rowsRes.rows) {
          if (!row.cliente_id || !row.competencia) continue;

          // Se já tem tarefa vinculada e concluída, mantém como está
          const tarefaAtual = row.tarefa_id ? tarefas.find(t => t.id === row.tarefa_id) : undefined;
          if (tarefaAtual && tarefaAtual.status === 'Concluída') continue;

          const match = encontrarTarefaCompativel(
            tarefas,
            row.cliente_id,
            row.competencia,
            row.tipo_imposto
          );
          if (!match) continue;

          const jaEnviadoEmail = Boolean(
            row.enviado_em || row.status === 'enviado_email' || row.status === 'concluido'
          );
          const jaEnviadoWhats = Boolean(row.whatsapp_enviado_em || row.status === 'enviado_whatsapp');
          const cli = mapaClientes.get(row.cliente_id);

          const idx = tarefas.findIndex(t => t.id === match.id);
          if (idx >= 0) {
            const atual = tarefas[idx];
            const anexosAtuais = Array.isArray(atual.arquivos_anexos) ? atual.arquivos_anexos : [];
            const jaAnexado = anexosAtuais.some(a => a.url === row.drive_file_url);
            const deveConcluir = jaEnviadoEmail || jaEnviadoWhats;

            tarefas[idx] = {
              ...atual,
              status: deveConcluir ? 'Concluída' : 'Aguardando Envio',
              data_conclusao: deveConcluir ? atual.data_conclusao || hojeIso : atual.data_conclusao,
              eh_pagamento: true,
              guia_pagamento: {
                ...(atual.guia_pagamento || {
                  data_vencimento: atual.data_prazo_legal || '',
                  enviado_email: jaEnviadoEmail,
                  enviado_whatsapp: jaEnviadoWhats,
                  data_envio: deveConcluir ? agoraIso : ''
                }),
                arquivo_nome: row.nome_arquivo,
                arquivo_url: row.drive_file_url,
                enviado_email: atual.guia_pagamento?.enviado_email || jaEnviadoEmail,
                enviado_whatsapp: atual.guia_pagamento?.enviado_whatsapp || jaEnviadoWhats,
                email_destinatario: cli?.email || atual.guia_pagamento?.email_destinatario,
                telefone_destinatario:
                  cli?.whatsapp || cli?.telefone || atual.guia_pagamento?.telefone_destinatario
              },
              arquivos_anexos: jaAnexado
                ? anexosAtuais
                : [
                    ...anexosAtuais,
                    {
                      id: `drive-${row.drive_file_id}`,
                      nome: row.nome_arquivo,
                      url: row.drive_file_url,
                      data_upload: agoraIso
                    }
                  ]
            };

            tarefasAlteradas = true;
            if (deveConcluir) baixadas++;
          }

          if (row.tarefa_id !== match.id) {
            await client.query(
              `UPDATE automacao_fila_guias SET tarefa_id = $1, updated_at = NOW() WHERE id = $2`,
              [match.id, row.id]
            );
            vinculadas++;
          }
        }

        if (tarefasAlteradas) {
          await salvarTarefasNoBanco(client, tarefas);
        }

        await client.query('COMMIT');
        return NextResponse.json(
          { ok: true, vinculadas, baixadas },
          { headers: NO_CACHE_HEADERS }
        );
      }

      if (acao === 'marcar_whatsapp') {
        const id = String(body?.id || '').trim();
        if (!id) {
          await client.query('ROLLBACK');
          return NextResponse.json({ ok: false, error: 'Campo "id" é obrigatório.' }, { status: 400 });
        }

        // Trilhas independentes: marcar WhatsApp grava whatsapp_enviado_em SEM tirar a guia da fila de e-mail!
        // Apenas promove para 'concluido' se o e-mail já foi enviado anteriormente.
        const updRes = await client.query<RowFilaDB>(
          `UPDATE automacao_fila_guias
           SET whatsapp_enviado_em = NOW(),
               status = CASE
                 WHEN status IN ('enviado_email', 'concluido') THEN 'concluido'
                 ELSE status
               END,
               updated_at = NOW()
           WHERE id = $1
           RETURNING *`,
          [id]
        );

        const row = updRes.rows[0];
        if (!row) {
          await client.query('ROLLBACK');
          return NextResponse.json({ ok: false, error: 'Item não encontrado.' }, { status: 404 });
        }

        // Atualiza flag enviado_whatsapp e (opcionalmente) conclui tarefa vinculada em aberto
        const deveBaixarTarefa = body?.baixar_tarefa !== false;
        const tarefas = await lerTarefasDoBanco(client);
        let tarefaIdAlvo = row.tarefa_id;
        if (!tarefaIdAlvo && row.cliente_id && row.competencia) {
          const match = encontrarTarefaCompativel(
            tarefas,
            row.cliente_id,
            row.competencia,
            row.tipo_imposto
          );
          if (match) {
            tarefaIdAlvo = match.id;
            await client.query(
              `UPDATE automacao_fila_guias SET tarefa_id = $1 WHERE id = $2`,
              [tarefaIdAlvo, row.id]
            );
          }
        }

        if (tarefaIdAlvo) {
          const idx = tarefas.findIndex(t => t.id === tarefaIdAlvo);
          if (idx >= 0) {
            const agoraIso = new Date().toISOString();
            const hojeIso = agoraIso.slice(0, 10);
            const atual = tarefas[idx];
            const atualizadas = [...tarefas];
            atualizadas[idx] = {
              ...atual,
              status: deveBaixarTarefa ? 'Concluída' : atual.status,
              data_conclusao: deveBaixarTarefa ? atual.data_conclusao || hojeIso : atual.data_conclusao,
              eh_pagamento: true,
              guia_pagamento: {
                ...(atual.guia_pagamento || {
                  arquivo_nome: row.nome_arquivo,
                  arquivo_url: row.drive_file_url,
                  data_vencimento: atual.data_prazo_legal || '',
                  enviado_email: false,
                  enviado_whatsapp: true,
                  data_envio: agoraIso
                }),
                enviado_whatsapp: true,
                data_envio: atual.guia_pagamento?.data_envio || agoraIso
              }
            };
            await salvarTarefasNoBanco(client, atualizadas);
          }
        }

        await client.query('COMMIT');
        return NextResponse.json({ ok: true, item: row }, { headers: NO_CACHE_HEADERS });
      }

      if (acao === 'resolver_divergencia') {
        const id = String(body?.id || '').trim();
        if (!id) {
          await client.query('ROLLBACK');
          return NextResponse.json({ ok: false, error: 'Campo "id" é obrigatório.' }, { status: 400 });
        }

        const novaComp = body?.nova_competencia ? String(body.nova_competencia).trim() : null;
        const updRes = await client.query<RowFilaDB>(
          `UPDATE automacao_fila_guias
           SET alerta_divergencia = NULL,
               competencia = COALESCE($2, competencia),
               updated_at = NOW()
           WHERE id = $1
           RETURNING *`,
          [id, novaComp]
        );

        await client.query('COMMIT');
        return NextResponse.json({ ok: true, item: updRes.rows[0] }, { headers: NO_CACHE_HEADERS });
      }

      if (acao === 'descartar') {
        const ids = Array.isArray(body?.ids)
          ? body.ids.filter(Boolean)
          : body?.id
          ? [body.id]
          : [];

        if (ids.length === 0) {
          await client.query('ROLLBACK');
          return NextResponse.json({ ok: false, error: 'Informe "id" ou "ids" para descartar.' }, { status: 400 });
        }

        const updRes = await client.query(
          `UPDATE automacao_fila_guias
           SET status = 'descartado', updated_at = NOW()
           WHERE id = ANY($1::text[])
           RETURNING id`,
          [ids]
        );

        await client.query('COMMIT');
        return NextResponse.json(
          { ok: true, descartados_count: updRes.rowCount || 0 },
          { headers: NO_CACHE_HEADERS }
        );
      }

      await client.query('ROLLBACK');
      return NextResponse.json({ ok: false, error: `Ação desconhecida: ${acao}` }, { status: 400 });
    } catch (txErr) {
      await client.query('ROLLBACK');
      throw txErr;
    } finally {
      client.release();
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro ao atualizar fila de envios.';
    console.error('[API /api/automacao/fila PATCH] Erro:', message);
    return NextResponse.json({ ok: false, error: message }, { status: 500, headers: NO_CACHE_HEADERS });
  }
}
