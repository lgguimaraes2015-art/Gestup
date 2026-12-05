/**
 * ============================================================================
 * GestUp v2.0 — Vigia Google Drive + Disparador Gmail (fin.up Consultoria)
 * ============================================================================
 * Cole este arquivo integralmente em https://script.google.com
 *
 * Estrutura monitorada no Google Drive (Meu Drive):
 *   01 - CLIENTES / [NOME DO CLIENTE] / IMPOSTO / [SIMPLES NACIONAL ou INSS+FGTS] / [AAAA] / [MMAAAA] / [PREFIXO] [MMAAAA].pdf
 *
 * Funções principais:
 *   1. testarConexao()            -> Valida URL, chave secreta, pasta "01 - CLIENTES" e cota Gmail (1 clique)
 *   2. vigiarNovasGuias()         -> Acionador de tempo a cada 10 minutos
 *   3. dispararEmailsAprovados()  -> Acionador de tempo a cada 5 minutos
 * ============================================================================
 */

// ========================== CONFIGURAÇÕES OBRIGATÓRIAS ==========================

// URL pública do seu GestUp na Vercel (sem barra no final)
var GESTUP_BASE_URL = 'https://SEU-GESTUP.vercel.app';

// Mesma chave configurada em Settings -> Environment Variables -> AUTOMACAO_SECRET_KEY na Vercel
var AUTOMACAO_SECRET_KEY = 'COLOQUE_SUA_CHAVE_SECRETA_AQUI';

// Estrutura real de pastas no Google Drive (comparação case-insensitive e tolerante a espaços extras)
var PASTA_RAIZ_CLIENTES = '01 - CLIENTES';
var SUBPASTAS_IMPOSTO_ACEITAS = ['IMPOSTO', 'IMPOSTOS'];

// Janela de varredura (em minutos) para arquivos modificados recentemente (1500 min = ~25 horas)
var JANELA_MINUTOS_BUSCA = 1500;

// Personalização do e-mail enviado aos clientes
// Defina o alias/e-mail remetente configurado no Gmail (Configurações -> Contas e importação -> Enviar e-mail como)
var EMAIL_REMETENTE = 'SEU_EMAIL_REMETENTE@seudominio.com.br';
var REMETENTE_NOME = 'Finup Assessoria';
var EMAIL_COPIA_INTERNA = ''; // Opcional: coloque um e-mail interno para receber cópia oculta (BCC)

// Chave interna do PropertiesService para cache anti-reprocessamento
var PROP_CACHE_PREFIXO = 'gestup_enviado_';
var PROP_CACHE_MAX_DIAS = 90;

