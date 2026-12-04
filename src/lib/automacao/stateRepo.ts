import { PoolClient } from 'pg';
import { Cliente, Tarefa } from '@/types';

/**
 * Lê a lista de clientes (`gestup_v2_clientes`) diretamente do `gestup_state` no PostgreSQL.
 */
export async function lerClientesDoBanco(client: PoolClient): Promise<Cliente[]> {
  const res = await client.query<{ value: unknown }>(
    `SELECT value FROM gestup_state WHERE key = 'gestup_v2_clientes'`
  );
  const val = res.rows[0]?.value;
  return Array.isArray(val) ? (val as Cliente[]) : [];
}

/**
 * Lê a lista de tarefas (`gestup_v2_tarefas`) diretamente do `gestup_state` no PostgreSQL.
 */
export async function lerTarefasDoBanco(client: PoolClient): Promise<Tarefa[]> {
  const res = await client.query<{ value: unknown }>(
    `SELECT value FROM gestup_state WHERE key = 'gestup_v2_tarefas'`
  );
  const val = res.rows[0]?.value;
  return Array.isArray(val) ? (val as Tarefa[]) : [];
}

/**
 * Persiste `gestup_v2_tarefas` no `gestup_state` preservando o histórico de backup automático (últimas 25 versões).
 * Deve ser chamado dentro de uma transação aberta no `client`.
 */
export async function salvarTarefasNoBanco(client: PoolClient, tarefas: Tarefa[]): Promise<void> {
  const serialized = JSON.stringify(tarefas);
  await client.query(
    `INSERT INTO gestup_state (key, value, updated_at)
     VALUES ('gestup_v2_tarefas', $1::jsonb, NOW())
     ON CONFLICT (key)
     DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
    [serialized]
  );

  await client.query(
    `INSERT INTO gestup_state_history (key, value, saved_at)
     VALUES ('gestup_v2_tarefas', $1::jsonb, NOW())`,
    [serialized]
  );

  await client.query(
    `DELETE FROM gestup_state_history
     WHERE key = 'gestup_v2_tarefas'
       AND id NOT IN (
         SELECT id FROM gestup_state_history
         WHERE key = 'gestup_v2_tarefas'
         ORDER BY saved_at DESC, id DESC
         LIMIT 25
       )`
  );
}
