import {
  ensureSqlSchema,
  getSqlPool,
  isSqlEnabled,
  sqlDatetime,
  type SqlRow,
} from '@/lib/sql/driver';
import { getSaasPlan, type PlanId } from './plans';

export class QuotaExceededError extends Error {
  readonly status = 402 as const;
  readonly code = 'quota_exceeded' as const;

  constructor(message: string) {
    super(message);
    this.name = 'QuotaExceededError';
  }
}

export class TenantSuspendedError extends Error {
  readonly status = 403 as const;
  readonly code = 'tenant_suspended' as const;

  constructor(message = 'This company workspace has been suspended by the platform administrator.') {
    super(message);
    this.name = 'TenantSuspendedError';
  }
}

const TENANT_STATUS_CACHE_TTL_MS = 10_000;
const gTenantStatus = globalThis as unknown as {
  __wacrmTenantStatusCache?: Map<string, { status: string; expiresAt: number }>;
};

export function invalidateTenantStatusCache(accountId?: string): void {
  const map = gTenantStatus.__wacrmTenantStatusCache;
  if (!map) return;
  if (!accountId) {
    map.clear();
    return;
  }
  map.delete(accountId);
}

export async function assertTenantNotSuspended(accountId: string): Promise<void> {
  if (!isSqlEnabled() || !accountId) return;

  const cacheEnabled = process.env.VITEST !== 'true';
  if (cacheEnabled) {
    if (!gTenantStatus.__wacrmTenantStatusCache) {
      gTenantStatus.__wacrmTenantStatusCache = new Map();
    }
    const cached = gTenantStatus.__wacrmTenantStatusCache.get(accountId);
    if (cached && cached.expiresAt > Date.now()) {
      if (cached.status === 'suspended') {
        throw new TenantSuspendedError();
      }
      return;
    }
  }

  await ensureSqlSchema();
  const pool = getSqlPool();
  const [rows] = await pool.query<SqlRow>(
    `SELECT status FROM platform_tenants WHERE account_id = ? OR id = ? LIMIT 1`,
    [accountId, accountId],
  );
  const status = String(rows[0]?.status ?? '').toLowerCase();
  if (cacheEnabled && gTenantStatus.__wacrmTenantStatusCache) {
    gTenantStatus.__wacrmTenantStatusCache.set(accountId, {
      status,
      expiresAt: Date.now() + TENANT_STATUS_CACHE_TTL_MS,
    });
  }
  if (status === 'suspended') {
    throw new TenantSuspendedError();
  }
}

export interface WorkspaceQuotaSnapshot {
  planId: PlanId;
  subscriptionStatus: string;
  trialEndsAt: string | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  limits: {
    seats: number;
    monthlyBroadcasts: number;
    monthlyAiTokens: number;
  };
  usage: {
    seatsUsed: number;
    pendingInvites: number;
    monthlyBroadcastsUsed: number;
    monthlyAiTokensUsed: number;
  };
}

function monthStartDt(): Date | string {
  const d = new Date();
  const start = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1, 0, 0, 0, 0));
  return sqlDatetime(start);
}

function toIso(val: unknown): string | null {
  if (!val) return null;
  if (val instanceof Date) return val.toISOString();
  const s = String(val);
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/.test(s)) {
    return `${s.replace(' ', 'T')}Z`;
  }
  return s;
}

