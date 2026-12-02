import { createBrowserClient } from '@supabase/ssr'
import { createClient as createSupabaseClient, type SupabaseClient } from '@supabase/supabase-js'
import { isDummySupabaseEnv } from './dummy-fetch'
import { DUMMY_USER_ID, getDummyState, handleDummySupabaseRequest, resetDummyState } from './dummy-store'
import { isLocalDataProvider } from '@/lib/data-provider'
import { clearWacrmLocalStorage, idbClearAll, idbGet, idbSet } from '@/lib/data-provider/indexeddb'
import type { Message } from '@/types'

const IDB_DUMMY_TABLES_KEY = 'wacrm:supabase_dummy_tables'

// Singleton instance — one client shared across the whole browser session.
let browserClient: SupabaseClient | undefined
let hydrationPromise: Promise<void> | null = null
let hydrated = false

export async function ensureBrowserDummyHydrated(): Promise<void> {
  if (typeof window === 'undefined' || hydrated) return
  if (!hydrationPromise) {
    hydrationPromise = (async () => {
      try {
        const saved = await idbGet<Record<string, unknown[]>>(IDB_DUMMY_TABLES_KEY)
        if (saved && typeof saved === 'object') {
          const state = getDummyState()
          for (const [table, rows] of Object.entries(saved)) {
            if (Array.isArray(rows)) {
              state.tables[table] = rows as Record<string, unknown>[]
            }
          }
        }
      } catch {
        // Ignore IndexedDB hydration errors and keep default seed state
      } finally {
        hydrated = true
      }
    })()
  }
  await hydrationPromise
}

export function persistBrowserDummyTables(): void {
  if (typeof window === 'undefined') return
  try {
    const state = getDummyState()
    void idbSet(IDB_DUMMY_TABLES_KEY, state.tables)
  } catch {
    // Ignore IDB persistence errors
  }
}

export async function listLocalTableRows<T = Record<string, unknown>>(table: string): Promise<T[]> {
  await ensureBrowserDummyHydrated()
  const state = getDummyState()
  return [...((state.tables[table] ?? []) as unknown as T[])]
}

export async function upsertLocalTableRow<T = Record<string, unknown>>(
  table: string,
  row: T,
  idKey = 'id',
): Promise<T> {
  await ensureBrowserDummyHydrated()
  const state = getDummyState()
  const rows = (state.tables[table] ??= [])
  const record = row as unknown as Record<string, unknown>
  const rowId = record[idKey]
  const idx = rowId !== undefined ? rows.findIndex((r) => r[idKey] === rowId) : -1
  if (idx >= 0) {
    rows[idx] = { ...rows[idx], ...record }
  } else {
    rows.unshift(record)
  }
  persistBrowserDummyTables()
  return (idx >= 0 ? rows[idx] : record) as unknown as T
}

export async function patchLocalTableRows(
  table: string,
  predicate: (row: Record<string, unknown>) => boolean,
  patch: Record<string, unknown>,
): Promise<number> {
  await ensureBrowserDummyHydrated()
  const state = getDummyState()
  const rows = (state.tables[table] ??= [])
  let updated = 0
  for (let i = 0; i < rows.length; i++) {
    if (predicate(rows[i])) {
      rows[i] = { ...rows[i], ...patch }
      updated += 1
    }
  }
  if (updated > 0) persistBrowserDummyTables()
  return updated
}

export async function deleteLocalTableRows(
  table: string,
  predicate: (row: Record<string, unknown>) => boolean,
): Promise<number> {
  await ensureBrowserDummyHydrated()
  const state = getDummyState()
  const rows = state.tables[table] ?? []
  const next = rows.filter((row) => !predicate(row))
  const removed = rows.length - next.length
  state.tables[table] = next
  if (removed > 0) persistBrowserDummyTables()
  return removed
}

export async function resetAllLocalData(): Promise<void> {
  await idbClearAll()
  clearWacrmLocalStorage()
  resetDummyState()
  hydrated = true
  hydrationPromise = null
}

export async function syncLocalSentMessage(msg: Message): Promise<void> {
  if (typeof window === 'undefined' || !isLocalDataProvider()) return
  await ensureBrowserDummyHydrated()
  const state = getDummyState()
  const messagesTable = (state.tables.messages ??= [])
  const existingIdx = messagesTable.findIndex((row) => row.id === msg.id)
  if (existingIdx >= 0) {
    messagesTable[existingIdx] = { ...messagesTable[existingIdx], ...msg }
  } else {
    messagesTable.push(msg as unknown as Record<string, unknown>)
  }

  const convsTable = state.tables.conversations ?? []
  const convIdx = convsTable.findIndex((row) => row.id === msg.conversation_id)
  if (convIdx >= 0) {
    convsTable[convIdx] = {
      ...convsTable[convIdx],
      last_message_text: msg.content_text ?? '',
      last_message_at: msg.created_at,
      last_reply_at: msg.created_at,
      updated_at: msg.created_at,
    }
  }
  persistBrowserDummyTables()
}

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

  if (typeof window !== 'undefined' && isLocalDataProvider()) {
    await ensureBrowserDummyHydrated();
    const localRes = handleDummySupabaseRequest({
      url: reqUrl,
      method,
      headers: headersObj,
      body,
    });

    if (method !== 'GET' && method !== 'HEAD') {
      persistBrowserDummyTables();
      // Keep Node in-memory dummy store warm for API routes like /api/whatsapp/send
      void fetch('/api/dummy-supabase', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: reqUrl, method, headers: headersObj, body }),
      }).catch(() => {});
    }

    if (method === 'HEAD') {
      return new Response(null, { status: localRes.status, headers: localRes.headers });
    }
    return new Response(JSON.stringify(localRes.body), {
      status: localRes.status,
      headers: localRes.headers,
    });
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
