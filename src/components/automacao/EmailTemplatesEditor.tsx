'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '@/context/AppContext';
import { AutomacaoEmailTemplate, AutomacaoTemplatesEmailConfig } from '@/types';
import {
  DEFAULT_AUTOMACAO_TEMPLATES_EMAIL,
  renderizarEmailGuia,
  VARIAVEIS_TEMPLATE_EMAIL
} from '@/lib/automacao/emailTemplates';
import {
  CheckCircle2,
  Eye,
  Mail,
  Paperclip,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Trash2
} from 'lucide-react';

interface EmailTemplatesEditorProps {
  onSalvoToast?: (msg: string) => void;
}

export function EmailTemplatesEditor({ onSalvoToast }: EmailTemplatesEditorProps) {
  const { automacaoTemplatesEmail, saveAutomacaoTemplatesEmail } = useApp();

  const [draft, setDraft] = useState<AutomacaoTemplatesEmailConfig>(() => ({
    assinatura_padrao: automacaoTemplatesEmail.assinatura_padrao,
    templates: automacaoTemplatesEmail.templates.map(t => ({ ...t }))
  }));
  const [templateAtivoId, setTemplateAtivoId] = useState<string>(
    () => automacaoTemplatesEmail.templates[0]?.id || 'tpl-simples-nacional'
  );
  const [campoFocado, setCampoFocado] = useState<'assunto' | 'corpo' | 'assinatura'>('corpo');
  const [novoImpostoNome, setNovoImpostoNome] = useState('');
  const [mostrandoNovoForm, setMostrandoNovoForm] = useState(false);

  const assuntoRef = useRef<HTMLInputElement | null>(null);
  const corpoRef = useRef<HTMLTextAreaElement | null>(null);
  const assinaturaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    setDraft({
      assinatura_padrao: automacaoTemplatesEmail.assinatura_padrao,
      templates: automacaoTemplatesEmail.templates.map(t => ({ ...t }))
    });
  }, [automacaoTemplatesEmail]);

  const templateAtivo: AutomacaoEmailTemplate = useMemo(() => {
    return (
      draft.templates.find(t => t.id === templateAtivoId) ||
      draft.templates[0] ||
      DEFAULT_AUTOMACAO_TEMPLATES_EMAIL.templates[0]
    );
  }, [draft.templates, templateAtivoId]);

  const atualizarTemplateAtivo = (patch: Partial<AutomacaoEmailTemplate>) => {
    setDraft(prev => ({
      ...prev,
      templates: prev.templates.map(t =>
        t.id === templateAtivo.id ? { ...t, ...patch } : t
      )
    }));
  };

  const inserirVariavel = (token: string) => {
    if (campoFocado === 'assunto') {
      const el = assuntoRef.current;
      const atual = templateAtivo.assunto || '';
      if (el && typeof el.selectionStart === 'number') {
        const start = el.selectionStart;
        const end = el.selectionEnd ?? start;
        const next = atual.slice(0, start) + token + atual.slice(end);
        atualizarTemplateAtivo({ assunto: next });
        setTimeout(() => {
          el.focus();
          el.setSelectionRange(start + token.length, start + token.length);
        }, 0);
      } else {
        atualizarTemplateAtivo({ assunto: `${atual} ${token}`.trim() });
      }
      return;
    }

    if (campoFocado === 'assinatura') {
      const el = assinaturaRef.current;
      const usandoPadrao = templateAtivo.usar_assinatura_padrao;
      const atual = usandoPadrao
        ? draft.assinatura_padrao
        : templateAtivo.assinatura_personalizada || '';
      const aplicar = (next: string) => {
        if (usandoPadrao) {
          setDraft(prev => ({ ...prev, assinatura_padrao: next }));
        } else {
          atualizarTemplateAtivo({ assinatura_personalizada: next });
        }
      };

      if (el && typeof el.selectionStart === 'number') {
        const start = el.selectionStart;
        const end = el.selectionEnd ?? start;
        aplicar(atual.slice(0, start) + token + atual.slice(end));
        setTimeout(() => {
          el.focus();
          el.setSelectionRange(start + token.length, start + token.length);
        }, 0);
      } else {
        aplicar(`${atual} ${token}`.trim());
      }
      return;
    }

    // Padrão: insere no corpo do e-mail
    const el = corpoRef.current;
    const atual = templateAtivo.corpo_texto || '';
    if (el && typeof el.selectionStart === 'number') {
      const start = el.selectionStart;
      const end = el.selectionEnd ?? start;
      const next = atual.slice(0, start) + token + atual.slice(end);
      atualizarTemplateAtivo({ corpo_texto: next });
      setTimeout(() => {
        el.focus();
        el.setSelectionRange(start + token.length, start + token.length);
      }, 0);
    } else {
      atualizarTemplateAtivo({ corpo_texto: `${atual}${atual ? ' ' : ''}${token}` });
    }
  };

  const adicionarNovoTemplate = (e: React.FormEvent) => {
    e.preventDefault();
    const nome = novoImpostoNome.trim();
    if (!nome) return;
    const id = `tpl-${Date.now()}`;
    const padrao = DEFAULT_AUTOMACAO_TEMPLATES_EMAIL.templates[3];
    const novo: AutomacaoEmailTemplate = {
      id,
      tipo_imposto: nome,
      assunto: padrao.assunto,
      corpo_texto: padrao.corpo_texto,
      usar_assinatura_padrao: true,
      assinatura_personalizada: ''
    };
    setDraft(prev => ({
      ...prev,
      templates: [...prev.templates, novo]
    }));
    setTemplateAtivoId(id);
    setNovoImpostoNome('');
    setMostrandoNovoForm(false);
  };

  const removerTemplate = (id: string) => {
    const alvo = draft.templates.find(t => t.id === id);
    if (!alvo || alvo.tipo_imposto === 'Padrão' || draft.templates.length <= 1) return;
    const restantes = draft.templates.filter(t => t.id !== id);
    setDraft(prev => ({ ...prev, templates: restantes }));
    setTemplateAtivoId(restantes[0].id);
  };

  const handleSalvar = () => {
    saveAutomacaoTemplatesEmail(draft);
    onSalvoToast?.('Modelos de e-mail e assinatura salvos na nuvem! Próximos envios já usarão este texto.');
  };

  const handleRestaurarPadrao = () => {
    setDraft({
      assinatura_padrao: DEFAULT_AUTOMACAO_TEMPLATES_EMAIL.assinatura_padrao,
      templates: DEFAULT_AUTOMACAO_TEMPLATES_EMAIL.templates.map(t => ({ ...t }))
    });
    setTemplateAtivoId(DEFAULT_AUTOMACAO_TEMPLATES_EMAIL.templates[0].id);
    onSalvoToast?.('Modelos restaurados para o padrão (clique em "Salvar Modelos" para gravar).');
  };

  // Prévia ao vivo usando o mesmo motor do endpoint /api/automacao/pendentes-email
  const exemploArquivo =
    templateAtivo.tipo_imposto === 'INSS'
      ? 'INSS 112026.pdf'
      : templateAtivo.tipo_imposto === 'FGTS'
      ? 'FGTS 112026.pdf'
      : templateAtivo.tipo_imposto === 'Simples Nacional'
      ? 'DAS 112026.pdf'
      : `${templateAtivo.tipo_imposto.toUpperCase().replace(/\s+/g, '')} 112026.pdf`;

  const previa = useMemo(
    () =>
      renderizarEmailGuia(draft, {
        cliente: 'ADEGA LK LTDA',
        imposto: templateAtivo.tipo_imposto === 'Padrão' ? 'DARF Federal' : templateAtivo.tipo_imposto,
        competencia: '11/2026',
        arquivo: exemploArquivo,
        link_drive: 'https://drive.google.com/file/d/1ExemploGuiaFinup/view'
      }),
    [draft, templateAtivo.tipo_imposto, exemploArquivo]
  );

  const alterado = useMemo(
    () =>
      JSON.stringify({ a: draft.assinatura_padrao, t: draft.templates }) !==
      JSON.stringify({
        a: automacaoTemplatesEmail.assinatura_padrao,
        t: automacaoTemplatesEmail.templates
      }),
    [draft, automacaoTemplatesEmail]
  );

  return (
    <div className="space-y-5">
      {/* Barra superior: Seletor de Imposto + Botões de Ação */}
      <div className="bg-white border border-slate-200 rounded-3xl p-4 sm:p-5 shadow-subtle space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
              <Mail className="w-5 h-5 text-brand-blue" />
              Modelos de E-mail por Imposto &amp; Assinatura
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Personalize o texto enviado automaticamente pelo Gmail para cada tributo. O Google Apps Script consome
              estes modelos direto do GestUp.
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {alterado && (
              <span className="px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 text-[11px] font-bold">
                Alterações não salvas
              </span>
            )}
            <button
              type="button"
              onClick={handleRestaurarPadrao}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-all"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Restaurar Padrão</span>
            </button>
            <button
              type="button"
              onClick={handleSalvar}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand-blue hover:bg-brand-blue-hover text-white text-xs font-bold shadow-sm transition-all"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Salvar Modelos na Nuvem</span>
            </button>
          </div>
        </div>

        {/* Pills de Imposto */}
        <div className="flex items-center gap-2 flex-wrap pt-2 border-t border-slate-100">
          {draft.templates.map(tpl => {
            const ativo = tpl.id === templateAtivo.id;
            return (
              <div key={tpl.id} className="inline-flex items-center">
                <button
                  type="button"
                  onClick={() => setTemplateAtivoId(tpl.id)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all border ${
                    ativo
                      ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {tpl.tipo_imposto}
                </button>
                {ativo &&
                  !['Simples Nacional', 'INSS', 'FGTS', 'Padrão'].includes(tpl.tipo_imposto) && (
                    <button
                      type="button"
                      onClick={() => removerTemplate(tpl.id)}
                      title="Excluir modelo customizado"
                      className="ml-1 p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
              </div>
            );
          })}

          {mostrandoNovoForm ? (
            <form onSubmit={adicionarNovoTemplate} className="inline-flex items-center gap-1.5">
              <input
                type="text"
                autoFocus
                value={novoImpostoNome}
                onChange={e => setNovoImpostoNome(e.target.value)}
                placeholder="Ex: DARF, ISS, ICMS..."
                className="px-3 py-1.5 text-xs bg-white border border-brand-blue rounded-xl focus:outline-none w-40"
              />
              <button
                type="submit"
                className="px-3 py-1.5 rounded-xl bg-brand-blue text-white text-xs font-bold"
              >
                Criar
              </button>
              <button
                type="button"
                onClick={() => setMostrandoNovoForm(false)}
                className="px-2 py-1.5 rounded-xl bg-slate-100 text-slate-600 text-xs font-bold"
              >
                Cancelar
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setMostrandoNovoForm(true)}
              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-dashed border-slate-300 text-slate-600 hover:border-brand-blue hover:text-brand-blue text-xs font-bold transition-all"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Novo Imposto</span>
            </button>
          )}
        </div>
      </div>

      {/* Grade Editor (Esquerda) + Prévia ao Vivo (Direita) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* COLUNA ESQUERDA: EDITOR */}
        <div className="xl:col-span-6 bg-white border border-slate-200 rounded-3xl p-5 shadow-subtle space-y-4">
          {/* Chips de Variáveis Dinâmicas */}
          <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-brand-blue" />
                Clique para inserir variável no campo ({campoFocado}):
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {VARIAVEIS_TEMPLATE_EMAIL.map(v => (
                <button
                  key={v.token}
                  type="button"
                  onClick={() => inserirVariavel(v.token)}
                  title={`Inserir ${v.label}`}
                  className="px-2.5 py-1 rounded-lg bg-white hover:bg-brand-blue hover:text-white border border-slate-200 text-brand-blue font-mono text-[11px] font-bold transition-all shadow-2xs"
                >
                  {v.token}
                </button>
              ))}
            </div>
          </div>

          {/* Assunto */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Assunto do E-mail ({templateAtivo.tipo_imposto})
            </label>
            <input
              ref={assuntoRef}
              type="text"
              value={templateAtivo.assunto}
              onFocus={() => setCampoFocado('assunto')}
              onChange={e => atualizarTemplateAtivo({ assunto: e.target.value })}
              className="w-full px-3.5 py-2.5 text-xs font-semibold bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-blue/20"
            />
          </div>

          {/* Corpo do E-mail */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Corpo da Mensagem
            </label>
            <textarea
              ref={corpoRef}
              rows={10}
              value={templateAtivo.corpo_texto}
              onFocus={() => setCampoFocado('corpo')}
              onChange={e => atualizarTemplateAtivo({ corpo_texto: e.target.value })}
              className="w-full px-3.5 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-blue/20 leading-relaxed"
            />
          </div>

          {/* Assinatura Padrão / Personalizada */}
          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-xs font-extrabold text-slate-800">
                Assinatura do E-mail
              </span>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={templateAtivo.usar_assinatura_padrao}
                  onChange={e =>
                    atualizarTemplateAtivo({ usar_assinatura_padrao: e.target.checked })
                  }
                  className="rounded border-slate-300 text-brand-blue"
                />
                Usar assinatura padrão do escritório
              </label>
            </div>

            {templateAtivo.usar_assinatura_padrao ? (
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  Assinatura Padrão (aplicada a todos os modelos com a opção marcada)
                </label>
                <textarea
                  ref={assinaturaRef}
                  rows={3}
                  value={draft.assinatura_padrao}
                  onFocus={() => setCampoFocado('assinatura')}
                  onChange={e =>
                    setDraft(prev => ({ ...prev, assinatura_padrao: e.target.value }))
                  }
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-blue/20"
                />
              </div>
            ) : (
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  Assinatura Personalizada (exclusiva para {templateAtivo.tipo_imposto})
                </label>
                <textarea
                  ref={assinaturaRef}
                  rows={3}
                  value={templateAtivo.assinatura_personalizada || ''}
                  onFocus={() => setCampoFocado('assinatura')}
                  onChange={e =>
                    atualizarTemplateAtivo({ assinatura_personalizada: e.target.value })
                  }
                  placeholder="Digite a assinatura específica para este imposto..."
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-blue/20"
                />
              </div>
            )}
          </div>
        </div>

        {/* COLUNA DIREITA: PRÉVIA AO VIVO */}
        <div className="xl:col-span-6 bg-white border border-slate-200 rounded-3xl p-5 shadow-subtle flex flex-col space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
              <Eye className="w-4 h-4 text-brand-blue" />
              Prévia ao Vivo (Como o Cliente Recebe)
            </h4>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
              <CheckCircle2 className="w-3 h-3" /> Exemplo: ADEGA LK • 11/2026
            </span>
          </div>

          {/* Cabeçalho simulado do Gmail */}
          <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 text-xs space-y-1.5">
            <div className="flex items-center gap-2">
              <span className="text-slate-400 font-semibold w-14 shrink-0">De:</span>
              <span className="font-bold text-slate-800">Finup Assessoria &lt;remetente@finup.com.br&gt;</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-slate-400 font-semibold w-14 shrink-0">Para:</span>
              <span className="text-slate-700">financeiro@adegalk.com.br</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-slate-400 font-semibold w-14 shrink-0">Assunto:</span>
              <span className="font-extrabold text-slate-900">{previa.email_assunto}</span>
            </div>
            <div className="flex items-center gap-2 pt-1">
              <span className="text-slate-400 font-semibold w-14 shrink-0">Anexo:</span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-slate-200 font-mono text-[11px] font-bold text-brand-blue">
                <Paperclip className="w-3 h-3" /> {exemploArquivo}
              </span>
            </div>
          </div>

          {/* Renderização exata do HTML enviado pela API */}
          <div
            className="flex-1 p-4 rounded-2xl bg-slate-100/70 border border-slate-200 overflow-y-auto"
            dangerouslySetInnerHTML={{ __html: previa.email_corpo_html }}
          />
        </div>
      </div>
    </div>
  );
}
