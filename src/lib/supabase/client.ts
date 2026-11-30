import { getSupabaseLikeClient, createSupabaseLikeClient } from '@/lib/db/mysql';

// Export MySQL client as the default "Supabase" client
export const createClient = () => getSupabaseLikeClient();
export const createServerClient = () => getSupabaseLikeClient();
export const supabaseAdmin = () => getSupabaseLikeClient();
export const createServerSupabaseClient = () => getSupabaseLikeClient();

// Re-export types
export type { MySQLConfig, ChannelType, AccountRole } from '@/lib/db/mysql';