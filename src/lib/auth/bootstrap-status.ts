import { count } from 'drizzle-orm';
import { db } from '@/db/index';
import { authUsers } from '@/db/schema';
import { getSqlDialect } from '@/lib/sql/config';
import { ensureSqlSchema, getSqlPool } from '@/lib/sql/driver';
import { withSqlRetry } from '@/lib/sql/retry';

export type AuthUiMode = 'cloudsql' | 'mysql' | 'standard';

export interface BootstrapStatus {
  enabled: boolean;
  needsSetup: boolean;
  authMode: AuthUiMode;
}

export async function countAuthUsers(): Promise<number> {
  const dialect = getSqlDialect();
  if (!dialect) return 0;
  if (dialect === 'postgres') {
    const [{ value }] = await withSqlRetry(() =>
      db.select({ value: count() }).from(authUsers),
    );
    return Number(value ?? 0);
  }
  await ensureSqlSchema();
  const pool = getSqlPool();
  const [rows] = await pool.query<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM auth_users`);
  return Number(rows[0]?.cnt ?? 0);
}

export async function getBootstrapStatus(): Promise<BootstrapStatus> {
  const dialect = getSqlDialect();
  if (!dialect) {
    return { enabled: false, needsSetup: false, authMode: 'standard' };
  }
  const authMode: AuthUiMode = dialect === 'postgres' ? 'cloudsql' : 'mysql';
  try {
    const existingCount = await countAuthUsers();
    return {
      enabled: true,
      needsSetup: existingCount === 0,
      authMode,
    };
  } catch (err) {
    console.error('[getBootstrapStatus] Check failed:', err);
    return {
      enabled: true,
      needsSetup: false,
      authMode,
    };
  }
}