// ================================================================================
// FUNÇÃO 1: VIGIAR NOVAS GUIAS NO GOOGLE DRIVE (Acionador: a cada 10 minutos)
// ================================================================================
function vigiarNovasGuias() {
  validarConfiguracoes_();

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) {
    Logger.log('[vigiarNovasGuias] Outra execução já está em andamento. Pulando ciclo.');
    return;
  }

  try {
    var props = PropertiesService.getScriptProperties();
    var agora = new Date();
    var corte = new Date(agora.getTime() - JANELA_MINUTOS_BUSCA * 60 * 1000);
    var corteIso = Utilities.formatDate(corte, 'UTC', "yyyy-MM-dd'T'HH:mm:ss");

    var query =
      "mimeType = 'application/pdf' and trashed = false and modifiedDate > '" +
      corteIso +
      "'";

    Logger.log('[vigiarNovasGuias] Buscando PDFs modificados após ' + corteIso + ' UTC...');

    var arquivos = DriveApp.searchFiles(query);
    var analisados = 0;
    var enviados = 0;
    var ignoradosEstrutura = 0;
    var ignoradosCache = 0;
    var erros = 0;

    while (arquivos.hasNext()) {
      var arquivo = arquivos.next();
      analisados++;

      var fileId = arquivo.getId();
      var nomeArquivo = arquivo.getName();

      // Ignora se já registrado no PropertiesService
      if (props.getProperty(PROP_CACHE_PREFIXO + fileId)) {
        ignoradosCache++;
        continue;
      }

      // Sobe a árvore de pastas até validar o padrão exato
      var estrutura = resolverEstruturaPastaGuia_(arquivo);
      if (!estrutura) {
        ignoradosEstrutura++;
        continue;
      }

      var payload = {
        drive_file_id: fileId,
        drive_file_url: arquivo.getUrl(),
        nome_arquivo: nomeArquivo,
        caminho_pasta: estrutura.caminhoPasta,
        pasta_cliente_nome: estrutura.pastaClienteNome,
        tipo_imposto: estrutura.tipoImposto,
        pasta_ano: estrutura.pastaAno,
        pasta_mes: estrutura.pastaMes
      };

      var resp = chamarApiGestUp_('POST', '/api/automacao/drive-webhook', payload);

      if (resp.status >= 200 && resp.status < 300 && resp.json && resp.json.ok) {
        // Marca no PropertiesService para evitar reenvios futuros
        props.setProperty(PROP_CACHE_PREFIXO + fileId, agora.toISOString());
        enviados++;

        if (resp.json.duplicado) {
          Logger.log('[OK - Duplicado no banco] ' + nomeArquivo + ' (' + estrutura.pastaClienteNome + ')');
        } else {
          Logger.log(
            '[ENVIADO] ' +
              nomeArquivo +
              ' | Cliente: ' +
              estrutura.pastaClienteNome +
              ' | Imposto: ' +
              estrutura.tipoImposto +
              ' | Pasta: ' +
              estrutura.pastaAno +
              '/' +
              estrutura.pastaMes +
              (resp.json.alerta_divergencia ? ' | ALERTA: ' + resp.json.alerta_divergencia : '')
          );
        }
      } else {
        erros++;
        Logger.log(
          '[ERRO WEBHOOK] Arquivo: ' +
            nomeArquivo +
            ' | HTTP ' +
            resp.status +
            ' | Detalhe: ' +
            resp.rawText
        );
      }
    }

    // Limpeza periódica de chaves antigas (> 90 dias) para manter o PropertiesService enxuto
    limparCacheAntigo_(props);

    Logger.log(
      '[vigiarNovasGuias] Resumo -> Analisados: ' +
        analisados +
        ' | Enviados: ' +
        enviados +
        ' | Já processados: ' +
        ignoradosCache +
        ' | Fora da estrutura: ' +
        ignoradosEstrutura +
        ' | Erros: ' +
        erros
    );
  } finally {
    lock.releaseLock();
  }
}

