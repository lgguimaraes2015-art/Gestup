'use client';

import React, { useEffect, useState } from 'react';
import {
  DPCicloEscalaConfig,
  DPConfigPontoFuncionario,
  DPEscalaPonto,
  DPGradeSemanalMinutos
} from '@/types';
import { calcularValorHoraBase } from '@/lib/ponto/cltEngine';
import {
  criarCicloEscalaPadrao5x2,
  criarGradeSemanalPadrao,
  criarPresetEscalaPonto,
  formatarMinutosParaHHMM,
  normalizarConfigPonto,
  parseDuracaoParaMinutos
} from '@/lib/ponto/timeUtils';
import {
  criarConfigEscalaTheBlackLeticia,
  criarConfigEscalaTheBlackSamira,
  META_DOM_QUI_THE_BLACK_MIN,
  META_SEX_SAB_THE_BLACK_MIN
} from '@/lib/ponto/escalaTheBlack';
import {
  CalendarDays,
  Clock,
  Utensils,
  Moon,
  Zap,
  Sparkles,
  ShieldCheck,
  Scale,
  Repeat
} from 'lucide-react';

interface ConfigPontoEditorProps {
  value: DPConfigPontoFuncionario;
  onChange: (next: DPConfigPontoFuncionario) => void;
  salarioBase?: number;
}

