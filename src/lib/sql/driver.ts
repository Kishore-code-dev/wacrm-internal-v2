import type { PoolClient } from 'pg';
import { pool as pgPool } from '@/db/index';
import { ensureMysqlSchema, getMysqlPool } from '@/lib/mysql/pool';
import { getSqlDialect, isSqlEnabled, type SqlDialect } from './config';
import { withSqlRetry } from './retry';

export { getSqlDialect, isSqlEnabled, type SqlDialect };

export interface SqlResultMeta {
  affectedRows?: number;
  rowCount?: number | null;
}

export type SqlRow = Record<string, unknown>;

export interface SqlConnectionLike {
  query<T = SqlRow>(sql: string, params?: unknown[]): Promise<[T[], SqlResultMeta]>;
  beginTransaction(): Promise<void>;
  commit(): Promise<void>;
  rollback(): Promise<void>;
  release(): void;
}

export interface SqlPoolLike {
  dialect: SqlDialect;
  query<T = SqlRow>(sql: string, params?: unknown[]): Promise<[T[], SqlResultMeta]>;
  getConnection(): Promise<SqlConnectionLike>;
}

/**
 * Converts MySQL-style `?` placeholders and backtick identifiers into
 * PostgreSQL `$1, $2, ...` placeholders and double-quoted identifiers while
 * preserving single-quoted SQL string literals intact.
 */
export function convertMysqlSqlToPostgres(sql: string): string {
  let out = '';
  let paramIdx = 1;
  let inSingle = false;
  let inDouble = false;

  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];

    if (inSingle) {
      out += ch;
      if (ch === "'" && sql[i + 1] === "'") {
        out += "'";
        i += 1;
      } else if (ch === '\\' && i + 1 < sql.length) {
        out += sql[i + 1];
        i += 1;
      } else if (ch === "'") {
        inSingle = false;
      }
      continue;
    }

    if (inDouble) {
      out += ch;
      if (ch === '"' && sql[i + 1] === '"') {
        out += '"';
        i += 1;
      } else if (ch === '"') {
        inDouble = false;
      }
      continue;
    }

    if (ch === "'") {
      inSingle = true;
      out += ch;
      continue;
    }
    if (ch === '"') {
      inDouble = true;
      out += ch;
      continue;
    }
    if (ch === '`') {
      out += '"';
      continue;
    }
    if (ch === '?') {
      out += `$${paramIdx++}`;
      continue;
    }
    out += ch;
  }

  return out;
}

function wrapPgClient(client: PoolClient): SqlConnectionLike {
  return {
    async query<T = SqlRow>(sql: string, params: unknown[] = []): Promise<[T[], SqlResultMeta]> {
      const pgSql = convertMysqlSqlToPostgres(sql);
      const res = await client.query(pgSql, params);
      return [
        res.rows as T[],
        { affectedRows: res.rowCount ?? 0, rowCount: res.rowCount },
      ];
    },
    async beginTransaction() {
      await client.query('BEGIN');
    },
    async commit() {
      await client.query('COMMIT');
    },
    async rollback() {
      await client.query('ROLLBACK');
    },
    release() {
      client.release();
    },
  };
}

export async function ensureSqlSchema(): Promise<void> {
  const dialect = getSqlDialect();
  if (dialect === 'mysql') {
    await ensureMysqlSchema();
  }
  // PostgreSQL (Cloud SQL) schema is managed by Drizzle Kit UpdateSchema.
}

export function getSqlPool(): SqlPoolLike {
  const dialect = getSqlDialect();
  if (dialect === 'postgres') {
    return {
      dialect: 'postgres',
      async query<T = SqlRow>(sql: string, params: unknown[] = []): Promise<[T[], SqlResultMeta]> {
        const pgSql = convertMysqlSqlToPostgres(sql);
        const res = await withSqlRetry(() => pgPool.query(pgSql, params));
        return [
          res.rows as T[],
          { affectedRows: res.rowCount ?? 0, rowCount: res.rowCount },
        ];
      },
      async getConnection(): Promise<SqlConnectionLike> {
        const client = await withSqlRetry(() => pgPool.connect());
        return wrapPgClient(client);
      },
    };
  }

  const mysqlPool = getMysqlPool();
  return {
    dialect: 'mysql',
    async query<T = SqlRow>(sql: string, params: unknown[] = []): Promise<[T[], SqlResultMeta]> {
      const [rows] = await withSqlRetry(() => mysqlPool.query(sql, params));
      const meta = rows as unknown as { affectedRows?: number };
      return [
        Array.isArray(rows) ? (rows as T[]) : ([] as T[]),
        { affectedRows: meta?.affectedRows ?? 0 },
      ];
    },
    async getConnection(): Promise<SqlConnectionLike> {
      const conn = await mysqlPool.getConnection();
      return {
        async query<T = SqlRow>(sql: string, params: unknown[] = []): Promise<[T[], SqlResultMeta]> {
          const [rows] = await conn.query(sql, params);
          const meta = rows as unknown as { affectedRows?: number };
          return [
            Array.isArray(rows) ? (rows as T[]) : ([] as T[]),
            { affectedRows: meta?.affectedRows ?? 0 },
          ];
        },
        beginTransaction: () => conn.beginTransaction(),
        commit: () => conn.commit(),
        rollback: () => conn.rollback(),
        release: () => conn.release(),
      };
    },
  };
}

export function sqlDatetime(value: Date | string | number = new Date()): Date | string {
  const d = value instanceof Date ? value : new Date(value);
  const valid = Number.isNaN(d.getTime()) ? new Date() : d;
  if (getSqlDialect() === 'postgres') {
    return valid.toISOString();
  }
  return valid.toISOString().slice(0, 23).replace('T', ' ');
}

export function sqlBool(val: boolean): boolean | number {
  return getSqlDialect() === 'postgres' ? Boolean(val) : val ? 1 : 0;
}

export async function testSqlConnection(): Promise<{
  ok: boolean;
  dialect: SqlDialect | null;
  latencyMs: number;
  error?: string;
}> {
  const dialect = getSqlDialect();
  if (!dialect) {
    return { ok: false, dialect: null, latencyMs: 0, error: 'No SQL database configured' };
  }
  const start = Date.now();
  try {
    await ensureSqlSchema();
    const pool = getSqlPool();
    await pool.query('SELECT 1 AS ok');
    return { ok: true, dialect, latencyMs: Date.now() - start };
  } catch (err) {
    return {
      ok: false,
      dialect,
      latencyMs: Date.now() - start,
      error: err instanceof Error ? err.message : 'Database connection failed',
    };
  }
}
