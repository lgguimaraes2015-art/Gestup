import { describe, it, expect } from 'vitest';
import { DPConfigPontoFuncionario, PontoDiaImportado } from '@/types';
import { apurarCompetenciaFuncionario, apurarDiaCLT } from '../cltEngine';
import { parseCSVTextoPontomais, conciliarColaboradorAutomatico } from '../pontomaisParser';
import { formatarMinutosParaHHMM } from '../timeUtils';

/**
 * Configuração padrão do gabarito real de Horista:
 * - Rotina habitual: 10:00 às 15:55 (355 min)
 * - Pausa automática: 15 min (quando não há batida de intervalo)
 * - Gatilho VR: > 06:00 (360 min)
 */
function criarConfigHoristaGabarito(
  overrides: Partial<DPConfigPontoFuncionario> = {}
): DPConfigPontoFuncionario {
  return {
    tipo_jornada: 'horista_flexivel',
    tipo_remuneracao: 'horista',
    valor_hora: 15,
    divisor_mensal: 180,
    jornada_diaria_minutos: 355, // 05:55
    pausa_padrao_minutos: 15,
    descontar_pausa_sem_batida: true,
    jornada_minima_para_pausa_minutos: 240, // 04:00
    tolerancia_clt_ativa: true,
    horario_habitual_entrada: '10:00',
    horario_habitual_saida: '15:55',
    regra_vr: {
      ativo: true,
      gatilho_minutos: 360, // > 06:00
      base_calculo: 'bruto',
      aplicar_tolerancia_clt_vr: false,
      valor_unitario: 25
    },
    regra_he: {
      percentual_he_1: 50,
      percentual_he_2: 100,
      domingo_he_100: true,
      feriado_he_100: true
    },
    adicional_noturno: {
      ativo: true,
      percentual: 20,
      inicio_minutos: 1320, // 22:00
      fim_minutos: 300, // 05:00
      reducao_hora_noturna: true,
      prorrogacao_pos_05h: true
    },
    ...overrides
  };
}

function criarDia(
  data: string,
  batidas: string[],
  pontomaisOverrides: Partial<PontoDiaImportado['pontomais_original']> = {}
): PontoDiaImportado {
  return {
    data,
    batidas_originais: batidas,
    pontomais_original: {
      intervalo_min: 0,
      faltantes_min: 0,
      normais_min: 0,
      he_50_min: 0,
      he_100_min: 0,
      noturno_min: 0,
      ...pontomaisOverrides
    }
  };
}

