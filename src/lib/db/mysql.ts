import mysql, { Pool, PoolOptions, RowDataPacket, ResultSetHeader, FieldPacket } from 'mysql2/promise';
import crypto from 'crypto';

// ============================================================
// Types (Supabase-compatible surface used across app)
// ============================================================
export interface MySQLConfig {
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
  connectionLimit?: number;
}

export type ChannelType = 'whatsapp' | 'instagram' | 'facebook';
export type AccountRole = 'owner' | 'admin' | 'agent' | 'viewer';

export interface SupabaseResponse<T> {
  data: T | null;
  error: Error | null;
  count?: number | null;
  status?: number;
  statusText?: string;
}

type WhereClause = { type: 'eq'|'neq'|'gt'|'gte'|'lt'|'lte'|'like'|'ilike'|'in'|'is'|'not'|'contains'; column: string; value: any; value2?: any };

function isMockMode(): boolean {
  if (process.env.MOCK_DB === 'true') return true;
  if (process.env.DB_MODE === 'mock') return true;
  // Real mode when MYSQL_HOST is configured; fallback to mock only if missing.
  return !process.env.MYSQL_HOST && !process.env.MYSQL_DATABASE;
}

function getConfig(config?: MySQLConfig): MySQLConfig {
  return {
    host: config?.host ?? process.env.MYSQL_HOST ?? '127.0.0.1',
    port: config?.port ?? Number(process.env.MYSQL_PORT ?? 3306),
    user: config?.user ?? process.env.MYSQL_USER ?? 'root',
    password: config?.password ?? process.env.MYSQL_PASSWORD ?? '',
    database: config?.database ?? process.env.MYSQL_DATABASE ?? 'wacrm',
    connectionLimit: config?.connectionLimit ?? Number(process.env.MYSQL_POOL_LIMIT ?? 10),
  };
}

function qid(id: string): string {
  // Allow simple dotted/aliased column refs? keep strict for safety.
  if (!/^[a-zA-Z0-9_.*]+$/.test(id)) throw new Error(`Invalid identifier: ${id}`);
  if (id === '*') return '*';
  return id.split('.').map(p => p === '*' ? '*' : `\`${p}\``).join('.');
}

function normalizeSelect(columns?: string | string[], options?: { count?: 'exact'|'planned'|'estimated'; head?: boolean }) {
  const cols = !columns ? '*' : Array.isArray(columns) ? columns.join(', ') : columns;
  // Strip Supabase relation embeds like "contact:contacts(name,...)" for now - not supported in SQL builder.
  const safeCols = cols.replace(/\b[a-zA-Z0-9_]+:[a-zA-Z0-9_]+\([^)]*\)/g, '').split(',').map(s => s.trim()).filter(Boolean);
  const finalCols = safeCols.length ? safeCols.join(', ') : '*';
  return { cols: finalCols === '*' ? '*' : finalCols.split(',').map(s => s.trim()).map(c => c === '*' ? '*' : qid(c)).join(', '), count: options?.count, head: options?.head };
}

function genId(): string {
  // UUID v4
  return crypto.randomUUID();
}

function nowSql(): string { return new Date().toISOString().slice(0, 19).replace('T', ' '); }

class RealQueryBuilder<T = any> {
  private tableName: string;
  private pool: Pool;
  private selectCols = '*';
  private countMode?: 'exact'|'planned'|'estimated';
  private headOnly = false;
  private wheres: WhereClause[] = [];
  private orders: Array<{col:string; asc:boolean}> = [];
  private limitN?: number;
  private offsetN?: number;
  private singleMode: 'none'|'single'|'maybe' = 'none';
  private op: 'select'|'insert'|'update'|'delete'|'upsert' = 'select';
  private insertRow?: Record<string, unknown> | Record<string, unknown>[];
  private updateRow?: Record<string, unknown>;
  private upsertConflict: string[] = [];
  private returningSelect: string | null = null;

  constructor(pool: Pool, table: string) { this.pool = pool; this.tableName = table; }

