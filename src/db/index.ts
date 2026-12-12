import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema';
import { isCloudSqlEnabled } from '@/lib/sql/config';

export { isCloudSqlEnabled };

declare global {
  var _postgresPool: Pool | undefined;
}

export const createPool = (): Pool => {
  if (!global._postgresPool) {
    global._postgresPool = new Pool({
      host: process.env.SQL_HOST,
      user: process.env.SQL_USER,
      password: process.env.SQL_PASSWORD,
      database: process.env.SQL_DB_NAME,
      max: 25,
      idleTimeoutMillis: 20_000,
      connectionTimeoutMillis: 30_000,
      keepAlive: true,
      keepAliveInitialDelayMillis: 10_000,
    });

    global._postgresPool.on('error', (err) => {
      if (
        err.message &&
        (err.message.includes('Connection terminated unexpectedly') ||
          err.message.includes('terminating connection') ||
          err.message.includes('ECONNRESET') ||
          err.message.includes('ETIMEDOUT'))
      ) {
        return;
      }
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

export const pool = createPool();
export const db = drizzle(pool, { schema });
export { schema };
