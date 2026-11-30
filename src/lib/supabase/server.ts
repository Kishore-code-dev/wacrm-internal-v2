import { createServerClient } from '@supabase/ssr'
import { createClient as createSupabaseClient } from '@supabase/supabase-js'
import { cookies } from 'next/headers'
import { dummySupabaseFetch, isDummySupabaseEnv } from './dummy-fetch'
import { DUMMY_USER_ID } from './dummy-store'

export async function createClient() {
  const cookieStore = await cookies()
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://dummy.supabase.co'
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'dummy-anon-key-for-local-testing'

  if (isDummySupabaseEnv()) {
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