  select(columns?: string | string[], options?: { count?: 'exact'|'planned'|'estimated'; head?: boolean }): this {
    const n = normalizeSelect(columns, options);
    this.selectCols = n.cols;
    this.countMode = n.count;
    this.headOnly = !!n.head;
    if (this.op === 'insert' || this.op === 'update' || this.op === 'upsert' || this.op === 'delete') {
      this.returningSelect = n.cols;
    }
    return this;
  }
  eq(column: string, value: unknown): this { this.wheres.push({ type:'eq', column, value }); return this; }
  neq(column: string, value: unknown): this { this.wheres.push({ type:'neq', column, value }); return this; }
  gt(column: string, value: unknown): this { this.wheres.push({ type:'gt', column, value }); return this; }
  gte(column: string, value: unknown): this { this.wheres.push({ type:'gte', column, value }); return this; }
  lt(column: string, value: unknown): this { this.wheres.push({ type:'lt', column, value }); return this; }
  lte(column: string, value: unknown): this { this.wheres.push({ type:'lte', column, value }); return this; }
  like(column: string, pattern: string): this { this.wheres.push({ type:'like', column, value: pattern }); return this; }
  ilike(column: string, pattern: string): this { this.wheres.push({ type:'ilike', column, value: pattern }); return this; }
  in(column: string, values: unknown[]): this { this.wheres.push({ type:'in', column, value: values }); return this; }
  is(column: string, value: 'null' | 'not null'): this { this.wheres.push({ type:'is', column, value }); return this; }
  not(column: string, op: string, value: unknown): this { this.wheres.push({ type:'not', column, value: op, value2: value }); return this; }
  contains(column: string, value: unknown): this { this.wheres.push({ type:'contains', column, value }); return this; }
  order(column: string, options?: { ascending?: boolean }): this { this.orders.push({ col: column, asc: options?.ascending !== false }); return this; }
  limit(count: number): this { this.limitN = count; return this; }
  range(from: number, to: number): this { this.offsetN = from; this.limitN = to - from + 1; return this; }
  single(): this { this.singleMode = 'single'; this.limitN = 1; return this; }
  maybeSingle(): this { this.singleMode = 'maybe'; if (!this.limitN) this.limitN = 2; return this; }
  insert(data: Record<string, unknown> | Record<string, unknown>[]): this { this.op = 'insert'; this.insertRow = data; return this; }
  update(data: Record<string, unknown>): this { this.op = 'update'; this.updateRow = data; return this; }
  delete(): this { this.op = 'delete'; return this; }
  upsert(data: Record<string, unknown> | Record<string, unknown>[], options?: { onConflict?: string | string[] }): this {
    this.op = 'upsert'; this.insertRow = data;
    const oc = options?.onConflict;
    this.upsertConflict = Array.isArray(oc)
      ? oc
      : typeof oc === 'string'
        ? oc.split(',').map(s => s.trim()).filter(Boolean)
        : [];
    return this;
  }

  private buildWhere(): { sql: string; params: unknown[] } {
    if (!this.wheres.length) return { sql: '', params: [] };
    const parts: string[] = []; const params: unknown[] = [];
    for (const w of this.wheres) {
      const col = qid(w.column);
      switch (w.type) {
        case 'eq': parts.push(`${col} = ?`); params.push(w.value); break;
        case 'neq': parts.push(`${col} != ?`); params.push(w.value); break;
        case 'gt': parts.push(`${col} > ?`); params.push(w.value); break;
        case 'gte': parts.push(`${col} >= ?`); params.push(w.value); break;
        case 'lt': parts.push(`${col} < ?`); params.push(w.value); break;
        case 'lte': parts.push(`${col} <= ?`); params.push(w.value); break;
        case 'like': parts.push(`${col} LIKE ?`); params.push(w.value); break;
        case 'ilike': parts.push(`LOWER(${col}) LIKE LOWER(?)`); params.push(w.value); break;
        case 'in':
          if (Array.isArray(w.value) && w.value.length) { parts.push(`${col} IN (${w.value.map(()=>'?').join(',')})`); params.push(...w.value); }
          else { parts.push('1=0'); }
          break;
        case 'is': parts.push(w.value === 'null' ? `${col} IS NULL` : `${col} IS NOT NULL`); break;
        case 'not':
          if (w.value === 'is' && w.value2 === null) parts.push(`${col} IS NOT NULL`);
          else if (w.value === 'is' && w.value2 === 'null') parts.push(`${col} IS NOT NULL`);
          else { parts.push(`NOT (${col} = ?)`); params.push(w.value2); }
          break;
        case 'contains':
          parts.push(`JSON_CONTAINS(${col}, CAST(? AS JSON))`); params.push(JSON.stringify(w.value)); break;
        default: throw new Error(`Unsupported where type: ${(w as any).type}`);
      }
    }
    return { sql: ` WHERE ${parts.join(' AND ')}`, params };
  }

