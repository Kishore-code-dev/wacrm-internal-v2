import crypto from 'node:crypto';
import { cache } from 'react';
import { cookies } from 'next/headers';
import { eq } from 'drizzle-orm';
import { db } from '@/db/index';
import { accounts, authUsers, profiles, saasSubscriptions, users } from '@/db/schema';
import { adminAuth } from '@/lib/firebase-admin';
import {
  ensureSqlSchema,
  getSqlDialect,
  getSqlPool,
  sqlBool,
  sqlDatetime,
} from '@/lib/sql/driver';
import { withSqlRetry } from '@/lib/sql/retry';
import { isAccountRole, type AccountRole } from './roles';
import { isPlatformSuperAdmin } from './super-admin';
import type { BrowserSessionPayload } from './client-session-types';
import {
  SESSION_COOKIE_NAME,
  SESSION_TTL_SECONDS,
  hashPassword,
  verifyPassword,
  signSessionToken,
  verifySessionToken,
  isHttpsRequest,
  buildSessionCookieHeader,
  buildClearSessionCookieHeader,
  parseCookieValueFromHeader,
  type SessionPayload,
} from './token';

export {
  SESSION_COOKIE_NAME,
  SESSION_TTL_SECONDS,
  hashPassword,
  verifyPassword,
  signSessionToken,
  verifySessionToken,
  isHttpsRequest,
  buildSessionCookieHeader,
  buildClearSessionCookieHeader,
  parseCookieValueFromHeader,
  type SessionPayload,
};

export interface MysqlSessionContext {
  userId: string;
  username?: string | null;
  hasLocalPassword?: boolean;
  email: string;
  fullName: string | null;
  accountId: string;
  accountName: string;
  defaultCurrency: string;
  role: AccountRole;
  isSuperAdmin: boolean;
  profile: {
    id: string;
    user_id: string;
    full_name: string | null;
    email: string;
    avatar_url: string | null;
    role: string | null;
    beta_features: string[];
    account_id: string;
    account_role: AccountRole;
  };
  subscription: {
    plan_id: string;
    status: string;
    trial_ends_at: string | null;
    current_period_end: string | null;
    cancel_at_period_end: boolean;
  } | null;
}

export function serializeSessionForClient(
  session: MysqlSessionContext | null,
): BrowserSessionPayload {
  if (!session) {
    return {
      authenticated: false,
      isSuperAdmin: false,
      user: null,
      profile: null,
      account: null,
    };
  }
  return {
    authenticated: true,
    isSuperAdmin: session.isSuperAdmin,
    user: {
      id: session.userId,
      email: session.email,
      user_metadata: {
        full_name: session.fullName,
        avatar_url: session.profile.avatar_url,
        username: session.username ?? null,
        has_local_password: Boolean(session.hasLocalPassword),
      },
    },
    profile: session.profile,
    account: {
      id: session.accountId,
      name: session.accountName,
      default_currency: session.defaultCurrency,
    },
  };
}

const toIso = (val: unknown): string | null => {
  if (!val) return null;
  if (val instanceof Date) return val.toISOString();
  return String(val);
};

function parseBetaFeatures(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.map(String);
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.map(String);
    } catch {
      return [];
    }
  }
  return [];
}

const SESSION_CACHE_TTL_MS = 5_000;
const SESSION_CACHE_MAX_ENTRIES = 500;

interface CachedSessionRecord {
  session: MysqlSessionContext | null;
  tokenVersion: number | null;
  expiresAt: number;
}

const gSessionCache = globalThis as unknown as {
  __wacrmSessionCache?: Map<string, CachedSessionRecord>;
  __wacrmSessionInFlight?: Map<string, Promise<CachedSessionRecord>>;
};

function getSessionCacheMap(): Map<string, CachedSessionRecord> {
  if (!gSessionCache.__wacrmSessionCache) {
    gSessionCache.__wacrmSessionCache = new Map();
  }
  return gSessionCache.__wacrmSessionCache;
}

