import { createBrowserClient } from '@supabase/ssr'
import { createClient as createSupabaseClient, type SupabaseClient, type User, type Session } from '@supabase/supabase-js'
import { isCloudSqlBrowserMode, isDummySupabaseEnv, isSqlBrowserMode } from './dummy-fetch'
import { DUMMY_SEED_VERSION, DUMMY_USER_ID, getDummyState, handleDummySupabaseRequest, resetDummyState } from './dummy-store'
import { isLocalDataProvider } from '@/lib/data-provider'
import { clearWacrmLocalStorage, idbClearAll, idbGet, idbSet } from '@/lib/data-provider/indexeddb'
import { buildMysqlPublicUrl } from '@/lib/mysql/public-url'
import type { BrowserSessionPayload } from '@/lib/auth/client-session-types'
import type { Message } from '@/types'

const IDB_DUMMY_TABLES_KEY = 'wacrm:supabase_dummy_tables'
const IDB_DUMMY_SEED_VERSION_KEY = 'wacrm:supabase_dummy_seed_version'

const READ_ONLY_RPCS = new Set([
  'dashboard_overview',
  'filter_contacts_by_tags',
  'get_account_members',
  'list_timed_out_flow_runs',
  'match_ai_knowledge_fts',
  'match_ai_knowledge_semantic',
  'broadcast_delivery_in_flight',
])

export function isMutatingDummyRequest(reqUrl: string, method: string): boolean {
  const upper = method.toUpperCase()
  if (upper === 'GET' || upper === 'HEAD') return false
  const rpcIdx = reqUrl.indexOf('/rest/v1/rpc/')
  if (rpcIdx !== -1) {
    const rpcName = reqUrl.slice(rpcIdx + '/rest/v1/rpc/'.length).split('?')[0] ?? ''
    if (READ_ONLY_RPCS.has(rpcName)) return false
  }
  return true
}

// Singleton instance — one client shared across the whole browser session.
let browserClient: SupabaseClient | undefined
let browserClientMode: 'mysql' | 'dummy' | 'supabase' | undefined
let hydrationPromise: Promise<void> | null = null
let hydrated = false

const BROWSER_SESSION_CACHE_TTL_MS = 10_000;
let cachedSessionPayload: BrowserSessionPayload | null = null;
let cachedSessionExpiresAt = 0;
let sessionInFlight: Promise<BrowserSessionPayload> | null = null;

export function seedBrowserSessionCache(payload: BrowserSessionPayload | null | undefined): void {
  if (payload === undefined) return;
  if (payload === null) {
    cachedSessionPayload = {
      authenticated: false,
      isSuperAdmin: false,
      user: null,
      profile: null,
      account: null,
    };
  } else {
    cachedSessionPayload = payload;
  }
  cachedSessionExpiresAt = Date.now() + BROWSER_SESSION_CACHE_TTL_MS;
}

export function invalidateBrowserSessionCache(): void {
  cachedSessionPayload = null;
  cachedSessionExpiresAt = 0;
  sessionInFlight = null;
}

export async function fetchBrowserSessionPayload(options?: {
  forceRefresh?: boolean;
}): Promise<BrowserSessionPayload> {
  const forceRefresh = options?.forceRefresh === true;
  if (
    !forceRefresh &&
    cachedSessionPayload !== null &&
    Date.now() < cachedSessionExpiresAt
  ) {
    return cachedSessionPayload;
  }

  if (!forceRefresh && sessionInFlight) {
    return sessionInFlight;
  }

  const req = (async (): Promise<BrowserSessionPayload> => {
    const res = await fetch('/api/auth/session', {
      credentials: 'include',
      cache: 'no-store',
    });
    if (!res.ok) {
      throw new Error('Unable to load workspace session');
    }
    const data = (await res.json()) as Partial<BrowserSessionPayload>;
    const normalized: BrowserSessionPayload = {
      authenticated: Boolean(data.authenticated && data.user),
      isSuperAdmin: Boolean(data.isSuperAdmin),
      user: data.authenticated ? (data.user ?? null) : null,
      profile: data.authenticated ? (data.profile ?? null) : null,
      account: data.authenticated ? (data.account ?? null) : null,
    };
    cachedSessionPayload = normalized;
    cachedSessionExpiresAt = Date.now() + BROWSER_SESSION_CACHE_TTL_MS;
    return normalized;
  })().finally(() => {
    if (sessionInFlight === req) {
      sessionInFlight = null;
    }
  });

  sessionInFlight = req;
  return req;
}