  private async execute(): Promise<SupabaseResponse<T>> {
    try {
      const table = qid(this.tableName);
      if (this.op === 'insert' || this.op === 'upsert') return await this.execInsert(table);
      if (this.op === 'update') return await this.execUpdate(table);
      if (this.op === 'delete') return await this.execDelete(table);
      return await this.execSelect(table);
    } catch (e: any) {
      return { data: null, error: e instanceof Error ? e : new Error(String(e)) };
    }
  }

  private async execSelect(table: string): Promise<SupabaseResponse<T>> {
    const where = this.buildWhere();
    const params: unknown[] = [...where.params];
    let count: number | null | undefined = undefined;
    if (this.countMode === 'exact') {
      const [rows] = await this.pool.execute(`SELECT COUNT(*) AS cnt FROM ${table}${where.sql}`, params as any) as any;
      count = Number((rows as any[])[0]?.cnt ?? 0);
    }
    if (this.headOnly) {
      return { data: null, error: null, count };
    }
    let sql = `SELECT ${this.selectCols} FROM ${table}${where.sql}`;
    if (this.orders.length) sql += ` ORDER BY ${this.orders.map(o => `${qid(o.col)} ${o.asc ? 'ASC' : 'DESC'}`).join(', ')}`;
    if (typeof this.limitN === 'number') sql += ` LIMIT ${Math.max(0, Math.floor(this.limitN))}`;
    if (typeof this.offsetN === 'number') sql += ` OFFSET ${Math.max(0, Math.floor(this.offsetN))}`;
    const [rows] = await this.pool.execute(sql, params as any) as any;
    const data = rows as any[];
    if (this.singleMode === 'single') {
      if (!data.length) return { data: null, error: new Error('Not found'), count };
      return { data: data[0] as T, error: null, count };
    }
    if (this.singleMode === 'maybe') {
      if (data.length > 1) return { data: null, error: new Error('Multiple rows'), count };
      return { data: (data[0] ?? null) as T, error: null, count };
    }
    return { data: data as T, error: null, count };
  }

  private prepareRows(): Record<string, unknown>[] {
    const raw = this.insertRow;
    const arr = Array.isArray(raw) ? raw : [raw ?? {}];
    return arr.map(r => {
      const row: Record<string, unknown> = { ...r };
      if (row.id === undefined) row.id = genId();
      if (row.created_at === undefined) row.created_at = new Date();
      if (row.updated_at === undefined) row.updated_at = new Date();
      return row;
    });
  }

  private async execInsert(table: string): Promise<SupabaseResponse<T>> {
    const rows = this.prepareRows();
    if (!rows.length) return { data: null, error: null };
    const cols = Object.keys(rows[0]);
    const colSql = cols.map(qid).join(', ');
    for (const row of rows) {
      const vals = cols.map(c => row[c] ?? null);
      const placeholders = cols.map(()=>'?').join(', ');
      let sql = `INSERT INTO ${table} (${colSql}) VALUES (${placeholders})`;
      const params: unknown[] = [...vals];
      if (this.op === 'upsert') {
        const conflict = this.upsertConflict.length ? this.upsertConflict : ['id'];
        const updates = cols.filter(c => !conflict.includes(c)).map(c => `${qid(c)} = VALUES(${qid(c)})`);
        if (updates.length) sql += ` ON DUPLICATE KEY UPDATE ${updates.join(', ')}`;
        else sql += ` ON DUPLICATE KEY UPDATE ${qid(conflict[0])} = ${qid(conflict[0])}`;
      }
      await this.pool.execute(sql, params as any);
    }
    if (this.returningSelect) {
      // Best effort: return first inserted row by id if available
      const first = rows[0];
      if (first.id !== undefined) {
        const [sel] = await this.pool.execute(`SELECT ${this.returningSelect} FROM ${table} WHERE \`id\` = ? LIMIT 1`, [first.id] as any) as any;
        const data = sel as any[];
        if (this.singleMode === 'single' || this.singleMode === 'maybe') return { data: (data[0] ?? null) as T, error: null };
        return { data: data as T, error: null };
      }
    }
    return { data: null, error: null };
  }

