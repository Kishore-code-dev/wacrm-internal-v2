import mysql from 'mysql2/promise';
import { getMysqlConnectionConfig } from './config';
import { MYSQL_SCHEMA_STATEMENTS } from './schema';

const g = globalThis as unknown as {
  __wacrmMysqlPool?: mysql.Pool;
  __wacrmMysqlSchemaPromise?: Promise<void>;
};

export function getMysqlPool(): mysql.Pool {
  if (!g.__wacrmMysqlPool) {
    const cfg = getMysqlConnectionConfig();
    g.__wacrmMysqlPool = mysql.createPool({
      host: cfg.host,
      port: cfg.port,
      user: cfg.user,
      password: cfg.password,
      database: cfg.database,
      ssl: cfg.ssl,
      waitForConnections: true,
      connectionLimit: 10,
      queueLimit: 0,
      timezone: 'Z',
      dateStrings: false,
      enableKeepAlive: true,
    });
  }
  return g.__wacrmMysqlPool;
}

export async function ensureMysqlSchema(): Promise<void> {
  if (!g.__wacrmMysqlSchemaPromise) {
    const pool = getMysqlPool();
    g.__wacrmMysqlSchemaPromise = (async () => {
      for (const ddl of MYSQL_SCHEMA_STATEMENTS) {
        await pool.query(ddl);
      }
    })().catch((err) => {
      g.__wacrmMysqlSchemaPromise = undefined;
      throw err;
    });
  }
  await g.__wacrmMysqlSchemaPromise;
}

export async function testMysqlConnection(): Promise<{ ok: boolean; latencyMs: number; error?: string }> {
  const start = Date.now();
  try {
    await ensureMysqlSchema();
    const pool = getMysqlPool();
    await pool.query('SELECT 1 AS ok');
    return { ok: true, latencyMs: Date.now() - start };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Date.now() - start,
      error: err instanceof Error ? err.message : 'MySQL connection failed',
    };
  }
}
