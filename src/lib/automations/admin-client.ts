import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { dummySupabaseFetch, isDummySupabaseEnv } from '@/lib/supabase/dummy-fetch'

let _adminClient: SupabaseClient | null = null

export function supabaseAdmin(): SupabaseClient {
  if (!_adminClient) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://dummy.supabase.co'
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY || 'dummy-service-role-key-for-local-testing'
    _adminClient = createClient(url, key, isDummySupabaseEnv() ? { global: { fetch: dummySupabaseFetch as typeof fetch } } : undefined)
  }
  return _adminClient
}