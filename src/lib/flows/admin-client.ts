import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { dummySupabaseFetch, isDummySupabaseEnv } from '@/lib/supabase/dummy-fetch'
import { ensureDummyDiskPersistence } from '@/lib/supabase/dummy-disk'
import { isSqlEnabled } from '@/lib/sql/config'
import { attachMysqlStorageAdapter, createMysqlServerFetch } from '@/lib/mysql/fetch'

let _adminClient: SupabaseClient | null = null
let _adminMode: 'mysql' | 'dummy' | 'supabase' | null = null

export function supabaseAdmin(): SupabaseClient {
  ensureDummyDiskPersistence()
  const mode = isSqlEnabled()
    ? 'mysql'
    : isDummySupabaseEnv() || !process.env.NEXT_PUBLIC_SUPABASE_URL
      ? 'dummy'
      : 'supabase'

  if (!_adminClient || _adminMode !== mode) {
    _adminMode = mode
    if (mode === 'mysql') {
      const client = createClient(
        'https://mysql.local',
        'mysql-service-role-key',
        {
          auth: { persistSession: false, autoRefreshToken: false },
          global: { fetch: createMysqlServerFetch({ kind: 'admin' }) },
        },
      )
      attachMysqlStorageAdapter(client, { kind: 'admin' })
      _adminClient = client
      return _adminClient
    }

    const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://dummy.supabase.co'
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY || 'dummy-service-role-key-for-local-testing'
    _adminClient = createClient(
      url,
      key,
      mode === 'dummy' ? { global: { fetch: dummySupabaseFetch as typeof fetch } } : undefined,
    )
  }
  return _adminClient
}