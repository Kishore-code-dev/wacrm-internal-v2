import test from 'node:test';
import assert from 'node:assert/strict';

const capturedQueries: Array<{ sql: string; params: unknown[] }> = [];
let ownedConversations = new Set<string>(['conv-owned']);
const storedMessages: Array<Record<string, unknown>> = [
  {
    id: 'msg-legacy-null-acct',
    account_id: null,
    conversation_id: 'conv-owned',
    sender_type: 'customer',
    content_type: 'text',
    content_text: 'Hello! I am interested in learning more',
    status: 'delivered',
    ai_generated: false,
    is_internal: false,
    created_at: new Date('2026-12-10T04:00:00Z'),
    updated_at: new Date('2026-12-10T04:00:00Z'),
  },
];

let loadedModules: {
  MYSQL_TABLE_SCHEMAS: typeof import('./schema').MYSQL_TABLE_SCHEMAS;
  handleMysqlSupabaseRequest: typeof import('./query-engine').handleMysqlSupabaseRequest;
} | null = null;

async function loadEngine() {
  if (loadedModules) return loadedModules;
  process.env.SQL_HOST = 'mock-sql-host';
  process.env.SQL_DB_NAME = 'mock_db';
  process.env.SQL_USER = 'mock_user';

  (globalThis as Record<string, unknown>)._postgresPool = {
    on() {},
    async query(sql: string, params: unknown[] = []) {
      capturedQueries.push({ sql, params });
      if (sql.includes('FROM "conversations"') && sql.includes('WHERE "id" = $1 AND "account_id" = $2')) {
        const convId = String(params[0] ?? '');
        const acctId = String(params[1] ?? '');
        const ok = acctId === 'acct-1' && ownedConversations.has(convId);
        return {
          rows: ok ? [{ id: convId }] : [],
          rowCount: ok ? 1 : 0,
        };
      }
      if (sql.startsWith('SELECT') && sql.includes('FROM "messages"')) {
        return { rows: storedMessages, rowCount: storedMessages.length };
      }
      if (sql.startsWith('INSERT INTO "messages"')) {
        return { rows: [], rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    },
    async connect() {
      throw new Error('Not expected in unit test');
    },
  };

  const [{ MYSQL_TABLE_SCHEMAS }, { handleMysqlSupabaseRequest }] = await Promise.all([
    import('./schema'),
    import('./query-engine'),
  ]);
  loadedModules = { MYSQL_TABLE_SCHEMAS, handleMysqlSupabaseRequest };
  return loadedModules;
}

test('messages table uses via_message tenantScope so messages without account_id remain readable by conversation owner', async () => {
  const { MYSQL_TABLE_SCHEMAS } = await loadEngine();
  assert.deepEqual(MYSQL_TABLE_SCHEMAS.messages.tenantScope, { kind: 'via_message' });
});

test('messages GET scopes via conversations.account_id and returns inbound rows with null account_id', async () => {
  const { handleMysqlSupabaseRequest } = await loadEngine();
  capturedQueries.length = 0;
  const res = await handleMysqlSupabaseRequest(
    {
      url: 'https://mysql.local/rest/v1/messages?select=*&conversation_id=eq.conv-owned',
      method: 'GET',
    },
    { kind: 'user', userId: 'u1', accountId: 'acct-1', role: 'agent' },
  );

  assert.equal(res.status, 200);
  const rows = res.body as Array<Record<string, unknown>>;
  assert.equal(rows.length, 1);
  assert.equal(rows[0].content_text, 'Hello! I am interested in learning more');
  assert.ok(
    capturedQueries[0]?.sql.includes(
      'EXISTS (SELECT 1 FROM "conversations" _tm WHERE _tm."id" = "conversation_id" AND _tm."account_id" = $1)',
    ),
  );
  assert.deepEqual(capturedQueries[0]?.params, ['acct-1', 'conv-owned']);
});

test('messages POST rejects missing conversation_id for user scope with 400', async () => {
  const { handleMysqlSupabaseRequest } = await loadEngine();
  const res = await handleMysqlSupabaseRequest(
    {
      url: 'https://mysql.local/rest/v1/messages',
      method: 'POST',
      body: JSON.stringify({ content_text: 'Hello', sender_type: 'agent' }),
    },
    { kind: 'user', userId: 'u1', accountId: 'acct-1', role: 'agent' },
  );
  assert.equal(res.status, 400);
});

test('messages POST rejects cross-tenant conversation_id with 403', async () => {
  const { handleMysqlSupabaseRequest } = await loadEngine();
  ownedConversations = new Set(['conv-owned']);
  const res = await handleMysqlSupabaseRequest(
    {
      url: 'https://mysql.local/rest/v1/messages',
      method: 'POST',
      body: JSON.stringify({
        conversation_id: 'conv-other-tenant',
        content_text: 'Injected',
        sender_type: 'agent',
      }),
    },
    { kind: 'user', userId: 'u1', accountId: 'acct-1', role: 'agent' },
  );
  assert.equal(res.status, 403);
});

test('messages POST stamps account_id on owned conversation inserts', async () => {
  const { handleMysqlSupabaseRequest } = await loadEngine();
  capturedQueries.length = 0;
  const res = await handleMysqlSupabaseRequest(
    {
      url: 'https://mysql.local/rest/v1/messages',
      method: 'POST',
      body: JSON.stringify({
        id: 'msg-new-1',
        conversation_id: 'conv-owned',
        content_text: 'Reply from agent',
        sender_type: 'agent',
      }),
    },
    { kind: 'user', userId: 'u1', accountId: 'acct-1', role: 'agent' },
  );
  assert.equal(res.status, 201);
  const insertCall = capturedQueries.find((q) => q.sql.startsWith('INSERT INTO "messages"'));
  assert.ok(insertCall, 'Expected INSERT INTO "messages"');
  assert.ok(insertCall.params.includes('acct-1'), 'Expected account_id stamped on insert');
});

test('messages POST rejects public unauthenticated requests with 401', async () => {
  const { handleMysqlSupabaseRequest } = await loadEngine();
  const res = await handleMysqlSupabaseRequest(
    {
      url: 'https://mysql.local/rest/v1/messages',
      method: 'POST',
      body: JSON.stringify({ conversation_id: 'conv-owned', content_text: 'Hello' }),
    },
    { kind: 'public' },
  );
  assert.equal(res.status, 401);
});