function getSessionInFlightMap(): Map<string, Promise<CachedSessionRecord>> {
  if (!gSessionCache.__wacrmSessionInFlight) {
    gSessionCache.__wacrmSessionInFlight = new Map();
  }
  return gSessionCache.__wacrmSessionInFlight;
}

export function invalidateMysqlSessionCache(userId?: string): void {
  const map = getSessionCacheMap();
  if (!userId) {
    map.clear();
    return;
  }
  map.delete(userId);
}

export function invalidateMysqlSessionCacheByAccount(accountId: string): void {
  const map = getSessionCacheMap();
  for (const [uid, entry] of map.entries()) {
    if (entry.session?.accountId === accountId) {
      map.delete(uid);
    }
  }
}

async function resolveMysqlSessionRecord(
  dialect: 'postgres' | 'mysql',
  userIdFromAuth: string,
): Promise<CachedSessionRecord> {
  if (dialect === 'postgres') {
    const rows = await withSqlRetry(
      () =>
        db
          .select({
            userId: users.uid,
            username: authUsers.username,
            authPasswordHash: authUsers.password_hash,
            authTokenVersion: authUsers.token_version,
            userEmail: users.email,
            userFullName: users.fullName,
            profileId: profiles.id,
            accountId: profiles.account_id,
            profileFullName: profiles.full_name,
            avatarUrl: profiles.avatar_url,
            accountRole: profiles.account_role,
            betaFeatures: profiles.beta_features,
            accountName: accounts.name,
            defaultCurrency: accounts.default_currency,
            planId: saasSubscriptions.plan_id,
            subStatus: saasSubscriptions.status,
            trialEndsAt: saasSubscriptions.trial_ends_at,
            currentPeriodEnd: saasSubscriptions.current_period_end,
            cancelAtPeriodEnd: saasSubscriptions.cancel_at_period_end,
          })
          .from(users)
          .leftJoin(authUsers, eq(authUsers.id, users.uid))
          .leftJoin(profiles, eq(profiles.user_id, users.uid))
          .leftJoin(accounts, eq(accounts.id, profiles.account_id))
          .leftJoin(saasSubscriptions, eq(saasSubscriptions.account_id, profiles.account_id))
          .where(eq(users.uid, userIdFromAuth))
          .limit(1),
      { maxAttempts: 3, baseDelayMs: 250 },
    );

    if (rows.length === 0) {
      return { session: null, tokenVersion: null, expiresAt: 0 };
    }
    const r = rows[0];
    const tokenVersion =
      r.authTokenVersion != null ? Number(r.authTokenVersion) : null;
    if (!r.accountId || !r.profileId) {
      return { session: null, tokenVersion, expiresAt: 0 };
    }

    const role: AccountRole = isAccountRole(r.accountRole) ? r.accountRole : 'owner';
    const fullName = r.profileFullName ?? r.userFullName ?? null;
    const betaFeatures = parseBetaFeatures(r.betaFeatures);
    const isSuperAdmin = await isPlatformSuperAdmin({ userId: r.userId, email: r.userEmail });

    return {
      tokenVersion,
      expiresAt: Date.now() + SESSION_CACHE_TTL_MS,
      session: {
        userId: r.userId,
        username: r.username ?? null,
        hasLocalPassword: Boolean(r.authPasswordHash),
        email: r.userEmail,
        fullName,
        accountId: r.accountId,
        accountName: r.accountName ?? 'Workspace',
        defaultCurrency: r.defaultCurrency ?? 'INR',
        role,
        isSuperAdmin,
        profile: {
          id: r.profileId,
          user_id: r.userId,
          full_name: fullName,
          email: r.userEmail,
          avatar_url: r.avatarUrl ?? null,
          role,
          beta_features: betaFeatures,
          account_id: r.accountId,
          account_role: role,
        },
        subscription: r.planId
          ? {
              plan_id: r.planId,
              status: r.subStatus ?? 'trialing',
              trial_ends_at: toIso(r.trialEndsAt),
              current_period_end: toIso(r.currentPeriodEnd),
              cancel_at_period_end: Boolean(r.cancelAtPeriodEnd),
            }
          : null,
      },
    };
  }

  await ensureSqlSchema();
  const pool = getSqlPool();
  const [rows] = await pool.query<Record<string, unknown>>(
    `SELECT u.id AS user_id, u.email AS user_email, u.full_name AS user_full_name, u.token_version,
            p.id AS profile_id, p.account_id, p.full_name AS profile_full_name,
            p.avatar_url, p.account_role, p.beta_features,
            a.name AS account_name, a.default_currency,
            s.plan_id, s.status AS sub_status, s.trial_ends_at, s.current_period_end, s.cancel_at_period_end
     FROM auth_users u
     LEFT JOIN profiles p ON p.user_id = u.id
     LEFT JOIN accounts a ON a.id = p.account_id
     LEFT JOIN saas_subscriptions s ON s.account_id = p.account_id
     WHERE u.id = ?
     LIMIT 1`,
    [userIdFromAuth],
  );

  if (rows.length === 0) {
    return { session: null, tokenVersion: null, expiresAt: 0 };
  }
  const r = rows[0];
  const tokenVersion = Number(r.token_version ?? 1);
  if (!r.account_id) {
    return { session: null, tokenVersion, expiresAt: 0 };
  }

  const role: AccountRole = isAccountRole(r.account_role) ? r.account_role : 'owner';
  const betaFeatures = parseBetaFeatures(r.beta_features);
  const userEmail = String(r.user_email);
  const uid = String(r.user_id);
  const isSuperAdmin = await isPlatformSuperAdmin({ userId: uid, email: userEmail });

  return {
    tokenVersion,
    expiresAt: Date.now() + SESSION_CACHE_TTL_MS,
    session: {
      userId: uid,
      hasLocalPassword: true,
      email: userEmail,
      fullName: (r.profile_full_name ?? r.user_full_name ?? null) as string | null,
      accountId: String(r.account_id),
      accountName: String(r.account_name ?? 'Workspace'),
      defaultCurrency: String(r.default_currency ?? 'INR'),
      role,
      isSuperAdmin,
      profile: {
        id: String(r.profile_id),
        user_id: String(r.user_id),
        full_name: (r.profile_full_name ?? r.user_full_name ?? null) as string | null,
        email: String(r.user_email),
        avatar_url: r.avatar_url ? String(r.avatar_url) : null,
        role,
        beta_features: betaFeatures,
        account_id: String(r.account_id),
        account_role: role,
      },
      subscription: r.plan_id
        ? {
            plan_id: String(r.plan_id),
            status: String(r.sub_status ?? 'trialing'),
            trial_ends_at: toIso(r.trial_ends_at),
            current_period_end: toIso(r.current_period_end),
            cancel_at_period_end: Boolean(r.cancel_at_period_end),
          }
        : null,
    },
  };
}