// ================================================================================
// FUNÇÃO 2: DISPARAR E-MAILS APROVADOS (Acionador: a cada 5 minutos)
// ================================================================================
function dispararEmailsAprovados() {
  validarConfiguracoes_();

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) {
    Logger.log('[dispararEmailsAprovados] Outra execução já está em andamento. Pulando ciclo.');
    return;
  }

  try {
    var respLista = chamarApiGestUp_('GET', '/api/automacao/pendentes-email', null);
    if (respLista.status < 200 || respLista.status >= 300 || !respLista.json || !respLista.json.ok) {
      Logger.log(
        '[dispararEmailsAprovados] Falha ao consultar pendentes (HTTP ' +
          respLista.status +
          '): ' +
          respLista.rawText
      );
      return;
    }

    var itens = respLista.json.itens || [];
    if (itens.length === 0) {
      Logger.log('[dispararEmailsAprovados] Nenhuma guia aprovada aguardando envio no momento.');
      return;
    }

    var cotaRestante = MailApp.getRemainingDailyQuota();
    Logger.log(
      '[dispararEmailsAprovados] ' +
        itens.length +
        ' guia(s) na fila | Cota diária Gmail restante: ' +
        cotaRestante
    );

    var enviados = 0;
    var falhas = 0;

    for (var i = 0; i < itens.length; i++) {
      var item = itens[i];
      var destinatario = normalizarEmails_(item.cliente_email);

      if (!destinatario) {
        falhas++;
        confirmarEnvioNoGestUp_(
          item.id,
          item.drive_file_id,
          false,
          'Cliente sem e-mail válido cadastrado no GestUp.',
          ''
        );
        continue;
      }

      if (MailApp.getRemainingDailyQuota() <= 1) {
        Logger.log('[dispararEmailsAprovados] Cota diária do Gmail atingida. Retomará automaticamente amanhã.');
        break;
      }

      try {
        // Busca o PDF real direto do Google Drive
        var driveFile = DriveApp.getFileById(item.drive_file_id);
        var pdfBlob = driveFile.getAs(MimeType.PDF);
        if (item.nome_arquivo) {
          pdfBlob.setName(item.nome_arquivo);
        }

        var clienteNome = item.cliente_nome || item.pasta_cliente_nome || 'Cliente';
        var tipoImposto = item.tipo_imposto || 'Guia Fiscal';
        var competencia = item.competencia || 'atual';
        var linkDrive = item.drive_file_url || driveFile.getUrl();

        // Prioriza os templates personalizados e assinatura já renderizados pela API do GestUp
        // (mantém o modelo interno apenas como fallback caso venha vazio)
        var assuntoFallback =
          'Guia ' +
          tipoImposto +
          ' - Ref. ' +
          competencia +
          ' | ' +
          clienteNome +
          ' (' +
          REMETENTE_NOME +
          ')';

        var corpoTextoFallback = [
          'Olá, ' + clienteNome + '!',
          '',
          'Segue em anexo a guia de ' + tipoImposto + ' referente à competência ' + competencia + ', já apurada pela equipe da ' + REMETENTE_NOME + '.',
          '',
          'Arquivo: ' + (item.nome_arquivo || driveFile.getName()),
          'Acesso alternativo (Google Drive): ' + linkDrive,
          '',
          'Em caso de dúvidas, permanecemos à disposição pelo WhatsApp ou respondendo a este e-mail.',
          '',
          'Atenciosamente,',
          REMETENTE_NOME
        ].join('\n');

        var corpoHtmlFallback =
          '<div style="font-family: Arial, Helvetica, sans-serif; color: #0f172a; max-width: 600px; line-height: 1.6;">' +
          '<div style="background: #0f172a; color: #ffffff; padding: 18px 24px; border-radius: 12px 12px 0 0;">' +
          '<strong style="font-size: 16px;">' + escapeHtml_(REMETENTE_NOME) + '</strong>' +
          '<div style="font-size: 12px; color: #94a3b8; margin-top: 2px;">Envio Oficial de Guia Fiscal</div>' +
          '</div>' +
          '<div style="border: 1px solid #e2e8f0; border-top: none; padding: 24px; border-radius: 0 0 12px 12px; background: #ffffff;">' +
          '<p style="margin-top: 0;">Olá, <strong>' + escapeHtml_(clienteNome) + '</strong>!</p>' +
          '<p>Segue em anexo a guia de <strong>' + escapeHtml_(tipoImposto) + '</strong> referente à competência <strong>' + escapeHtml_(competencia) + '</strong>, já apurada pela equipe da ' + escapeHtml_(REMETENTE_NOME) + '.</p>' +
          '<div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 14px 16px; margin: 18px 0; font-size: 13px;">' +
          '<div><strong>Imposto:</strong> ' + escapeHtml_(tipoImposto) + '</div>' +
          '<div><strong>Competência:</strong> ' + escapeHtml_(competencia) + '</div>' +
          '<div><strong>Arquivo anexado:</strong> ' + escapeHtml_(item.nome_arquivo || driveFile.getName()) + '</div>' +
          '</div>' +
          '<p style="font-size: 13px; color: #475569;">Caso prefira, você também pode abrir o PDF diretamente pelo link: <a href="' + escapeHtml_(linkDrive) + '" style="color: #0052CC; font-weight: bold;">Visualizar Guia no Google Drive</a>.</p>' +
          '<p style="font-size: 13px; color: #475569; margin-bottom: 0;">Em caso de dúvidas, nossa equipe está à disposição.</p>' +
          '<p style="margin-top: 18px; font-size: 13px;">Atenciosamente,<br/><strong>' + escapeHtml_(REMETENTE_NOME) + '</strong></p>' +
          '</div>' +
          '</div>';

        var assunto =
          item.email_assunto && String(item.email_assunto).trim()
            ? String(item.email_assunto).trim()
            : assuntoFallback;
        var corpoTexto =
          item.email_corpo_texto && String(item.email_corpo_texto).trim()
            ? String(item.email_corpo_texto)
            : corpoTextoFallback;
        var corpoHtml =
          item.email_corpo_html && String(item.email_corpo_html).trim()
            ? String(item.email_corpo_html)
            : corpoHtmlFallback;

        var opcoesGmail = {
          name: REMETENTE_NOME,
          htmlBody: corpoHtml,
          attachments: [pdfBlob]
        };
        if (EMAIL_REMETENTE && EMAIL_REMETENTE.trim() && EMAIL_REMETENTE.indexOf('SEU_EMAIL_REMETENTE') === -1) {
          opcoesGmail.from = EMAIL_REMETENTE.trim();
        }
        if (EMAIL_COPIA_INTERNA && EMAIL_COPIA_INTERNA.trim()) {
          opcoesGmail.bcc = EMAIL_COPIA_INTERNA.trim();
        }

        GmailApp.sendEmail(destinatario, assunto, corpoTexto, opcoesGmail);

        confirmarEnvioNoGestUp_(item.id, item.drive_file_id, true, '', destinatario);
        enviados++;
        Logger.log('[E-MAIL ENVIADO] ' + clienteNome + ' (' + destinatario + ') -> ' + item.nome_arquivo);
      } catch (err) {
        falhas++;
        var msgErro = err && err.message ? err.message : String(err);
        Logger.log('[ERRO ENVIO] ' + item.nome_arquivo + ' -> ' + msgErro);
        confirmarEnvioNoGestUp_(item.id, item.drive_file_id, false, msgErro, destinatario);
      }
    }

    Logger.log(
      '[dispararEmailsAprovados] Concluído -> Enviados: ' + enviados + ' | Falhas: ' + falhas
    );
  } finally {
    lock.releaseLock();
  }
}

