import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';

function compararSegredoSeguro(recebido: string, esperado: string): boolean {
  const bufA = Buffer.from(recebido, 'utf8');
  const bufB = Buffer.from(esperado, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Verifica se o header `x-automacao-secret` bate exatamente com `process.env.AUTOMACAO_SECRET_KEY`.
 */
export function verificarHeaderAutomacaoSecret(req: NextRequest): {
  valido: boolean;
  configurado: boolean;
} {
  const esperado = (process.env.AUTOMACAO_SECRET_KEY || '').trim();
  if (!esperado) {
    return { valido: false, configurado: false };
  }

  const recebido = (req.headers.get('x-automacao-secret') || '').trim();
  if (!recebido) {
    return { valido: false, configurado: true };
  }

  return {
    valido: compararSegredoSeguro(recebido, esperado),
    configurado: true
  };
}

/**
 * Verifica se a requisição veio do próprio app Next.js (mesma origem / navegador interno).
 */
export function ehRequisicaoMesmaOrigem(req: NextRequest): boolean {
  const secFetchSite = req.headers.get('sec-fetch-site');
  if (secFetchSite === 'same-origin') return true;

  const host = (req.headers.get('host') || '').toLowerCase();
  if (!host) return false;

  const origin = req.headers.get('origin');
  if (origin) {
    try {
      if (new URL(origin).host.toLowerCase() === host) return true;
    } catch {
      // ignora URL inválida
    }
  }

  const referer = req.headers.get('referer');
  if (referer) {
    try {
      if (new URL(referer).host.toLowerCase() === host) return true;
    } catch {
      // ignora URL inválida
    }
  }

  return false;
}

/**
 * Guard estrito para endpoints chamados pelo Google Apps Script (drive-webhook, pendentes-email, confirmar-envio).
 * Exige sempre `x-automacao-secret === process.env.AUTOMACAO_SECRET_KEY`.
 */
export function exigirAutomacaoSecret(req: NextRequest): NextResponse | null {
  const check = verificarHeaderAutomacaoSecret(req);
  if (!check.configurado) {
    return NextResponse.json(
      {
        ok: false,
        error: 'Variável de ambiente AUTOMACAO_SECRET_KEY não configurada no servidor.'
      },
      { status: 503 }
    );
  }

  if (!check.valido) {
    return NextResponse.json(
      {
        ok: false,
        error: 'Não autorizado: header x-automacao-secret ausente ou inválido.'
      },
      { status: 401 }
    );
  }

  return null;
}

/**
 * Guard híbrido para `/api/automacao/fila`:
 * - Aceita chamadas externas autenticadas via `x-automacao-secret`;
 * - Aceita chamadas internas de mesma origem da UI do GestUp (sem expor o segredo no bundle cliente).
 */
export function exigirSecretOuMesmaOrigem(req: NextRequest): NextResponse | null {
  const check = verificarHeaderAutomacaoSecret(req);
  if (check.valido) return null;
  if (ehRequisicaoMesmaOrigem(req)) return null;

  return NextResponse.json(
    {
      ok: false,
      error: 'Não autorizado: informe o header x-automacao-secret válido.'
    },
    { status: 401 }
  );
}
