'use client';

import React, { useEffect, useState } from 'react';
import { DPConfigPontoFuncionario } from '@/types';
import { calcularValorHoraBase } from '@/lib/ponto/cltEngine';
import { formatarMinutosParaHHMM, parseDuracaoParaMinutos } from '@/lib/ponto/timeUtils';
import { Clock, Utensils, Moon, Zap, Sparkles, ShieldCheck } from 'lucide-react';

interface ConfigPontoEditorProps {
  value: DPConfigPontoFuncionario;
  onChange: (next: DPConfigPontoFuncionario) => void;
  salarioBase?: number;
}

const fmtBRL = (v: number) =>
  `R$ ${(Number(v) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function ConfigPontoEditor({ value, onChange, salarioBase = 0 }: ConfigPontoEditorProps) {
  const [jornadaTxt, setJornadaTxt] = useState(() => formatarMinutosParaHHMM(value.jornada_diaria_minutos));
  const [vrGatilhoTxt, setVrGatilhoTxt] = useState(() => formatarMinutosParaHHMM(value.regra_vr.gatilho_minutos));

  useEffect(() => {
    setJornadaTxt(formatarMinutosParaHHMM(value.jornada_diaria_minutos));
  }, [value.jornada_diaria_minutos]);

  useEffect(() => {
    setVrGatilhoTxt(formatarMinutosParaHHMM(value.regra_vr.gatilho_minutos));
  }, [value.regra_vr.gatilho_minutos]);

  const valorHoraCalculado = calcularValorHoraBase(value, salarioBase);

  const aplicarPreset = (preset: 'horista_6h' | 'mensalista_8h' | 'horista_vr_liquido') => {
    if (preset === 'horista_6h') {
      onChange({
        ...value,
        tipo_jornada: 'horista_flexivel',
        jornada_diaria_minutos: 355, // 05:55
        pausa_padrao_minutos: 15,
        descontar_pausa_sem_batida: true,
        jornada_minima_para_pausa_minutos: 240,
        tolerancia_clt_ativa: true,
        horario_habitual_entrada: '10:00',
        horario_habitual_saida: '15:55',
        divisor_mensal: 180,
        regra_vr: {
          ...value.regra_vr,
          ativo: true,
          gatilho_minutos: 360,
          base_calculo: 'bruto',
          aplicar_tolerancia_clt_vr: false
        }
      });
    } else if (preset === 'horista_vr_liquido') {
      onChange({
        ...value,
        tipo_jornada: 'horista_flexivel',
        jornada_diaria_minutos: 355,
        pausa_padrao_minutos: 15,
        descontar_pausa_sem_batida: true,
        jornada_minima_para_pausa_minutos: 240,
        tolerancia_clt_ativa: true,
        horario_habitual_entrada: '10:00',
        horario_habitual_saida: '15:55',
        divisor_mensal: 180,
        regra_vr: {
          ...value.regra_vr,
          ativo: true,
          gatilho_minutos: 360,
          base_calculo: 'liquido',
          aplicar_tolerancia_clt_vr: false
        }
      });
    } else {
      onChange({
        ...value,
        tipo_jornada: 'mensalista_fixa',
        tipo_remuneracao: 'mensal',
        jornada_diaria_minutos: 480, // 08:00
        pausa_padrao_minutos: 60,
        descontar_pausa_sem_batida: true,
        jornada_minima_para_pausa_minutos: 360,
        tolerancia_clt_ativa: true,
        horario_habitual_entrada: '08:00',
        horario_habitual_saida: '17:00',
        divisor_mensal: 220,
        regra_vr: {
          ...value.regra_vr,
          ativo: true,
          gatilho_minutos: 360,
          base_calculo: 'liquido',
          aplicar_tolerancia_clt_vr: true
        }
      });
    }
  };

  return (
    <div className="space-y-4">
      {/* Barra de Presets Rápidos + Valor-Hora Calculado */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-2xl bg-slate-900 text-white">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1 mr-1">
            <Sparkles className="w-3.5 h-3.5 text-brand-green" /> Presets:
          </span>
          <button
            type="button"
            onClick={() => aplicarPreset('horista_6h')}
            className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-brand-blue text-[11px] font-semibold transition-all border border-white/10"
          >
            Horista 10:00–15:55 (VR Bruto)
          </button>
          <button
            type="button"
            onClick={() => aplicarPreset('horista_vr_liquido')}
            className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-brand-blue text-[11px] font-semibold transition-all border border-white/10"
          >
            Horista 6h (VR Líquido)
          </button>
          <button
            type="button"
            onClick={() => aplicarPreset('mensalista_8h')}
            className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-brand-blue text-[11px] font-semibold transition-all border border-white/10"
          >
            Mensalista 8h/dia (220h)
          </button>
        </div>

        <div className="flex items-center gap-2 bg-white/10 px-3 py-1.5 rounded-xl border border-white/15 shrink-0">
          <span className="text-[11px] text-slate-300">Valor-Hora Base:</span>
          <span className="text-sm font-extrabold text-emerald-300">{fmtBRL(valorHoraCalculado)}/h</span>
        </div>
      </div>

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
              value={value.tipo_jornada}
              onChange={(e) =>
                onChange({ ...value, tipo_jornada: e.target.value as DPConfigPontoFuncionario['tipo_jornada'] })
              }
              className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-blue/20 font-medium"
            >
              <option value="horista_flexivel">
                Horista Flexível (Prevalência da Batida Real — sem falta/HE indevida em troca de turno)
              </option>
              <option value="mensalista_fixa">
                Mensalista / Grade Fixa (Apura faltas e atrasos vs. meta diária)
              </option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Tipo Remuneração</label>
            <select
              value={value.tipo_remuneracao}
              onChange={(e) =>
                onChange({ ...value, tipo_remuneracao: e.target.value as 'mensal' | 'horista' })
              }
              className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-blue/20 font-medium"
            >
              <option value="mensal">Salário Mensal (Salário ÷ Divisor)</option>
              <option value="horista">Valor-Hora Direto (R$/h)</option>
            </select>
          </div>

          {value.tipo_remuneracao === 'horista' ? (
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Valor-Hora (R$)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={value.valor_hora ?? ''}
                onChange={(e) =>
                  onChange({
                    ...value,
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
                value={value.divisor_mensal}
                onChange={(e) =>
                  onChange({ ...value, divisor_mensal: Math.max(1, parseInt(e.target.value || '220', 10)) })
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
                  onChange({ ...value, jornada_diaria_minutos: mins });
                  setJornadaTxt(formatarMinutosParaHHMM(mins));
                } else {
                  setJornadaTxt(formatarMinutosParaHHMM(value.jornada_diaria_minutos));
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
              value={value.horario_habitual_entrada || ''}
              onChange={(e) => onChange({ ...value, horario_habitual_entrada: e.target.value })}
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
              value={value.horario_habitual_saida || ''}
              onChange={(e) => onChange({ ...value, horario_habitual_saida: e.target.value })}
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
              value={value.pausa_padrao_minutos}
              onChange={(e) =>
                onChange({ ...value, pausa_padrao_minutos: Math.max(0, parseInt(e.target.value || '0', 10)) })
              }
              className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-blue/20"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          <label className="flex items-start gap-2.5 p-2.5 rounded-xl bg-white border border-slate-200 cursor-pointer hover:border-brand-blue/40">
            <input
              type="checkbox"
              checked={value.descontar_pausa_sem_batida}
              onChange={(e) => onChange({ ...value, descontar_pausa_sem_batida: e.target.checked })}
              className="mt-0.5 rounded border-slate-300 text-brand-blue focus:ring-brand-blue"
            />
            <span className="text-xs text-slate-700">
              <strong className="block text-slate-900">Descontar pausa automática sem batida</strong>
              <span className="text-[11px] text-slate-500">
                Desconta {value.pausa_padrao_minutos} min se houver apenas 2 batidas e jornada &gt;{' '}
                {formatarMinutosParaHHMM(value.jornada_minima_para_pausa_minutos)}
              </span>
            </span>
          </label>

          <label className="flex items-start gap-2.5 p-2.5 rounded-xl bg-white border border-slate-200 cursor-pointer hover:border-brand-blue/40">
            <input
              type="checkbox"
              checked={value.tolerancia_clt_ativa}
              onChange={(e) => onChange({ ...value, tolerancia_clt_ativa: e.target.checked })}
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

      {/* 2. Regra de Vale-Refeição (VR) */}
      <div className="bg-amber-50/50 border border-amber-200/80 rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-bold text-amber-900 uppercase tracking-wider flex items-center gap-1.5">
            <Utensils className="w-3.5 h-3.5 text-amber-600" /> Regra de Vale-Refeição (VR / Alimentação)
          </h4>
          <label className="flex items-center gap-2 text-xs font-semibold text-amber-900 cursor-pointer">
            <input
              type="checkbox"
              checked={value.regra_vr.ativo}
              onChange={(e) =>
                onChange({ ...value, regra_vr: { ...value.regra_vr, ativo: e.target.checked } })
              }
              className="rounded border-amber-300 text-amber-600"
            />
            Apurar VR automaticamente
          </label>
        </div>

        {value.regra_vr.ativo && (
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
                    onChange({ ...value, regra_vr: { ...value.regra_vr, gatilho_minutos: mins } });
                    setVrGatilhoTxt(formatarMinutosParaHHMM(mins));
                  } else {
                    setVrGatilhoTxt(formatarMinutosParaHHMM(value.regra_vr.gatilho_minutos));
                  }
                }}
                placeholder="06:00"
                className="w-full px-3 py-2 text-xs font-mono bg-white border border-amber-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-400/30"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Base de Cálculo VR</label>
              <select
                value={value.regra_vr.base_calculo}
                onChange={(e) =>
                  onChange({
                    ...value,
                    regra_vr: { ...value.regra_vr, base_calculo: e.target.value as 'bruto' | 'liquido' }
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
                value={value.regra_vr.valor_unitario}
                onChange={(e) =>
                  onChange({
                    ...value,
                    regra_vr: { ...value.regra_vr, valor_unitario: Math.max(0, Number(e.target.value || 0)) }
                  })
                }
                className="w-full px-3 py-2 text-xs bg-white border border-amber-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-400/30"
              />
            </div>

            <label className="flex items-center gap-2 p-2.5 rounded-xl bg-white border border-amber-200 cursor-pointer">
              <input
                type="checkbox"
                checked={value.regra_vr.aplicar_tolerancia_clt_vr}
                onChange={(e) =>
                  onChange({
                    ...value,
                    regra_vr: { ...value.regra_vr, aplicar_tolerancia_clt_vr: e.target.checked }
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
                value={value.regra_he.percentual_he_1}
                onChange={(e) =>
                  onChange({
                    ...value,
                    regra_he: { ...value.regra_he, percentual_he_1: Number(e.target.value || 50) }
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
                value={value.regra_he.percentual_he_2}
                onChange={(e) =>
                  onChange({
                    ...value,
                    regra_he: { ...value.regra_he, percentual_he_2: Number(e.target.value || 100) }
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
                value={value.regra_he.limite_diario_he_1_minutos ?? ''}
                onChange={(e) =>
                  onChange({
                    ...value,
                    regra_he: {
                      ...value.regra_he,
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
                checked={value.regra_he.feriado_he_100}
                onChange={(e) =>
                  onChange({ ...value, regra_he: { ...value.regra_he, feriado_he_100: e.target.checked } })
                }
                className="rounded border-slate-300 text-brand-blue"
              />
              Feriado 100% em HE Fator 2
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={value.regra_he.domingo_he_100}
                onChange={(e) =>
                  onChange({ ...value, regra_he: { ...value.regra_he, domingo_he_100: e.target.checked } })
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
                checked={value.adicional_noturno.ativo}
                onChange={(e) =>
                  onChange({
                    ...value,
                    adicional_noturno: { ...value.adicional_noturno, ativo: e.target.checked }
                  })
                }
                className="rounded border-indigo-300 text-indigo-600"
              />
              Ativo
            </label>
          </div>

          {value.adicional_noturno.ativo ? (
            <div className="space-y-2.5">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Percentual (%)</label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={value.adicional_noturno.percentual}
                    onChange={(e) =>
                      onChange({
                        ...value,
                        adicional_noturno: {
                          ...value.adicional_noturno,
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
                    checked={value.adicional_noturno.reducao_hora_noturna}
                    onChange={(e) =>
                      onChange({
                        ...value,
                        adicional_noturno: {
                          ...value.adicional_noturno,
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
                    checked={value.adicional_noturno.prorrogacao_pos_05h}
                    onChange={(e) =>
                      onChange({
                        ...value,
                        adicional_noturno: {
                          ...value.adicional_noturno,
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
