import { SESSION_COOKIE_NAME, parseCookieValueFromHeader } from '@/lib/auth/token';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

const CSRF_EXEMPT_PREFIXES = [
  '/api/widget/message',
  '/api/whatsapp/webhook',
  '/api/channels/instagram/webhook',
  '/api/channels/facebook/webhook',
  '/api/billing/webhook',
  '/api/automations/tick',
  '/api/flows/tick',
  '/api/broadcasts/tick',
];

export function isCsrfExemptApiPath(pathname: string): boolean {
  return CSRF_EXEMPT_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

function extractHost(urlOrHost: string | null | undefined): string | null {
  if (!urlOrHost) return null;
  const trimmed = urlOrHost.trim();
  if (!trimmed || trimmed === 'null') return null;
  try {
    const parsed = trimmed.includes('://') ? new URL(trimmed) : new URL(`https://${trimmed}`);
    return parsed.host.toLowerCase();
  } catch {
    return null;
  }
}

export function collectAllowedHosts(args: {
  hostHeader: string | null;
  forwardedHostHeader: string | null;
  requestUrl: string;
  allowedOriginsEnv?: string;
  siteUrlEnv?: string;
}): Set<string> {
  const allowed = new Set<string>();
  const add = (candidate: string | null | undefined) => {
    const host = extractHost(candidate);
    if (host) allowed.add(host);
  };

  add(args.hostHeader);
  if (args.forwardedHostHeader) {
    for (const part of args.forwardedHostHeader.split(',')) {
      add(part);
    }
  }
  add(args.requestUrl);
  add(args.siteUrlEnv);

  if (args.allowedOriginsEnv) {
    for (const entry of args.allowedOriginsEnv.split(',')) {
      add(entry);
    }
  }

  return allowed;
}

export function evaluateMutationOrigin(args: {
  method: string;
  hasSessionCookie: boolean;
  hasBearerAuth: boolean;
  originHeader: string | null;
  refererHeader: string | null;
  secFetchSite: string | null;
  hostHeader: string | null;
  forwardedHostHeader: string | null;
  requestUrl: string;
  allowedOriginsEnv?: string;
  siteUrlEnv?: string;
}): { ok: true } | { ok: false; reason: string } {
  if (SAFE_METHODS.has(args.method.toUpperCase())) {
    return { ok: true };
  }

  // Only requests authenticated via ambient cookies face browser CSRF risk.
  if (!args.hasSessionCookie || args.hasBearerAuth) {
    return { ok: true };
  }

  const allowedHosts = collectAllowedHosts(args);
  const secFetchSite = args.secFetchSite?.trim().toLowerCase() ?? null;

  if (args.originHeader !== null) {
    const originHost = extractHost(args.originHeader);
    if (!originHost || !allowedHosts.has(originHost)) {
      return { ok: false, reason: 'Cross-origin request Origin mismatch' };
    }
  } else if (args.refererHeader !== null) {
    const refererHost = extractHost(args.refererHeader);
    if (!refererHost || !allowedHosts.has(refererHost)) {
      return { ok: false, reason: 'Cross-origin request Referer mismatch' };
    }
  }

  if (secFetchSite === 'cross-site') {
    const originHost = extractHost(args.originHeader);
    const explicitlyTrusted =
      originHost !== null &&
      collectAllowedHosts({
        hostHeader: null,
        forwardedHostHeader: args.forwardedHostHeader,
        requestUrl: args.siteUrlEnv || 'https://invalid.local',
        allowedOriginsEnv: args.allowedOriginsEnv,
        siteUrlEnv: args.siteUrlEnv,
      }).has(originHost);
    if (!explicitlyTrusted) {
      return { ok: false, reason: 'Cross-site cookie mutation rejected' };
    }
  }

  return { ok: true };
}

export function verifySameOriginMutation(request?: Request | null): { ok: true } | { ok: false; reason: string } {
  if (!request) {
    return { ok: true };
  }
  const cookieHeader = request.headers.get('cookie');
  const hasSessionCookie = Boolean(parseCookieValueFromHeader(cookieHeader, SESSION_COOKIE_NAME));
  const authHeader = request.headers.get('authorization')?.trim() ?? '';
  const hasBearerAuth = authHeader.toLowerCase().startsWith('bearer ');

  return evaluateMutationOrigin({
    method: request.method || 'GET',
    hasSessionCookie,
    hasBearerAuth,
    originHeader: request.headers.get('origin'),
    refererHeader: request.headers.get('referer'),
    secFetchSite: request.headers.get('sec-fetch-site'),
    hostHeader: request.headers.get('host'),
    forwardedHostHeader: request.headers.get('x-forwarded-host'),
    requestUrl: request.url,
    allowedOriginsEnv: process.env.ALLOWED_DEV_ORIGINS,
    siteUrlEnv: process.env.NEXT_PUBLIC_SITE_URL,
  });
}