// ================================================================================
// FUNÇÃO 3: TESTAR CONEXÃO (1 CLIQUE ANTES DE ATIVAR OS ACIONADORES)
// ================================================================================
function testarConexao() {
  Logger.log('=== TESTE DE CONEXÃO GESTUP x GOOGLE APPS SCRIPT ===');
  validarConfiguracoes_();

  // 1. Testa comunicação autenticada com o GestUp na Vercel
  var resp = chamarApiGestUp_('GET', '/api/automacao/pendentes-email', null);
  if (resp.status === 200 && resp.json && resp.json.ok) {
    Logger.log(
      '✅ API GestUp conectada com sucesso! Guias aprovadas na fila agora: ' + (resp.json.total || 0)
    );
  } else if (resp.status === 401) {
    throw new Error(
      '❌ HTTP 401 Não Autorizado: a AUTOMACAO_SECRET_KEY aqui no script está diferente da variável AUTOMACAO_SECRET_KEY na Vercel.'
    );
  } else if (resp.status === 503) {
    throw new Error(
      '❌ HTTP 503 Serviço Indisponível: verifique na Vercel se AUTOMACAO_SECRET_KEY e DATABASE_URL estão configuradas e faça Redeploy.'
    );
  } else {
    throw new Error('❌ Falha na API GestUp (HTTP ' + resp.status + '): ' + resp.rawText);
  }

  // 2. Testa permissão do Google Drive e existência direta da pasta "01 - CLIENTES" em Meu Drive
  var pastaClientes = buscarPastaPorNomeCaseInsensitive_(PASTA_RAIZ_CLIENTES);
  if (!pastaClientes) {
    Logger.log(
      '⚠️ Pasta raiz "' +
        PASTA_RAIZ_CLIENTES +
        '" não encontrada no seu Google Drive (verifique o nome exato em Meu Drive).'
    );
  } else {
    Logger.log(
      '✅ Estrutura Google Drive validada: pasta raiz "' +
        pastaClientes.getName() +
        '" encontrada em Meu Drive!'
    );
  }

  // 3. Verifica cota diária de envios do Gmail e alias EMAIL_REMETENTE
  var cota = MailApp.getRemainingDailyQuota();
  Logger.log('✅ Permissão Gmail ativa | Cota restante hoje: ' + cota + ' e-mail(s).');

  if (EMAIL_REMETENTE && EMAIL_REMETENTE.trim() && EMAIL_REMETENTE.indexOf('SEU_EMAIL_REMETENTE') === -1) {
    var aliases = GmailApp.getAliases();
    var contaAtiva = Session.getActiveUser().getEmail();
    var alvoRemetente = EMAIL_REMETENTE.trim().toLowerCase();
    var aliasEncontrado =
      (contaAtiva && contaAtiva.toLowerCase() === alvoRemetente) ||
      aliases.some(function (a) { return String(a).toLowerCase() === alvoRemetente; });

    if (aliasEncontrado) {
      Logger.log('✅ Remetente "' + EMAIL_REMETENTE.trim() + '" validado no Gmail (' + REMETENTE_NOME + ').');
    } else {
      Logger.log(
        '⚠️ ATENÇÃO: EMAIL_REMETENTE "' +
          EMAIL_REMETENTE.trim() +
          '" não aparece em Gmail -> Enviar e-mail como. Aliases disponíveis: ' +
          (aliases.length > 0 ? aliases.join(', ') : '(nenhum alias configurado)')
      );
    }
  } else {
    Logger.log('ℹ️ EMAIL_REMETENTE não personalizado — os envios sairão pelo e-mail principal da conta Google.');
  }

  Logger.log('=== TUDO PRONTO! Pode ativar os acionadores de 10 min e 5 min. ===');
}

