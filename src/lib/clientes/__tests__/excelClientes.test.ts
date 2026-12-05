import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import {
  analisarImportacaoClientesExcel,
  montarWorkbookConferenciaClientes
} from '../excelClientes';
import { Cliente } from '@/types';

const clientesMock: Cliente[] = [
  {
    id: 'cli-1',
    nome: 'Adega LK Ltda',
    cnpj_cpf: '11.111.111/0001-11',
    email: 'antigo@adegalk.com.br',
    telefone: '19999990001',
    whatsapp: '19999990001',
    drive_pasta_nome: '',
    receber_guias_whatsapp: true,
    regime_tributario: 'Simples Nacional',
    status: 'Ativo',
    responsavel: 'Guilherme',
    honorario_mensal: 2500,
    dia_vencimento: 10,
    endereco: 'Rua 1',
    created_at: '2026-01-01'
  },
  {
    id: 'cli-2',
    nome: 'Academia Powersong',
    cnpj_cpf: '22.222.222/0001-22',
    email: 'fin@powersong.com.br',
    telefone: '19999990002',
    whatsapp: '19999990002',
    drive_pasta_nome: 'POWERSONG',
    receber_guias_whatsapp: true,
    regime_tributario: 'Lucro Presumido',
    status: 'Ativo',
    responsavel: 'Ygor',
    honorario_mensal: 3200,
    dia_vencimento: 15,
    endereco: 'Rua 2',
    created_at: '2026-01-01'
  }
];

describe('excelClientes — Exportação e Merge Seguro por ID', () => {
  it('gera workbook com abas Clientes e INSTRUCOES com todas as colunas exigidas', () => {
    const wb = montarWorkbookConferenciaClientes(clientesMock);
    expect(wb.SheetNames).toEqual(['Clientes', 'INSTRUCOES']);

    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets['Clientes']);
    expect(rows).toHaveLength(2);
    expect(Object.keys(rows[0])).toEqual([
      'id',
      'nome',
      'cnpj_cpf',
      'email',
      'telefone',
      'whatsapp',
      'drive_pasta_nome',
      'receber_guias_whatsapp'
    ]);
  });

  it('faz merge estrito por ID, ignora IDs inexistentes e não sobrescreve células vazias', () => {
    const linhasEditadas = [
      {
        id: 'cli-1',
        nome: 'Adega LK Ltda',
        cnpj_cpf: '', // em branco -> NÃO deve apagar o CNPJ existente!
        email: 'novo@adegalk.com.br',
        telefone: '19999990001',
        whatsapp: '19999990001',
        drive_pasta_nome: 'ADEGA LK',
        receber_guias_whatsapp: 'NAO'
      },
      {
        id: 'cli-2',
        nome: 'Academia Powersong',
        cnpj_cpf: '22.222.222/0001-22',
        email: 'fin@powersong.com.br',
        telefone: '19999990002',
        whatsapp: '19999990002',
        drive_pasta_nome: 'POWERSONG',
        receber_guias_whatsapp: 'SIM'
      },
      {
        id: 'id-fantasma-999',
        nome: 'Empresa Inexistente',
        email: 'fantasma@teste.com'
      }
    ];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(linhasEditadas), 'Clientes');
    const buffer = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;

    const res = analisarImportacaoClientesExcel(buffer, clientesMock);

    expect(res.sucesso).toBe(true);
    expect(res.alteracoes).toHaveLength(1);
    expect(res.totalSemAlteracao).toBe(1);
    expect(res.idsIgnorados).toHaveLength(1);
    expect(res.idsIgnorados[0].id).toBe('id-fantasma-999');

    const alt = res.alteracoes[0];
    expect(alt.id).toBe('cli-1');
    expect(alt.updates).toEqual({
      email: 'novo@adegalk.com.br',
      drive_pasta_nome: 'ADEGA LK',
      receber_guias_whatsapp: false
    });
    // Campos protegidos e células em branco jamais são incluídos em updates
    expect('cnpj_cpf' in alt.updates).toBe(false);
    expect('honorario_mensal' in alt.updates).toBe(false);
    expect(alt.diffs.map(d => d.campo)).toEqual(['email', 'drive_pasta_nome', 'receber_guias_whatsapp']);
  });
});
