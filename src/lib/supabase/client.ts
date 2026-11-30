import { createBrowserClient } from '@supabase/ssr'
import { createClient as createSupabaseClient, type SupabaseClient } from '@supabase/supabase-js'
import { isDummySupabaseEnv } from './dummy-fetch'
import { DUMMY_USER_ID } from './dummy-store'

// Singleton instance — one client shared across the whole browser session.
let browserClient: SupabaseClient | undefined

async function dummyFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const reqUrl = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
  const method = (init?.method || 'GET').toUpperCase();
  const headersObj: Record<string, string> = {};
  const rawHeaders = new Headers(
    (init?.headers as HeadersInit | undefined) ||
      (typeof input !== 'string' && !(input instanceof URL) ? input.headers : undefined),
  );
  rawHeaders.forEach((value, key) => {
    headersObj[key] = value;
  });

  let body: unknown = undefined;
  if (typeof init?.body === 'string') {
    body = init.body;
  }

  const res = await fetch('/api/dummy-supabase', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url: reqUrl, method, headers: headersObj, body }),
  });

  if (method === 'HEAD') {
    const outHeaders = new Headers();
    const contentRange = res.headers.get('content-range');
    if (contentRange) outHeaders.set('content-range', contentRange);
    return new Response(null, { status: res.status, headers: outHeaders });
  }

  return res;
}

export function createClient() {
  if (browserClient) return browserClient

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || ''
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || ''
  const service = process.env.NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY
  const isDummy = isDummySupabaseEnv() || !url || !anon

  if (isDummy) {
    const client = createSupabaseClient(
      'https://dummy.supabase.co',
      'dummy-anon-key-for-local-testing',
      {
        auth: { persistSession: false, autoRefreshToken: false },
        global: { fetch: dummyFetch as typeof fetch },
      },
    )
    const dummyUser = { id: DUMMY_USER_ID, email: 'local@localhost' } as unknown as NonNullable<Awaited<ReturnType<typeof client.auth.getUser>>['data']['user']>;
    const dummySession = { access_token: 'dummy-access-token', user: dummyUser } as unknown as NonNullable<Awaited<ReturnType<typeof client.auth.getSession>>['data']['session']>;
    client.auth.getSession = async () => ({ data: { session: dummySession }, error: null });
    client.auth.getUser = async () => ({ data: { user: dummyUser }, error: null });
    // Prevent spurious wss:// WebSocket errors when running in local-first offline mode.
    const noopChannel = {
      on: () => noopChannel,
      subscribe: (cb?: (status: string) => void) => {
        if (cb) queueMicrotask(() => cb('SUBSCRIBED'));
        return noopChannel;
      },
      unsubscribe: async () => 'ok' as const,
      send: async () => 'ok' as const,
      track: async () => 'ok' as const,
      untrack: async () => 'ok' as const,
    };
    client.channel = (() => noopChannel) as unknown as typeof client.channel;
    client.removeChannel = (async () => 'ok') as unknown as typeof client.removeChannel;
    client.removeAllChannels = (async () => []) as unknown as typeof client.removeAllChannels;
    browserClient = client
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
