import { createServerClient } from '@supabase/ssr'
import { createClient as createSupabaseClient } from '@supabase/supabase-js'
import { cookies } from 'next/headers'
import { dummySupabaseFetch, isDummySupabaseEnv } from './dummy-fetch'
import { ensureDummyDiskPersistence } from './dummy-disk'
import { DUMMY_USER_ID } from './dummy-store'
import { isSqlEnabled } from '@/lib/sql/config'
import { getMysqlSession, type MysqlSessionContext } from '@/lib/auth/session'
import { attachMysqlStorageAdapter, createMysqlServerFetch } from '@/lib/mysql/fetch'
import type { MysqlAuthScope } from '@/lib/mysql/rpcs'

export async function createClient(preloadedSession?: MysqlSessionContext | null) {
  if (isSqlEnabled()) {
    const session = preloadedSession !== undefined ? preloadedSession : await getMysqlSession()
    const scope: MysqlAuthScope = session
      ? {
          kind: 'user',
          userId: session.userId,
          accountId: session.accountId,
          role: session.role,
        }
      : { kind: 'public' }

    const client = createSupabaseClient('https://mysql.local', 'mysql-user-key', {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: createMysqlServerFetch(scope) },
    })

    attachMysqlStorageAdapter(client, scope, session?.accountId)

    const userObj = session
      ? ({
          id: session.userId,
          email: session.email,
          user_metadata: {
            full_name: session.fullName,
            avatar_url: session.profile.avatar_url,
          },
        } as unknown as NonNullable<Awaited<ReturnType<typeof client.auth.getUser>>['data']['user']>)
      : null

    const sessionObj = userObj
      ? ({
          access_token: 'mysql-session',
          user: userObj,
        } as unknown as NonNullable<Awaited<ReturnType<typeof client.auth.getSession>>['data']['session']>)
      : null

    client.auth.getUser = async () => ({ data: { user: userObj }, error: null } as Awaited<ReturnType<typeof client.auth.getUser>>)
    client.auth.getSession = async () => ({ data: { session: sessionObj }, error: null } as Awaited<ReturnType<typeof client.auth.getSession>>)
    return client
  }

  const cookieStore = await cookies()
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://dummy.supabase.co'
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'dummy-anon-key-for-local-testing'

  if (isDummySupabaseEnv()) {
    ensureDummyDiskPersistence()
    const client = createSupabaseClient('https://dummy.supabase.co', 'dummy-anon-key-for-local-testing', {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: dummySupabaseFetch as typeof fetch },
    })
    const dummyUser = { id: DUMMY_USER_ID, email: 'local@localhost' } as unknown as NonNullable<
      Awaited<ReturnType<typeof client.auth.getUser>>['data']['user']
    >
    const dummySession = {
      access_token: 'dummy-access-token',
      user: dummyUser,
    } as unknown as NonNullable<Awaited<ReturnType<typeof client.auth.getSession>>['data']['session']>
    client.auth.getUser = async () => ({ data: { user: dummyUser }, error: null })
    client.auth.getSession = async () => ({ data: { session: dummySession }, error: null })
    return client
  }

  return createServerClient(url, anon, {
    cookies: {
      getAll() { return cookieStore.getAll() },
      setAll(cookiesToSet) {
        try { cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options)) } catch {}
      },
    },
  })
}
