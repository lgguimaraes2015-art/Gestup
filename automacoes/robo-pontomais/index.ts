import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import readline from 'readline/promises';
import { stdin as input, stdout as output } from 'process';
import { chromium, Download, Page } from 'playwright';

interface EmpresaGestUp {
  id: string;
  nome: string;
  cnpj_cpf: string;
  drive_pasta_nome: string | null;
  qtd_funcionarios_dp: number;
}

interface RespostaImportacaoRobo {
  ok: boolean;
  error?: string;
  fechamento_id?: string;
  empresa_id?: string;
  empresa_nome?: string;
  competencia?: string;
  status?: string;
  arquivo_origem?: string;
  conferencia_path?: string;
  estatisticas?: {
    total_colaboradores: number;
    conciliados_automaticamente: number;
    sem_vinculo_cadastro: number;
    total_normais_hhmm: string;
    total_he_50_hhmm: string;
    total_he_100_hhmm: string;
    total_noturno_hhmm: string;
    total_faltas_hhmm: string;
    total_vrs: number;
    qtd_alertas_criticos: number;
    qtd_alertas_atencao: number;
    qtd_divergencias_pontomais: number;
    valor_total_estimado: number;
  };
  colaboradores?: {
    nome_planilha: string;
    funcionario_nome: string;
    conciliado: boolean;
    dias_trabalhados: number;
    normais: string;
    he_50: string;
    he_100: string;
    vrs: number;
    alertas_criticos: number;
  }[];
}

const DOWNLOADS_DIR = path.resolve(__dirname, 'downloads');

function calcularMesAnterior(): {
  competencia: string;
  inicioBR: string;
  fimBR: string;
  inicioISO: string;
  fimISO: string;
} {
  const hoje = new Date();
  let ano = hoje.getFullYear();
  let mes = hoje.getMonth(); // 0..11 -> mês anterior em base 1..12
  if (mes === 0) {
    mes = 12;
    ano -= 1;
  }
  return montarPeriodoCompetencia(mes, ano);
}

function montarPeriodoCompetencia(mes: number, ano: number) {
  const ultimoDia = new Date(ano, mes, 0).getDate();
  const mm = String(mes).padStart(2, '0');
  const ddFim = String(ultimoDia).padStart(2, '0');
  return {
    competencia: `${mm}/${ano}`,
    inicioBR: `01/${mm}/${ano}`,
    fimBR: `${ddFim}/${mm}/${ano}`,
    inicioISO: `${ano}-${mm}-01`,
    fimISO: `${ano}-${mm}-${ddFim}`
  };
}

function parseCompetenciaUsuario(entrada: string) {
  const limpo = entrada.trim();
  const m = limpo.match(/^(0?[1-9]|1[0-2])\/(20\d{2})$/);
  if (!m) return null;
  return montarPeriodoCompetencia(parseInt(m[1], 10), parseInt(m[2], 10));
}

function obterArgArquivo(): string | null {
  const idx = process.argv.findIndex(a => a === '--arquivo' || a === '-f');
  if (idx >= 0 && process.argv[idx + 1]) {
    return path.resolve(process.argv[idx + 1]);
  }
  return null;
}