const fmtBRL = (v: number) =>
  `R$ ${(Number(v) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const ESCALAS_CARDS: {
  id: DPEscalaPonto;
  titulo: string;
  subtitulo: string;
  destaque?: boolean;
}[] = [
  {
    id: 'horista_flexivel',
    titulo: 'Horista < 6h',
    subtitulo: '05:55 • pausa 15m • DSR + VR',
    destaque: true
  },
  {
    id: 'horista_8h',
    titulo: 'Horista 7h–8h',
    subtitulo: '08:00 • almoço 1h • DSR + VR',
    destaque: true
  },
  {
    id: '5x2_fixa',
    titulo: '5×2 Fixa',
    subtitulo: 'Seg–Sex 08:48 • Sáb/Dom folga'
  },
  {
    id: '5x2_ciclica',
    titulo: '5×2 Cíclica A–D',
    subtitulo: '4 sem contínuas • Sex/Sáb +30m',
    destaque: true
  },
  {
    id: '5x2_rotativa',
    titulo: '5×2 Folga Móvel',
    subtitulo: '2 folgas/sem móveis'
  },
  {
    id: '6x1_fixa',
    titulo: '6×1 Fixa',
    subtitulo: 'Seg–Sex 08h + Sáb 04h • Dom DSR'
  },
  {
    id: '6x1_rotativa',
    titulo: '6×1 Rotativa',
    subtitulo: '07:20/dia • 1 folga móvel'
  },
  {
    id: '12x36',
    titulo: '12×36 (Art. 59-A)',
    subtitulo: '12h trab. × 36h desc.'
  }
];

const DIAS_SEMANA_GRADE: { key: keyof DPGradeSemanalMinutos; label: string }[] = [
  { key: 0, label: 'Dom' },
  { key: 1, label: 'Seg' },
  { key: 2, label: 'Ter' },
  { key: 3, label: 'Qua' },
  { key: 4, label: 'Qui' },
  { key: 5, label: 'Sex' },
  { key: 6, label: 'Sáb' }
];

// Ordem Seg -> Dom igual ao PDF oficial da escala cíclica The Black
const DIAS_CICLO_SEG_DOM: { key: keyof DPGradeSemanalMinutos; label: string; curto: string }[] = [
  { key: 1, label: 'SEG', curto: 'seg' },
  { key: 2, label: 'TER', curto: 'ter' },
  { key: 3, label: 'QUA', curto: 'qua' },
  { key: 4, label: 'QUI', curto: 'qui' },
  { key: 5, label: 'SEX', curto: 'sex' },
  { key: 6, label: 'SÁB', curto: 'sáb' },
  { key: 0, label: 'DOM', curto: 'dom' }
];

export function ConfigPontoEditor({ value, onChange, salarioBase = 0 }: ConfigPontoEditorProps) {
  const cfg = normalizarConfigPonto(value);

  const [jornadaTxt, setJornadaTxt] = useState(() => formatarMinutosParaHHMM(cfg.jornada_diaria_minutos));
  const [vrGatilhoTxt, setVrGatilhoTxt] = useState(() => formatarMinutosParaHHMM(cfg.regra_vr.gatilho_minutos));
  const [gradeTxt, setGradeTxt] = useState<Record<number, string>>(() => {
    const g = cfg.grade_semanal_minutos || criarGradeSemanalPadrao('5x2_fixa')!;
    return {
      0: formatarMinutosParaHHMM(g[0] || 0),
      1: formatarMinutosParaHHMM(g[1] || 0),
      2: formatarMinutosParaHHMM(g[2] || 0),
      3: formatarMinutosParaHHMM(g[3] || 0),
      4: formatarMinutosParaHHMM(g[4] || 0),
      5: formatarMinutosParaHHMM(g[5] || 0),
      6: formatarMinutosParaHHMM(g[6] || 0)
    };
  });

  useEffect(() => {
    setJornadaTxt(formatarMinutosParaHHMM(cfg.jornada_diaria_minutos));
  }, [cfg.jornada_diaria_minutos]);

  useEffect(() => {
    setVrGatilhoTxt(formatarMinutosParaHHMM(cfg.regra_vr.gatilho_minutos));
  }, [cfg.regra_vr.gatilho_minutos]);

  useEffect(() => {
    if (cfg.grade_semanal_minutos) {
      const g = cfg.grade_semanal_minutos;
      setGradeTxt({
        0: formatarMinutosParaHHMM(g[0] || 0),
        1: formatarMinutosParaHHMM(g[1] || 0),
        2: formatarMinutosParaHHMM(g[2] || 0),
        3: formatarMinutosParaHHMM(g[3] || 0),
        4: formatarMinutosParaHHMM(g[4] || 0),
        5: formatarMinutosParaHHMM(g[5] || 0),
        6: formatarMinutosParaHHMM(g[6] || 0)
      });
    }
  }, [cfg.grade_semanal_minutos]);

  const valorHoraCalculado = calcularValorHoraBase(cfg, salarioBase);
  const escalaAtiva: DPEscalaPonto = cfg.escala_tipo || 'horista_flexivel';
  const mostraGradeFixa = escalaAtiva === '5x2_fixa' || escalaAtiva === '6x1_fixa';

  const aplicarEscala = (escala: DPEscalaPonto) => {
    onChange(criarPresetEscalaPonto(escala, cfg));
  };

  const atualizarDiaGrade = (diaKey: keyof DPGradeSemanalMinutos, minutos: number) => {
    const baseGrade: DPGradeSemanalMinutos = {
      ...(cfg.grade_semanal_minutos || criarGradeSemanalPadrao(escalaAtiva) || {
        0: 0,
        1: 480,
        2: 480,
        3: 480,
        4: 480,
        5: 480,
        6: 0
      }),
      [diaKey]: Math.max(0, minutos)
    };
    const folgasNaGrade = Object.values(baseGrade).filter((m) => m === 0).length;
    const totalSemanalMin = Object.values(baseGrade).reduce((acc, m) => acc + m, 0);
    onChange({
      ...cfg,
      grade_semanal_minutos: baseGrade,
      folgas_minimas_semana: folgasNaGrade,
      carga_semanal_minutos: totalSemanalMin
    });
  };

  const totalGradeSemanalMin = cfg.grade_semanal_minutos
    ? Object.values(cfg.grade_semanal_minutos).reduce((acc, m) => acc + m, 0)
    : cfg.carga_semanal_minutos || 2640;

  const atualizarCiclo = (proximo: DPCicloEscalaConfig | undefined) => {
    onChange({
      ...cfg,
      ciclo_escala: proximo
    });
  };

  const toggleDiaNoCiclo = (semanaIdx: number, diaKey: keyof DPGradeSemanalMinutos) => {
    const cicloAtual = cfg.ciclo_escala?.ativo ? cfg.ciclo_escala : criarCicloEscalaPadrao5x2();
    const novasSemanas = cicloAtual.semanas.map((sem, idx) => {
      if (idx !== semanaIdx) return sem;
      const atualMin = sem.grade[diaKey] || 0;
      const ehSexOuSab = diaKey === 5 || diaKey === 6;
      const metaPadrao = ehSexOuSab ? META_SEX_SAB_THE_BLACK_MIN : META_DOM_QUI_THE_BLACK_MIN;
      return {
        ...sem,
        grade: {
          ...sem.grade,
          [diaKey]: atualMin > 0 ? 0 : metaPadrao
        }
      };
    });
    atualizarCiclo({ ...cicloAtual, ativo: true, semanas: novasSemanas });
  };

  const alterarMinutosDiaCiclo = (
    semanaIdx: number,
    diaKey: keyof DPGradeSemanalMinutos,
    minutos: number
  ) => {
    const cicloAtual = cfg.ciclo_escala?.ativo ? cfg.ciclo_escala : criarCicloEscalaPadrao5x2();
    const novasSemanas = cicloAtual.semanas.map((sem, idx) => {
      if (idx !== semanaIdx) return sem;
      return {
        ...sem,
        grade: {
          ...sem.grade,
          [diaKey]: Math.max(0, minutos)
        }
      };
    });
    atualizarCiclo({ ...cicloAtual, ativo: true, semanas: novasSemanas });
  };

  return (
    <div className="space-y-4">
      {/* 0. Seletor de Escala CLT / Horista + Valor-Hora Calculado */}
      <div className="p-4 rounded-2xl bg-slate-900 text-white space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-emerald-400 shrink-0" />
            <div>
              <p className="text-xs font-extrabold uppercase tracking-wider text-white">
                Escala de Trabalho &amp; Regime CLT
              </p>
              <p className="text-[11px] text-slate-400">
                Selecione o modelo para calibrar folgas, ciclo contínuo A–D, grade semanal, intrajornada e DSR
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 bg-white/10 px-3 py-1.5 rounded-xl border border-white/15 shrink-0">
            <span className="text-[11px] text-slate-300">Valor-Hora Base:</span>
            <span className="text-sm font-extrabold text-emerald-300">{fmtBRL(valorHoraCalculado)}/h</span>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
          {ESCALAS_CARDS.map((card) => {
            const selecionada = escalaAtiva === card.id;
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => aplicarEscala(card.id)}
                className={`text-left p-2.5 rounded-xl border transition-all ${
                  selecionada
                    ? 'bg-brand-blue border-blue-400 text-white shadow-md ring-2 ring-blue-400/40'
                    : 'bg-white/5 hover:bg-white/10 border-white/10 text-slate-200'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-extrabold leading-tight">{card.titulo}</span>
                  {card.destaque && !selecionada && (
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" title="Perfil frequente" />
                  )}
                </div>
                <span
                  className={`block text-[10px] mt-1 leading-tight ${
                    selecionada ? 'text-blue-100' : 'text-slate-400'
                  }`}
                >
                  {card.subtitulo}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Bloco de Escala Cíclica Contínua (Semanas A / B / C / D — The Black V1 e compatíveis) */}
      <div className="bg-orange-50/50 border border-orange-200/90 rounded-2xl p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Repeat className="w-4 h-4 text-orange-600 shrink-0" />
            <div>
              <h4 className="text-xs font-bold text-orange-950 uppercase tracking-wider">
                Escala Cíclica Contínua (4 Semanas A→B→C→D • 5ª semana volta p/ A)
              </h4>
              <p className="text-[11px] text-orange-900/75">
                Define exatamente quais dias são TRABALHA ou FOLGA em cada semana do ciclo + meta diferenciada Sex/Sáb (+30 min). Funciona em Mensalistas e Horistas.
              </p>
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-xs font-bold text-orange-950 cursor-pointer shrink-0">
            <input
              type="checkbox"
              checked={Boolean(cfg.ciclo_escala?.ativo)}
              onChange={(e) => {
                if (e.target.checked) {
                  atualizarCiclo(cfg.ciclo_escala || criarCicloEscalaPadrao5x2());
                } else {
                  atualizarCiclo(cfg.ciclo_escala ? { ...cfg.ciclo_escala, ativo: false } : undefined);
                }
              }}
              className="rounded border-orange-300 text-orange-600"
            />
            Ativar Ciclo A–D
          </label>
        </div>

        {/* Atalhos Oficiais The Black V1 (Letícia & Samira) */}
        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          <span className="text-[10px] font-extrabold uppercase tracking-wider text-orange-800">
            Presets The Black (PDF V1 • 1h pausa • Sex/Sáb +30m):
          </span>
          <button
            type="button"
            onClick={() => onChange(criarConfigEscalaTheBlackLeticia(cfg, cfg.ciclo_escala?.data_inicio_semana_a))}
            className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-brand-blue text-white text-[11px] font-bold transition-all"
          >
            Letícia — Cozinha (5×2 Cíclica)
          </button>
          <button
            type="button"
            onClick={() => onChange(criarConfigEscalaTheBlackSamira(cfg, cfg.ciclo_escala?.data_inicio_semana_a))}
            className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-brand-blue text-white text-[11px] font-bold transition-all"
          >
            Samira — Salão (Horista Cíclica)
          </button>
        </div>

        {cfg.ciclo_escala?.ativo && (
          <div className="space-y-3 pt-1">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Segunda-feira que inicia a Semana A (Data-Âncora Contínua)
                </label>
                <input
                  type="date"
                  value={cfg.ciclo_escala.data_inicio_semana_a}
                  onChange={(e) =>
                    atualizarCiclo({
                      ...cfg.ciclo_escala!,
                      data_inicio_semana_a: e.target.value || '2026-11-30'
                    })
                  }
                  className="w-full px-3 py-2 text-xs font-mono font-bold bg-white border border-orange-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Nome do Ciclo / Escala
                </label>
                <input
                  type="text"
                  value={cfg.ciclo_escala.nome || ''}
                  onChange={(e) =>
                    atualizarCiclo({
                      ...cfg.ciclo_escala!,
                      nome: e.target.value
                    })
                  }
                  placeholder="Ex: The Black — 5×2 Ciclo 4 Semanas V1"
                  className="w-full px-3 py-2 text-xs bg-white border border-orange-200 rounded-xl font-medium"
                />
              </div>
            </div>

            <div className="overflow-x-auto border border-orange-200 rounded-xl bg-white">
              <table className="w-full text-left border-collapse min-w-[640px]">
                <thead>
                  <tr className="bg-slate-900 text-white text-[10px] uppercase tracking-wider">
                    <th className="py-2 px-3 font-bold">Semana</th>
                    {DIAS_CICLO_SEG_DOM.map((d) => (
                      <th
                        key={d.key}
                        className={`py-2 px-1.5 text-center font-bold ${
                          d.key === 0 ? 'bg-amber-400 text-slate-950' : ''
                        }`}
                      >
                        {d.label}
                      </th>
                    ))}
                    <th className="py-2 px-3 font-bold text-right">Folgas</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {cfg.ciclo_escala.semanas.map((sem, semIdx) => {
                    const folgasResumo = DIAS_CICLO_SEG_DOM.filter((d) => (sem.grade[d.key] || 0) === 0)
                      .map((d) => d.curto)
                      .join(', ');
                    return (
                      <tr key={`${sem.label}-${semIdx}`} className="hover:bg-slate-50/70">
                        <td className="py-2 px-3 font-extrabold text-slate-900 whitespace-nowrap">
                          {sem.label}
                        </td>
                        {DIAS_CICLO_SEG_DOM.map((d) => {
                          const mins = sem.grade[d.key] || 0;
                          const ehFolga = mins === 0;
                          return (
                            <td key={d.key} className="py-1.5 px-1 text-center">
                              <button
                                type="button"
                                onClick={() => toggleDiaNoCiclo(semIdx, d.key)}
                                className={`w-full px-1.5 py-1.5 rounded-lg text-[10px] font-extrabold transition-all border ${
                                  ehFolga
                                    ? 'bg-orange-500 text-white border-orange-600 hover:bg-orange-600'
                                    : 'bg-slate-800 text-white border-slate-900 hover:bg-slate-700'
                                }`}
                                title={
                                  ehFolga
                                    ? 'FOLGA prevista — clique para alternar para TRABALHA'
                                    : `TRABALHA (Meta ${formatarMinutosParaHHMM(mins)}) — clique para alternar para FOLGA`
                                }
                              >
                                {ehFolga ? '✖ FOLGA' : `● ${formatarMinutosParaHHMM(mins)}`}
                              </button>
                              {!ehFolga && (
                                <select
                                  value={mins}
                                  onChange={(e) =>
                                    alterarMinutosDiaCiclo(semIdx, d.key, parseInt(e.target.value, 10) || 330)
                                  }
                                  className="mt-1 w-full text-[9px] font-mono bg-slate-50 border border-slate-200 rounded px-0.5 py-0.5 text-slate-700"
                                  title="Meta líquida do dia (após intervalo)"
                                >
                                  <option value={330}>05:30</option>
                                  <option value={360}>06:00</option>
                                  <option value={440}>07:20</option>
                                  <option value={480}>08:00</option>
                                  <option value={528}>08:48</option>
                                </select>
                              )}
                            </td>
                          );
                        })}
                        <td className="py-2 px-3 text-right text-[11px] font-bold text-orange-800 whitespace-nowrap">
                          {folgasResumo || 'Nenhuma'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="text-[10px] text-orange-900/80">
              Clique em qualquer célula para alternar entre <strong>● TRABALHA</strong> e <strong>✖ FOLGA</strong>. Sex/Sáb usam meta <strong>06:00 (+30 min)</strong> e Dom–Qui <strong>05:30</strong> (turno 16:30–23:00/23:30 com 1h de intervalo).
            </p>
          </div>
        )}
      </div>

      {/* Grade Semanal Editável (Dom..Sáb) para 5x2 Fixa e 6x1 Fixa */}
      {mostraGradeFixa && (
        <div className="bg-blue-50/50 border border-blue-200/80 rounded-2xl p-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <h4 className="text-xs font-bold text-blue-950 uppercase tracking-wider flex items-center gap-1.5">
              <CalendarDays className="w-3.5 h-3.5 text-brand-blue" /> Grade Semanal por Dia da Semana (00:00 = Folga / DSR)
            </h4>
            <div className="flex items-center gap-2 text-[11px] font-bold text-blue-900">
              <span className="px-2 py-0.5 rounded-lg bg-white border border-blue-200">
                Total Semanal: {formatarMinutosParaHHMM(totalGradeSemanalMin)}
              </span>
              <span className="px-2 py-0.5 rounded-lg bg-emerald-100 text-emerald-800">
                {cfg.folgas_minimas_semana ?? 1} folga(s)/sem
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
            {DIAS_SEMANA_GRADE.map((dia) => {
              const mins = cfg.grade_semanal_minutos?.[dia.key] ?? 0;
              const ehFolga = mins === 0;
              return (
                <div
                  key={dia.key}
                  className={`p-2.5 rounded-xl border transition-all ${
                    ehFolga
                      ? 'bg-emerald-50/80 border-emerald-200'
                      : 'bg-white border-slate-200'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-xs font-extrabold text-slate-800">{dia.label}</span>
                    <button
                      type="button"
                      onClick={() =>
                        atualizarDiaGrade(
                          dia.key,
                          ehFolga ? cfg.jornada_diaria_minutos || 480 : 0
                        )
                      }
                      className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase transition-all ${
                        ehFolga
                          ? 'bg-emerald-600 text-white'
                          : 'bg-slate-100 text-slate-500 hover:bg-emerald-100 hover:text-emerald-800'
                      }`}
                      title={ehFolga ? 'Clique para tornar dia útil' : 'Clique para marcar como Folga'}
                    >
                      {ehFolga ? 'Folga' : 'Útil'}
                    </button>
                  </div>
                  <input
                    type="text"
                    value={gradeTxt[dia.key] ?? formatarMinutosParaHHMM(mins)}
                    onChange={(e) =>
                      setGradeTxt((prev) => ({ ...prev, [dia.key]: e.target.value }))
                    }
                    onBlur={() => {
                      const raw = (gradeTxt[dia.key] || '').trim();
                      const parsed = raw === '0' || raw === '00:00' || raw === '' ? 0 : parseDuracaoParaMinutos(raw);
                      atualizarDiaGrade(dia.key, parsed);
                      setGradeTxt((prev) => ({
                        ...prev,
                        [dia.key]: formatarMinutosParaHHMM(parsed)
                      }));
                    }}
                    placeholder="00:00"
                    className={`w-full px-2 py-1.5 text-xs font-mono text-center rounded-lg border focus:outline-none focus:ring-2 focus:ring-brand-blue/20 ${
                      ehFolga
                        ? 'bg-white/70 border-emerald-200 text-emerald-700 font-bold'
                        : 'bg-slate-50 border-slate-200 text-slate-900 font-bold'
                    }`}
                  />
                </div>
              );
            })}
          </div>
          <p className="text-[11px] text-blue-900/80">
            Dica: Dias em <strong>00:00 (Folga)</strong> geram HE automática se trabalhados. Dias úteis sem batida geram alerta de falta autônoma com aviso de impacto no DSR (Art. 6º Lei 605/49).
          </p>
        </div>
      )}

      {/* 1. Regime de Jornada & Remuneração */}
      <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3">
        <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
          <Clock className="w-3.5 h-3.5 text-brand-blue" /> Regime de Jornada &amp; Remuneração
        </h4>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="sm:col-span-2">
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Modelo de Apuração (Prevalência)
            </label>
            <select
              value={cfg.tipo_jornada}
              onChange={(e) =>
                onChange({ ...cfg, tipo_jornada: e.target.value as DPConfigPontoFuncionario['tipo_jornada'] })
              }
              className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-blue/20 font-medium"
            >
              <option value="horista_flexivel">
                Horista Flexível (Prevalência da Batida Real — sem falta/HE indevida em troca de turno)
              </option>
              <option value="mensalista_fixa">
                Mensalista / Escala CLT (Apura faltas, atrasos e folgas vs. meta da escala)
              </option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Tipo Remuneração</label>
            <select
              value={cfg.tipo_remuneracao}
              onChange={(e) => {
                const novoTipo = e.target.value as 'mensal' | 'horista';
                onChange({
                  ...cfg,
                  tipo_remuneracao: novoTipo,
                  calcular_dsr_horista: novoTipo === 'horista' ? true : cfg.calcular_dsr_horista
                });
              }}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-blue/20 font-medium"
            >
              <option value="mensal">Salário Mensal (Salário ÷ Divisor)</option>
              <option value="horista">Valor-Hora Direto (R$/h)</option>
            </select>
          </div>

          {cfg.tipo_remuneracao === 'horista' ? (
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Valor-Hora (R$)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={cfg.valor_hora ?? ''}
                onChange={(e) =>
                  onChange({
                    ...cfg,
                    valor_hora: e.target.value === '' ? undefined : Number(e.target.value)
                  })
                }
                placeholder="Ex: 15.50"
                className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-blue/20"
              />
            </div>
          ) : (
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Divisor Mensal</label>
              <input
                type="number"
                min="1"
                max="300"
                value={cfg.divisor_mensal}
                onChange={(e) =>
                  onChange({ ...cfg, divisor_mensal: Math.max(1, parseInt(e.target.value || '220', 10)) })
                }
                className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-blue/20"
              />
            </div>
          )}

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Jornada Diária Meta (HH:MM)
            </label>
            <input
              type="text"
              value={jornadaTxt}
              onChange={(e) => setJornadaTxt(e.target.value)}
              onBlur={() => {
                const mins = parseDuracaoParaMinutos(jornadaTxt);
                if (mins > 0) {
                  onChange({ ...cfg, jornada_diaria_minutos: mins });
                  setJornadaTxt(formatarMinutosParaHHMM(mins));
                } else {
                  setJornadaTxt(formatarMinutosParaHHMM(cfg.jornada_diaria_minutos));
                }
              }}
              placeholder="05:55"
              className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-blue/20"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Rotina Entrada (Alerta Combinado)
            </label>
            <input
              type="text"
              value={cfg.horario_habitual_entrada || ''}
              onChange={(e) => onChange({ ...cfg, horario_habitual_entrada: e.target.value })}
              placeholder="10:00"
              className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-blue/20"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Rotina Saída (Referência)
            </label>
            <input
              type="text"
              value={cfg.horario_habitual_saida || ''}
              onChange={(e) => onChange({ ...cfg, horario_habitual_saida: e.target.value })}
              placeholder="15:55"
              className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-blue/20"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Pausa Padrão (min)
            </label>
            <input
              type="number"
              min="0"
              max="240"
              value={cfg.pausa_padrao_minutos}
              onChange={(e) =>
                onChange({ ...cfg, pausa_padrao_minutos: Math.max(0, parseInt(e.target.value || '0', 10)) })
              }
              className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-blue/20"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          <label className="flex items-start gap-2.5 p-2.5 rounded-xl bg-white border border-slate-200 cursor-pointer hover:border-brand-blue/40">
            <input
              type="checkbox"
              checked={cfg.descontar_pausa_sem_batida}
              onChange={(e) => onChange({ ...cfg, descontar_pausa_sem_batida: e.target.checked })}
              className="mt-0.5 rounded border-slate-300 text-brand-blue focus:ring-brand-blue"
            />
            <span className="text-xs text-slate-700">
              <strong className="block text-slate-900">Descontar pausa automática sem batida</strong>
              <span className="text-[11px] text-slate-500">
                Desconta {cfg.pausa_padrao_minutos} min se houver apenas 2 batidas e jornada ≥{' '}
                {formatarMinutosParaHHMM(cfg.jornada_minima_para_pausa_minutos)}
              </span>
            </span>
          </label>

          <label className="flex items-start gap-2.5 p-2.5 rounded-xl bg-white border border-slate-200 cursor-pointer hover:border-brand-blue/40">
            <input
              type="checkbox"
              checked={cfg.tolerancia_clt_ativa}
              onChange={(e) => onChange({ ...cfg, tolerancia_clt_ativa: e.target.checked })}
              className="mt-0.5 rounded border-slate-300 text-brand-blue focus:ring-brand-blue"
            />
            <span className="text-xs text-slate-700">
              <strong className="block text-slate-900">Tolerância CLT Art. 58 §1º (5/10 min)</strong>
              <span className="text-[11px] text-slate-500">
                Absorve variações de até 10 min diários em relação à meta antes de gerar HE ou falta
              </span>
            </span>
          </label>
        </div>
      </div>

      {/* 1.5 Blindagem Trabalhista: Folgas, Intrajornada (Art. 71) & DSR (Lei 605/49 + Súmula 172 TST) */}
      <div className="bg-emerald-50/50 border border-emerald-200/80 rounded-2xl p-4 space-y-3">
        <h4 className="text-xs font-bold text-emerald-950 uppercase tracking-wider flex items-center gap-1.5">
          <Scale className="w-3.5 h-3.5 text-emerald-700" /> Blindagem Trabalhista — Folgas, Intrajornada &amp; DSR
        </h4>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Folgas Mínimas / Semana
            </label>
            <select
              value={cfg.folgas_minimas_semana ?? 1}
              onChange={(e) =>
                onChange({ ...cfg, folgas_minimas_semana: parseInt(e.target.value, 10) || 1 })
              }
              className="w-full px-3 py-2 text-xs bg-white border border-emerald-200 rounded-xl font-medium"
            >
              <option value={1}>1 folga/semana (6×1 / Horista)</option>
              <option value={2}>2 folgas/semana (5×2)</option>
              <option value={3}>3+ folgas/semana (12×36)</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Carga Semanal Meta (h)
            </label>
            <input
              type="number"
              min="10"
              max="48"
              value={Math.round((cfg.carga_semanal_minutos ?? 2640) / 60)}
              onChange={(e) =>
                onChange({
                  ...cfg,
                  carga_semanal_minutos: Math.max(60, parseInt(e.target.value || '44', 10) * 60)
                })
              }
              className="w-full px-3 py-2 text-xs bg-white border border-emerald-200 rounded-xl font-mono font-bold"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Trabalho em Folga da Escala
            </label>
            <select
              value={cfg.fator_he_folga_compensada ?? 50}
              onChange={(e) =>
                onChange({
                  ...cfg,
                  fator_he_folga_compensada: Number(e.target.value) as 50 | 100
                })
              }
              className="w-full px-3 py-2 text-xs bg-white border border-emerald-200 rounded-xl font-medium"
            >
              <option value={50}>HE 50% (Sábado compensado CLT)</option>
              <option value={100}>HE 100% (Regra CCT / Folga dobrada)</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Intervalo Mín. &gt; 6h (Art. 71 CLT)
            </label>
            <select
              value={cfg.intervalo_minimo_acima_6h_min ?? 60}
              onChange={(e) =>
                onChange({
                  ...cfg,
                  intervalo_minimo_acima_6h_min: parseInt(e.target.value, 10) || 60
                })
              }
              className="w-full px-3 py-2 text-xs bg-white border border-emerald-200 rounded-xl font-medium"
            >
              <option value={60}>60 min — Padrão CLT (Art. 71)</option>
              <option value={30}>30 min — Redução CCT/ACT (Art. 611-A, III)</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 pt-1">
          <label className="flex items-start gap-2 p-2.5 rounded-xl bg-white border border-emerald-200 cursor-pointer">
            <input
              type="checkbox"
              checked={cfg.setimo_dia_he_100 !== false}
              onChange={(e) => onChange({ ...cfg, setimo_dia_he_100: e.target.checked })}
              className="mt-0.5 rounded border-emerald-300 text-emerald-600"
            />
            <span className="text-[11px] text-slate-700 leading-tight">
              <strong className="block text-slate-900">7º dia consecutivo em HE 100%</strong>
              <span className="text-[10px] text-slate-500">OJ 410 SDI-1 TST / Art. 67 CLT</span>
            </span>
          </label>

          <label className="flex items-start gap-2 p-2.5 rounded-xl bg-white border border-emerald-200 cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(cfg.calcular_dsr_horista)}
              onChange={(e) => onChange({ ...cfg, calcular_dsr_horista: e.target.checked })}
              className="mt-0.5 rounded border-emerald-300 text-emerald-600"
            />
            <span className="text-[11px] text-slate-700 leading-tight">
              <strong className="block text-slate-900">Calcular DSR Horista s/ Normais</strong>
              <span className="text-[10px] text-slate-500">Lei 605/49 Art. 7º (Dom+Fer ÷ Úteis)</span>
            </span>
          </label>

          <label className="flex items-start gap-2 p-2.5 rounded-xl bg-white border border-emerald-200 cursor-pointer">
            <input
              type="checkbox"
              checked={cfg.calcular_reflexo_dsr_he !== false}
              onChange={(e) => onChange({ ...cfg, calcular_reflexo_dsr_he: e.target.checked })}
              className="mt-0.5 rounded border-emerald-300 text-emerald-600"
            />
            <span className="text-[11px] text-slate-700 leading-tight">
              <strong className="block text-slate-900">Reflexo DSR s/ HE &amp; Noturno</strong>
              <span className="text-[10px] text-slate-500">Súmula 172 TST (Obrigatório CLT)</span>
            </span>
          </label>
        </div>
      </div>

      {/* 2. Regra de Vale-Refeição (VR) */}
      <div className="bg-amber-50/50 border border-amber-200/80 rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-bold text-amber-900 uppercase tracking-wider flex items-center gap-1.5">
            <Utensils className="w-3.5 h-3.5 text-amber-600" /> Regra de Vale-Refeição (VR / Alimentação)
          </h4>
          <label className="flex items-center gap-2 text-xs font-semibold text-amber-900 cursor-pointer">
            <input
              type="checkbox"
              checked={cfg.regra_vr.ativo}
              onChange={(e) =>
                onChange({ ...cfg, regra_vr: { ...cfg.regra_vr, ativo: e.target.checked } })
              }
              className="rounded border-amber-300 text-amber-600"
            />
            Apurar VR automaticamente
          </label>
        </div>

        {cfg.regra_vr.ativo && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Gatilho Estrito &gt; (HH:MM)
              </label>
              <input
                type="text"
                value={vrGatilhoTxt}
                onChange={(e) => setVrGatilhoTxt(e.target.value)}
                onBlur={() => {
                  const mins = parseDuracaoParaMinutos(vrGatilhoTxt);
                  if (mins > 0) {
                    onChange({ ...cfg, regra_vr: { ...cfg.regra_vr, gatilho_minutos: mins } });
                    setVrGatilhoTxt(formatarMinutosParaHHMM(mins));
                  } else {
                    setVrGatilhoTxt(formatarMinutosParaHHMM(cfg.regra_vr.gatilho_minutos));
                  }
                }}
                placeholder="06:00"
                className="w-full px-3 py-2 text-xs font-mono bg-white border border-amber-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-400/30"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Base de Cálculo VR</label>
              <select
                value={cfg.regra_vr.base_calculo}
                onChange={(e) =>
                  onChange({
                    ...cfg,
                    regra_vr: { ...cfg.regra_vr, base_calculo: e.target.value as 'bruto' | 'liquido' }
                  })
                }
                className="w-full px-3 py-2 text-xs bg-white border border-amber-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-400/30 font-medium"
              >
                <option value="bruto">Tempo Bruto (Saída − Entrada)</option>
                <option value="liquido">Tempo Líquido (Bruto − Pausa)</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Valor Unitário (R$)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={cfg.regra_vr.valor_unitario}
                onChange={(e) =>
                  onChange({
                    ...cfg,
                    regra_vr: { ...cfg.regra_vr, valor_unitario: Math.max(0, Number(e.target.value || 0)) }
                  })
                }
                className="w-full px-3 py-2 text-xs bg-white border border-amber-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-400/30"
              />
            </div>

            <label className="flex items-center gap-2 p-2.5 rounded-xl bg-white border border-amber-200 cursor-pointer">
              <input
                type="checkbox"
                checked={cfg.regra_vr.aplicar_tolerancia_clt_vr}
                onChange={(e) =>
                  onChange({
                    ...cfg,
                    regra_vr: { ...cfg.regra_vr, aplicar_tolerancia_clt_vr: e.target.checked }
                  })
                }
                className="rounded border-amber-300 text-amber-600"
              />
              <span className="text-[11px] text-slate-700 leading-tight">
                <strong>Aplicar Tol. CLT no VR</strong>
                <span className="block text-[10px] text-slate-500">Ignora excesso ≤ 10 min p/ VR</span>
              </span>
            </label>
          </div>
        )}
      </div>

      {/* 3. Horas Extras & Adicional Noturno */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3">
          <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
            <Zap className="w-3.5 h-3.5 text-brand-blue" /> Horas Extras (CLT / CCT)
          </h4>
          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">HE Fator 1 (%)</label>
              <input
                type="number"
                min="0"
                max="300"
                value={cfg.regra_he.percentual_he_1}
                onChange={(e) =>
                  onChange({
                    ...cfg,
                    regra_he: { ...cfg.regra_he, percentual_he_1: Number(e.target.value || 50) }
                  })
                }
                className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">HE Fator 2 (%)</label>
              <input
                type="number"
                min="0"
                max="300"
                value={cfg.regra_he.percentual_he_2}
                onChange={(e) =>
                  onChange({
                    ...cfg,
                    regra_he: { ...cfg.regra_he, percentual_he_2: Number(e.target.value || 100) }
                  })
                }
                className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Teto HE 1 (min)</label>
              <input
                type="number"
                min="0"
                placeholder="Sem teto"
                value={cfg.regra_he.limite_diario_he_1_minutos ?? ''}
                onChange={(e) =>
                  onChange({
                    ...cfg,
                    regra_he: {
                      ...cfg.regra_he,
                      limite_diario_he_1_minutos:
                        e.target.value === '' ? undefined : Math.max(0, parseInt(e.target.value, 10))
                    }
                  })
                }
                className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-4 pt-1">
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={cfg.regra_he.feriado_he_100}
                onChange={(e) =>
                  onChange({ ...cfg, regra_he: { ...cfg.regra_he, feriado_he_100: e.target.checked } })
                }
                className="rounded border-slate-300 text-brand-blue"
              />
              Feriado 100% em HE Fator 2
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={cfg.regra_he.domingo_he_100}
                onChange={(e) =>
                  onChange({ ...cfg, regra_he: { ...cfg.regra_he, domingo_he_100: e.target.checked } })
                }
                className="rounded border-slate-300 text-brand-blue"
              />
              Domingo 100% em HE Fator 2
            </label>
          </div>
        </div>

        <div className="bg-indigo-50/40 border border-indigo-200/80 rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold text-indigo-900 uppercase tracking-wider flex items-center gap-1.5">
              <Moon className="w-3.5 h-3.5 text-indigo-600" /> Adicional Noturno (22h–05h)
            </h4>
            <label className="flex items-center gap-2 text-xs font-semibold text-indigo-900 cursor-pointer">
              <input
                type="checkbox"
                checked={cfg.adicional_noturno.ativo}
                onChange={(e) =>
                  onChange({
                    ...cfg,
                    adicional_noturno: { ...cfg.adicional_noturno, ativo: e.target.checked }
                  })
                }
                className="rounded border-indigo-300 text-indigo-600"
              />
              Ativo
            </label>
          </div>

          {cfg.adicional_noturno.ativo ? (
            <div className="space-y-2.5">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Percentual (%)</label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={cfg.adicional_noturno.percentual}
                    onChange={(e) =>
                      onChange({
                        ...cfg,
                        adicional_noturno: {
                          ...cfg.adicional_noturno,
                          percentual: Number(e.target.value || 20)
                        }
                      })
                    }
                    className="w-full px-3 py-2 text-xs bg-white border border-indigo-200 rounded-xl"
                  />
                </div>
                <div className="flex items-end">
                  <div className="w-full px-3 py-2 rounded-xl bg-white/80 border border-indigo-100 text-[11px] text-indigo-900 font-medium flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                    Faixa 22:00 às 05:00
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap gap-4">
                <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={cfg.adicional_noturno.reducao_hora_noturna}
                    onChange={(e) =>
                      onChange({
                        ...cfg,
                        adicional_noturno: {
                          ...cfg.adicional_noturno,
                          reducao_hora_noturna: e.target.checked
                        }
                      })
                    }
                    className="rounded border-indigo-300 text-indigo-600"
                  />
                  Hora reduzida 52m30s (Art. 73 §1º)
                </label>
                <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={cfg.adicional_noturno.prorrogacao_pos_05h}
                    onChange={(e) =>
                      onChange({
                        ...cfg,
                        adicional_noturno: {
                          ...cfg.adicional_noturno,
                          prorrogacao_pos_05h: e.target.checked
                        }
                      })
                    }
                    className="rounded border-indigo-300 text-indigo-600"
                  />
                  Prorrogação pós-05h (Súmula 60 TST)
                </label>
              </div>
            </div>
          ) : (
            <p className="text-xs text-slate-500">
              Adicional noturno desativado para este colaborador.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
