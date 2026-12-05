import { describe, expect, it } from 'vitest';
import {
  calcularMesApuracaoDaCompetencia,
  encontrarTarefaCompativel,
  extrairCompetenciaDeArquivo,
  inferirTipoImposto,
  montarLinkWhatsAppGuia,
  verificarDivergenciaCompetencia,
  vincularClienteAutomatico
} from '../guiasHelpers';
import { Cliente, Tarefa } from '@/types';

describe('Automação de Guias — Helpers Determinísticos', () => {
  it('extrai competência MM/AAAA dos padrões com espaço e 6 dígitos (MMAAAA) ou 4 dígitos (MMAA)', () => {
    expect(extrairCompetenciaDeArquivo('DAS 112026.pdf')?.competencia).toBe('11/2026');
    expect(extrairCompetenciaDeArquivo('INSS 112026.pdf')?.competencia).toBe('11/2026');
    expect(extrairCompetenciaDeArquivo('FGTS 112026.pdf')?.competencia).toBe('11/2026');
    expect(extrairCompetenciaDeArquivo('DAS112026.pdf')?.competencia).toBe('11/2026');
    expect(extrairCompetenciaDeArquivo('DAS1126.pdf')?.competencia).toBe('11/2026');
    expect(extrairCompetenciaDeArquivo('INSS1126.pdf')?.competencia).toBe('11/2026');
    expect(extrairCompetenciaDeArquivo('DARF1126.pdf')?.competencia).toBe('11/2026');
    expect(extrairCompetenciaDeArquivo('FGTS1126.pdf')?.competencia).toBe('11/2026');
    expect(extrairCompetenciaDeArquivo('DAS_03_2026.pdf')?.competencia).toBe('03/2026');
    expect(extrairCompetenciaDeArquivo('FGTS-2026-10.pdf')?.competencia).toBe('10/2026');
    expect(extrairCompetenciaDeArquivo('Guia_122026.pdf')?.competencia).toBe('12/2026');
  });

  it('valida dupla conferência com pasta AAAA / MMAAAA (112026) e detecta divergências', () => {
    const okReal = verificarDivergenciaCompetencia({
      nomeArquivo: 'DAS 112026.pdf',
      pastaAno: '2026',
      pastaMes: '112026'
    });
    expect(okReal.competencia).toBe('11/2026');
    expect(okReal.alertaDivergencia).toBeNull();

    const divergenteMmAaaa = verificarDivergenciaCompetencia({
      nomeArquivo: 'DAS 112026.pdf',
      pastaAno: '2026',
      pastaMes: '102026'
    });
    expect(divergenteMmAaaa.competencia).toBe('11/2026');
    expect(divergenteMmAaaa.alertaDivergencia).toContain('11/2026');
    expect(divergenteMmAaaa.alertaDivergencia).toContain('2026/102026');

    const divergenteAnoPasta = verificarDivergenciaCompetencia({
      nomeArquivo: 'DAS 112026.pdf',
      pastaAno: '2026',
      pastaMes: '112025'
    });
    expect(divergenteAnoPasta.alertaDivergencia).toContain('112025');

    const divergenteLegado = verificarDivergenciaCompetencia({
      nomeArquivo: 'DAS1126.pdf',
      pastaAno: '2026',
      pastaMes: '10 - Outubro'
    });
    expect(divergenteLegado.competencia).toBe('11/2026');
    expect(divergenteLegado.alertaDivergencia).toContain('2026/10');
  });

  it('separa corretamente a pasta INSS+FGTS pelo nome do arquivo e normaliza SIMPLES NACIONAL', () => {
    expect(inferirTipoImposto('INSS+FGTS', 'INSS 112026.pdf')).toBe('INSS');
    expect(inferirTipoImposto('INSS+FGTS', 'DARF 112026.pdf')).toBe('INSS');
    expect(inferirTipoImposto('INSS+FGTS', 'FGTS 112026.pdf')).toBe('FGTS');
    expect(inferirTipoImposto('SIMPLES NACIONAL', 'DAS 112026.pdf')).toBe('Simples Nacional');
    expect(inferirTipoImposto('', 'DARF 112026.pdf')).toBe('DARF');
  });

  it('vincula cliente priorizando drive_pasta_nome antes do nome normalizado', () => {
    const clientes: Cliente[] = [
      {
        id: 'cli-1',
        nome: 'Academia Powersong Ltda',
        drive_pasta_nome: 'POWERSONG',
        cnpj_cpf: '00.000.000/0001-01',
        email: 'fin@powersong.com',
        telefone: '19999990001',
        regime_tributario: 'Simples Nacional',
        status: 'Ativo',
        responsavel: 'Guilherme',
        honorario_mensal: 1800,
        dia_vencimento: 10,
        endereco: 'Rua A',
        created_at: '2026-01-01'
      },
      {
        id: 'cli-2',
        nome: 'Clínica Odonto Saúde S/A',
        cnpj_cpf: '00.000.000/0001-02',
        email: 'fin@clinica.com',
        telefone: '19999990002',
        regime_tributario: 'Lucro Presumido',
        status: 'Ativo',
        responsavel: 'Ygor',
        honorario_mensal: 2400,
        dia_vencimento: 15,
        endereco: 'Rua B',
        created_at: '2026-01-01'
      }
    ];

    expect(vincularClienteAutomatico('POWERSONG', clientes)?.id).toBe('cli-1');
    expect(vincularClienteAutomatico('Clinica Odonto Saude', clientes)?.id).toBe('cli-2');
    expect(vincularClienteAutomatico('Empresa Desconhecida XYZ', clientes)).toBeNull();
  });

  it('localiza tarefa em aberto compatível usando sinônimos de imposto', () => {
    const tarefas: Tarefa[] = [
      {
        id: 'tar-1',
        titulo: 'Apuração e Guia DAS - Simples',
        tipo: 'Recorrente',
        status: 'Pendente',
        prioridade: 'Alta',
        cliente_id: 'cli-1',
        cliente_nome: 'Academia Powersong Ltda',
        responsavel: 'Guilherme',
        data_prazo_legal: '2026-12-20',
        data_prazo_meta: '2026-12-18',
        categoria: 'Fiscal',
        competencia: '11/2026',
        tempo_gasto_minutos: 0,
        created_at: '2026-11-01'
      },
      {
        id: 'tar-2',
        titulo: 'Fechamento DCTFWeb / INSS',
        tipo: 'Recorrente',
        status: 'Em Andamento',
        prioridade: 'Normal',
        cliente_id: 'cli-1',
        cliente_nome: 'Academia Powersong Ltda',
        responsavel: 'Ygor',
        data_prazo_legal: '2026-12-20',
        data_prazo_meta: '2026-12-18',
        categoria: 'Pessoal',
        competencia: '11/2026',
        tempo_gasto_minutos: 0,
        created_at: '2026-11-01'
      }
    ];

    expect(encontrarTarefaCompativel(tarefas, 'cli-1', '11/2026', 'Simples Nacional')?.id).toBe('tar-1');
    expect(encontrarTarefaCompativel(tarefas, 'cli-1', '11/2026', 'INSS')?.id).toBe('tar-2');
    expect(encontrarTarefaCompativel(tarefas, 'cli-1', '09/2026', 'Simples Nacional')).toBeNull();
    expect(inferirTipoImposto('', 'FGTS1126.pdf')).toBe('FGTS');
  });

  it('aplica regra contábil M+1 (guia 11/2026 -> tarefa 12/2026, 12/2026 -> 01/2027, 01/2027 -> 02/2027)', () => {
    expect(calcularMesApuracaoDaCompetencia('11/2026')).toBe('12/2026');
    expect(calcularMesApuracaoDaCompetencia('12/2026')).toBe('01/2027');
    expect(calcularMesApuracaoDaCompetencia('01/2027')).toBe('02/2027');

    // Caso real Amis: existem tarefas abertas em 11/2026 e em 12/2026 — guia ref. 11/2026 DEVE baixar a de 12/2026!
    const tarefasAmis: Tarefa[] = [
      {
        id: 'amis-das-11',
        titulo: 'Apuração Simples Nacional (DAS)',
        tipo: 'Recorrente',
        status: 'Pendente',
        prioridade: 'Alta',
        cliente_id: 'cli-amis',
        cliente_nome: 'Amis',
        responsavel: 'Guilherme',
        data_prazo_legal: '2026-11-20',
        data_prazo_meta: '2026-11-17',
        categoria: 'Fiscal',
        competencia: '11/2026',
        tempo_gasto_minutos: 0,
        created_at: '2026-11-01'
      },
      {
        id: 'amis-das-12',
        titulo: 'Apuração Simples Nacional (DAS)',
        tipo: 'Recorrente',
        status: 'Pendente',
        prioridade: 'Alta',
        cliente_id: 'cli-amis',
        cliente_nome: 'Amis',
        responsavel: 'Guilherme',
        data_prazo_legal: '2026-12-20',
        data_prazo_meta: '2026-12-17',
        categoria: 'Fiscal',
        competencia: '12/2026',
        tempo_gasto_minutos: 0,
        created_at: '2026-12-01'
      },
      {
        id: 'amis-inss-12',
        titulo: 'Guia INSS / DCTFWeb',
        tipo: 'Recorrente',
        status: 'Pendente',
        prioridade: 'Alta',
        cliente_id: 'cli-amis',
        cliente_nome: 'Amis',
        responsavel: 'Ygor',
        data_prazo_legal: '2026-12-20',
        data_prazo_meta: '2026-12-17',
        categoria: 'Pessoal',
        competencia: '12/2026',
        tempo_gasto_minutos: 0,
        created_at: '2026-12-01'
      },
      {
        id: 'amis-das-01-2027',
        titulo: 'Apuração Simples Nacional (DAS)',
        tipo: 'Recorrente',
        status: 'Pendente',
        prioridade: 'Alta',
        cliente_id: 'cli-amis',
        cliente_nome: 'Amis',
        responsavel: 'Guilherme',
        data_prazo_legal: '2027-01-20',
        data_prazo_meta: '2027-01-17',
        categoria: 'Fiscal',
        competencia: '01/2027',
        tempo_gasto_minutos: 0,
        created_at: '2027-01-01'
      }
    ];

    expect(encontrarTarefaCompativel(tarefasAmis, 'cli-amis', '11/2026', 'Simples Nacional')?.id).toBe('amis-das-12');
    expect(encontrarTarefaCompativel(tarefasAmis, 'cli-amis', '11/2026', 'INSS')?.id).toBe('amis-inss-12');
    expect(encontrarTarefaCompativel(tarefasAmis, 'cli-amis', '12/2026', 'Simples Nacional')?.id).toBe('amis-das-01-2027');
  });

  it('casa tarefas com formatos variados de competência (2026-11, 112026, vencimento) e sinônimos amplos (SN, previdenci, INSS+FGTS)', () => {
    const tarefasVariadas: Tarefa[] = [
      {
        id: 'tar-sn',
        titulo: 'Fechamento SN Mensal',
        tipo: 'Recorrente',
        status: 'Pendente',
        prioridade: 'Normal',
        cliente_id: 'cli-x',
        cliente_nome: 'Adega LK',
        responsavel: 'Guilherme',
        data_prazo_legal: '2026-12-20',
        data_prazo_meta: '2026-12-18',
        categoria: 'Fiscal',
        competencia: '2026-11',
        tempo_gasto_minutos: 0,
        created_at: '2026-11-01'
      },
      {
        id: 'tar-combo',
        titulo: 'Envio Guias INSS+FGTS',
        tipo: 'Recorrente',
        status: 'Pendente',
        prioridade: 'Alta',
        cliente_id: 'cli-x',
        cliente_nome: 'Adega LK',
        responsavel: 'Ygor',
        data_prazo_legal: '2026-12-20',
        data_prazo_meta: '2026-12-18',
        categoria: 'Pessoal',
        competencia: '112026',
        tempo_gasto_minutos: 0,
        created_at: '2026-11-01'
      },
      {
        id: 'tar-sem-comp',
        titulo: 'Guia Previdenciária Mensal',
        tipo: 'Recorrente',
        status: 'Pendente',
        prioridade: 'Normal',
        cliente_id: 'cli-y',
        cliente_nome: 'Outro Cliente',
        responsavel: 'Ygor',
        data_prazo_legal: '2026-12-20',
        data_prazo_meta: '2026-12-18',
        categoria: 'Pessoal',
        competencia: '',
        tempo_gasto_minutos: 0,
        created_at: '2026-11-01'
      }
    ];

    expect(encontrarTarefaCompativel(tarefasVariadas, 'cli-x', '11/2026', 'Simples Nacional')?.id).toBe('tar-sn');
    expect(encontrarTarefaCompativel(tarefasVariadas, 'cli-x', '11/2026', 'INSS')?.id).toBe('tar-combo');
    expect(encontrarTarefaCompativel(tarefasVariadas, 'cli-x', '11/2026', 'FGTS')?.id).toBe('tar-combo');
    expect(encontrarTarefaCompativel(tarefasVariadas, 'cli-y', '11/2026', 'INSS')?.id).toBe('tar-sem-comp');
  });

  it('gera link wa.me/55 com mensagem personalizada da guia', () => {
    const url = montarLinkWhatsAppGuia({
      clienteNome: 'Academia Powersong',
      telefone: '(19) 99208-0639',
      tipoImposto: 'Simples Nacional',
      competencia: '11/2026',
      driveFileUrl: 'https://drive.google.com/file/d/abc123/view'
    });

    expect(url).toContain('https://wa.me/5519992080639?text=');
    expect(decodeURIComponent(url || '')).toContain(
      'Olá Academia Powersong, a guia de Simples Nacional ref. 11/2026 já foi apurada e está disponível aqui: https://drive.google.com/file/d/abc123/view'
    );
  });
});
