import { AutomacaoEmailTemplate, AutomacaoTemplatesEmailConfig } from '@/types';

export const VARIAVEIS_TEMPLATE_EMAIL = [
  { token: '{{cliente}}', label: 'Nome do Cliente' },
  { token: '{{imposto}}', label: 'Tipo de Imposto' },
  { token: '{{competencia}}', label: 'Competência (MM/AAAA)' },
  { token: '{{arquivo}}', label: 'Nome do PDF' },
  { token: '{{link_drive}}', label: 'Link do Drive' }
] as const;

export const DEFAULT_AUTOMACAO_TEMPLATES_EMAIL: AutomacaoTemplatesEmailConfig = {
  assinatura_padrao: [
    'Atenciosamente,',
    'Equipe Fiscal & DP — Finup Assessoria',
    'Atendimento via WhatsApp e E-mail'
  ].join('\n'),
  templates: [
    {
      id: 'tpl-simples-nacional',
      tipo_imposto: 'Simples Nacional',
      assunto: 'Guia DAS (Simples Nacional) - Ref. {{competencia}} | {{cliente}}',
      corpo_texto: [
        'Olá, {{cliente}}!',
        '',
        'Segue em anexo a guia do Simples Nacional (DAS) referente à competência {{competencia}}, já apurada pela nossa equipe.',
        '',
        '• Imposto: {{imposto}}',
        '• Competência: {{competencia}}',
        '• Arquivo: {{arquivo}}',
        '',
        'Lembramos de conferir a data de vencimento impressa no documento para evitar acréscimos legais. Caso prefira, você também pode abrir a guia diretamente pelo Google Drive:',
        '{{link_drive}}',
        '',
        'Qualquer dúvida sobre o faturamento ou cálculo, estamos à disposição.'
      ].join('\n'),
      usar_assinatura_padrao: true,
      assinatura_personalizada: ''
    },
    {
      id: 'tpl-inss',
      tipo_imposto: 'INSS',
      assunto: 'Guia INSS (DARF Previdenciário) - Ref. {{competencia}} | {{cliente}}',
      corpo_texto: [
        'Olá, {{cliente}}!',
        '',
        'Encaminhamos em anexo a guia de INSS (DARF Previdenciário / DCTFWeb) referente à competência {{competencia}}.',
        '',
        '• Obrigação: {{imposto}}',
        '• Competência: {{competencia}}',
        '• Arquivo: {{arquivo}}',
        '',
        'Link alternativo para visualização no Google Drive:',
        '{{link_drive}}',
        '',
        'Pedimos a gentileza de programar o pagamento até o vencimento. Em caso de dúvidas sobre a folha de pagamento, conte com nossa equipe.'
      ].join('\n'),
      usar_assinatura_padrao: true,
      assinatura_personalizada: ''
    },
    {
      id: 'tpl-fgts',
      tipo_imposto: 'FGTS',
      assunto: 'Guia FGTS Digital - Ref. {{competencia}} | {{cliente}}',
      corpo_texto: [
        'Olá, {{cliente}}!',
        '',
        'Segue em anexo a guia do FGTS referente à competência {{competencia}}, pronta para pagamento via Pix / código de barras.',
        '',
        '• Obrigação: {{imposto}}',
        '• Competência: {{competencia}}',
        '• Arquivo: {{arquivo}}',
        '',
        'Você também pode acessar o PDF diretamente pelo Google Drive:',
        '{{link_drive}}',
        '',
        'Permanecemos à disposição para qualquer esclarecimento.'
      ].join('\n'),
      usar_assinatura_padrao: true,
      assinatura_personalizada: ''
    },
    {
      id: 'tpl-padrao',
      tipo_imposto: 'Padrão',
      assunto: 'Guia {{imposto}} - Ref. {{competencia}} | {{cliente}}',
      corpo_texto: [
        'Olá, {{cliente}}!',
        '',
        'Segue em anexo a guia de {{imposto}} referente à competência {{competencia}}, já apurada pela equipe da Finup Assessoria.',
        '',
        '• Imposto: {{imposto}}',
        '• Competência: {{competencia}}',
        '• Arquivo: {{arquivo}}',
        '',
        'Acesso alternativo (Google Drive):',
        '{{link_drive}}',
        '',
        'Em caso de dúvidas, permanecemos à disposição pelo WhatsApp ou respondendo a este e-mail.'
      ].join('\n'),
      usar_assinatura_padrao: true,
      assinatura_personalizada: ''
    }
  ]
};