  private async execUpdate(table: string): Promise<SupabaseResponse<T>> {
    if (!this.wheres.length) return { data: null, error: new Error('UPDATE requires WHERE') };
    const row = { ...(this.updateRow ?? {}) };
    if (row.updated_at === undefined) row.updated_at = new Date();
    const cols = Object.keys(row);
    if (!cols.length) return { data: null, error: null };
    const where = this.buildWhere();
    const setSql = cols.map(c => `${qid(c)} = ?`).join(', ');
    const params = [...cols.map(c => row[c] ?? null), ...where.params];
    await this.pool.execute(`UPDATE ${table} SET ${setSql}${where.sql}`, params as any);
    if (this.returningSelect) {
      let sql = `SELECT ${this.returningSelect} FROM ${table}${where.sql}`;
      if (this.orders.length) sql += ` ORDER BY ${this.orders.map(o => `${qid(o.col)} ${o.asc ? 'ASC' : 'DESC'}`).join(', ')}`;
      if (typeof this.limitN === 'number') sql += ` LIMIT ${Math.max(0, Math.floor(this.limitN))}`;
      const [rows] = await this.pool.execute(sql, where.params as any) as any;
      const data = rows as any[];
      if (this.singleMode === 'single') return { data: (data[0] ?? null) as T, error: data[0] ? null : new Error('Not found') };
      if (this.singleMode === 'maybe') return { data: (data[0] ?? null) as T, error: null };
      return { data: data as T, error: null };
    }
    return { data: null, error: null };
  }

  private async execDelete(table: string): Promise<SupabaseResponse<T>> {
    if (!this.wheres.length) return { data: null, error: new Error('DELETE requires WHERE') };
    const where = this.buildWhere();
    await this.pool.execute(`DELETE FROM ${table}${where.sql}`, where.params as any);
    return { data: null, error: null };
  }

  then<TResult1 = SupabaseResponse<T>, TResult2 = never>(
    onfulfilled?: (value: SupabaseResponse<T>) => TResult1 | PromiseLike<TResult1>,
    onrejected?: (reason: any) => TResult2 | PromiseLike<TResult2>
  ): Promise<TResult1 | TResult2> {
    return this.execute().then(onfulfilled, onrejected);
  }
  catch<TResult = never>(onrejected?: (reason: any) => TResult | PromiseLike<TResult>): Promise<SupabaseResponse<T> | TResult> {
    return this.then(undefined, onrejected);
  }
}

// ============================================================
// Mock fallback (dev/testing only, explicit)
// ============================================================
function createMockClient() {
  // Minimal mock: keeps app booting; not for production.
  const notImpl = async () => ({ data: null, error: new Error('Mock DB: operation not implemented') });
  const qb: any = () => {
    const b: any = {
      select: () => b, eq: () => b, neq: () => b, gt: () => b, gte: () => b, lt: () => b, lte: () => b,
      like: () => b, ilike: () => b, in: () => b, is: () => b, not: () => b, contains: () => b,
      order: () => b, limit: () => b, range: () => b, single: () => b, maybeSingle: () => b,
      insert: () => b, update: () => b, delete: () => b, upsert: () => b,
      then: (r: any) => Promise.resolve({ data: [], error: null }).then(r),
      catch: (r: any) => Promise.resolve({ data: [], error: null }).catch(r),
    };
    return b;
  };
  return {
    from: (_: string) => qb(),
    auth: { getUser: async () => ({ data: { user: null }, error: null }), getSession: async () => ({ data: { session: null }, error: null }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }) },
    channel: (_: string) => ({ on: function(){ return this; }, subscribe: () => ({ unsubscribe: () => {} }), unsubscribe: () => {} }),
    storage: { from: (_: string) => ({ upload: notImpl, getPublicUrl: (_p: string) => ({ data: { publicUrl: '' } }), download: notImpl, remove: notImpl, list: async () => ({ data: [], error: null }) }) },
    rpc: async (_fn: string, _params: Record<string, unknown>) => ({ data: null, error: new Error('Mock DB: rpc not implemented') }),
    _pool: null as any,
  };
}

// ============================================================
// Client factory
// ============================================================
let _pool: Pool | null = null;
let _client: any | null = null;

function createPool(config?: MySQLConfig): Pool {
  const cfg = getConfig(config);
  const opts: PoolOptions = {
    host: cfg.host, port: cfg.port, user: cfg.user, password: cfg.password, database: cfg.database,
    connectionLimit: cfg.connectionLimit ?? 10, waitForConnections: true, queueLimit: 0,
    enableKeepAlive: true, keepAliveInitialDelay: 0, timezone: 'Z', dateStrings: true,
  };
  return mysql.createPool(opts);
}