export async function getWorkspaceQuotaUsage(accountId: string): Promise<WorkspaceQuotaSnapshot> {
  if (!isSqlEnabled()) {
    const starter = getSaasPlan('starter');
    return {
      planId: starter.id,
      subscriptionStatus: 'trialing',
      trialEndsAt: null,
      currentPeriodEnd: null,
      cancelAtPeriodEnd: false,
      limits: {
        seats: starter.seatLimit,
        monthlyBroadcasts: starter.monthlyBroadcastLimit,
        monthlyAiTokens: starter.monthlyAiTokenLimit,
      },
      usage: {
        seatsUsed: 1,
        pendingInvites: 0,
        monthlyBroadcastsUsed: 0,
        monthlyAiTokensUsed: 0,
      },
    };
  }

  await ensureSqlSchema();
  const pool = getSqlPool();
  const monthStart = monthStartDt();
  const nowDt = sqlDatetime();

  const [[subRows], [tenantRows], [memberRows], [inviteRows], [broadcastRows], [aiRows]] =
    await Promise.all([
      pool.query<SqlRow>(
        `SELECT plan_id, status, trial_ends_at, current_period_end, cancel_at_period_end
         FROM saas_subscriptions WHERE account_id = ? LIMIT 1`,
        [accountId],
      ),
      pool.query<SqlRow>(
        `SELECT plan, status, seat_limit, monthly_broadcast_limit, monthly_ai_token_limit, trial_ends_at
         FROM platform_tenants WHERE account_id = ? LIMIT 1`,
        [accountId],
      ),
      pool.query<SqlRow>(
        `SELECT COUNT(*) AS cnt FROM account_members WHERE account_id = ?`,
        [accountId],
      ),
      pool.query<SqlRow>(
        `SELECT COUNT(*) AS cnt FROM account_invitations
         WHERE account_id = ? AND accepted_at IS NULL AND expires_at > ?`,
        [accountId, nowDt],
      ),
      pool.query<SqlRow>(
        `SELECT COALESCE(SUM(total_recipients), 0) AS cnt
         FROM broadcasts WHERE account_id = ? AND created_at >= ?`,
        [accountId, monthStart],
      ),
      pool.query<SqlRow>(
        `SELECT COALESCE(SUM(total_tokens), 0) AS cnt
         FROM ai_usage_log WHERE account_id = ? AND created_at >= ?`,
        [accountId, monthStart],
      ),
    ]);

  const sub = subRows[0];
  const tenant = tenantRows[0];
  const plan = getSaasPlan(
    (sub?.plan_id as string | undefined) || (tenant?.plan as string | undefined) || 'starter',
  );

  const seatsLimit = Number(tenant?.seat_limit ?? plan.seatLimit) || plan.seatLimit;
  const broadcastLimit =
    Number(tenant?.monthly_broadcast_limit ?? plan.monthlyBroadcastLimit) ||
    plan.monthlyBroadcastLimit;
  const aiTokenLimit =
    Number(tenant?.monthly_ai_token_limit ?? plan.monthlyAiTokenLimit) ||
    plan.monthlyAiTokenLimit;

  return {
    planId: plan.id,
    subscriptionStatus: String(sub?.status ?? tenant?.status ?? 'trialing'),
    trialEndsAt: toIso(sub?.trial_ends_at ?? tenant?.trial_ends_at),
    currentPeriodEnd: toIso(sub?.current_period_end),
    cancelAtPeriodEnd: Boolean(sub?.cancel_at_period_end),
    limits: {
      seats: seatsLimit,
      monthlyBroadcasts: broadcastLimit,
      monthlyAiTokens: aiTokenLimit,
    },
    usage: {
      seatsUsed: Number(memberRows[0]?.cnt ?? 1),
      pendingInvites: Number(inviteRows[0]?.cnt ?? 0),
      monthlyBroadcastsUsed: Number(broadcastRows[0]?.cnt ?? 0),
      monthlyAiTokensUsed: Number(aiRows[0]?.cnt ?? 0),
    },
  };
}

function assertSubscriptionActive(snapshot: WorkspaceQuotaSnapshot): void {
  const status = snapshot.subscriptionStatus.toLowerCase();
  if (status === 'canceled' || status === 'unpaid' || status === 'suspended') {
    throw new QuotaExceededError(
      'Your workspace subscription is inactive. Please update your plan in Billing & Plan to continue.',
    );
  }
  if (status === 'trialing' || status === 'trial') {
    if (snapshot.trialEndsAt && new Date(snapshot.trialEndsAt).getTime() < Date.now()) {
      throw new QuotaExceededError(
        'Your 14-day free trial has ended. Upgrade to a paid plan in Billing & Plan to continue.',
      );
    }
  }
}

export async function assertSeatQuota(accountId: string): Promise<void> {
  if (!isSqlEnabled()) return;
  const snap = await getWorkspaceQuotaUsage(accountId);
  assertSubscriptionActive(snap);
  const occupied = snap.usage.seatsUsed + snap.usage.pendingInvites;
  if (occupied >= snap.limits.seats) {
    throw new QuotaExceededError(
      `Seat limit reached (${occupied}/${snap.limits.seats}). Upgrade your plan in Billing & Plan to invite more team members.`,
    );
  }
}

export async function assertBroadcastQuota(
  accountId: string,
  additionalRecipients: number,
): Promise<void> {
  if (!isSqlEnabled()) return;
  const snap = await getWorkspaceQuotaUsage(accountId);
  assertSubscriptionActive(snap);
  if (snap.usage.monthlyBroadcastsUsed + additionalRecipients > snap.limits.monthlyBroadcasts) {
    throw new QuotaExceededError(
      `Monthly broadcast quota exceeded (${snap.usage.monthlyBroadcastsUsed}/${snap.limits.monthlyBroadcasts}). Upgrade your plan in Billing & Plan to send more.`,
    );
  }
}

export async function assertAiTokenQuota(accountId: string): Promise<void> {
  if (!isSqlEnabled()) return;
  const snap = await getWorkspaceQuotaUsage(accountId);
  assertSubscriptionActive(snap);
  if (snap.usage.monthlyAiTokensUsed >= snap.limits.monthlyAiTokens) {
    throw new QuotaExceededError(
      `Monthly AI token quota reached (${snap.usage.monthlyAiTokensUsed}/${snap.limits.monthlyAiTokens}). Upgrade your plan in Billing & Plan.`,
    );
  }
}
