import { createBrowserClient } from '@supabase/ssr'
import { createClient as createSupabaseClient, type SupabaseClient } from '@supabase/supabase-js'

// Singleton instance — one client shared across the whole browser session.
let browserClient: SupabaseClient | undefined

function dummyFetch(input: RequestInfo | URL, init?: RequestInit) {
  const reqUrl = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
  const method = (init?.method || 'GET').toUpperCase();
  const isRpc = reqUrl.includes('/rest/v1/rpc/');
  const isStorage = reqUrl.includes('/storage/v1/');
  const isAuth = reqUrl.includes('/auth/v1/');
  let body: any = isRpc ? null : [];
  if (isStorage) body = { Key: '', Id: '', id: '' };
  if (isAuth) body = { user: null, session: null };
  if (method !== 'GET' && !isRpc && !isStorage && !isAuth) body = [];
  return Promise.resolve(new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  }));
}

export function createClient() {
  if (browserClient) return browserClient

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || ''
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || ''
  const service = process.env.NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY
  const isDummy = url.includes('dummy') || anon.includes('dummy') || (service || '').includes('dummy')

  if (isDummy) {
    browserClient = createSupabaseClient(url || 'https://dummy.supabase.co', anon || 'dummy-anon-key-for-local-testing', {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: dummyFetch as any },
    })
    return browserClient
  }

  if (service) {
    browserClient = createSupabaseClient(url, service, {
      auth: { persistSession: false, autoRefreshToken: false },
    })
    return browserClient
  }

  browserClient = createBrowserClient(url, anon)
  return browserClient
}
