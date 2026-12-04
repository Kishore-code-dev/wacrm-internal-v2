import { describe, it, expect } from 'vitest';
import { getTableConfig, PgTable } from 'drizzle-orm/pg-core';
import * as pgSchema from '@/db/schema';
import { convertMysqlSqlToPostgres } from '@/lib/sql/driver';
import { MYSQL_SCHEMA_STATEMENTS, MYSQL_TABLE_SCHEMAS } from '@/lib/mysql/schema';
import { handleMysqlSupabaseRequest } from '@/lib/mysql/query-engine';
import {
  hashPassword,
  verifyPassword,
  signSessionToken,
  verifySessionToken,
} from '@/lib/auth/session';
import { SAAS_PLANS, getSaasPlan } from '@/lib/saas/plans';

describe('MySQL SaaS Schema Parity', () => {
  it('defines DDL statements for every allowlisted table in MYSQL_TABLE_SCHEMAS', () => {
    const ddlText = MYSQL_SCHEMA_STATEMENTS.join('\n');
    for (const table of Object.keys(MYSQL_TABLE_SCHEMAS)) {
      expect(ddlText).toContain(`CREATE TABLE IF NOT EXISTS ${table}`);
    }
  });

  it('defines matching Cloud SQL Drizzle pgTable and columns for every table in MYSQL_TABLE_SCHEMAS', () => {
    const pgTables = new Map<string, Set<string>>();
    for (const exportVal of Object.values(pgSchema)) {
      if (exportVal && exportVal instanceof PgTable) {
        const cfg = getTableConfig(exportVal);
        pgTables.set(
          cfg.name,
          new Set(cfg.columns.map((c) => c.name)),
        );
      }
    }

    expect(pgTables.has('users')).toBe(true);
    for (const [tableName, meta] of Object.entries(MYSQL_TABLE_SCHEMAS)) {
      const pgCols = pgTables.get(tableName);
      expect(pgCols, `Missing Cloud SQL Drizzle table: ${tableName}`).toBeDefined();
      for (const col of meta.columns) {
        expect(
          pgCols!.has(col),
          `Missing column "${col}" on Cloud SQL table "${tableName}"`,
        ).toBe(true);
      }
    }
  });

  it('translates MySQL placeholders and backticks cleanly to PostgreSQL while preserving literals', () => {
    const converted = convertMysqlSqlToPostgres(
      "SELECT `id`, `name` FROM `contacts` WHERE `account_id` = ? AND `note` = 'what? `literal`'",
    );
    expect(converted).toBe(
      'SELECT "id", "name" FROM "contacts" WHERE "account_id" = $1 AND "note" = \'what? `literal`\'',
    );
  });

  it('includes core SaaS auth, billing, media, and CRM tables', () => {
    const required = [
      'auth_users',
      'auth_password_resets',
      'saas_subscriptions',
      'stored_media',
      'accounts',
      'profiles',
      'account_members',
      'account_invitations',
      'contacts',
      'conversations',
      'messages',
      'broadcasts',
      'broadcast_recipients',
      'flows',
      'flow_runs',
      'pending_message_statuses',
      'platform_tenants',
    ];
    for (const table of required) {
      expect(MYSQL_TABLE_SCHEMAS[table]).toBeDefined();
    }
  });
});

describe('MySQL Query Engine Security & RBAC', () => {
  it('rejects public reads against tenant tables', async () => {
    const res = await handleMysqlSupabaseRequest(
      { url: 'https://mysql.local/rest/v1/contacts?select=*', method: 'GET' },
      { kind: 'public' },
    );
    expect(res.status).toBe(401);
  });

  it('blocks direct client access to auth_users, auth_password_resets, and stored_media', async () => {
    for (const table of ['auth_users', 'auth_password_resets', 'stored_media']) {
      const res = await handleMysqlSupabaseRequest(
        { url: `https://mysql.local/rest/v1/${table}?select=*`, method: 'GET' },
        { kind: 'user', userId: 'u1', accountId: 'a1', role: 'owner' },
      );
      expect(res.status).toBe(403);
    }
  });

  it('blocks viewer role from mutating tenant tables', async () => {
    const res = await handleMysqlSupabaseRequest(
      {
        url: 'https://mysql.local/rest/v1/contacts',
        method: 'POST',
        body: JSON.stringify({ name: 'Test', phone: '+15550001111' }),
      },
      { kind: 'user', userId: 'u1', accountId: 'a1', role: 'viewer' },
    );
    expect(res.status).toBe(403);
  });

  it('blocks agent role from modifying admin-only configuration tables', async () => {
    const res = await handleMysqlSupabaseRequest(
      {
        url: 'https://mysql.local/rest/v1/whatsapp_config',
        method: 'POST',
        body: JSON.stringify({ phone_number_id: '12345' }),
      },
      { kind: 'user', userId: 'u1', accountId: 'a1', role: 'agent' },
    );
    expect(res.status).toBe(403);
  });

  it('rejects public access to private RPCs', async () => {
    const res = await handleMysqlSupabaseRequest(
      {
        url: 'https://mysql.local/rest/v1/rpc/dashboard_overview',
        method: 'POST',
        body: JSON.stringify({}),
      },
      { kind: 'public' },
    );
    expect(res.status).toBe(401);
  });
});

describe('MySQL Session Auth & Scrypt', () => {
  it('hashes and verifies passwords with scrypt timing-safe comparison', () => {
    const hash = hashPassword('super-secret-password');
    expect(hash.split(':')).toHaveLength(2);
    expect(verifyPassword('super-secret-password', hash)).toBe(true);
    expect(verifyPassword('wrong-password', hash)).toBe(false);
  });

  it('signs, verifies, and rejects tampered JWT session tokens', () => {
    const token = signSessionToken('user-123', 'founder@startup.io', 2);
    const verified = verifySessionToken(token);
    expect(verified?.sub).toBe('user-123');
    expect(verified?.email).toBe('founder@startup.io');
    expect(verified?.v).toBe(2);

    const parts = token.split('.');
    const tampered = `${parts[0]}.${parts[1]}.invalid_signature`;
    expect(verifySessionToken(tampered)).toBeNull();
  });
});

describe('SaaS Subscription Plans', () => {
  it('defines progressive Starter, Growth, and Enterprise tiers', () => {
    expect(SAAS_PLANS.map((p) => p.id)).toEqual(['starter', 'growth', 'enterprise']);
    expect(getSaasPlan('growth').seatLimit).toBeGreaterThan(getSaasPlan('starter').seatLimit);
    expect(getSaasPlan('enterprise').monthlyBroadcastLimit).toBeGreaterThan(
      getSaasPlan('growth').monthlyBroadcastLimit,
    );
  });
});