function normalizarBaseUrl(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

async function listarEmpresasGestUp(
  baseUrl: string,
  secret: string
): Promise<EmpresaGestUp[]> {
  try {
    const res = await fetch(`${baseUrl}/api/ponto/importar-robo`, {
      method: 'GET',
      headers: { 'x-automacao-secret': secret }
    });
    if (!res.ok) return [];
    const json = (await res.json()) as { ok?: boolean; empresas?: EmpresaGestUp[] };
    return json.ok && Array.isArray(json.empresas) ? json.empresas : [];
  } catch {
    return [];
  }
}

async function selecionarEmpresa(
  rl: readline.Interface,
  baseUrl: string,
  secret: string
): Promise<{ id: string; nome: string }> {
  const padraoEnv = (process.env.GESTUP_EMPRESA_ID || '').trim();
  const empresas = await listarEmpresasGestUp(baseUrl, secret);

  if (empresas.length === 0) {
    if (padraoEnv) return { id: padraoEnv, nome: padraoEnv };
    const digitado = (
      await rl.question('Informe o ID ou nome exato da empresa no GestUp: ')
    ).trim();
    if (!digitado) throw new Error('Empresa não informada.');
    return { id: digitado, nome: digitado };
  }

  console.log('\n📋 Empresas cadastradas no GestUp:');
  empresas.forEach((emp, i) => {
    const marca = padraoEnv && (emp.id === padraoEnv || emp.nome === padraoEnv) ? ' [Padrão .env]' : '';
    console.log(
      `   [${i + 1}] ${emp.nome} (${emp.qtd_funcionarios_dp} func. DP)${marca}`
    );
  });

  const padraoObj = padraoEnv
    ? empresas.find(e => e.id === padraoEnv || e.nome === padraoEnv)
    : empresas[0];

  const promptTexto = padraoObj
    ? `\nEscolha o número da empresa (ENTER para "${padraoObj.nome}"): `
    : '\nEscolha o número da empresa: ';

  const resp = (await rl.question(promptTexto)).trim();
  if (!resp && padraoObj) {
    return { id: padraoObj.id, nome: padraoObj.nome };
  }

  const num = parseInt(resp, 10);
  if (!isNaN(num) && num >= 1 && num <= empresas.length) {
    const escolhida = empresas[num - 1];
    return { id: escolhida.id, nome: escolhida.nome };
  }

  return { id: resp || padraoObj.id, nome: resp || padraoObj.nome };
}

async function detectarCaptchaOu2FA(page: Page): Promise<boolean> {
  const url = page.url().toLowerCase();
  if (url.includes('2fa') || url.includes('mfa') || url.includes('verify') || url.includes('challenge')) {
    return true;
  }

  const seletoresDesafio = [
    'iframe[src*="recaptcha"]',
    'iframe[src*="hcaptcha"]',
    'iframe[src*="turnstile"]',
    '[class*="captcha"]',
    'input[name*="code"]',
    'input[name*="token"]',
    'input[placeholder*="código" i]'
  ];

  for (const sel of seletoresDesafio) {
    if ((await page.locator(sel).count()) > 0) {
      return true;
    }
  }
  return false;
}

async function baixarRelatorioPontomais(params: {
  rl: readline.Interface;
  email: string;
  senha: string;
  pontomaisUrl: string;
  periodo: ReturnType<typeof montarPeriodoCompetencia>;
}): Promise<string> {
  const { rl, email, senha, pontomaisUrl, periodo } = params;

  fs.mkdirSync(DOWNLOADS_DIR, { recursive: true });

  console.log('\n🌐 Abrindo navegador Chromium visível (headless: false)...');
  const browser = await chromium.launch({
    headless: false,
    slowMo: 80
  });

  const context = await browser.newContext({
    acceptDownloads: true,
    viewport: { width: 1366, height: 860 },
    locale: 'pt-BR'
  });

  const page = await context.newPage();

  try {
    console.log(`🔑 Acessando Pontomais: ${pontomaisUrl}`);
    await page.goto(pontomaisUrl, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForTimeout(1500);

    // Preenche e-mail e senha usando seletores resilientes
    const campoEmail = page
      .locator('input[type="email"], input[name*="login" i], input[name*="email" i], input[placeholder*="e-mail" i]')
      .first();
    const campoSenha = page.locator('input[type="password"]').first();

    if ((await campoEmail.count()) > 0 && (await campoSenha.count()) > 0) {
      await campoEmail.fill(email);
      await campoSenha.fill(senha);

      const btnEntrar = page
        .locator('button[type="submit"], button:has-text("Entrar"), button:has-text("Acessar"), button:has-text("Login")')
        .first();
      if ((await btnEntrar.count()) > 0) {
        await btnEntrar.click();
      } else {
        await campoSenha.press('Enter');
      }
      await page.waitForTimeout(3000);
    }

    // Pausa humana obrigatória se houver CAPTCHA, 2FA ou se ainda estiver na tela de login
    const precisaHumanoLogin =
      (await detectarCaptchaOu2FA(page)) ||
      page.url().toLowerCase().includes('login') ||
      (await page.locator('input[type="password"]').count()) > 0;

    if (precisaHumanoLogin) {
      console.log('\n⚠️  ATENÇÃO: CAPTCHA, verificação 2FA ou confirmação extra detectada no navegador.');
      console.log('   Resolva diretamente na janela do Chromium aberta e aguarde carregar o painel do Pontomais.');
      await rl.question('   Quando estiver logado no Pontomais, pressione ENTER aqui para o robô continuar... ');
    }

    // Navega até Relatórios -> Relatório de Jornada
    console.log('\n📊 Navegando até Relatórios → Relatório de Jornada...');
    const menuRelatorios = page
      .locator('a:has-text("Relatórios"), button:has-text("Relatórios"), span:has-text("Relatórios")')
      .first();
    if ((await menuRelatorios.count()) > 0) {
      await menuRelatorios.click().catch(() => {});
      await page.waitForTimeout(1500);
    }

    const linkJornada = page
      .locator('a:has-text("Jornada"), button:has-text("Jornada"), span:has-text("Relatório de Jornada")')
      .first();
    if ((await linkJornada.count()) > 0) {
      await linkJornada.click().catch(() => {});
      await page.waitForTimeout(2000);
    }

    // Tenta preencher filtro de período (início e fim) automaticamente
    console.log(`📅 Aplicando período ${periodo.inicioBR} até ${periodo.fimBR}...`);
    const inputsData = page.locator(
      'input[placeholder*="data" i], input[name*="start" i], input[name*="end" i], input[name*="inicio" i], input[name*="fim" i], input[type="date"]'
    );
    const qtdInputsData = await inputsData.count();
    if (qtdInputsData >= 2) {
      try {
        const tipo0 = await inputsData.nth(0).getAttribute('type');
        await inputsData.nth(0).fill(tipo0 === 'date' ? periodo.inicioISO : periodo.inicioBR);
        const tipo1 = await inputsData.nth(1).getAttribute('type');
        await inputsData.nth(1).fill(tipo1 === 'date' ? periodo.fimISO : periodo.fimBR);
      } catch {
        // Caso o seletor de datas do Pontomais use datepicker customizado, o usuário pode confirmar no navegador
      }
    }

    // Prepara escuta de download antes de tentar clicar em Exportar -> Excel
    const downloadPromise: Promise<Download> = page.waitForEvent('download', {
      timeout: 300000 // até 5 minutos se o usuário precisar ajustar filtro/clicar manualmente
    });

    const btnExportar = page
      .locator('button:has-text("Exportar"), button:has-text("Baixar"), button:has-text("Excel"), a:has-text("Excel")')
      .first();

    if ((await btnExportar.count()) > 0) {
      await btnExportar.click().catch(() => {});
      await page.waitForTimeout(1000);

      const opcaoExcel = page
        .locator('button:has-text("Excel"), a:has-text("Excel"), li:has-text("Excel"), span:has-text("XLS")')
        .first();
      if ((await opcaoExcel.count()) > 0) {
        await opcaoExcel.click().catch(() => {});
      }
    }

    console.log('\n⏳ Aguardando o download do arquivo Excel (.xlsx) do Pontomais...');
    console.log(
      `   (Dica: se o Pontomais pedir confirmação de filtro/empresa ou botão "Excel", selecione ${periodo.inicioBR} a ${periodo.fimBR} e clique em Exportar no navegador — o robô captura o arquivo automaticamente!)`
    );

    const download = await downloadPromise;
    const nomeSugerido = download.suggestedFilename() || `Relatorio_Jornada_${periodo.competencia.replace('/', '-')}.xlsx`;
    const ext = path.extname(nomeSugerido) || '.xlsx';
    const carimbo = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const nomeBackup = `Pontomais_Jornada_${periodo.competencia.replace('/', '-')}_${carimbo}${ext}`;
    const caminhoLocal = path.join(DOWNLOADS_DIR, nomeBackup);

    await download.saveAs(caminhoLocal);
    console.log(`✅ Backup local salvo em: ${caminhoLocal}`);

    return caminhoLocal;
  } finally {
    await browser.close();
  }
}

async function enviarPlanilhaParaGestUp(params: {
  caminhoArquivo: string;
  empresaId: string;
  competencia: string;
  baseUrl: string;
  secret: string;
}): Promise<RespostaImportacaoRobo> {
  const { caminhoArquivo, empresaId, competencia, baseUrl, secret } = params;

  const bytes = fs.readFileSync(caminhoArquivo);
  const nomeArquivo = path.basename(caminhoArquivo);
  const blob = new Blob([bytes], {
    type: nomeArquivo.endsWith('.csv')
      ? 'text/csv'
      : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  });

  const form = new FormData();
  form.append('arquivo', blob, nomeArquivo);
  form.append('empresa_id', empresaId);
  form.append('competencia', competencia);

  console.log(`\n🚀 Enviando "${nomeArquivo}" para ${baseUrl}/api/ponto/importar-robo ...`);

  const response = await fetch(`${baseUrl}/api/ponto/importar-robo`, {
    method: 'POST',
    headers: {
      'x-automacao-secret': secret
    },
    body: form
  });

  const texto = await response.text();
  let json: RespostaImportacaoRobo;
  try {
    json = JSON.parse(texto) as RespostaImportacaoRobo;
  } catch {
    throw new Error(`Resposta inesperada do servidor (HTTP ${response.status}): ${texto.slice(0, 300)}`);
  }

  if (!response.ok || !json.ok) {
    throw new Error(`Falha HTTP ${response.status}: ${json.error || texto}`);
  }

  return json;
}

async function main() {
  console.log('====================================================================');
  console.log('   🤖  ROBÔ LOCAL PONTOMAIS -> GESTUP v2.0 (fin.up Consultoria)    ');
  console.log('====================================================================');

  const gestupBaseUrl = normalizarBaseUrl(process.env.GESTUP_BASE_URL || '');
  const secretKey = (process.env.AUTOMACAO_SECRET_KEY || '').trim();
  const pontomaisEmail = (process.env.PONTOMAIS_EMAIL || '').trim();
  const pontomaisSenha = (process.env.PONTOMAIS_SENHA || '').trim();
  const pontomaisUrl = (process.env.PONTOMAIS_URL || 'https://app2.pontomais.com.br').trim();

  if (!gestupBaseUrl || gestupBaseUrl.includes('SEU-GESTUP')) {
    throw new Error('Configure GESTUP_BASE_URL no arquivo .env antes de rodar o robô.');
  }
  if (!secretKey) {
    throw new Error('Configure AUTOMACAO_SECRET_KEY no arquivo .env (mesma chave da Vercel).');
  }

  const rl = readline.createInterface({ input, output });

  try {
    // 1. Competência (padrão: mês anterior completo)
    const padraoPeriodo = calcularMesAnterior();
    const entradaComp = await rl.question(
      `\n📅 Competência MM/AAAA (ENTER para mês anterior completo: ${padraoPeriodo.competencia} [${padraoPeriodo.inicioBR} a ${padraoPeriodo.fimBR}]): `
    );

    const periodo = entradaComp.trim()
      ? parseCompetenciaUsuario(entradaComp)
      : padraoPeriodo;

    if (!periodo) {
      throw new Error(`Competência inválida "${entradaComp}". Use o formato MM/AAAA (ex: 11/2026).`);
    }

    // 2. Seleção da Empresa no GestUp
    const empresa = await selecionarEmpresa(rl, gestupBaseUrl, secretKey);

    // 3. Arquivo manual (--arquivo) ou download automatizado no Pontomais
    let caminhoPlanilha = obterArgArquivo();
    if (caminhoPlanilha) {
      if (!fs.existsSync(caminhoPlanilha)) {
        throw new Error(`Arquivo local não encontrado: ${caminhoPlanilha}`);
      }
      console.log(`\n📂 Usando arquivo local informado: ${caminhoPlanilha}`);
    } else {
      if (!pontomaisEmail || !pontomaisSenha) {
        throw new Error('Configure PONTOMAIS_EMAIL e PONTOMAIS_SENHA no arquivo .env.');
      }
      caminhoPlanilha = await baixarRelatorioPontomais({
        rl,
        email: pontomaisEmail,
        senha: pontomaisSenha,
        pontomaisUrl,
        periodo
      });
    }

    // 4. Envio para o endpoint /api/ponto/importar-robo do GestUp
    const resultado = await enviarPlanilhaParaGestUp({
      caminhoArquivo: caminhoPlanilha,
      empresaId: empresa.id,
      competencia: periodo.competencia,
      baseUrl: gestupBaseUrl,
      secret: secretKey
    });

    // 5. Resumo final + link direto para conferência
    const est = resultado.estatisticas;
    const linkDireto = `${gestupBaseUrl}${resultado.conferencia_path || '/?tab=fechamento-ponto'}`;

    console.log('\n====================================================================');
    console.log('   ✅  IMPORTAÇÃO CONCLUÍDA COM SUCESSO NO GESTUP (RASCUNHO)        ');
    console.log('====================================================================');
    console.log(`   Empresa:         ${resultado.empresa_nome}`);
    console.log(`   Competência:     ${resultado.competencia}`);
    console.log(`   Status:          ${resultado.status}`);
    console.log(`   Backup local:    ${caminhoPlanilha}`);
    if (est) {
      console.log('--------------------------------------------------------------------');
      console.log(
        `   Colaboradores:   ${est.total_colaboradores} (${est.conciliados_automaticamente} conciliados | ${est.sem_vinculo_cadastro} sem vínculo)`
      );
      console.log(`   Horas Normais:   ${est.total_normais_hhmm}`);
      console.log(`   HE 50% / 100%:   ${est.total_he_50_hhmm}  /  ${est.total_he_100_hhmm}`);
      console.log(`   Adic. Noturno:   ${est.total_noturno_hhmm}  |  Faltas: ${est.total_faltas_hhmm}`);
      console.log(`   Vale-Refeição:   ${est.total_vrs} VR(s)`);
      console.log(
        `   Auditoria:       🔴 ${est.qtd_alertas_criticos} crítico(s) | 🟡 ${est.qtd_alertas_atencao} atenção | ${est.qtd_divergencias_pontomais} divergência(s) Pontomais corrigida(s)`
      );
      console.log(
        `   Prévia Folha:    R$ ${est.valor_total_estimado.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`
      );
    }
    console.log('--------------------------------------------------------------------');
    console.log('   🔗 ABRIR CONFERÊNCIA DIRETO NO GESTUP:');
    console.log(`   ${linkDireto}`);
    console.log('====================================================================\n');
  } finally {
    rl.close();
  }
}

main().catch(err => {
  console.error('\n❌ ERRO NA EXECUÇÃO DO ROBÔ:', err instanceof Error ? err.message : err);
  process.exit(1);
});