describe('Motor Determinístico CLT — Gabarito Real de Horistas (Fase 4)', () => {
  it('Cenário 1 — Dia normal com hora extra e VR: 10:02 às 17:01 (Bruto 06:59 / Líquido 06:44) deve gerar HE 50% e VR', () => {
    const config = criarConfigHoristaGabarito();
    const dia = criarDia('2026-11-18', ['10:02', '17:01']); // Quarta-feira normal

    const { apurado } = apurarDiaCLT({ dia, config });

    expect(apurado.batida_impar).toBe(false);
    expect(apurado.tempo_bruto_min).toBe(419); // 06:59
    expect(formatarMinutosParaHHMM(apurado.tempo_bruto_min)).toBe('06:59');
    expect(apurado.pausa_descontada_min).toBe(15);
    expect(apurado.tempo_liquido_min).toBe(404); // 06:44
    expect(formatarMinutosParaHHMM(apurado.tempo_liquido_min)).toBe('06:44');

    expect(apurado.horas_normais_min).toBe(355); // 05:55
    expect(apurado.he_50_min).toBe(49); // 06:44 - 05:55 = 00:49
    expect(apurado.he_100_min).toBe(0);
    expect(apurado.faltas_min).toBe(0);
    expect(apurado.vr_devido).toBe(true);
  });

  it('Cenário 2 — Feriado trabalhado (20/11 Consciência Negra): 10:02 às 16:30 -> 100% em HE 100% e gera VR', () => {
    const config = criarConfigHoristaGabarito();
    const dia = criarDia('2026-11-20', ['10:02', '16:30']); // Feriado Nacional 20/11

    const { apurado } = apurarDiaCLT({ dia, config });

    expect(apurado.eh_feriado).toBe(true);
    expect(apurado.feriado_nome).toContain('Consciência Negra');
    expect(apurado.tempo_bruto_min).toBe(388); // 06:28
    expect(apurado.pausa_descontada_min).toBe(15);
    expect(apurado.tempo_liquido_min).toBe(373); // 06:13

    expect(apurado.horas_normais_min).toBe(0);
    expect(apurado.he_50_min).toBe(0);
    expect(apurado.he_100_min).toBe(373); // Todas as horas líquidas em HE 100%
    expect(apurado.faltas_min).toBe(0);
    expect(apurado.vr_devido).toBe(true);
    expect(apurado.alertas.some(a => a.codigo === 'FERIADO_TRABALHADO')).toBe(true);
  });

  it('Cenário 3 — Horário combinado (bug do Pontomais): 13:16 às 18:28 (Bruto 05:12) NÃO gera HE 100%, NÃO gera falta e NÃO gera VR', () => {
    const config = criarConfigHoristaGabarito();
    // Simula o Pontomais lançando falta (3h16) e HE 100% (2h33) indevidas por grade fixa!
    const dia = criarDia('2026-11-19', ['13:16', '18:28'], {
      faltantes_min: 196,
      he_100_min: 153,
      normais_min: 159
    });

    const { apurado } = apurarDiaCLT({ dia, config });

    expect(apurado.tempo_bruto_min).toBe(312); // 05:12
    expect(formatarMinutosParaHHMM(apurado.tempo_bruto_min)).toBe('05:12');
    expect(apurado.pausa_descontada_min).toBe(15);
    expect(apurado.tempo_liquido_min).toBe(297); // 04:57

    // Prevalência da batida real no Horista Flexível:
    expect(apurado.horas_normais_min).toBe(297);
    expect(apurado.he_50_min).toBe(0);
    expect(apurado.he_100_min).toBe(0);
    expect(apurado.faltas_min).toBe(0);
    expect(apurado.vr_devido).toBe(false);

    // Deve sinalizar alerta amarelo de Horário Combinado + Divergência Corrigida vs Pontomais
    expect(apurado.alertas.some(a => a.codigo === 'HORARIO_COMBINADO')).toBe(true);
    expect(apurado.divergencia_pontomais).toBe(true);
  });

  it('Cenário 4 — Caso limite de tolerância: 09:57 às 16:00 (Bruto 06:03 / Líquido 05:48) varia corretamente por base (Bruto vs Líquido) e tolerância CLT', () => {
    const dia = criarDia('2026-11-17', ['09:57', '16:00']);

    // 4A. Base Bruto SEM tolerância CLT no VR -> 06:03 > 06:00 => PAGA VR
    const cfgBrutoSemTol = criarConfigHoristaGabarito({
      regra_vr: {
        ativo: true,
        gatilho_minutos: 360,
        base_calculo: 'bruto',
        aplicar_tolerancia_clt_vr: false,
        valor_unitario: 25
      }
    });
    const res4A = apurarDiaCLT({ dia, config: cfgBrutoSemTol }).apurado;
    expect(res4A.tempo_bruto_min).toBe(363); // 06:03
    expect(res4A.tempo_liquido_min).toBe(348); // 05:48
    expect(res4A.vr_devido).toBe(true);
    expect(res4A.alertas.some(a => a.codigo === 'CASO_LIMITE_VR')).toBe(true);

    // 4B. Base Bruto COM tolerância CLT no VR -> excesso de 3 min <= 10 min => NÃO PAGA VR
    const cfgBrutoComTol = criarConfigHoristaGabarito({
      regra_vr: {
        ativo: true,
        gatilho_minutos: 360,
        base_calculo: 'bruto',
        aplicar_tolerancia_clt_vr: true,
        valor_unitario: 25
      }
    });
    const res4B = apurarDiaCLT({ dia, config: cfgBrutoComTol }).apurado;
    expect(res4B.vr_devido).toBe(false);

    // 4C. Base Líquido -> 05:48 <= 06:00 => NÃO PAGA VR
    const cfgLiquido = criarConfigHoristaGabarito({
      regra_vr: {
        ativo: true,
        gatilho_minutos: 360,
        base_calculo: 'liquido',
        aplicar_tolerancia_clt_vr: false,
        valor_unitario: 25
      }
    });
    const res4C = apurarDiaCLT({ dia, config: cfgLiquido }).apurado;
    expect(res4C.vr_devido).toBe(false);
  });
});

