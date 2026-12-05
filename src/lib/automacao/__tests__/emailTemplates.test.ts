import { describe, expect, it } from 'vitest';
import {
  DEFAULT_AUTOMACAO_TEMPLATES_EMAIL,
  renderizarEmailGuia
} from '../emailTemplates';

describe('emailTemplates — Modelos de E-mail por Imposto + Assinatura', () => {
  it('seleciona template correto por imposto, substitui variáveis e anexa assinatura padrão', () => {
    const r = renderizarEmailGuia(DEFAULT_AUTOMACAO_TEMPLATES_EMAIL, {
      cliente: 'ADEGA LK LTDA',
      imposto: 'Simples Nacional',
      competencia: '11/2026',
      arquivo: 'DAS 112026.pdf',
      link_drive: 'https://drive.google.com/file/d/abc/view'
    });

    expect(r.template_usado).toBe('Simples Nacional');
    expect(r.email_assunto).toContain('DAS');
    expect(r.email_assunto).toContain('11/2026');
    expect(r.email_assunto).toContain('ADEGA LK LTDA');
    expect(r.email_corpo_texto).toContain('DAS 112026.pdf');
    expect(r.email_corpo_texto).toContain('Finup Assessoria');
    expect(r.email_corpo_html).toContain('<a href="https://drive.google.com/file/d/abc/view"');
  });

  it('usa fallback Padrão para outros impostos e respeita assinatura personalizada', () => {
    const custom = {
      ...DEFAULT_AUTOMACAO_TEMPLATES_EMAIL,
      templates: DEFAULT_AUTOMACAO_TEMPLATES_EMAIL.templates.map(t =>
        t.tipo_imposto === 'FGTS'
          ? {
              ...t,
              usar_assinatura_padrao: false,
              assinatura_personalizada: 'Departamento Pessoal — Ramal 20'
            }
          : t
      )
    };

    const fgts = renderizarEmailGuia(custom, {
      cliente: 'POWERSONG',
      imposto: 'FGTS',
      competencia: '11/2026',
      arquivo: 'FGTS 112026.pdf',
      link_drive: 'https://drive.google.com/file/d/fgts/view'
    });

    expect(fgts.template_usado).toBe('FGTS');
    expect(fgts.email_corpo_texto).toContain('Departamento Pessoal — Ramal 20');
    expect(fgts.email_corpo_texto).not.toContain('Equipe Fiscal & DP');

    const outro = renderizarEmailGuia(custom, {
      cliente: 'POWERSONG',
      imposto: 'ISS Municipal',
      competencia: '11/2026',
      arquivo: 'ISS 112026.pdf',
      link_drive: 'https://drive.google.com/file/d/iss/view'
    });

    expect(outro.template_usado).toBe('Padrão');
    expect(outro.email_assunto).toContain('ISS Municipal');
  });
});
