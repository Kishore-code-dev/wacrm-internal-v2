import { handleDummySupabaseRequest } from './dummy-store';
import { isSqlEnabled } from '@/lib/sql/config';

export function isMysqlBrowserMode(): boolean {
  if (typeof window === 'undefined') return false;
  if (process.env.NEXT_PUBLIC_DATA_PROVIDER?.trim().toLowerCase() === 'mysql') {
    return true;
  }
  if (typeof document !== 'undefined') {
    return /(?:^|;\s*)wacrm_mode=mysql(?:;|$)/.test(document.cookie);
  }
  return false;
}

export function isCloudSqlBrowserMode(): boolean {
  if (typeof window === 'undefined') return false;
  if (process.env.NEXT_PUBLIC_DATA_PROVIDER?.trim().toLowerCase() === 'cloudsql') {
    return true;
  }
  if (typeof document !== 'undefined') {
    return /(?:^|;\s*)wacrm_mode=cloudsql(?:;|$)/.test(document.cookie);
  }
  return false;
}

export function isSqlBrowserMode(): boolean {
  return isMysqlBrowserMode() || isCloudSqlBrowserMode();
}

export function isDummySupabaseEnv(): boolean {
  if (typeof window === 'undefined') {
    if (isSqlEnabled()) return false;
  } else if (isSqlBrowserMode()) {
    return false;
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
  const service =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY ||
    '';
  if (
    url.includes('dummy') ||
    anon.includes('dummy') ||
    service.includes('dummy') ||
    url.includes('your-project') ||
    anon === 'your-anon-key' ||
    service === 'your-service-role-key'
  ) {
    return true;
  }
  // Local-first mode: if no Supabase URL is configured outside of unit tests
  // that explicitly mock Supabase clients, run in local zero-dependency mode.
  if (!url && process.env.VITEST !== 'true') {
    return true;
  }
  return false;
}

export async function dummySupabaseFetch(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> {
  const reqUrl =
    typeof input === 'string'
      ? input
      : input instanceof URL
        ? input.toString()
        : input.url;
  const method = (
    init?.method ||
    (typeof input !== 'string' && !(input instanceof URL) ? input.method : 'GET')
  ).toUpperCase();

  const headersObj: Record<string, string> = {};
  const rawHeaders = new Headers(
    (init?.headers as HeadersInit | undefined) ||
      (typeof input !== 'string' && !(input instanceof URL) ? input.headers : undefined),
  );
  rawHeaders.forEach((value, key) => {
    headersObj[key] = value;
  });

  let body: unknown = init?.body;
  if (body instanceof Uint8Array || body instanceof ArrayBuffer) {
    body = '[binary-upload]';
  }

  const res = handleDummySupabaseRequest({
    url: reqUrl,
    method,
    headers: headersObj,
    body,
  });

  if (method === 'HEAD') {
    return new Response(null, { status: res.status, headers: res.headers });
  }

  return new Response(JSON.stringify(res.body), {
    status: res.status,
    headers: res.headers,
  });
}