describe('Travas de Segurança CLT, Adicional Noturno e Parser Pontomais', () => {
  it('Detecta batida ímpar como erro crítico e bloqueia cálculo automático do dia', () => {
    const config = criarConfigHoristaGabarito();
    const dia = criarDia('2026-11-16', ['10:00']);
    const { apurado } = apurarDiaCLT({ dia, config });

    expect(apurado.batida_impar).toBe(true);
    expect(apurado.tempo_liquido_min).toBe(0);
    expect(apurado.alertas.some(a => a.nivel === 'critico' && a.codigo === 'BATIDA_IMPAR')).toBe(true);
  });

  it('Detecta interjornada inferior a 11h entre dias consecutivos (Art. 66 CLT)', () => {
    const config = criarConfigHoristaGabarito();
    const { diasApurados, resumo } = apurarCompetenciaFuncionario({
      config,
      diasImportados: [
        criarDia('2026-11-16', ['15:00', '23:30']),
        criarDia('2026-11-17', ['08:30', '14:30']) // Apenas 09:00 de intervalo (< 11:00)
      ]
    });

    expect(diasApurados[1].interjornada_anterior_min).toBe(540); // 09:00
    expect(diasApurados[1].alertas.some(a => a.codigo === 'INTERJORNADA_CURTA')).toBe(true);
    expect(resumo.qtd_alertas_criticos).toBeGreaterThanOrEqual(1);
  });

  it('Calcula adicional noturno 22h–05h com redução da hora noturna (52m30s)', () => {
    const config = criarConfigHoristaGabarito({
      jornada_diaria_minutos: 420,
      pausa_padrao_minutos: 60
    });
    // Trabalhou de 22:00 às 05:00 com 1h de pausa batida (01:00 às 02:00) -> 6h relógio noturno = 360 min
    // Com redução 52m30s (360 * 60 / 52.5) = 411 min computados (06:51)
    const dia = criarDia('2026-11-18', ['22:00', '01:00', '02:00', '05:00']);
    const { apurado } = apurarDiaCLT({ dia, config });

    expect(apurado.pausa_descontada_min).toBe(60);
    expect(apurado.origem_pausa).toBe('batida');
    expect(apurado.adicional_noturno_relogio_min).toBe(360);
    expect(apurado.adicional_noturno_min).toBe(411);
  });

  it('Faz parse robusto de CSV do Pontomais em lote (2 colaboradores) e concilia nomes', () => {
    const csvPontomais = [
      'Relatório de Jornada - Pontomais',
      'Período: 01/11/2026 a 30/11/2026',
      'Colaborador: Samira da Silva dos Santos',
      'Data;1ª Entrada;1ª Saída;H. intervalo;H. faltantes;Horas normais;Horas extras fator 1 (50%);Horas extras fator 2 (100%);Adicional noturno',
      '18/11/2026;10:02;17:01;00:15;00:00;05:55;00:49;00:00;00:00',
      '20/11/2026;10:02;16:30;00:15;00:00;00:00;00:00;06:13;00:00',
      '',
      'Colaborador: João Pedro Oliveira',
      'Data;1ª Entrada;1ª Saída;H. intervalo;H. faltantes;Horas normais;Horas extras fator 1 (50%);Horas extras fator 2 (100%);Adicional noturno',
      '19/11/2026;13:16;18:28;00:15;03:16;02:39;00:00;02:33;00:00'
    ].join('\n');

    const res = parseCSVTextoPontomais(csvPontomais);
    expect(res.sucesso).toBe(true);
    expect(res.colaboradores).toHaveLength(2);
    expect(res.periodoDetectado?.competencia).toBe('11/2026');
    expect(res.colaboradores[0].dias).toHaveLength(2);
    expect(res.colaboradores[1].dias[0].pontomais_original.he_100_min).toBe(153);

    const match = conciliarColaboradorAutomatico('Samira Silva', [
      {
        id: 'f1',
        empresa_id: 'e1',
        nome_completo: 'Samira da Silva dos Santos',
        cpf: '000',
        cargo: 'Atendente',
        salario_base: 1800,
        tipo_contrato: 'CLT',
        jornada_trabalho: '6h',
        data_admissao: '2026-11-01',
        status: 'Ativo'
      }
    ]);
    expect(match?.funcionarioId).toBe('f1');
  });
});
