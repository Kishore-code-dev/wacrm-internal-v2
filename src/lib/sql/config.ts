import { isMysqlEnabled } from '@/lib/mysql/config';

export type SqlDialect = 'postgres' | 'mysql';

export function isCloudSqlEnabled(): boolean {
  if (process.env.VITEST === 'true' && process.env.VITEST_USE_CLOUDSQL !== 'true') {
    return false;
  }
  return Boolean(
    process.env.SQL_HOST?.trim() &&
      process.env.SQL_DB_NAME?.trim() &&
      process.env.SQL_USER?.trim(),
  );
}

export function getSqlDialect(): SqlDialect | null {
  if (isCloudSqlEnabled()) return 'postgres';
  if (isMysqlEnabled()) return 'mysql';
  return null;
}

export function isSqlEnabled(): boolean {
  return getSqlDialect() !== null;
}