/**
 * Utilitário opcional: limpa o cache local do PropertiesService (apenas para testes).
 * O GestUp ainda mantém a trava anti-duplicidade no PostgreSQL via drive_file_id UNIQUE.
 */
function limparCacheProcessados() {
  var props = PropertiesService.getScriptProperties();
  var all = props.getProperties();
  var removidos = 0;
  for (var k in all) {
    if (k.indexOf(PROP_CACHE_PREFIXO) === 0) {
      props.deleteProperty(k);
      removidos++;
    }
  }
  Logger.log('Cache local limpo: ' + removidos + ' registro(s) removido(s).');
}

// ================================================================================
// HELPERS INTERNOS (ÁRVORE DE PASTAS, HTTP E FORMATAÇÃO)
// ================================================================================

/**
 * Sobe a árvore de pastas pais do arquivo até encontrar o padrão real do Drive:
 *   01 - CLIENTES / [NOME DO CLIENTE] / IMPOSTO (ou IMPOSTOS) / [TIPO IMPOSTO] / [AAAA] / [MMAAAA ou MM]
 * Pastas dentro de "01 - CLIENTES" que não possuem subpasta IMPOSTO (ex: 01 - Propostas comerciais,
 * 04 - ENCERRADOS, 05 - DASMEI 2025) são ignoradas automaticamente.
 */
function resolverEstruturaPastaGuia_(arquivo) {
  var caminhos = coletarCaminhosPastas_(arquivo, 9);
  var clientesNorm = normalizarTexto_(PASTA_RAIZ_CLIENTES);
  var impostosAceitosNorm = SUBPASTAS_IMPOSTO_ACEITAS.map(function (s) {
    return normalizarTexto_(s);
  });

  for (var i = 0; i < caminhos.length; i++) {
    // caminho = [..., pastaImediataDoArquivo]
    var segs = caminhos[i];
    if (segs.length < 6) continue;

    // Os últimos 6 segmentos precisam casar exatamente com:
    // [0]=01 - CLIENTES, [1]=NOME DO CLIENTE, [2]=IMPOSTO(S), [3]=TIPO IMPOSTO, [4]=AAAA, [5]=MMAAAA ou MM
    var baseIdx = segs.length - 6;
    var sClientes = segs[baseIdx];
    var sClienteNome = segs[baseIdx + 1];
    var sImposto = segs[baseIdx + 2];
    var sTipoImposto = segs[baseIdx + 3];
    var sAno = segs[baseIdx + 4];
    var sMes = segs[baseIdx + 5];

    if (normalizarTexto_(sClientes) !== clientesNorm) continue;
    if (impostosAceitosNorm.indexOf(normalizarTexto_(sImposto)) === -1) continue;

    var anoLimpo = String(sAno).trim();
    if (!/^\d{4}$/.test(anoLimpo)) continue;

    // Aceita pasta mês no formato MMAAAA (6 dígitos, ex: "112026", "012026") ou MM (1 ou 2 dígitos, ex: "1", "01", "11")
    var mesLimpo = String(sMes).trim();
    var ehMmAaaa = /^(0[1-9]|1[0-2])(20\d{2})$/.test(mesLimpo);
    var ehMm = /^(0?[1-9]|1[0-2])$/.test(mesLimpo);
    if (!ehMmAaaa && !ehMm) continue;

    return {
      pastaClienteNome: String(sClienteNome).trim(),
      tipoImposto: String(sTipoImposto).trim(),
      pastaAno: anoLimpo,
      pastaMes: ehMm && mesLimpo.length === 1 ? '0' + mesLimpo : mesLimpo,
      caminhoPasta: segs.slice(baseIdx).join(' / ')
    };
  }

  return null;
}

/**
 * Busca uma pasta no Meu Drive de forma case-insensitive e tolerante a espaços extras.
 */
function buscarPastaPorNomeCaseInsensitive_(nomeAlvo) {
  // Tentativa rápida por nome exato
  var exatas = DriveApp.getFoldersByName(nomeAlvo);
  if (exatas.hasNext()) return exatas.next();

  // Fallback case-insensitive / espaços extras na raiz do Meu Drive
  var alvoNorm = normalizarTexto_(nomeAlvo);
  var raizPastas = DriveApp.getRootFolder().getFolders();
  while (raizPastas.hasNext()) {
    var pasta = raizPastas.next();
    if (normalizarTexto_(pasta.getName()) === alvoNorm) {
      return pasta;
    }
  }
  return null;
}

