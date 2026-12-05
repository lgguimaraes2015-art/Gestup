import { PoolClient } from 'pg';
import {
  AutomacaoTemplatesEmailConfig,
  Cliente,
  DPFechamentoPonto,
  DPFeriado,
  DPFuncionario,
  Tarefa
} from '@/types';
import { normalizarConfigTemplatesEmail } from './emailTemplates';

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

/**
 * Lê funcionários de DP (`gestup_v2_dp_funcionarios`) do `gestup_state`.
 */
export async function lerDPFuncionariosDoBanco(client: PoolClient): Promise<DPFuncionario[]> {
  const res = await client.query<{ value: unknown }>(
    `SELECT value FROM gestup_state WHERE key = 'gestup_v2_dp_funcionarios'`
  );
  const val = res.rows[0]?.value;
  return Array.isArray(val) ? (val as DPFuncionario[]) : [];
}

/**
 * Lê feriados customizados (`gestup_v2_dp_feriados`) do `gestup_state`.
 */
export async function lerDPFeriadosDoBanco(client: PoolClient): Promise<DPFeriado[]> {
  const res = await client.query<{ value: unknown }>(
    `SELECT value FROM gestup_state WHERE key = 'gestup_v2_dp_feriados'`
  );
  const val = res.rows[0]?.value;
  return Array.isArray(val) ? (val as DPFeriado[]) : [];
}

/**
 * Lê fechamentos de ponto (`gestup_v2_dp_fechamentos_ponto`) do `gestup_state`.
 */
export async function lerDPFechamentosPontoDoBanco(client: PoolClient): Promise<DPFechamentoPonto[]> {
  const res = await client.query<{ value: unknown }>(
    `SELECT value FROM gestup_state WHERE key = 'gestup_v2_dp_fechamentos_ponto'`
  );
  const val = res.rows[0]?.value;
  return Array.isArray(val) ? (val as DPFechamentoPonto[]) : [];
}

/**
 * Persiste `gestup_v2_dp_fechamentos_ponto` no `gestup_state` com histórico automático (25 versões).
 */
export async function salvarDPFechamentosPontoNoBanco(
  client: PoolClient,
  fechamentos: DPFechamentoPonto[]
): Promise<void> {
  const serialized = JSON.stringify(fechamentos);
  await client.query(
    `INSERT INTO gestup_state (key, value, updated_at)
     VALUES ('gestup_v2_dp_fechamentos_ponto', $1::jsonb, NOW())
     ON CONFLICT (key)
     DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
    [serialized]
  );

  await client.query(
    `INSERT INTO gestup_state_history (key, value, saved_at)
     VALUES ('gestup_v2_dp_fechamentos_ponto', $1::jsonb, NOW())`,
    [serialized]
  );

  await client.query(
    `DELETE FROM gestup_state_history
     WHERE key = 'gestup_v2_dp_fechamentos_ponto'
       AND id NOT IN (
         SELECT id FROM gestup_state_history
         WHERE key = 'gestup_v2_dp_fechamentos_ponto'
         ORDER BY saved_at DESC, id DESC
         LIMIT 25
       )`
  );
}

/**
 * Lê os templates de e-mail e assinatura (`gestup_v2_automacao_templates_email`) do `gestup_state`,
 * aplicando o fallback padrão se ainda não houver customização salva.
 */
export async function lerTemplatesEmailDoBanco(
  client: PoolClient
): Promise<AutomacaoTemplatesEmailConfig> {
  const res = await client.query<{ value: unknown }>(
    `SELECT value FROM gestup_state WHERE key = 'gestup_v2_automacao_templates_email'`
  );
  const val = res.rows[0]?.value as Partial<AutomacaoTemplatesEmailConfig> | undefined;
  return normalizarConfigTemplatesEmail(val);
}