function normImposto(s: string): string {
  return (s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeHtml(str: string): string {
  return (str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Mescla configuração salva no banco com o fallback padrão para garantir estrutura íntegra.
 */
export function normalizarConfigTemplatesEmail(
  raw?: Partial<AutomacaoTemplatesEmailConfig> | null
): AutomacaoTemplatesEmailConfig {
  if (!raw || !Array.isArray(raw.templates) || raw.templates.length === 0) {
    return {
      assinatura_padrao: raw?.assinatura_padrao ?? DEFAULT_AUTOMACAO_TEMPLATES_EMAIL.assinatura_padrao,
      templates: DEFAULT_AUTOMACAO_TEMPLATES_EMAIL.templates.map(t => ({ ...t })),
      updated_at: raw?.updated_at
    };
  }

  return {
    assinatura_padrao:
      typeof raw.assinatura_padrao === 'string'
        ? raw.assinatura_padrao
        : DEFAULT_AUTOMACAO_TEMPLATES_EMAIL.assinatura_padrao,
    templates: raw.templates.map(t => ({
      ...t,
      usar_assinatura_padrao: t.usar_assinatura_padrao !== false
    })),
    updated_at: raw.updated_at
  };
}

/**
 * Seleciona o template correspondente ao `tipo_imposto` (com fallback para `Padrão`).
 */
export function encontrarTemplateParaImposto(
  config: AutomacaoTemplatesEmailConfig,
  tipoImposto?: string | null
): AutomacaoEmailTemplate {
  const alvo = normImposto(tipoImposto || '');
  const lista = config.templates.length > 0 ? config.templates : DEFAULT_AUTOMACAO_TEMPLATES_EMAIL.templates;

  // 1. Match exato normalizado
  const exato = lista.find(t => normImposto(t.tipo_imposto) === alvo);
  if (exato) return exato;

  // 2. Match por sinônimo (ex: "DAS" -> "Simples Nacional")
  if (alvo === 'das' || alvo.includes('simples') || alvo.includes('pgdas')) {
    const simples = lista.find(t => normImposto(t.tipo_imposto).includes('simples'));
    if (simples) return simples;
  }
  if (alvo.includes('inss') || alvo.includes('dctfweb') || alvo.includes('gps')) {
    const inss = lista.find(t => normImposto(t.tipo_imposto) === 'inss');
    if (inss) return inss;
  }
  if (alvo.includes('fgts') || alvo.includes('gfd')) {
    const fgts = lista.find(t => normImposto(t.tipo_imposto) === 'fgts');
    if (fgts) return fgts;
  }

  // 3. Fallback "Padrão"
  const padrao = lista.find(t => normImposto(t.tipo_imposto) === 'padrao');
  return padrao || lista[0];
}

export interface VariaveisRenderEmail {
  cliente: string;
  imposto: string;
  competencia: string;
  arquivo: string;
  link_drive: string;
}

function substituirVariaveis(texto: string, vars: VariaveisRenderEmail): string {
  return (texto || '')
    .replace(/\{\{\s*cliente\s*\}\}/gi, vars.cliente)
    .replace(/\{\{\s*imposto\s*\}\}/gi, vars.imposto)
    .replace(/\{\{\s*competencia\s*\}\}/gi, vars.competencia)
    .replace(/\{\{\s*arquivo\s*\}\}/gi, vars.arquivo)
    .replace(/\{\{\s*link_drive\s*\}\}/gi, vars.link_drive);
}

function formatarBlocoHtml(textoSubstituido: string): string {
  const escapado = escapeHtml(textoSubstituido);
  // Converte URLs http(s) em links clicáveis mantendo o texto legível
  const comLinks = escapado.replace(
    /(https?:\/\/[^\s<]+)/g,
    '<a href="$1" target="_blank" rel="noreferrer" style="color: #0052CC; font-weight: 600; text-decoration: underline;">$1</a>'
  );
  return comLinks.replace(/\r?\n/g, '<br/>');
}

/**
 * Renderiza assunto, corpo texto plano e corpo HTML profissional prontos para envio pelo GmailApp.
 */
export function renderizarEmailGuia(
  configRaw: AutomacaoTemplatesEmailConfig | null | undefined,
  vars: VariaveisRenderEmail
): {
  template_usado: string;
  email_assunto: string;
  email_corpo_texto: string;
  email_corpo_html: string;
} {
  const config = normalizarConfigTemplatesEmail(configRaw);
  const template = encontrarTemplateParaImposto(config, vars.imposto);

  const assunto = substituirVariaveis(template.assunto, vars).trim();
  const corpoBase = substituirVariaveis(template.corpo_texto, vars).trim();

  const assinaturaBruta = template.usar_assinatura_padrao
    ? config.assinatura_padrao
    : template.assinatura_personalizada || '';
  const assinaturaFinal = substituirVariaveis(assinaturaBruta, vars).trim();

  const corpoTexto = assinaturaFinal
    ? `${corpoBase}\n\n${assinaturaFinal}`
    : corpoBase;

  const corpoHtmlInterno = formatarBlocoHtml(corpoBase);
  const assinaturaHtmlInterno = assinaturaFinal
    ? `<div style="margin-top: 22px; padding-top: 16px; border-top: 1px solid #e2e8f0; font-size: 13px; color: #334155;">${formatarBlocoHtml(assinaturaFinal)}</div>`
    : '';

  const corpoHtml = [
    '<div style="font-family: Arial, Helvetica, sans-serif; color: #0f172a; max-width: 620px; margin: 0 auto; line-height: 1.65;">',
    '<div style="background: #0f172a; color: #ffffff; padding: 18px 24px; border-radius: 12px 12px 0 0;">',
    '<strong style="font-size: 16px; letter-spacing: 0.2px;">Finup Assessoria</strong>',
    `<div style="font-size: 12px; color: #94a3b8; margin-top: 2px;">Envio Oficial de Guia • ${escapeHtml(vars.imposto)} (${escapeHtml(vars.competencia)})</div>`,
    '</div>',
    '<div style="border: 1px solid #e2e8f0; border-top: none; padding: 24px; border-radius: 0 0 12px 12px; background: #ffffff; font-size: 14px; color: #1e293b;">',
    `<div>${corpoHtmlInterno}</div>`,
    assinaturaHtmlInterno,
    '</div>',
    '</div>'
  ].join('');

  return {
    template_usado: template.tipo_imposto,
    email_assunto: assunto,
    email_corpo_texto: corpoTexto,
    email_corpo_html: corpoHtml
  };
}