/**
 * Sobe recursivamente pelos pais de um arquivo/pasta e devolve todos os caminhos encontrados (da raiz até o pai imediato).
 */
function coletarCaminhosPastas_(item, maxProfundidade) {
  var resultados = [];

  function subir(atual, sufixo, depth) {
    if (depth > maxProfundidade) {
      if (sufixo.length > 0) resultados.push(sufixo);
      return;
    }

    var pais = atual.getParents();
    if (!pais.hasNext()) {
      if (sufixo.length > 0) resultados.push(sufixo);
      return;
    }

    while (pais.hasNext()) {
      var pai = pais.next();
      var novoSufixo = [pai.getName()].concat(sufixo);
      subir(pai, novoSufixo, depth + 1);
    }
  }

  subir(item, [], 0);
  return resultados;
}

function confirmarEnvioNoGestUp_(id, driveFileId, sucesso, erroLog, emailDestinatario) {
  var payload = {
    id: id,
    drive_file_id: driveFileId,
    sucesso: sucesso,
    erro_log: erroLog || undefined,
    email_destinatario: emailDestinatario || undefined
  };

  var resp = chamarApiGestUp_('POST', '/api/automacao/confirmar-envio', payload);
  if (resp.status < 200 || resp.status >= 300) {
    Logger.log(
      '[confirmarEnvioNoGestUp_] Falha ao confirmar no GestUp (HTTP ' +
        resp.status +
        '): ' +
        resp.rawText
    );
  }
}

function chamarApiGestUp_(method, path, bodyObj) {
  var baseUrl = String(GESTUP_BASE_URL || '').replace(/\/+$/, '');
  var url = baseUrl + path;

  var options = {
    method: method.toLowerCase(),
    headers: {
      'x-automacao-secret': String(AUTOMACAO_SECRET_KEY || '').trim()
    },
    muteHttpExceptions: true
  };

  if (bodyObj !== null && bodyObj !== undefined) {
    options.contentType = 'application/json';
    options.payload = JSON.stringify(bodyObj);
  }

  var response = UrlFetchApp.fetch(url, options);
  var status = response.getResponseCode();
  var rawText = response.getContentText() || '';
  var json = null;

  try {
    json = JSON.parse(rawText);
  } catch (e) {
    json = null;
  }

  return { status: status, rawText: rawText, json: json };
}

function validarConfiguracoes_() {
  if (!GESTUP_BASE_URL || GESTUP_BASE_URL.indexOf('SEU-GESTUP') !== -1) {
    throw new Error('Configure GESTUP_BASE_URL no topo do script com a URL real do GestUp na Vercel.');
  }
  if (!AUTOMACAO_SECRET_KEY || AUTOMACAO_SECRET_KEY === 'COLOQUE_SUA_CHAVE_SECRETA_AQUI') {
    throw new Error('Configure AUTOMACAO_SECRET_KEY no topo do script com a mesma chave da Vercel.');
  }
}

function normalizarTexto_(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizarEmails_(raw) {
  if (!raw) return '';
  var partes = String(raw)
    .split(/[;,]/)
    .map(function (p) { return p.trim(); })
    .filter(function (p) { return p.indexOf('@') > 0 && p.indexOf('.') > 0; });
  return partes.join(',');
}

function escapeHtml_(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function limparCacheAntigo_(props) {
  var all = props.getProperties();
  var limiteMs = Date.now() - PROP_CACHE_MAX_DIAS * 24 * 60 * 60 * 1000;
  for (var k in all) {
    if (k.indexOf(PROP_CACHE_PREFIXO) === 0) {
      var ts = Date.parse(all[k]);
      if (!isNaN(ts) && ts < limiteMs) {
        props.deleteProperty(k);
      }
    }
  }
}

/**
 * Agenda uma execução única de `dispararEmailsAprovados` daqui a 10 minutos
 * (evita acumular múltiplos acionadores simultâneos para a mesma função).
 */
function agendarDisparoEm10Minutos_() {
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    if (
      triggers[i].getHandlerFunction() === 'dispararEmailsAprovados' &&
      triggers[i].getEventType() === ScriptApp.EventType.CLOCK
    ) {
      return;
    }
  }

  ScriptApp.newTrigger('dispararEmailsAprovados')
    .timeBased()
    .after(10 * 60 * 1000)
    .create();
  Logger.log('[agendarDisparoEm10Minutos_] Disparo agendado para daqui a 10 minutos.');
}