async function loadMysqlSessionUncached(request?: Request): Promise<MysqlSessionContext | null> {
  const dialect = getSqlDialect();
  if (!dialect) return null;

  let userIdFromAuth: string | null = null;
  let tokenVersionExpected: number | null = null;

  // Support Authorization: Bearer <Firebase ID Token> in Cloud SQL mode
  if (dialect === 'postgres' && request) {
    const authHeader = request.headers.get('authorization');
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const bearerToken = authHeader.slice('Bearer '.length).trim();
      if (bearerToken) {
        try {
          const decoded = await adminAuth.verifyIdToken(bearerToken);
          userIdFromAuth = decoded.uid;
        } catch {
          return null;
        }
      }
    }
  }

  if (!userIdFromAuth) {
    let rawToken: string | null = null;
    if (request) {
      rawToken = parseCookieValueFromHeader(request.headers.get('cookie'), SESSION_COOKIE_NAME);
    }
    if (!rawToken) {
      try {
        const store = await cookies();
        rawToken = store.get(SESSION_COOKIE_NAME)?.value ?? null;
      } catch {
        rawToken = null;
      }
    }

    const verified = verifySessionToken(rawToken);
    if (!verified) return null;
    userIdFromAuth = verified.sub;
    tokenVersionExpected = verified.v;
  }

  const cacheEnabled = process.env.VITEST !== 'true';
  let record: CachedSessionRecord;

  if (cacheEnabled) {
    const cacheMap = getSessionCacheMap();
    const cached = cacheMap.get(userIdFromAuth);
    if (cached && cached.expiresAt > Date.now()) {
      if (
        tokenVersionExpected !== null &&
        cached.tokenVersion !== null &&
        cached.tokenVersion !== tokenVersionExpected
      ) {
        cacheMap.delete(userIdFromAuth);
        return null;
      }
      return cached.session;
    }

    const inFlightMap = getSessionInFlightMap();
    let pending = inFlightMap.get(userIdFromAuth);
    if (!pending) {
      pending = resolveMysqlSessionRecord(dialect, userIdFromAuth).finally(() => {
        inFlightMap.delete(userIdFromAuth);
      });
      inFlightMap.set(userIdFromAuth, pending);
    }
    record = await pending;

    if (record.session) {
      if (cacheMap.size >= SESSION_CACHE_MAX_ENTRIES) {
        const oldestKey = cacheMap.keys().next().value;
        if (oldestKey) cacheMap.delete(oldestKey);
      }
      cacheMap.set(userIdFromAuth, {
        ...record,
        expiresAt: Date.now() + SESSION_CACHE_TTL_MS,
      });
    }
  } else {
    record = await resolveMysqlSessionRecord(dialect, userIdFromAuth);
  }

  if (
    tokenVersionExpected !== null &&
    record.tokenVersion !== null &&
    record.tokenVersion !== tokenVersionExpected
  ) {
    return null;
  }
  return record.session;
}