function createRealClient(config?: MySQLConfig) {
  if (!_pool) _pool = createPool(config);
  const pool = _pool;
  return {
    from: <T = any>(table: string) => new RealQueryBuilder<T>(pool, table),
    auth: {
      getUser: async (_token: string) => ({ data: { user: null }, error: null }),
      getSession: async () => ({ data: { session: null }, error: null }),
      onAuthStateChange: (_cb: any) => ({ data: { subscription: { unsubscribe: () => {} } } }),
    },
    channel: (_name: string) => ({ on: function(){ return this; }, subscribe: () => ({ unsubscribe: () => {} }), unsubscribe: () => {} }),
    storage: { from: (bucket: string) => ({ upload: async (path: string) => ({ data: { path }, error: null }), getPublicUrl: (path: string) => ({ data: { publicUrl: `/storage/${bucket}/${path}` } }), download: async () => ({ data: null, error: new Error('Storage not configured') }), remove: async () => ({ data: null, error: null }), list: async () => ({ data: [], error: null }) }) },
    rpc: async (fn: string, params: Record<string, unknown>) => mockRPC(pool, fn, params),
    _pool: pool,
  };
}

export function createSupabaseLikeClient(config?: MySQLConfig) {
  if (isMockMode()) {
    console.warn('[MySQL] MOCK_DB/DB_MODE=mock or missing MYSQL config - using mock client');
    return createMockClient();
  }
  return createRealClient(config);
}

export function getSupabaseLikeClient(config?: MySQLConfig) {
  if (!_client) _client = createSupabaseLikeClient(config);
  return _client;
}
export { getSupabaseLikeClient as getMySQLClient };

// ============================================================
// Helpers
// ============================================================
export async function query(sql: string, params?: unknown[]): Promise<[any[], FieldPacket[]]> {
  const client = getSupabaseLikeClient();
  if (!client._pool) return [[], []];
  return client._pool.execute(sql, params);
}
export async function execute(sql: string, params?: unknown[]): Promise<ResultSetHeader> {
  const client = getSupabaseLikeClient();
  if (!client._pool) return { affectedRows: 0, insertId: 0, warningStatus: 0, fieldCount: 0, info: '', serverStatus: 0, changedRows: 0 } as ResultSetHeader;
  const [res] = await client._pool.execute(sql, params);
  return res as ResultSetHeader;
}

export async function getAccountContext(_pool: Pool | null, userId: string): Promise<{ accountId: string; role: AccountRole; accountName: string } | null> {
  const client = getSupabaseLikeClient();
  if (!client._pool) return { accountId: 'acc-1', role: 'owner', accountName: 'Local Workspace' };
  const [rows] = await client._pool.execute(
    `SELECT p.account_id AS accountId, p.account_role AS role, a.name AS accountName
     FROM profiles p JOIN accounts a ON a.id = p.account_id
     WHERE p.user_id = ? LIMIT 1`,
    [userId] as any
  ) as any;
  const row = (rows as any[])[0];
  if (!row?.accountId) return null;
  return { accountId: String(row.accountId), role: (row.role || 'viewer') as AccountRole, accountName: String(row.accountName || 'Workspace') };
}

export async function isAccountMember(_pool: Pool | null, userId: string, accountId: string): Promise<boolean> {
  const client = getSupabaseLikeClient();
  if (!client._pool) return true;
  const [rows] = await client._pool.execute(
    `SELECT 1 FROM profiles WHERE user_id = ? AND account_id = ? LIMIT 1`, [userId, accountId] as any
  ) as any;
  return (rows as any[]).length > 0;
}

async function mockRPC(pool: Pool, fnName: string, params: Record<string, unknown>): Promise<{ data: unknown; error: Error | null }> {
  // Minimal RPC compatibility. Add real SQL implementations as needed.
  try {
    if (fnName === 'touch_presence') {
      const userId = params.p_user_id ?? params.user_id;
      const accountId = params.p_account_id ?? params.account_id;
      if (userId && accountId) {
        await pool.execute(
          `INSERT INTO member_presence (user_id, account_id, status, last_seen_at) VALUES (?, ?, 'online', NOW())
           ON DUPLICATE KEY UPDATE status='online', last_seen_at=NOW()`,
          [userId, accountId] as any
        );
      }
      return { data: null, error: null };
    }
    return { data: null, error: new Error(`RPC ${fnName} not implemented`) };
  } catch (e: any) {
    return { data: null, error: e instanceof Error ? e : new Error(String(e)) };
  }
}