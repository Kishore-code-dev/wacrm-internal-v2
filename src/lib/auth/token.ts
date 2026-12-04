import crypto from 'node:crypto';

export const SESSION_COOKIE_NAME = 'wacrm_session';
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;

const g = globalThis as unknown as {
  __wacrmEphemeralSessionSecret?: string;
  __wacrmWarnedSessionSecret?: boolean;
};

function getSessionSecret(): string {
  const configured =
    process.env.SESSION_SECRET?.trim() ||
    process.env.ENCRYPTION_KEY?.trim() ||
    '';
  if (configured) return configured;

  if (!g.__wacrmEphemeralSessionSecret) {
    g.__wacrmEphemeralSessionSecret = crypto.randomBytes(32).toString('hex');
    if (!g.__wacrmWarnedSessionSecret && process.env.NODE_ENV === 'production') {
      g.__wacrmWarnedSessionSecret = true;
      console.warn(
        '[auth/session] SESSION_SECRET is not set; using an ephemeral secret that resets on server restart.',
      );
    }
  }
  return g.__wacrmEphemeralSessionSecret;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export interface SessionPayload {
  sub: string;
  email: string;
  v: number;
  iat: number;
  exp: number;
}

function b64urlEncode(buf: Buffer | string): string {
  return Buffer.from(buf)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function b64urlDecode(str: string): Buffer {
  const norm = str.replace(/-/g, '+').replace(/_/g, '/');
  const pad = norm.length % 4 === 0 ? '' : '='.repeat(4 - (norm.length % 4));
  return Buffer.from(norm + pad, 'base64');
}

export function signSessionToken(
  userId: string,
  email: string,
  tokenVersion = 1,
  ttlSeconds = SESSION_TTL_SECONDS,
): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const header = b64urlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = b64urlEncode(
    JSON.stringify({
      sub: userId,
      email,
      v: tokenVersion,
      iat: nowSec,
      exp: nowSec + ttlSeconds,
    } satisfies SessionPayload),
  );
  const signingInput = `${header}.${payload}`;
  const sig = b64urlEncode(
    crypto.createHmac('sha256', getSessionSecret()).update(signingInput).digest(),
  );
  return `${signingInput}.${sig}`;
}

export function verifySessionToken(token: string | undefined | null): SessionPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, payloadB64, sigB64] = parts;
  if (!header || !payloadB64 || !sigB64) return null;

  const signingInput = `${header}.${payloadB64}`;
  const expectedSig = b64urlEncode(
    crypto.createHmac('sha256', getSessionSecret()).update(signingInput).digest(),
  );
  const a = Buffer.from(sigB64);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const parsed = JSON.parse(b64urlDecode(payloadB64).toString('utf8')) as Partial<SessionPayload>;
    if (
      typeof parsed.sub !== 'string' ||
      !parsed.sub ||
      typeof parsed.email !== 'string' ||
      typeof parsed.exp !== 'number'
    ) {
      return null;
    }
    if (parsed.exp <= Math.floor(Date.now() / 1000)) {
      return null;
    }
    return {
      sub: parsed.sub,
      email: parsed.email,
      v: typeof parsed.v === 'number' ? parsed.v : 1,
      iat: typeof parsed.iat === 'number' ? parsed.iat : 0,
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

export function isHttpsRequest(request?: Request): boolean {
  if (!request) {
    const site = process.env.NEXT_PUBLIC_SITE_URL?.trim() || '';
    return site.startsWith('https://');
  }
  const forwardedProto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase();
  if (forwardedProto === 'https') return true;
  const origin = request.headers.get('origin')?.trim().toLowerCase();
  if (origin?.startsWith('https://')) return true;
  const referer = request.headers.get('referer')?.trim().toLowerCase();
  if (referer?.startsWith('https://')) return true;
  if (forwardedProto === 'http') return false;
  try {
    return new URL(request.url).protocol === 'https:';
  } catch {
    return false;
  }
}

export function buildSessionCookieHeader(
  token: string,
  request?: Request,
  maxAge = SESSION_TTL_SECONDS,
): string {
  const secure = isHttpsRequest(request);
  if (secure) {
    return `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=${maxAge}`;
  }
  return `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`;
}

export function buildClearSessionCookieHeader(request?: Request): string {
  const secure = isHttpsRequest(request);
  if (secure) {
    return `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT`;
  }
  return `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT`;
}

export function parseCookieValueFromHeader(
  cookieHeader: string | null | undefined,
  name: string,
): string | null {
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    if (k === name) {
      const raw = part.slice(idx + 1).trim();
      try {
        return decodeURIComponent(raw);
      } catch {
        return raw;
      }
    }
  }
  return null;
}