const getMysqlSessionFromCookies = cache(async () => loadMysqlSessionUncached());

export async function getMysqlSession(request?: Request): Promise<MysqlSessionContext | null> {
  if (!request) {
    return getMysqlSessionFromCookies();
  }
  return loadMysqlSessionUncached(request);
}

export async function provisionMysqlWorkspaceForUser(args: {
  userId: string;
  email: string;
  fullName: string;
  workspaceName?: string;
  avatarUrl?: string | null;
}): Promise<{ accountId: string; accountName: string }> {
  await ensureSqlSchema();
  const dialect = getSqlDialect();
  const pool = getSqlPool();
  const conn = await pool.getConnection();
  const now = new Date();
  const nowDt = sqlDatetime(now);
  const trialEndsDt = sqlDatetime(new Date(now.getTime() + 14 * 86_400_000));
  const accountId = crypto.randomUUID();
  const accountName =
    args.workspaceName?.trim() ||
    (args.fullName?.trim() ? `${args.fullName.trim()}'s Workspace` : 'My Workspace');
  const widgetKey = crypto.randomBytes(16).toString('hex');

  try {
    await conn.beginTransaction();

    await conn.query(
      `INSERT INTO accounts (id, name, owner_user_id, default_currency, reply_target_minutes, widget_key, created_at, updated_at)
       VALUES (?, ?, ?, 'INR', 15, ?, ?, ?)`,
      [accountId, accountName, args.userId, widgetKey, nowDt, nowDt],
    );

    if (dialect === 'postgres') {
      await conn.query(
        `INSERT INTO profiles (id, user_id, account_id, full_name, email, avatar_url, role, account_role, beta_features, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 'owner', 'owner', '[]'::jsonb, ?, ?)
         ON CONFLICT (user_id) DO UPDATE SET
           account_id = EXCLUDED.account_id,
           full_name = EXCLUDED.full_name,
           email = EXCLUDED.email,
           avatar_url = COALESCE(EXCLUDED.avatar_url, profiles.avatar_url),
           role = 'owner',
           account_role = 'owner',
           updated_at = EXCLUDED.updated_at`,
        [
          crypto.randomUUID(),
          args.userId,
          accountId,
          args.fullName,
          args.email,
          args.avatarUrl ?? null,
          nowDt,
          nowDt,
        ],
      );
    } else {
      await conn.query(
        `INSERT INTO profiles (id, user_id, account_id, full_name, email, avatar_url, role, account_role, beta_features, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 'owner', 'owner', '[]', ?, ?)
         ON DUPLICATE KEY UPDATE
           account_id = VALUES(account_id),
           full_name = VALUES(full_name),
           email = VALUES(email),
           avatar_url = COALESCE(VALUES(avatar_url), avatar_url),
           role = 'owner',
           account_role = 'owner',
           updated_at = VALUES(updated_at)`,
        [
          crypto.randomUUID(),
          args.userId,
          accountId,
          args.fullName,
          args.email,
          args.avatarUrl ?? null,
          nowDt,
          nowDt,
        ],
      );
    }

    await conn.query(
      `INSERT INTO account_members (id, account_id, user_id, role, full_name, email, created_at, updated_at)
       VALUES (?, ?, ?, 'owner', ?, ?, ?, ?)`,
      [crypto.randomUUID(), accountId, args.userId, args.fullName, args.email, nowDt, nowDt],
    );

    await conn.query(
      `INSERT INTO platform_tenants
       (id, account_id, name, plan, status, monthly_ai_token_limit, monthly_broadcast_limit, seat_limit, trial_ends_at, created_at, updated_at)
       VALUES (?, ?, ?, 'starter', 'trial', 100000, 1000, 3, ?, ?, ?)`,
      [accountId, accountId, accountName, trialEndsDt, nowDt, nowDt],
    );

    await conn.query(
      `INSERT INTO saas_subscriptions
       (id, account_id, plan_id, status, trial_ends_at, cancel_at_period_end, created_at, updated_at)
       VALUES (?, ?, 'starter', 'trialing', ?, ?, ?, ?)`,
      [crypto.randomUUID(), accountId, trialEndsDt, sqlBool(false), nowDt, nowDt],
    );

    const pipelineId = crypto.randomUUID();
    await conn.query(
      `INSERT INTO pipelines (id, account_id, user_id, name, is_default, created_at, updated_at)
       VALUES (?, ?, ?, 'Sales Pipeline', ?, ?, ?)`,
      [pipelineId, accountId, args.userId, sqlBool(true), nowDt, nowDt],
    );

    const stages = [
      { name: 'New Lead', color: '#38bdf8', position: 0, is_won: false, is_lost: false },
      { name: 'Qualified', color: '#a855f7', position: 1, is_won: false, is_lost: false },
      { name: 'Proposal Sent', color: '#f59e0b', position: 2, is_won: false, is_lost: false },
      { name: 'Won', color: '#10b981', position: 3, is_won: true, is_lost: false },
      { name: 'Lost', color: '#ef4444', position: 4, is_won: false, is_lost: true },
    ];
    for (const s of stages) {
      await conn.query(
        `INSERT INTO pipeline_stages (id, account_id, pipeline_id, name, color, position, is_won, is_lost, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          crypto.randomUUID(),
          accountId,
          pipelineId,
          s.name,
          s.color,
          s.position,
          sqlBool(s.is_won),
          sqlBool(s.is_lost),
          nowDt,
          nowDt,
        ],
      );
    }

    await conn.query(
      `INSERT INTO ai_configs
       (id, account_id, created_by, provider, model, is_active, auto_reply_enabled, max_replies_per_conversation, auto_reply_max_per_conversation, created_at, updated_at)
       VALUES (?, ?, ?, 'gemini', 'gemini-4-hydrogen', ?, ?, 5, 5, ?, ?)`,
      [crypto.randomUUID(), accountId, args.userId, sqlBool(true), sqlBool(false), nowDt, nowDt],
    );

    const defaultTags = [
      { name: 'VIP', color: '#f59e0b' },
      { name: 'Hot Lead', color: '#ef4444' },
      { name: 'Support', color: '#38bdf8' },
    ];
    for (const tag of defaultTags) {
      await conn.query(
        `INSERT INTO tags (id, account_id, user_id, name, color, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [crypto.randomUUID(), accountId, args.userId, tag.name, tag.color, nowDt, nowDt],
      );
    }

    await conn.commit();
    return { accountId, accountName };
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}