export async function ensureBrowserDummyHydrated(): Promise<void> {
  if (typeof window === 'undefined' || isSqlBrowserMode() || hydrated) return
  if (!hydrationPromise) {
    hydrationPromise = (async () => {
      try {
        const [saved, savedVersion] = await Promise.all([
          idbGet<Record<string, unknown[]>>(IDB_DUMMY_TABLES_KEY),
          idbGet<number>(IDB_DUMMY_SEED_VERSION_KEY),
        ])
        if (saved && typeof saved === 'object' && savedVersion === DUMMY_SEED_VERSION) {
          const state = getDummyState()
          for (const [table, rows] of Object.entries(saved)) {
            if (Array.isArray(rows)) {
              state.tables[table] = rows as Record<string, unknown>[]
            }
          }
        } else if (savedVersion !== DUMMY_SEED_VERSION) {
          resetDummyState()
          const state = getDummyState()
          await Promise.all([
            idbSet(IDB_DUMMY_TABLES_KEY, state.tables),
            idbSet(IDB_DUMMY_SEED_VERSION_KEY, DUMMY_SEED_VERSION),
          ])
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
  if (typeof window === 'undefined' || isSqlBrowserMode()) return
  try {
    const state = getDummyState()
    void idbSet(IDB_DUMMY_TABLES_KEY, state.tables)
    void idbSet(IDB_DUMMY_SEED_VERSION_KEY, DUMMY_SEED_VERSION)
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
  await idbSet(IDB_DUMMY_SEED_VERSION_KEY, DUMMY_SEED_VERSION)
  hydrated = true
  hydrationPromise = null
}

export function resetBrowserHydrationStateForTests(): void {
  hydrated = false
  hydrationPromise = null
  invalidateBrowserSessionCache()
}

export async function syncLocalSentMessage(msg: Message): Promise<void> {
  if (typeof window === 'undefined' || isSqlBrowserMode() || !isLocalDataProvider()) return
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

async function mysqlBrowserFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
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

  const res = await fetch('/api/db', {
    method: 'POST',
    credentials: 'include',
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

    if (isMutatingDummyRequest(reqUrl, method)) {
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

function attachNoopRealtime(client: SupabaseClient) {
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
}

function createMysqlBrowserClient(): SupabaseClient {
  const client = createSupabaseClient(
    'https://mysql.local',
    'mysql-browser-key',
    {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: mysqlBrowserFetch as typeof fetch },
    },
  )

  type AuthListener = (event: string, session: Session | null) => void;
  const authListeners = new Set<AuthListener>();
  const notifyAuth = (event: string, session: Session | null) => {
    authListeners.forEach((cb) => {
      try { cb(event, session); } catch {}
    });
  };

  const toUser = (raw: { id: string; email: string; full_name?: string | null; user_metadata?: Record<string, unknown> } | null): User | null => {
    if (!raw?.id) return null;
    return {
      id: raw.id,
      email: raw.email,
      user_metadata: raw.user_metadata ?? { full_name: raw.full_name ?? null },
    } as unknown as User;
  };

  const fetchSessionPayload = () => fetchBrowserSessionPayload();

  client.auth.getUser = (async () => {
    try {
      const payload = await fetchSessionPayload();
      const user = payload.authenticated ? toUser(payload.user ?? null) : null;
      return { data: { user }, error: null };
    } catch (err) {
      return {
        data: { user: null },
        error: { message: err instanceof Error ? err.message : 'Session error' },
      };
    }
  }) as unknown as typeof client.auth.getUser;

  client.auth.getSession = (async () => {
    try {
      const payload = await fetchSessionPayload();
      const user = payload.authenticated ? toUser(payload.user ?? null) : null;
      const session = user ? ({ access_token: 'mysql-session', user } as unknown as Session) : null;
      return { data: { session }, error: null };
    } catch (err) {
      return {
        data: { session: null },
        error: { message: err instanceof Error ? err.message : 'Session error' },
      };
    }
  }) as unknown as typeof client.auth.getSession;

  client.auth.signInWithPassword = (async (credentials: { email?: string; password?: string }) => {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: credentials.email, password: credentials.password }),
    });
    const payload = (await res.json().catch(() => ({}))) as {
      user?: { id: string; email: string; full_name?: string | null };
      error?: string;
    };
    if (!res.ok || !payload.user) {
      return {
        data: { user: null, session: null },
        error: { message: payload.error || 'Sign in failed' },
      };
    }
    invalidateBrowserSessionCache();
    const user = toUser(payload.user);
    const session = user ? ({ access_token: 'mysql-session', user } as unknown as Session) : null;
    notifyAuth('SIGNED_IN', session);
    return { data: { user, session }, error: null };
  }) as unknown as typeof client.auth.signInWithPassword;

  client.auth.signUp = (async (credentials: {
    email?: string;
    password?: string;
    options?: { data?: { full_name?: string; workspace_name?: string; username?: string } };
  }) => {
    const res = await fetch('/api/auth/signup', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: credentials.options?.data?.username,
        email: credentials.email,
        password: credentials.password,
        fullName: credentials.options?.data?.full_name,
        workspaceName: credentials.options?.data?.workspace_name,
      }),
    });
    const payload = (await res.json().catch(() => ({}))) as {
      user?: { id: string; email: string; full_name?: string | null };
      error?: string;
    };
    if (!res.ok || !payload.user) {
      return {
        data: { user: null, session: null },
        error: { message: payload.error || 'Signup failed' },
      };
    }
    invalidateBrowserSessionCache();
    const user = toUser(payload.user);
    const session = user ? ({ access_token: 'mysql-session', user } as unknown as Session) : null;
    notifyAuth('SIGNED_IN', session);
    return { data: { user, session }, error: null };
  }) as unknown as typeof client.auth.signUp;

  client.auth.signOut = (async () => {
    if (isCloudSqlBrowserMode()) {
      try {
        const [{ signOut }, { auth }] = await Promise.all([
          import('firebase/auth'),
          import('@/lib/firebase'),
        ]);
        await signOut(auth);
      } catch {
        // Continue clearing server session cookie
      }
    }
    invalidateBrowserSessionCache();
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
    notifyAuth('SIGNED_OUT', null);
    return { error: null };
  }) as unknown as typeof client.auth.signOut;

  client.auth.resetPasswordForEmail = (async (email: string) => {
    const res = await fetch('/api/auth/forgot-password', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    });
    const payload = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      return { data: {}, error: { message: payload.error || 'Could not send reset email' } };
    }
    return { data: {}, error: null };
  }) as unknown as typeof client.auth.resetPasswordForEmail;

  client.auth.updateUser = (async (attrs: { password?: string; data?: { full_name?: string } }) => {
    const res = await fetch('/api/auth/user', {
      method: 'PATCH',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        password: attrs.password,
        fullName: attrs.data?.full_name,
      }),
    });
    const payload = (await res.json().catch(() => ({}))) as {
      user?: { id: string; email: string };
      error?: string;
    };
    if (!res.ok || !payload.user) {
      return { data: { user: null }, error: { message: payload.error || 'Update failed' } };
    }
    invalidateBrowserSessionCache();
    return { data: { user: toUser(payload.user) }, error: null };
  }) as unknown as typeof client.auth.updateUser;

  client.auth.onAuthStateChange = ((callback: AuthListener) => {
    authListeners.add(callback);
    return {
      data: {
        subscription: {
          unsubscribe: () => {
            authListeners.delete(callback);
          },
        },
      },
    };
  }) as unknown as typeof client.auth.onAuthStateChange;

  const browserStorage = {
    from(bucket: string) {
      return {
        async upload(
          path: string,
          fileBody: File | Blob | ArrayBuffer | Uint8Array,
          options?: { contentType?: string; upsert?: boolean },
        ) {
          const cleanSegments = path
            .replace(/^\/+/, '')
            .split('/')
            .map((s) => encodeURIComponent(s))
            .join('/');
          const form = new FormData();
          const blob =
            fileBody instanceof Blob
              ? fileBody
              : new Blob([fileBody instanceof Uint8Array ? new Uint8Array(fileBody) : fileBody], {
                  type: options?.contentType || 'application/octet-stream',
                });
          form.append('file', blob, path.split('/').pop() || 'upload');
          if (options?.upsert) form.append('upsert', 'true');

          const res = await fetch(
            `/api/storage/${encodeURIComponent(bucket)}/${cleanSegments}`,
            {
              method: 'POST',
              credentials: 'include',
              headers: {
                ...(options?.upsert ? { 'x-upsert': 'true' } : {}),
              },
              body: form,
            },
          );
          const payload = (await res.json().catch(() => ({}))) as {
            Id?: string;
            path?: string;
            error?: string;
          };
          if (!res.ok) {
            return { data: null, error: { message: payload.error || 'Upload failed' } };
          }
          return {
            data: { id: payload.Id, path: payload.path ?? path, fullPath: `${bucket}/${path}` },
            error: null,
          };
        },
        getPublicUrl(path: string) {
          return {
            data: {
              publicUrl: buildMysqlPublicUrl(bucket, path),
            },
          };
        },
        async remove(paths: string[]) {
          const res = await fetch(`/api/storage/${encodeURIComponent(bucket)}`, {
            method: 'DELETE',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ paths }),
          });
          const payload = (await res.json().catch(() => ({}))) as {
            data?: unknown;
            error?: string;
          };
          if (!res.ok) {
            return { data: null, error: { message: payload.error || 'Delete failed' } };
          }
          return { data: payload.data ?? [], error: null };
        },
      };
    },
  };

  Object.defineProperty(client, 'storage', {
    value: browserStorage,
    configurable: true,
    writable: true,
  });

  attachNoopRealtime(client);
  return client;
}

export function createClient() {
  const mode: 'mysql' | 'dummy' | 'supabase' = isSqlBrowserMode()
    ? 'mysql'
    : (isDummySupabaseEnv() || !process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
      ? 'dummy'
      : 'supabase'

  if (browserClient && browserClientMode === mode) {
    return browserClient
  }

  browserClientMode = mode

  if (mode === 'mysql') {
    browserClient = createMysqlBrowserClient()
    return browserClient
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || ''
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || ''
  const service = process.env.NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY

  if (mode === 'dummy') {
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
    attachNoopRealtime(client);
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
