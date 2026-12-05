import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { montarFechamentoPontoRobo } from '../processarImportacaoRobo';
import { Cliente, DPFuncionario } from '@/types';

describe('processarImportacaoRobo — Planilha .xlsx Pontomais -> Rascunho CLT', () => {
  it('processa um .xlsx real do Pontomais, concilia funcionário cadastrado e gera fechamento Rascunho', () => {
    // Gera um arquivo .xlsx real em memória no formato Relatório de Jornada do Pontomais
    const linhas = [
      ['Colaborador:', 'Samira Silva'],
      ['Período:', '01/11/2026 a 30/11/2026'],
      [
        'Data',
        '1ª Entrada',
        '1ª Saída',
        'H. intervalo',
        'H. faltantes',
        'Horas normais',
        'Horas extras fator 1 (50%)',
        'Horas extras fator 2 (100%)',
        'Adicional noturno'
      ],
      ['18/11/2026', '10:02', '17:01', '00:00', '00:00', '05:55', '00:49', '00:00', '00:00'],
      ['20/11/2026', '10:02', '16:30', '00:00', '00:00', '00:00', '00:00', '06:13', '00:00'],
      ['21/11/2026', '13:16', '18:28', '00:00', '03:16', '02:39', '00:00', '02:33', '00:00']
    ];

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet(linhas);
    XLSX.utils.book_append_sheet(wb, ws, 'Jornada');
    const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;

    const clientes: Cliente[] = [
      {
        id: 'cli-powersong',
        nome: 'Academia Powersong Ltda',
        cnpj_cpf: '00.000.000/0001-00',
        email: 'fin@powersong.com.br',
        telefone: '19999990000',
        regime_tributario: 'Simples Nacional',
        status: 'Ativo',
        responsavel: 'Guilherme',
        honorario_mensal: 1800,
        dia_vencimento: 10,
        endereco: 'Rua A',
        created_at: '2026-01-01'
      }
    ];

    const funcionarios: DPFuncionario[] = [
      {
        id: 'func-samira',
        empresa_id: 'cli-powersong',
        nome_completo: 'Samira da Silva',
        cpf: '123.456.789-00',
        cargo: 'Recepcionista Horista',
        salario_base: 1800,
        tipo_contrato: 'CLT',
        jornada_trabalho: 'Horista 6h (10:00 às 15:55)',
        data_admissao: '2025-01-10',
        status: 'Ativo'
      }
    ];

    const res = montarFechamentoPontoRobo({
      buffer: out,
      nomeArquivo: 'Pontomais_Jornada_11-2026.xlsx',
      empresaId: 'cli-powersong',
      competenciaInformada: '11/2026',
      clientes,
      funcionarios,
      feriados: []
    });

    expect(res.sucesso).toBe(true);
    expect(res.fechamento?.status).toBe('Rascunho');
    expect(res.fechamento?.empresa_nome).toBe('Academia Powersong Ltda');
    expect(res.fechamento?.competencia).toBe('11/2026');
    expect(res.estatisticas?.total_colaboradores).toBe(1);
    expect(res.estatisticas?.conciliados_automaticamente).toBe(1);
    expect(res.estatisticas?.total_he_50_hhmm).toBe('00:49');
    expect(res.estatisticas?.total_he_100_hhmm).toBe('06:13');
    expect(res.estatisticas?.total_faltas_hhmm).toBe('00:00');
    expect(res.estatisticas?.total_vrs).toBe(2); // 18/11 (06:59) + 20/11 (06:28)
    expect(res.estatisticas?.qtd_divergencias_pontomais).toBe(1); // 21/11 horário combinado corrigido
  });
});
