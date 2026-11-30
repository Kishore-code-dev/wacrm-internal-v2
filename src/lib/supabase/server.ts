import { getSupabaseLikeClient } from '@/lib/db/mysql';

export async function createClient() {
  return getSupabaseLikeClient();
}