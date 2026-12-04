export interface MysqlConnectionConfig {
  uri?: string;
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
  ssl?: { rejectUnauthorized: boolean; ca?: string };
}

/**
 * Returns true when the app is configured to run against a MySQL / MariaDB
 * database (via `MYSQL_URL`, `DATABASE_URL` with mysql scheme, or `MYSQL_HOST`).
 *
 * Returns false during Vitest runs unless `VITEST_USE_MYSQL=true`, so unit
 * tests for the local dummy store stay isolated.
 */
function isUnreachableRailwayInternalHost(host: string): boolean {
  if (!/\.railway\.internal$/i.test(host)) return false;
  return !(
    process.env.RAILWAY_ENVIRONMENT ||
    process.env.RAILWAY_PROJECT_ID ||
    process.env.RAILWAY_SERVICE_ID
  );
}

export function isMysqlEnabled(): boolean {
  if (process.env.VITEST === 'true' && process.env.VITEST_USE_MYSQL !== 'true') {
    return false;
  }
  const mysqlUrl = process.env.MYSQL_URL?.trim() || '';
  if (mysqlUrl) {
    try {
      const parsed = new URL(mysqlUrl.replace(/^mysql2:\/\//i, 'mysql://'));
      if (!isUnreachableRailwayInternalHost(parsed.hostname)) return true;
    } catch {
      return true;
    }
  }

  const dbUrl = process.env.DATABASE_URL?.trim() || '';
  if (dbUrl && /^mysql2?:\/\//i.test(dbUrl)) {
    try {
      const parsed = new URL(dbUrl.replace(/^mysql2:\/\//i, 'mysql://'));
      if (!isUnreachableRailwayInternalHost(parsed.hostname)) return true;
    } catch {
      return true;
    }
  }

  const host = process.env.MYSQL_HOST?.trim() || '';
  if (host && !isUnreachableRailwayInternalHost(host)) return true;

  return false;
}

export function getMysqlConnectionConfig(): MysqlConnectionConfig {
  const rawUrl =
    process.env.MYSQL_URL?.trim() ||
    (process.env.DATABASE_URL && /^mysql2?:\/\//i.test(process.env.DATABASE_URL.trim())
      ? process.env.DATABASE_URL.trim()
      : '');

  const sslEnabled =
    process.env.MYSQL_SSL?.trim().toLowerCase() === 'true' ||
    process.env.MYSQL_SSL?.trim() === '1' ||
    Boolean(process.env.MYSQL_CA_CERT?.trim());

  const sslConfig = sslEnabled
    ? {
        rejectUnauthorized:
          process.env.MYSQL_SSL_REJECT_UNAUTHORIZED?.trim().toLowerCase() === 'true',
        ...(process.env.MYSQL_CA_CERT?.trim()
          ? { ca: process.env.MYSQL_CA_CERT.replace(/\\n/g, '\n') }
          : {}),
      }
    : undefined;

  if (rawUrl) {
    const parsed = new URL(rawUrl.replace(/^mysql2:\/\//i, 'mysql://'));
    if (!isUnreachableRailwayInternalHost(parsed.hostname)) {
      const sslParam = parsed.searchParams.get('ssl-mode') || parsed.searchParams.get('ssl');
      const urlWantsSsl =
        sslParam === 'REQUIRED' || sslParam === 'true' || sslParam === '1';

      return {
        uri: rawUrl,
        host: parsed.hostname || '127.0.0.1',
        port: parsed.port ? Number(parsed.port) : 3306,
        user: decodeURIComponent(parsed.username || 'root'),
        password: decodeURIComponent(parsed.password || ''),
        database: parsed.pathname.replace(/^\/+/, '') || 'wacrm',
        ssl:
          sslConfig ??
          (urlWantsSsl ? { rejectUnauthorized: false } : undefined),
      };
    }
  }

  return {
    host: process.env.MYSQL_HOST?.trim() || '127.0.0.1',
    port: Number(process.env.MYSQL_PORT || '3306') || 3306,
    user: process.env.MYSQL_USER?.trim() || 'root',
    password: process.env.MYSQL_PASSWORD ?? '',
    database: process.env.MYSQL_DATABASE?.trim() || 'wacrm',
    ssl: sslConfig,
  };
}
