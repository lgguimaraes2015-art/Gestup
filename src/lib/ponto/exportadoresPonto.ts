import { jsPDF } from 'jspdf';
import * as XLSX from 'xlsx';
import {
  Cliente,
  DPFechamentoPonto,
  DPFuncionario,
  PontoApuracaoFuncionario
} from '@/types';
import {
  formatarDataBR,
  formatarMinutosParaHHMM,
  obterLabelEscalaPonto,
  obterNomeDiaSemanaCurto
} from './timeUtils';

const fmtBRL = (v: number) =>
  `R$ ${(Number(v) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/**
 * Gera Relatório Oficial de Conferência de Ponto em PDF (A4) para envio ao cliente ou arquivo interno.
 */
export function exportarRelatorioPontoPDF(params: {
  fechamento: DPFechamentoPonto;
  apuracao: PontoApuracaoFuncionario;
  empresa?: Cliente;
  funcionario?: DPFuncionario;
}) {
  const { fechamento, apuracao, empresa, funcionario } = params;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 12;
  const contentWidth = pageWidth - margin * 2;
  let y = 14;

  // 1. Cabeçalho institucional
  doc.setFillColor(15, 23, 42); // slate-900
  doc.roundedRect(margin, y, contentWidth, 24, 3, 3, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('fin.up Consultoria  |  Relatório de Conferência de Ponto (CLT)', margin + 5, y + 9);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(148, 163, 184);
  doc.text(
    `Competência: ${fechamento.competencia}  •  Status: ${fechamento.status}  •  Emitido em ${new Date().toLocaleDateString('pt-BR')}`,
    margin + 5,
    y + 15.5
  );
  doc.text(
    `Empresa: ${empresa?.nome || fechamento.empresa_nome}  ${empresa?.cnpj_cpf ? `(${empresa.cnpj_cpf})` : ''}`,
    margin + 5,
    y + 20.5
  );
  y += 29;

  // 2. Bloco de Dados do Colaborador e Regras Aplicadas
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(margin, y, contentWidth, 23, 2, 2, 'FD');

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text(`Colaborador: ${apuracao.funcionario_nome}`, margin + 4, y + 6);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  const cargoTxt = funcionario?.cargo || 'Não informado';
  const cpfTxt = funcionario?.cpf || '-';
  doc.text(`Cargo: ${cargoTxt}   |   CPF: ${cpfTxt}   |   Valor-Hora Base: ${fmtBRL(apuracao.resumo.valor_hora_base)}`, margin + 4, y + 11.5);

  const cfg = apuracao.config_aplicada;
  const regraJornada = obterLabelEscalaPonto(cfg.escala_tipo);
  const regraVr = cfg.regra_vr.ativo
    ? `VR > ${formatarMinutosParaHHMM(cfg.regra_vr.gatilho_minutos)} (${cfg.regra_vr.base_calculo === 'bruto' ? 'Bruto' : 'Líquido'}${cfg.regra_vr.aplicar_tolerancia_clt_vr ? ' c/ Tol. CLT' : ''}) • ${fmtBRL(cfg.regra_vr.valor_unitario)}`
    : 'VR Desativado';
  doc.text(
    `Escala: ${regraJornada}  |  Meta: ${formatarMinutosParaHHMM(cfg.jornada_diaria_minutos)}  |  Folgas: ${cfg.folgas_minimas_semana ?? 1}/sem  |  Pausa: ${cfg.pausa_padrao_minutos} min`,
    margin + 4,
    y + 16.5
  );
  doc.text(
    `Benefício VR: ${regraVr}  |  HE: ${cfg.regra_he.percentual_he_1}% / ${cfg.regra_he.percentual_he_2}%  |  Tol. CLT: ${cfg.tolerancia_clt_ativa ? 'Ativa' : 'Inativa'}`,
    margin + 4,
    y + 21
  );
  y += 27;

  // 3. Tabela Dia a Dia
  const colHeaders = [
    { label: 'Data', x: margin + 2 },
    { label: 'Batidas', x: margin + 24 },
    { label: 'Bruto', x: margin + 62 },
    { label: 'Pausa', x: margin + 75 },
    { label: 'Líq.', x: margin + 88 },
    { label: 'Normal', x: margin + 101 },
    { label: 'HE 50', x: margin + 115 },
    { label: 'HE 100', x: margin + 128 },
    { label: 'Not.', x: margin + 142 },
    { label: 'VR', x: margin + 153 },
    { label: 'Obs / Status', x: margin + 162 }
  ];

  const desenharCabecalhoTabela = () => {
    doc.setFillColor(15, 23, 42);
    doc.rect(margin, y, contentWidth, 6.5, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    for (const h of colHeaders) {
      doc.text(h.label, h.x, y + 4.5);
    }
    y += 7;
  };

  desenharCabecalhoTabela();

  const mapaImportados = new Map(apuracao.dias_importados.map(d => [d.data, d]));

  apuracao.dias_apurados.forEach((dia, idx) => {
    if (y > 270) {
      doc.addPage();
      y = 14;
      desenharCabecalhoTabela();
    }

    const imp = mapaImportados.get(dia.data);
    if (idx % 2 === 1) {
      doc.setFillColor(248, 250, 252);
      doc.rect(margin, y - 0.5, contentWidth, 5.8, 'F');
    }

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(30, 41, 59);

    const dataLabel = `${formatarDataBR(dia.data).slice(0, 5)} ${obterNomeDiaSemanaCurto(dia.data)}`;
    const batidasTxt = dia.batidas_efetivas.length > 0 ? dia.batidas_efetivas.join(' - ') : 'Folga / S/ Bat.';

    doc.text(dataLabel, colHeaders[0].x, y + 3.5);
    doc.text(batidasTxt.slice(0, 25), colHeaders[1].x, y + 3.5);
    doc.text(formatarMinutosParaHHMM(dia.tempo_bruto_min), colHeaders[2].x, y + 3.5);
    doc.text(formatarMinutosParaHHMM(dia.pausa_descontada_min), colHeaders[3].x, y + 3.5);
    doc.text(formatarMinutosParaHHMM(dia.tempo_liquido_min), colHeaders[4].x, y + 3.5);
    doc.text(formatarMinutosParaHHMM(dia.horas_normais_min), colHeaders[5].x, y + 3.5);
    doc.text(formatarMinutosParaHHMM(dia.he_50_min), colHeaders[6].x, y + 3.5);
    doc.text(formatarMinutosParaHHMM(dia.he_100_min), colHeaders[7].x, y + 3.5);
    doc.text(formatarMinutosParaHHMM(dia.adicional_noturno_min), colHeaders[8].x, y + 3.5);

    if (dia.vr_devido) {
      doc.setTextColor(0, 150, 68);
      doc.setFont('helvetica', 'bold');
      doc.text('SIM', colHeaders[9].x, y + 3.5);
    } else {
      doc.setTextColor(148, 163, 184);
      doc.text('Não', colHeaders[9].x, y + 3.5);
    }

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    const obsPartes: string[] = [];
    if (dia.eh_feriado) obsPartes.push('Feriado');
    if (dia.batida_impar) obsPartes.push('ERRO Bat. Ímpar');
    if (imp?.ajuste_manual) obsPartes.push(`Ajuste: ${imp.ajuste_manual.justificativa}`);
    else if (dia.divergencia_pontomais) obsPartes.push('Corrigido CLT');
    const obsFinal = obsPartes.join('; ');
    doc.text(obsFinal.length > 22 ? obsFinal.slice(0, 22) + '...' : obsFinal || '-', colHeaders[10].x, y + 3.5);

    y += 5.8;
  });

  // 4. Quadro de Totais & Prévia Financeira
  if (y > 215) {
    doc.addPage();
    y = 16;
  }
  y += 4;
  const r = apuracao.resumo;
  const temIntrajornadaSuprimida = (r.total_intrajornada_suprimida_min || 0) > 0;
  const alturaBox = temIntrajornadaSuprimida ? 46 : 40;
  doc.setFillColor(235, 242, 255);
  doc.setDrawColor(191, 219, 254);
  doc.roundedRect(margin, y, contentWidth, alturaBox, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(0, 82, 204);
  doc.text('RESUMO CONSOLIDADO DA COMPETÊNCIA & PRÉVIA FINANCEIRA ESTIMADA', margin + 4, y + 6);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(15, 23, 42);
  doc.text(
    `Horas Normais: ${formatarMinutosParaHHMM(r.total_normais_min)} (${fmtBRL(r.valor_normais)})`,
    margin + 4,
    y + 12.5
  );
  doc.text(
    `HE ${cfg.regra_he.percentual_he_1}%: ${formatarMinutosParaHHMM(r.total_he_50_min)} (${fmtBRL(r.valor_he_50)})`,
    margin + 72,
    y + 12.5
  );
  doc.text(
    `HE ${cfg.regra_he.percentual_he_2}%: ${formatarMinutosParaHHMM(r.total_he_100_min)} (${fmtBRL(r.valor_he_100)})`,
    margin + 132,
    y + 12.5
  );

  doc.text(
    `Adic. Noturno: ${formatarMinutosParaHHMM(r.total_noturno_min)} (${fmtBRL(r.valor_noturno)})`,
    margin + 4,
    y + 18.5
  );
  doc.text(
    `Faltas/Atrasos: ${formatarMinutosParaHHMM(r.total_faltas_min)} (-${fmtBRL(r.valor_desconto_faltas)})`,
    margin + 72,
    y + 18.5
  );
  doc.text(
    `Vales-Refeição: ${r.total_vrs} un. (${fmtBRL(r.valor_vr_total)})`,
    margin + 132,
    y + 18.5
  );

  doc.text(
    `DSR Horista (Lei 605/49): ${fmtBRL(r.valor_dsr_normais || 0)}`,
    margin + 4,
    y + 24.5
  );
  doc.text(
    `Reflexo DSR HE/Not. (Súm. 172): ${fmtBRL(r.valor_dsr_reflexo || 0)}`,
    margin + 72,
    y + 24.5
  );
  doc.text(
    `Dom. Folgados/Trab.: ${r.domingos_folgados_mes ?? '-'} / ${r.domingos_trabalhados_mes ?? '-'}`,
    margin + 132,
    y + 24.5
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(0, 150, 68);
  doc.text(
    `Prévia Total Estimada (Horas + DSR + Adicionais + VR - Faltas): ${fmtBRL(r.valor_total_estimado)}`,
    margin + 4,
    y + 33
  );

  if (temIntrajornadaSuprimida) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(185, 28, 28);
    doc.text(
      `ALERTA PASSIVO (Art. 71 §4º CLT — informativo, fora do total): Intrajornada suprimida ${formatarMinutosParaHHMM(r.total_intrajornada_suprimida_min || 0)} | Indenização est. (+50%): ${fmtBRL(r.passivo_intrajornada_estimado || 0)}`,
      margin + 4,
      y + 41
    );
  }
  y += alturaBox + 6;

  // 5. Log de Ajustes Manuais Auditáveis (se houver)
  const ajustes = apuracao.dias_importados.filter(d => d.ajuste_manual);
  if (ajustes.length > 0) {
    if (y > 245) {
      doc.addPage();
      y = 16;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    doc.text(`AJUSTES MANUAIS AUDITÁVEIS REGISTRADOS (${ajustes.length}):`, margin, y);
    y += 4.5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(71, 85, 105);
    for (const d of ajustes) {
      if (y > 272) {
        doc.addPage();
        y = 16;
      }
      const aj = d.ajuste_manual!;
      const line = `• ${formatarDataBR(d.data)} — ${aj.justificativa} (por ${aj.alterado_por})`;
      doc.text(line.slice(0, 115), margin + 2, y);
      y += 4;
    }
    y += 4;
  }

  // 6. Assinaturas
  if (y > 250) {
    doc.addPage();
    y = 20;
  }
  y += 12;
  const colW = contentWidth / 2 - 8;
  doc.setDrawColor(148, 163, 184);
  doc.line(margin, y, margin + colW, y);
  doc.line(margin + colW + 16, y, margin + contentWidth, y);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(30, 41, 59);
  doc.text(`Conferência / Empregador (${empresa?.nome || fechamento.empresa_nome})`, margin, y + 4.5);
  doc.text(`Colaborador(a): ${apuracao.funcionario_nome}`, margin + colW + 16, y + 4.5);

  const nomeArq = `Fechamento_Ponto_${apuracao.funcionario_nome.replace(/[^a-zA-Z0-9]/g, '_')}_${fechamento.competencia.replace('/', '_')}.pdf`;
  doc.save(nomeArq);
}

/**
 * Exporta planilha Excel (.xlsx) pronta para folha de pagamento com:
 * - Aba 1: Resumo Folha (1 linha por funcionário com horas e valores estimados)
 * - Aba 2: Analítico Dia a Dia (todas as marcações, Pontomais × Motor CLT, VR e justificativas)
 */
export function exportarFechamentoPontoExcel(fechamento: DPFechamentoPonto) {
  const wb = XLSX.utils.book_new();

  // Aba 1: Resumo consolidado por funcionário
  const linhasResumo = fechamento.apuracoes.map(ap => ({
    Empresa: fechamento.empresa_nome,
    Competência: fechamento.competencia,
    Status: fechamento.status,
    Colaborador: ap.funcionario_nome,
    'Escala CLT': obterLabelEscalaPonto(ap.config_aplicada.escala_tipo),
    'Dias Trabalhados': ap.resumo.total_dias_trabalhados,
    'Dom. Folgados': ap.resumo.domingos_folgados_mes ?? 0,
    'Dom. Trabalhados': ap.resumo.domingos_trabalhados_mes ?? 0,
    'Valor-Hora (R$)': ap.resumo.valor_hora_base,
    'Horas Normais': formatarMinutosParaHHMM(ap.resumo.total_normais_min),
    'HE 50%': formatarMinutosParaHHMM(ap.resumo.total_he_50_min),
    'HE 100%': formatarMinutosParaHHMM(ap.resumo.total_he_100_min),
    'Adicional Noturno': formatarMinutosParaHHMM(ap.resumo.total_noturno_min),
    'Faltas / Atrasos': formatarMinutosParaHHMM(ap.resumo.total_faltas_min),
    'Intrajornada Suprimida': formatarMinutosParaHHMM(ap.resumo.total_intrajornada_suprimida_min || 0),
    'Qtd VRs': ap.resumo.total_vrs,
    'Vlr Normais (R$)': ap.resumo.valor_normais,
    'DSR Horista (R$)': ap.resumo.valor_dsr_normais || 0,
    'Vlr HE 50% (R$)': ap.resumo.valor_he_50,
    'Vlr HE 100% (R$)': ap.resumo.valor_he_100,
    'Vlr Noturno (R$)': ap.resumo.valor_noturno,
    'Reflexo DSR HE/Not. (R$)': ap.resumo.valor_dsr_reflexo || 0,
    'Desc. Faltas (R$)': ap.resumo.valor_desconto_faltas,
    'Vlr VR Total (R$)': ap.resumo.valor_vr_total,
    'Total Estimado (R$)': ap.resumo.valor_total_estimado,
    'Passivo Intrajornada Est. (R$)': ap.resumo.passivo_intrajornada_estimado || 0,
    'Alertas Críticos': ap.resumo.qtd_alertas_criticos,
    'Divergências Pontomais Corrigidas': ap.resumo.qtd_divergencias_pontomais
  }));

  const wsResumo = XLSX.utils.json_to_sheet(linhasResumo);
  wsResumo['!cols'] = [
    { wch: 24 }, { wch: 12 }, { wch: 14 }, { wch: 28 }, { wch: 30 },
    { wch: 14 }, { wch: 13 }, { wch: 15 }, { wch: 14 }, { wch: 13 },
    { wch: 10 }, { wch: 10 }, { wch: 16 }, { wch: 15 }, { wch: 20 },
    { wch: 9 }, { wch: 15 }, { wch: 15 }, { wch: 14 }, { wch: 14 },
    { wch: 14 }, { wch: 20 }, { wch: 15 }, { wch: 15 }, { wch: 18 },
    { wch: 24 }, { wch: 14 }, { wch: 24 }
  ];
  XLSX.utils.book_append_sheet(wb, wsResumo, 'Resumo Folha');

  // Aba 2: Analítico dia a dia
  const linhasAnalitico: Record<string, string | number>[] = [];
  for (const ap of fechamento.apuracoes) {
    const mapaImp = new Map(ap.dias_importados.map(d => [d.data, d]));
    for (const d of ap.dias_apurados) {
      const imp = mapaImp.get(d.data);
      const statusEscalaLabel =
        d.status_auditoria_escala === 'folga_trabalhada_pendente'
          ? 'Pendente validação: Trabalhou na folga'
          : d.status_auditoria_escala === 'folga_trabalhada_confirmada'
          ? `Confirmado (${d.validado_por || 'Gestor'}): Trabalhou na folga`
          : d.status_auditoria_escala === 'folga_trocada_origem'
          ? `Folga trocada p/ ${d.folga_trocada_relacionada_data ? formatarDataBR(d.folga_trocada_relacionada_data) : '-'} (${d.validado_por || 'Gestor'})`
          : d.status_auditoria_escala === 'folga_trocada_destino'
          ? `Folga compensada (troca de ${d.folga_trocada_relacionada_data ? formatarDataBR(d.folga_trocada_relacionada_data) : '-'})`
          : d.status_auditoria_escala === 'falta_pendente_validacao'
          ? 'Pendente validação: Falta em dia TRABALHA (risco DSR)'
          : d.status_auditoria_escala === 'falta_injustificada_dsr'
          ? `Confirmado (${d.validado_por || 'Gestor'}): Falta Injustificada — PERDA DSR`
          : d.status_auditoria_escala === 'falta_justificada'
          ? `Justificada / Atestado (${d.validado_por || 'Gestor'})`
          : 'Conforme escala';
      linhasAnalitico.push({
        Colaborador: ap.funcionario_nome,
        Data: formatarDataBR(d.data),
        'Dia Sem.': obterNomeDiaSemanaCurto(d.data),
        'Semana Ciclo': d.semana_ciclo_label || '-',
        'Previsto Escala': d.previsto_escala === 'folga' ? 'FOLGA' : d.previsto_escala === 'trabalho' ? 'TRABALHA' : '-',
        'Meta Dia': formatarMinutosParaHHMM(d.meta_dia_min || 0),
        'Auditoria Escala / Gestor': statusEscalaLabel,
        Feriado: d.eh_feriado ? (d.feriado_nome || 'Sim') : 'Não',
        Batidas: d.batidas_efetivas.join(' | ') || '-',
        Bruto: formatarMinutosParaHHMM(d.tempo_bruto_min),
        Pausa: formatarMinutosParaHHMM(d.pausa_descontada_min),
        'Origem Pausa': d.origem_pausa,
        Líquido: formatarMinutosParaHHMM(d.tempo_liquido_min),
        'Motor Normais': formatarMinutosParaHHMM(d.horas_normais_min),
        'Motor HE 50%': formatarMinutosParaHHMM(d.he_50_min),
        'Motor HE 100%': formatarMinutosParaHHMM(d.he_100_min),
        'Motor Noturno': formatarMinutosParaHHMM(d.adicional_noturno_min),
        'Motor Faltas': formatarMinutosParaHHMM(d.faltas_min),
        'Pontomais HE 50%': formatarMinutosParaHHMM(imp?.pontomais_original.he_50_min || 0),
        'Pontomais HE 100%': formatarMinutosParaHHMM(imp?.pontomais_original.he_100_min || 0),
        'Pontomais Faltas': formatarMinutosParaHHMM(imp?.pontomais_original.faltantes_min || 0),
        'VR Devido': d.vr_devido ? 'SIM' : 'NÃO',
        'Motivo VR': d.vr_motivo,
        Alertas: d.alertas.map(a => `[${a.nivel.toUpperCase()}] ${a.titulo}`).join(' ; ') || '-',
        'Ajuste Manual / Justificativa': imp?.ajuste_manual
          ? `${imp.ajuste_manual.justificativa} (${imp.ajuste_manual.alterado_por})`
          : '-'
      });
    }
  }

  const wsAnalitico = XLSX.utils.json_to_sheet(linhasAnalitico);
  wsAnalitico['!cols'] = [
    { wch: 26 }, { wch: 12 }, { wch: 9 }, { wch: 12 }, { wch: 14 }, { wch: 10 }, { wch: 38 },
    { wch: 22 }, { wch: 24 }, { wch: 9 }, { wch: 9 }, { wch: 12 }, { wch: 9 }, { wch: 13 },
    { wch: 12 }, { wch: 12 }, { wch: 13 }, { wch: 12 }, { wch: 15 }, { wch: 15 }, { wch: 15 },
    { wch: 10 }, { wch: 36 }, { wch: 42 }, { wch: 36 }
  ];
  XLSX.utils.book_append_sheet(wb, wsAnalitico, 'Analitico Dia a Dia');

  const nomeArquivo = `Fechamento_Ponto_${fechamento.empresa_nome.replace(/[^a-zA-Z0-9]/g, '_')}_${fechamento.competencia.replace('/', '_')}.xlsx`;
  XLSX.writeFile(wb, nomeArquivo);
}

/**
 * Gera Relatório Dedicado de AUDITORIA DE ESCALA & PONTO (PDF A4) destacando:
 * - Faltas em dia previsto como TRABALHA (com aviso de perda de DSR — Art. 6º Lei 605/49)
 * - Trabalhos em dia previsto como FOLGA (com validação do gestor: confirmada HE vs. folga trocada + data destino)
 * - Divergências Pontomais corrigidas, adicional noturno pós-22h e mapa semanal de folgas
 */
export function exportarRelatorioAuditoriaEscalaPDF(params: {
  fechamento: DPFechamentoPonto;
  apuracao: PontoApuracaoFuncionario;
  empresa?: Cliente;
  funcionario?: DPFuncionario;
}) {
  const { fechamento, apuracao, empresa, funcionario } = params;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 12;
  const contentWidth = pageWidth - margin * 2;
  let y = 14;

  // 1. Cabeçalho Institucional de Auditoria
  doc.setFillColor(15, 23, 42);
  doc.roundedRect(margin, y, contentWidth, 25, 3, 3, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12.5);
  doc.text('fin.up Consultoria  |  Relatório de Auditoria de Escala & Ponto (CLT)', margin + 5, y + 9);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(148, 163, 184);
  doc.text(
    `Empresa: ${empresa?.nome || fechamento.empresa_nome}  •  Competência: ${fechamento.competencia}  •  Emitido em ${new Date().toLocaleDateString('pt-BR')}`,
    margin + 5,
    y + 15.5
  );
  doc.text(
    `Colaborador(a): ${apuracao.funcionario_nome} (${funcionario?.cargo || 'DP'})  •  Escala: ${obterLabelEscalaPonto(apuracao.config_aplicada.escala_tipo)}`,
    margin + 5,
    y + 21
  );
  y += 30;

  // 2. Resumo da Escala Cíclica & Validações do Gestor
  const cfg = apuracao.config_aplicada;
  const r = apuracao.resumo;
  const pendencias = r.qtd_pendencias_gestor || 0;

  doc.setFillColor(pendencias > 0 ? 254 : 236, pendencias > 0 ? 243 : 253, pendencias > 0 ? 199 : 245);
  doc.setDrawColor(pendencias > 0 ? 245 : 16, pendencias > 0 ? 158 : 185, pendencias > 0 ? 11 : 129);
  doc.roundedRect(margin, y, contentWidth, 18, 2, 2, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text(
    pendencias > 0
      ? `ATENÇÃO: ${pendencias} ocorrência(s) ainda aguardam validação do gestor antes do fechamento definitivo.`
      : 'AUDITORIA VALIDADA: Todas as ocorrências de folga trabalhada e faltas foram conferidas pelo gestor.',
    margin + 4,
    y + 6.5
  );
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(51, 65, 85);
  const cicloInfo = cfg.ciclo_escala?.ativo
    ? `Ciclo contínuo: ${cfg.ciclo_escala.nome || '4 Semanas A–D'} (Início Sem A: ${formatarDataBR(cfg.ciclo_escala.data_inicio_semana_a)})  |  Pausa padrão: ${cfg.pausa_padrao_minutos} min`
    : `Meta diária: ${formatarMinutosParaHHMM(cfg.jornada_diaria_minutos)}  |  Folgas/sem: ${cfg.folgas_minimas_semana ?? 1}  |  Pausa padrão: ${cfg.pausa_padrao_minutos} min`;
  doc.text(cicloInfo, margin + 4, y + 12.5);
  y += 23;

  // 3. Quadro de Faltas em Dia de TRABALHA (Aviso de Perda de DSR — Art. 6º Lei 605/49)
  const ocorrenciasFaltas = apuracao.dias_apurados.filter(
    d =>
      d.status_auditoria_escala === 'falta_pendente_validacao' ||
      d.status_auditoria_escala === 'falta_injustificada_dsr' ||
      d.status_auditoria_escala === 'falta_justificada' ||
      d.status_auditoria_escala === 'folga_trocada_destino'
  );

  const garantirEspaco = (alturaMin: number) => {
    if (y + alturaMin > 272) {
      doc.addPage();
      y = 16;
    }
  };

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(185, 28, 28);
  doc.text(`1. FALTAS EM DIAS PREVISTOS COMO "TRABALHA" & IMPACTO DE DSR (${ocorrenciasFaltas.length})`, margin, y);
  y += 5;

  if (ocorrenciasFaltas.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(21, 128, 61);
    doc.text('✓ Nenhuma falta em dia previsto de trabalho nesta competência.', margin + 2, y);
    y += 7;
  } else {
    for (const d of ocorrenciasFaltas) {
      garantirEspaco(11);
      const statusTxt =
        d.status_auditoria_escala === 'falta_injustificada_dsr'
          ? `FALTA INJUSTIFICADA CONFIRMADA (${d.validado_por || 'Gestor'}) — PERDA DE DSR (Art. 6º Lei 605/49)`
          : d.status_auditoria_escala === 'falta_justificada'
          ? `Falta Justificada / Atestado (${d.validado_por || 'Gestor'}) — DSR preservado`
          : d.status_auditoria_escala === 'folga_trocada_destino'
          ? `Compensada por Troca de Folga (trabalhou em ${d.folga_trocada_relacionada_data ? formatarDataBR(d.folga_trocada_relacionada_data) : '-'}) — DSR preservado`
          : 'PENDENTE DE VALIDAÇÃO DO GESTOR — Risco de perda de DSR (Art. 6º Lei 605/49)';

      doc.setFillColor(254, 242, 242);
      doc.setDrawColor(254, 202, 202);
      doc.roundedRect(margin, y - 1, contentWidth, 9.5, 1.5, 1.5, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.6);
      doc.setTextColor(15, 23, 42);
      doc.text(
        `${formatarDataBR(d.data)} (${obterNomeDiaSemanaCurto(d.data)}${d.semana_ciclo_label ? ` • ${d.semana_ciclo_label}` : ''}) — Meta prevista: ${formatarMinutosParaHHMM(d.meta_dia_min || 0)}`,
        margin + 3,
        y + 3
      );
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2);
      doc.setTextColor(153, 27, 27);
      doc.text(statusTxt.slice(0, 118), margin + 3, y + 7);
      y += 11.5;
    }
  }

  y += 2;
  garantirEspaco(18);

  // 4. Quadro de Trabalhos em Dia de FOLGA (Validação Gestor: HE Folga vs. Troca de Folga)
  const ocorrenciasFolgas = apuracao.dias_apurados.filter(
    d =>
      d.status_auditoria_escala === 'folga_trabalhada_pendente' ||
      d.status_auditoria_escala === 'folga_trabalhada_confirmada' ||
      d.status_auditoria_escala === 'folga_trocada_origem'
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(194, 65, 12);
  doc.text(`2. TRABALHOS EM DIAS PREVISTOS COMO "FOLGA" — VALIDAÇÃO DO GESTOR (${ocorrenciasFolgas.length})`, margin, y);
  y += 5;

  if (ocorrenciasFolgas.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(21, 128, 61);
    doc.text('✓ Nenhum trabalho registrado em dia de folga programada nesta competência.', margin + 2, y);
    y += 7;
  } else {
    for (const d of ocorrenciasFolgas) {
      garantirEspaco(12);
      const decisaoTxt =
        d.status_auditoria_escala === 'folga_trabalhada_confirmada'
          ? `CONFIRMADO (${d.validado_por || 'Gestor'}): Trabalhou na folga (não trocada) -> HE 50%: ${formatarMinutosParaHHMM(d.he_50_min)} | HE 100%: ${formatarMinutosParaHHMM(d.he_100_min)}`
          : d.status_auditoria_escala === 'folga_trocada_origem'
          ? `FOLGA TROCADA (${d.validado_por || 'Gestor'}): Trocada para ${d.folga_trocada_relacionada_data ? formatarDataBR(d.folga_trocada_relacionada_data) : 'data não informada'} -> Apurado como dia normal (${formatarMinutosParaHHMM(d.horas_normais_min)})`
          : `PENDENTE DE VALIDAÇÃO: Confirmar se trabalhou na folga (HE) ou informar data da troca.`;

      doc.setFillColor(255, 247, 237);
      doc.setDrawColor(253, 186, 116);
      doc.roundedRect(margin, y - 1, contentWidth, 9.5, 1.5, 1.5, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.6);
      doc.setTextColor(15, 23, 42);
      doc.text(
        `${formatarDataBR(d.data)} (${obterNomeDiaSemanaCurto(d.data)}${d.semana_ciclo_label ? ` • ${d.semana_ciclo_label}` : ''}) — Batidas: ${d.batidas_efetivas.join(' - ')} (Líq. ${formatarMinutosParaHHMM(d.tempo_liquido_min)})`,
        margin + 3,
        y + 3
      );
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2);
      doc.setTextColor(154, 52, 18);
      doc.text(decisaoTxt.slice(0, 120), margin + 3, y + 7);
      y += 11.5;
    }
  }

  y += 2;
  garantirEspaco(22);

  // 5. Auditoria Semanal de Folgas & Adicionais CLT
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(0, 82, 204);
  doc.text('3. AUDITORIA SEMANAL DE FOLGAS, ADICIONAL NOTURNO & RESUMO FINANCEIRO', margin, y);
  y += 5;

  if (r.semanas_auditoria && r.semanas_auditoria.length > 0) {
    for (const sem of r.semanas_auditoria) {
      garantirEspaco(7);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(30, 41, 59);
      const linhaSem = `• Semana ${sem.label}: ${sem.dias_trabalhados}d trab. | Folgas: ${sem.folgas_cumpridas}/${sem.folgas_exigidas} | Carga: ${formatarMinutosParaHHMM(sem.total_liquido_min)} / ${formatarMinutosParaHHMM(sem.carga_semanal_meta_min)}${sem.alerta_resumo ? `  [!] ${sem.alerta_resumo}` : '  [OK]'}`;
      doc.text(linhaSem.slice(0, 122), margin + 2, y);
      y += 4.8;
    }
  }

  y += 3;
  garantirEspaco(30);
  doc.setFillColor(235, 242, 255);
  doc.setDrawColor(191, 219, 254);
  doc.roundedRect(margin, y, contentWidth, 24, 2, 2, 'FD');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(15, 23, 42);
  doc.text(
    `Normais: ${formatarMinutosParaHHMM(r.total_normais_min)} (${fmtBRL(r.valor_normais)})   |   HE 50%: ${formatarMinutosParaHHMM(r.total_he_50_min)} (${fmtBRL(r.valor_he_50)})   |   HE 100%: ${formatarMinutosParaHHMM(r.total_he_100_min)} (${fmtBRL(r.valor_he_100)})`,
    margin + 4,
    y + 6
  );
  doc.text(
    `Adic. Noturno (22h–05h c/ 52m30s): ${formatarMinutosParaHHMM(r.total_noturno_min)} (${fmtBRL(r.valor_noturno)})   |   DSR Horista: ${fmtBRL(r.valor_dsr_normais || 0)}   |   Reflexo DSR: ${fmtBRL(r.valor_dsr_reflexo || 0)}`,
    margin + 4,
    y + 12
  );
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.setTextColor(0, 150, 68);
  doc.text(
    `Total Estimado Folha (c/ DSR + VR - Faltas): ${fmtBRL(r.valor_total_estimado)}   |   Dom. Folgados/Trab.: ${r.domingos_folgados_mes ?? '-'}/${r.domingos_trabalhados_mes ?? '-'}`,
    margin + 4,
    y + 19.5
  );
  y += 32;

  // 6. Assinaturas (Gestor / Empregador / Colaborador)
  garantirEspaco(22);
  const colW = contentWidth / 2 - 8;
  doc.setDrawColor(148, 163, 184);
  doc.line(margin, y, margin + colW, y);
  doc.line(margin + colW + 16, y, margin + contentWidth, y);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(30, 41, 59);
  doc.text(`Validação Gestor / Empregador (${empresa?.nome || fechamento.empresa_nome})`, margin, y + 4.5);
  doc.text(`Ciência Colaborador(a): ${apuracao.funcionario_nome}`, margin + colW + 16, y + 4.5);

  const nomeArq = `Auditoria_Escala_${apuracao.funcionario_nome.replace(/[^a-zA-Z0-9]/g, '_')}_${fechamento.competencia.replace('/', '_')}.pdf`;
  doc.save(nomeArq);
}
