import { getMySQLClient } from '@/lib/db/mysql';

let _adminClient: ReturnType<typeof getMySQLClient> | null = null;

export function supabaseAdmin() {
  if (!_adminClient) {
    _adminClient = getMySQLClient();
  }
  return _adminClient;
}