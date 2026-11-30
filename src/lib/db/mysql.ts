import mysql, { Pool, PoolOptions, RowDataPacket, ResultSetHeader, FieldPacket } from 'mysql2/promise';
import { decrypt, encrypt } from '@/lib/whatsapp/encryption';

// ============================================================
// Types (matching Supabase exactly)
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

// Supabase-compatible return types
export interface SupabaseResponse<T> {
  data: T | null;
  error: Error | null;
}

// ============================================================
// Mock Data Store (In-Memory)
// ============================================================
const mockData: Record<string, any[]> = {
  accounts: [{ id: 'acc-1', name: 'Local Workspace', default_currency: 'USD', created_at: new Date().toISOString(), updated_at: new Date().toISOString() }],
  profiles: [{ id: 'prof-1', user_id: 'user-1', email: 'local@localhost', full_name: 'Local User', account_id: 'acc-1', account_role: 'owner', created_at: new Date().toISOString(), updated_at: new Date().toISOString() }],
  sessions: [],
  contacts: [
    { id: 'contact-wa-1', account_id: 'acc-1', user_id: 'user-1', phone: '+91 8525015844', name: 'Kishore (Me)', email: 'kishore@local', avatar_url: null, company: 'Internal', ig_user_id: null, fb_user_id: null, primary_channel: 'whatsapp', metadata: {}, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
    { id: 'contact-ig-1', account_id: 'acc-1', user_id: 'user-1', phone: '', name: 'kisho0re_ (IG)', email: '', avatar_url: null, company: 'Internal', ig_user_id: 'kisho0re_', fb_user_id: null, primary_channel: 'instagram', metadata: {}, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  ],
  conversations: [
    { id: 'conv-wa-1', account_id: 'acc-1', user_id: 'user-1', contact_id: 'contact-wa-1', channel: 'whatsapp', channel_external_id: '918525015844', channel_metadata: {}, status: 'open', last_message_text: 'Hey, this is a test message from my number', last_message_at: new Date().toISOString(), unread_count: 1, metadata: {}, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
    { id: 'conv-ig-1', account_id: 'acc-1', user_id: 'user-1', contact_id: 'contact-ig-1', channel: 'instagram', channel_external_id: 'kisho0re_', channel_metadata: {}, status: 'open', last_message_text: 'Testing Instagram DM', last_message_at: new Date().toISOString(), unread_count: 0, metadata: {}, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  ],
  messages: [
    { id: 'msg-wa-1', conversation_id: 'conv-wa-1', channel: 'whatsapp', channel_external_id: 'msg-wa-1', channel_metadata: {}, sender_type: 'customer', sender_id: null, content_type: 'text', content_text: 'Hey, this is a test message from my number', media_url: null, filename: null, message_id: 'msg-wa-1', status: 'delivered', reply_to_message_id: null, template_name: null, interactive_payload: null, metadata: {}, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
    { id: 'msg-ig-1', conversation_id: 'conv-ig-1', channel: 'instagram', channel_external_id: 'msg-ig-1', channel_metadata: {}, sender_type: 'customer', sender_id: null, content_type: 'text', content_text: 'Testing Instagram DM', media_url: null, filename: null, message_id: 'msg-ig-1', status: 'delivered', reply_to_message_id: null, template_name: null, interactive_payload: null, metadata: {}, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  ],
  whatsapp_config: [],
  channel_connections: [
    { id: 'conn-1', account_id: 'acc-1', user_id: 'user-1', channel: 'whatsapp', status: 'connected', display_name: 'My WhatsApp (+91 8525015844)', external_id: '918525015844', config: { phone_number_id: '918525015844', business_account_id: 'dummy-waba-id' }, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
    { id: 'conn-2', account_id: 'acc-1', user_id: 'user-1', channel: 'instagram', status: 'connected', display_name: 'My Instagram (@kisho0re_)', external_id: 'kisho0re_', config: { instagram_business_account_id: 'ig-kisho0re', page_id: 'dummy-page-id' }, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
    { id: 'conn-3', account_id: 'acc-1', user_id: 'user-1', channel: 'facebook', status: 'disconnected', display_name: 'Facebook Page', external_id: 'fb-page-123', config: { page_id: 'fb-page-123' }, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  ],
  ai_configs: [{ id: 'ai-1', account_id: 'acc-1', provider: 'openai', model: 'gpt-4o-mini', enable_response_cache: true, response_cache_ttl_seconds: 3600, max_context_messages: 20, max_output_tokens: 512, created_at: new Date().toISOString(), updated_at: new Date().toISOString() }],
  ai_usage_log: [],
  ai_response_cache: [],
  lead_signals: [],
  content_assets: [
    { id: 'asset-1', account_id: 'acc-1', type: 'image', title: 'Product Launch Banner', prompt: 'Professional product launch banner', media_url: 'https://via.placeholder.com/800x600', status: 'approved', created_at: new Date().toISOString(), updated_at: new Date().toISOString(), publish_channels: [], published_at: null },
    { id: 'asset-2', account_id: 'acc-1', type: 'caption', title: 'Welcome Message', prompt: 'Friendly welcome message', content_text: 'Welcome to our service!', status: 'approved', created_at: new Date().toISOString(), updated_at: new Date().toISOString(), publish_channels: [], published_at: null },
  ],
  pipelines: [{ id: 'pipe-1', account_id: 'acc-1', name: 'Sales Pipeline', is_default: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() }],
  stages: [{ id: 'stage-1', pipeline_id: 'pipe-1', name: 'New', position: 0, color: '#ef4444', created_at: new Date().toISOString(), updated_at: new Date().toISOString() }],
  deals: [],
  broadcasts: [],
  broadcast_recipients: [],
  tags: [],
  contact_tags: [],
  templates: [],
  automations: [],
  flows: [],
  flow_runs: [],
  member_presence: [],
  notifications: [],
  api_keys: [],
  webhook_endpoints: [],
};

let mockIdCounter = 0;
function genId(): string { return `mock-${Date.now()}-${++mockIdCounter}`; }

// ============================================================
// Supabase-compatible Query Builder
// ============================================================
class SupabaseQueryBuilder<T = any> {
  private tableName: string;
  private selectColumns: string = '*';
  private whereClauses: Array<{col: string, op: string, val: any}> = [];
  private orderByClause: string = '';
  private limitCount: number | null = null;
  private offsetCount: number | null = null;
  private isSingle: boolean = false;
  private isMaybeSingle: boolean = false;
  private insertData: Record<string, unknown> | null = null;
  private updateData: Record<string, unknown> | null = null;
  private deleteMode: boolean = false;
  private upsertOnConflict: string[] = [];

  constructor(table: string) { this.tableName = table; }

  private clone(): SupabaseQueryBuilder<T> {
    const c = new SupabaseQueryBuilder<T>(this.tableName);
    c.selectColumns = this.selectColumns;
    c.whereClauses = [...this.whereClauses];
    c.orderByClause = this.orderByClause;
    c.limitCount = this.limitCount;
    c.offsetCount = this.offsetCount;
    c.isSingle = this.isSingle;
    c.isMaybeSingle = this.isMaybeSingle;
    c.insertData = this.insertData ? {...this.insertData} : null;
    c.updateData = this.updateData ? {...this.updateData} : null;
    c.deleteMode = this.deleteMode;
    c.upsertOnConflict = [...this.upsertOnConflict];
    return c;
  }

  private getTable(): any[] { return mockData[this.tableName] || []; }

  private match(row: any): boolean {
    return this.whereClauses.every(w => {
      const rv = row[w.col];
      switch (w.op) {
        case '=': return rv == w.val;
        case '!=': return rv != w.val;
        case '>': return rv > w.val;
        case '>=': return rv >= w.val;
        case '<': return rv < w.val;
        case '<=': return rv <= w.val;
        case 'LIKE': return String(rv).toLowerCase().includes(String(w.val).replace('%','').toLowerCase());
        case 'IN': return Array.isArray(w.val) && w.val.includes(rv);
        case 'IS': return w.val === 'null' ? rv == null : rv != null;
        default: return true;
      }
    });
  }

  select(columns?: string | string[], options?: { count?: 'exact' | 'planned' | 'estimated' }): this {
    const b = this.clone() as any;
    if (columns) b.selectColumns = Array.isArray(columns) ? columns.map(c => `\`${c}\``).join(', ') : `\`${columns}\``;
    return b;
  }

  eq(column: string, value: unknown): this { const b=this.clone() as any; b.whereClauses.push({col:column, op:'=', val:value}); return b; }
  neq(column: string, value: unknown): this { const b=this.clone() as any; b.whereClauses.push({col:column, op:'!=', val:value}); return b; }
  gt(column: string, value: unknown): this { const b=this.clone() as any; b.whereClauses.push({col:column, op:'>', val:value}); return b; }
  gte(column: string, value: unknown): this { const b=this.clone() as any; b.whereClauses.push({col:column, op:'>=', val:value}); return b; }
  lt(column: string, value: unknown): this { const b=this.clone() as any; b.whereClauses.push({col:column, op:'<', val:value}); return b; }
  lte(column: string, value: unknown): this { const b=this.clone() as any; b.whereClauses.push({col:column, op:'<=', val:value}); return b; }
  like(column: string, pattern: string): this { const b=this.clone() as any; b.whereClauses.push({col:column, op:'LIKE', val:pattern}); return b; }
  ilike(column: string, pattern: string): this { const b=this.clone() as any; b.whereClauses.push({col:column, op:'LIKE', val:pattern}); return b; }
  in(column: string, values: unknown[]): this { const b=this.clone() as any; b.whereClauses.push({col:column, op:values.length?'IN':'=', val:values.length?values:null}); return b; }
  is(column: string, value: 'null' | 'not null'): this { const b=this.clone() as any; b.whereClauses.push({col:column, op:'IS', val:value}); return b; }
  order(column: string, options?: { ascending?: boolean }): this { const b=this.clone() as any; b.orderByClause = `ORDER BY \`${column}\` ${options?.ascending===false?'DESC':'ASC'}`; return b; }
  limit(count: number): this { const b=this.clone() as any; b.limitCount=count; return b; }
  range(from: number, to: number): this { const b=this.clone() as any; b.offsetCount=from; b.limitCount=to-from+1; return b; }
  single(): this { const b=this.clone() as any; b.isSingle=true; b.limitCount=1; return b; }
  maybeSingle(): this { const b=this.clone() as any; b.isMaybeSingle=true; b.limitCount=2; return b; }
  upsert(data: Record<string, unknown>, options?: { onConflict?: string | string[] }): this { const b=this.clone() as any; b.insertData=data; b.upsertOnConflict=Array.isArray(options?.onConflict)?options.onConflict:options?.onConflict?[options.onConflict]:[]; return b; }
  insert(data: Record<string, unknown>): this { const b=this.clone() as any; b.insertData=data; return b; }
  update(data: Record<string, unknown>): this { const b=this.clone() as any; b.updateData=data; return b; }
  delete(): this { const b=this.clone() as any; b.deleteMode=true; return b; }

  // Supabase-compatible Promise interface
  async then<TResult1 = SupabaseResponse<T>, TResult2 = never>(
    onfulfilled?: (value: SupabaseResponse<T>) => TResult1 | PromiseLike<TResult1>,
    onrejected?: (reason: any) => TResult2 | PromiseLike<TResult2>
  ): Promise<TResult1 | TResult2> {
    try {
      const result = await this.execute();
      return onfulfilled ? onfulfilled(result) : result as any;
    } catch (e) {
      return onrejected ? onrejected(e) : Promise.reject(e);
    }
  }

  catch<TResult = never>(onrejected?: (reason: any) => TResult | PromiseLike<TResult>): Promise<SupabaseResponse<T> | TResult> {
    return this.then(undefined, onrejected);
  }

  async execute(): Promise<SupabaseResponse<T>> {
    const table = this.getTable();
    
    // DELETE
    if (this.deleteMode) {
      if (!this.whereClauses.length) return { data: null, error: new Error('DELETE needs WHERE') };
      const idx = table.findIndex(r => this.match(r));
      if (idx >= 0) { table.splice(idx, 1); return { data: null, error: null }; }
      return { data: null, error: null };
    }

    // UPSERT
    if (this.insertData && this.upsertOnConflict.length) {
      const idx = table.findIndex(r => this.upsertOnConflict.every(c => r[c] === this.insertData![c]));
      if (idx >= 0) { table[idx] = { ...table[idx], ...this.insertData, updated_at: new Date().toISOString() }; return { data: null, error: null }; }
      const row = { ...this.insertData, id: this.insertData.id || genId(), created_at: new Date().toISOString(), updated_at: new Date().toISOString() };
      table.push(row); return { data: null, error: null };
    }

    // INSERT
    if (this.insertData) {
      const row = { ...this.insertData, id: this.insertData.id || genId(), created_at: new Date().toISOString(), updated_at: new Date().toISOString() };
      table.push(row);
      return { data: this.isSingle || this.isMaybeSingle ? row : null, error: null };
    }

    // UPDATE
    if (this.updateData) {
      if (!this.whereClauses.length) return { data: null, error: new Error('UPDATE needs WHERE') };
      table.forEach(r => { if (this.match(r)) { Object.assign(r, this.updateData, { updated_at: new Date().toISOString() }); } });
      return { data: null, error: null };
    }

    // SELECT
    let rows = table.filter(r => this.match(r));
    if (this.offsetCount) rows = rows.slice(this.offsetCount);
    if (this.limitCount) rows = rows.slice(0, this.limitCount);
    
    if (this.isSingle) return { data: rows[0] as T || null, error: rows[0] ? null : new Error('Not found') };
    if (this.isMaybeSingle) { if (rows.length > 1) return { data: null, error: new Error('Multiple rows') }; return { data: rows[0] as T || null, error: null }; }
    return { data: rows as T, error: null };
  }
}

// ============================================================
// Mock RPC
// ============================================================
async function mockRPC(fnName: string, params: Record<string, unknown>): Promise<{ data: unknown; error: Error | null }> {
  switch (fnName) {
    case 'touch_presence': return { data: null, error: null };
    case 'dashboard_overview': return { data: {}, error: null };
    case 'filter_contacts_by_tags': return { data: [], error: null };
    default: return { data: null, error: new Error(`RPC ${fnName} not implemented`) };
  }
}

// ============================================================
// Mock Auth (Supabase-compatible)
// ============================================================
function createMockAuth() {
  return {
    getUser: async (token: string) => ({ data: { user: mockData.profiles[0] || null }, error: null }),
    getSession: async () => ({ data: { session: null }, error: null }),
    signInWithPassword: async () => ({ data: { user: null, session: null }, error: new Error('Use /api/auth/login') }),
    signOut: async () => ({ error: null }),
    // Supabase auth methods that components might call
    onAuthStateChange: (callback: (event: string, session: any) => void) => ({ data: { subscription: { unsubscribe: () => {} } } }),
  };
}

// ============================================================
// Mock Storage/Realtime (Supabase-compatible)
// ============================================================
function createMockStorage() {
  return {
    from: (bucket: string) => ({
      upload: async (path: string) => ({ data: { path }, error: null }),
      getPublicUrl: (path: string) => ({ data: { publicUrl: `/storage/${bucket}/${path}` } }),
      download: async () => ({ data: null, error: new Error('Mock') }),
      remove: async () => ({ data: null, error: null }),
      list: async () => ({ data: [], error: null }),
    }),
  };
}

function createMockRealtime() {
  const channels: Record<string, { unsubscribe: () => void }> = {};
  return {
    channel: (name: string) => {
      const ch = {
        on: (event: string, filter: any, callback: Function) => ch,
        subscribe: () => ({ unsubscribe: () => {} }),
        unsubscribe: () => {},
      };
      channels[name] = ch;
      return ch;
    },
    removeChannel: (channel: any) => {},
  };
}

// ============================================================
// Supabase-like Client Factory
// ============================================================
export function createSupabaseLikeClient(config?: MySQLConfig) {
  console.log('[MySQL] Running in MOCK MODE - no real database connection');
  return {
    from: <T = any>(table: string) => new SupabaseQueryBuilder<T>(table),
    auth: createMockAuth(),
    channel: (name: string) => createMockRealtime().channel(name),
    storage: createMockStorage(),
    rpc: (fn: string, params: Record<string, unknown>) => mockRPC(fn, params),
    _pool: null,
  };
}

let mockClient: ReturnType<typeof createSupabaseLikeClient> | null = null;
export function getSupabaseLikeClient(config?: MySQLConfig) { if (!mockClient) mockClient = createSupabaseLikeClient(config); return mockClient; }

// Re-export for compatibility
export { getSupabaseLikeClient as getMySQLClient };

// ============================================================
// Helpers
// ============================================================
export async function query(sql: string, params?: unknown[]): Promise<[any[], FieldPacket[]]> { return [[], []]; }
export async function execute(sql: string, params?: unknown[]): Promise<ResultSetHeader> { return { affectedRows: 0, insertId: 0, warningStatus: 0, fieldCount: 0, info: '', serverStatus: 0, changedRows: 0 } as ResultSetHeader; }
export async function isAccountMember(): Promise<boolean> { return true; }
export async function getAccountContext(): Promise<{ accountId: string; role: AccountRole; accountName: string } | null> { return { accountId: 'acc-1', role: 'owner', accountName: 'Local Workspace' }; }