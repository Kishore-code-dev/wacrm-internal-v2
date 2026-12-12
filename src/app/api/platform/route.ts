import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import type { RowDataPacket } from 'mysql2/promise';
import { db as pgDb } from '@/db/index';
import { authUsers } from '@/db/schema';
import { getOrCreateUser } from '@/db/users';
import {
  ForbiddenError,
  requireRole,
  toErrorResponse,
  type AccountContext,
} from '@/lib/auth/account';
import {
  getMysqlSession,
  hashPassword,
  invalidateMysqlSessionCacheByAccount,
  provisionMysqlWorkspaceForUser,
} from '@/lib/auth/session';
import { invalidateTenantStatusCache } from '@/lib/saas/quotas';
import { isPlatformSuperAdmin } from '@/lib/auth/super-admin';
import { hasGeminiEnvKey } from '@/lib/ai/gemini';
import { recordAuditLog } from '@/lib/audit';
import { seedStarterCrmData } from '@/lib/crm-dashboard/seed-starter';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import { ensureMysqlSchema, getMysqlPool } from '@/lib/mysql/pool';
import { verifySameOriginMutation } from '@/lib/security/origin';
import { getSaasPlan, isPlanId } from '@/lib/saas/plans';
import { getSqlDialect, isSqlEnabled } from '@/lib/sql/config';
import { isDummySupabaseEnv } from '@/lib/supabase/dummy-fetch';

type TenantStatus = 'active' | 'trial' | 'suspended';

interface TenantSummary {
  id: string;
  name: string;
  ownerEmail: string | null;
  plan: string;
  status: TenantStatus;
  monthly_ai_token_limit: number;
  monthly_broadcast_limit: number;
  seat_limit: number;
  seatsUsed: number;
  contactsCount: number;
  aiTokensUsed: number;
  broadcastsSent: number;
  connectedChannels: number;
  createdAt: string | null;
}

function normalizeTenantStatus(raw: unknown): TenantStatus {
  const s = String(raw ?? '').toLowerCase();
  if (s === 'suspended') return 'suspended';
  if (s === 'trial' || s === 'trialing') return 'trial';
  return 'active';
}

function toSubscriptionStatus(status: TenantStatus): string {
  if (status === 'suspended') return 'suspended';
  if (status === 'trial') return 'trialing';
  return 'active';
}

async function resolveCallerIsSuperAdmin(
  ctx: AccountContext,
  request: Request,
): Promise<boolean> {
  if (isDummySupabaseEnv()) {
    return ctx.role === 'owner' || ctx.role === 'admin';
  }
  if (isSqlEnabled()) {
    const session = await getMysqlSession(request);
    return Boolean(session?.isSuperAdmin);
  }
  return isPlatformSuperAdmin({ userId: ctx.userId, email: '' });
}

export async function GET(request: Request) {
  try {
    const ctx = await requireRole('admin');
    const isSuperAdmin = await resolveCallerIsSuperAdmin(ctx, request);
    const admin = supabaseAdmin();

    const url = new URL(request.url);
    const requestedAccountId = url.searchParams.get('accountId')?.trim() || '';
    let selectedAccountId = ctx.account.id;

    if (isSuperAdmin && requestedAccountId && requestedAccountId !== ctx.account.id) {
      const { data: targetAcc } = await admin
        .from('accounts')
        .select('id, name')
        .eq('id', requestedAccountId)
        .maybeSingle();
      if (targetAcc?.id) {
        selectedAccountId = String(targetAcc.id);
      }
    }

    const [
      accountRes,
      tenantByAccountRes,
      membersRes,
      logsRes,
      channelsRes,
      usageRes,
      contactsRes,
      broadcastsRes,
    ] = await Promise.all([
      admin.from('accounts').select('id, name, created_at').eq('id', selectedAccountId).maybeSingle(),
      admin.from('platform_tenants').select('*').eq('account_id', selectedAccountId).maybeSingle(),
      admin.from('account_members').select('*').eq('account_id', selectedAccountId),
      admin
        .from('audit_logs')
        .select('*')
        .eq('account_id', selectedAccountId)
        .order('created_at', { ascending: false })
        .limit(50),
      admin
        .from('channel_connections')
        .select('id, channel, status, display_name, last_error, updated_at')
        .eq('account_id', selectedAccountId),
      admin
        .from('ai_usage_log')
        .select('total_tokens, estimated_cost_usd')
        .eq('account_id', selectedAccountId),
      admin.from('contacts').select('id').eq('account_id', selectedAccountId),
      admin.from('broadcasts').select('sent_count').eq('account_id', selectedAccountId),
    ]);

    let tenantRow = tenantByAccountRes.data as Record<string, unknown> | null;
    if (!tenantRow) {
      const { data: legacyTenant } = await admin
        .from('platform_tenants')
        .select('*')
        .eq('id', selectedAccountId)
        .maybeSingle();
      tenantRow = (legacyTenant as Record<string, unknown> | null) ?? null;
    }

    const selectedAccountName =
      (accountRes.data?.name as string | undefined) ??
      (selectedAccountId === ctx.account.id ? ctx.account.name : 'Workspace');

    const totalTokensUsed = (usageRes.data ?? []).reduce(
      (s, r) => s + Number(r.total_tokens ?? 0),
      0,
    );
    const totalBroadcastsSent = (broadcastsRes.data ?? []).reduce(
      (s, r) => s + Number(r.sent_count ?? 0),
      0,
    );

    let tenantsDirectory: TenantSummary[] = [];
    if (isSuperAdmin) {
      const [
        allAccountsRes,
        allTenantsRes,
        allMembersRes,
        allContactsRes,
        allUsageRes,
        allBroadcastsRes,
        allChannelsRes,
      ] = await Promise.all([
        admin.from('accounts').select('id, name, owner_user_id, created_at').order('created_at', { ascending: false }).limit(500),
        admin.from('platform_tenants').select('*').limit(500),
        admin.from('account_members').select('account_id, user_id, email, role').limit(2000),
        admin.from('contacts').select('account_id').limit(5000),
        admin.from('ai_usage_log').select('account_id, total_tokens').limit(5000),
        admin.from('broadcasts').select('account_id, sent_count').limit(5000),
        admin.from('channel_connections').select('account_id, status').limit(2000),
      ]);

      const tenantByAcct = new Map<string, Record<string, unknown>>();
      for (const row of (allTenantsRes.data ?? []) as Array<Record<string, unknown>>) {
        const key = String(row.account_id ?? row.id ?? '');
        if (key) tenantByAcct.set(key, row);
      }

      const seatsByAcct = new Map<string, number>();
      const ownerEmailByAcct = new Map<string, string>();
      for (const m of (allMembersRes.data ?? []) as Array<Record<string, unknown>>) {
        const aid = String(m.account_id ?? '');
        if (!aid) continue;
        seatsByAcct.set(aid, (seatsByAcct.get(aid) ?? 0) + 1);
        if (m.role === 'owner' && m.email && !ownerEmailByAcct.has(aid)) {
          ownerEmailByAcct.set(aid, String(m.email));
        }
      }

      const contactsByAcct = new Map<string, number>();
      for (const c of (allContactsRes.data ?? []) as Array<Record<string, unknown>>) {
        const aid = String(c.account_id ?? '');
        if (aid) contactsByAcct.set(aid, (contactsByAcct.get(aid) ?? 0) + 1);
      }

      const tokensByAcct = new Map<string, number>();
      for (const u of (allUsageRes.data ?? []) as Array<Record<string, unknown>>) {
        const aid = String(u.account_id ?? '');
        if (aid) tokensByAcct.set(aid, (tokensByAcct.get(aid) ?? 0) + Number(u.total_tokens ?? 0));
      }

      const broadcastsByAcct = new Map<string, number>();
      for (const b of (allBroadcastsRes.data ?? []) as Array<Record<string, unknown>>) {
        const aid = String(b.account_id ?? '');
        if (aid) broadcastsByAcct.set(aid, (broadcastsByAcct.get(aid) ?? 0) + Number(b.sent_count ?? 0));
      }

      const channelsByAcct = new Map<string, number>();
      for (const ch of (allChannelsRes.data ?? []) as Array<Record<string, unknown>>) {
        const aid = String(ch.account_id ?? '');
        if (aid && String(ch.status ?? '').toLowerCase() === 'connected') {
          channelsByAcct.set(aid, (channelsByAcct.get(aid) ?? 0) + 1);
        }
      }

      tenantsDirectory = ((allAccountsRes.data ?? []) as Array<Record<string, unknown>>).map((acc) => {
        const aid = String(acc.id);
        const pt = tenantByAcct.get(aid);
        return {
          id: aid,
          name: String(pt?.name ?? acc.name ?? 'Workspace'),
          ownerEmail: ownerEmailByAcct.get(aid) ?? null,
          plan: String(pt?.plan ?? 'starter'),
          status: normalizeTenantStatus(pt?.status),
          monthly_ai_token_limit: Number(pt?.monthly_ai_token_limit ?? 100000),
          monthly_broadcast_limit: Number(pt?.monthly_broadcast_limit ?? 1000),
          seat_limit: Number(pt?.seat_limit ?? 3),
          seatsUsed: seatsByAcct.get(aid) ?? 0,
          contactsCount: contactsByAcct.get(aid) ?? 0,
          aiTokensUsed: tokensByAcct.get(aid) ?? 0,
          broadcastsSent: broadcastsByAcct.get(aid) ?? 0,
          connectedChannels: channelsByAcct.get(aid) ?? 0,
          createdAt: acc.created_at ? String(acc.created_at) : null,
        };
      });
    }

    return NextResponse.json({
      isSuperAdmin,
      selectedAccountId,
      tenants: tenantsDirectory,
      tenant: tenantRow
        ? {
            id: selectedAccountId,
            name: String(tenantRow.name ?? selectedAccountName),
            plan: String(tenantRow.plan ?? 'starter'),
            status: normalizeTenantStatus(tenantRow.status),
            monthly_ai_token_limit: Number(tenantRow.monthly_ai_token_limit ?? 100000),
            monthly_broadcast_limit: Number(tenantRow.monthly_broadcast_limit ?? 1000),
            seat_limit: Number(tenantRow.seat_limit ?? 3),
          }
        : {
            id: selectedAccountId,
            name: selectedAccountName,
            plan: 'starter',
            status: 'active' as const,
            monthly_ai_token_limit: 100000,
            monthly_broadcast_limit: 1000,
            seat_limit: 3,
          },
      usage: {
        aiTokensUsed: totalTokensUsed,
        broadcastsSent: totalBroadcastsSent,
        contactsCount: (contactsRes.data ?? []).length,
        seatsUsed: (membersRes.data ?? []).length,
      },
      integrations: {
        geminiConfigured: hasGeminiEnvKey(),
        discoveryProviderConfigured: Boolean(
          process.env.APOLLO_API_KEY?.trim() || process.env.CLEARBIT_API_KEY?.trim(),
        ),
        channels: channelsRes.data ?? [],
      },
      members: membersRes.data ?? [],
      auditLogs: logsRes.data ?? [],
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(request: Request) {
  try {
    const originCheck = verifySameOriginMutation(request);
    if (!originCheck.ok) {
      return NextResponse.json({ error: originCheck.reason }, { status: 403 });
    }

    const ctx = await requireRole('admin');
    const isSuperAdmin = await resolveCallerIsSuperAdmin(ctx, request);
    if (!isSuperAdmin) {
      throw new ForbiddenError(
        'Only the Platform Super Admin may provision new company workspaces.',
      );
    }

    if (!isSqlEnabled()) {
      return NextResponse.json(
        { error: 'Provisioning isolated company workspaces requires Cloud SQL / SQL mode.' },
        { status: 400 },
      );
    }

    const body = (await request.json().catch(() => null)) as {
      companyName?: unknown;
      ownerEmail?: unknown;
      ownerPassword?: unknown;
      fullName?: unknown;
      plan?: unknown;
      status?: unknown;
      monthly_ai_token_limit?: unknown;
      monthly_broadcast_limit?: unknown;
      seat_limit?: unknown;
      includeSampleData?: unknown;
    } | null;

    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid request payload.' }, { status: 400 });
    }

    const companyName = typeof body.companyName === 'string' ? body.companyName.trim() : '';
    if (companyName.length < 2 || companyName.length > 80) {
      return NextResponse.json(
        { error: 'Company name must be between 2 and 80 characters.' },
        { status: 400 },
      );
    }

    const ownerEmail =
      typeof body.ownerEmail === 'string' ? body.ownerEmail.trim().toLowerCase() : '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ownerEmail)) {
      return NextResponse.json(
        { error: 'Enter a valid company owner email address.' },
        { status: 400 },
      );
    }

    const ownerPassword = typeof body.ownerPassword === 'string' ? body.ownerPassword : '';
    if (ownerPassword.length < 8) {
      return NextResponse.json(
        { error: 'Initial password must be at least 8 characters.' },
        { status: 400 },
      );
    }

    const rawFullName = typeof body.fullName === 'string' ? body.fullName.trim() : '';
    const displayName = rawFullName.slice(0, 80) || `${companyName} Admin`;

    const requestedPlan = isPlanId(body.plan) ? body.plan : 'starter';
    const planDefaults = getSaasPlan(requestedPlan);
    const tenantStatus: TenantStatus =
      body.status === 'suspended' || body.status === 'trial' ? body.status : 'active';

    const aiTokenLimit = Number.isFinite(Number(body.monthly_ai_token_limit))
      ? Math.min(100_000_000, Math.max(10_000, Math.round(Number(body.monthly_ai_token_limit))))
      : planDefaults.monthlyAiTokenLimit;
    const broadcastLimit = Number.isFinite(Number(body.monthly_broadcast_limit))
      ? Math.min(10_000_000, Math.max(100, Math.round(Number(body.monthly_broadcast_limit))))
      : planDefaults.monthlyBroadcastLimit;
    const seatLimit = Number.isFinite(Number(body.seat_limit))
      ? Math.min(1_000, Math.max(1, Math.round(Number(body.seat_limit))))
      : planDefaults.seatLimit;

    const dialect = getSqlDialect();
    const userId = crypto.randomUUID();
    const passwordHash = hashPassword(ownerPassword);

    if (dialect === 'postgres') {
      const existing = await pgDb
        .select({ id: authUsers.id })
        .from(authUsers)
        .where(eq(authUsers.email, ownerEmail))
        .limit(1);
      if (existing.length > 0) {
        return NextResponse.json(
          { error: 'A user with this email already belongs to a workspace.' },
          { status: 409 },
        );
      }

      const now = new Date();
      await pgDb.insert(authUsers).values({
        id: userId,
        email: ownerEmail,
        password_hash: passwordHash,
        full_name: displayName,
        email_verified: true,
        token_version: 1,
        created_at: now,
        updated_at: now,
      });

      await getOrCreateUser(userId, ownerEmail, displayName);
    } else {
      await ensureMysqlSchema();
      const pool = getMysqlPool();
      const [existing] = await pool.query<RowDataPacket[]>(
        `SELECT id FROM auth_users WHERE email = ? LIMIT 1`,
        [ownerEmail],
      );
      if (existing.length > 0) {
        return NextResponse.json(
          { error: 'A user with this email already belongs to a workspace.' },
          { status: 409 },
        );
      }
      const nowDt = new Date().toISOString().slice(0, 23).replace('T', ' ');
      await pool.query(
        `INSERT INTO auth_users (id, email, password_hash, full_name, email_verified, token_version, created_at, updated_at)
         VALUES (?, ?, ?, ?, 1, 1, ?, ?)`,
        [userId, ownerEmail, passwordHash, displayName, nowDt, nowDt],
      );
    }

    const provisioned = await provisionMysqlWorkspaceForUser({
      userId,
      email: ownerEmail,
      fullName: displayName,
      workspaceName: companyName,
    });

    const admin = supabaseAdmin();
    const trialEndsAt =
      tenantStatus === 'trial'
        ? new Date(Date.now() + 14 * 86_400_000).toISOString()
        : null;

    await Promise.all([
      admin
        .from('platform_tenants')
        .update({
          name: companyName,
          plan: requestedPlan,
          status: tenantStatus,
          monthly_ai_token_limit: aiTokenLimit,
          monthly_broadcast_limit: broadcastLimit,
          seat_limit: seatLimit,
          trial_ends_at: trialEndsAt,
        })
        .eq('account_id', provisioned.accountId),
      admin
        .from('saas_subscriptions')
        .update({
          plan_id: requestedPlan,
          status: toSubscriptionStatus(tenantStatus),
          trial_ends_at: trialEndsAt,
        })
        .eq('account_id', provisioned.accountId),
    ]);

    if (body.includeSampleData === true) {
      await seedStarterCrmData({
        accountId: provisioned.accountId,
        userId,
      }).catch((err) => {
        console.warn('[POST /api/platform] Sample data seed skipped:', err);
      });
    }

    await Promise.all([
      recordAuditLog(admin, {
        accountId: ctx.account.id,
        actorUserId: ctx.userId,
        actorRole: ctx.role,
        action: 'platform.tenant_provisioned',
        entityType: 'platform_tenant',
        entityId: provisioned.accountId,
        summary: `Provisioned new company workspace "${companyName}" (${ownerEmail}, plan: ${requestedPlan})`,
      }),
      recordAuditLog(admin, {
        accountId: provisioned.accountId,
        actorUserId: ctx.userId,
        actorRole: ctx.role,
        action: 'platform.tenant_provisioned',
        entityType: 'platform_tenant',
        entityId: provisioned.accountId,
        summary: `Company workspace provisioned on ${requestedPlan} (${tenantStatus}) by Platform Super Admin`,
      }),
    ]);

    return NextResponse.json(
      {
        tenant: {
          id: provisioned.accountId,
          name: companyName,
          ownerEmail,
          plan: requestedPlan,
          status: tenantStatus,
          monthly_ai_token_limit: aiTokenLimit,
          monthly_broadcast_limit: broadcastLimit,
          seat_limit: seatLimit,
        },
      },
      { status: 201 },
    );
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function PATCH(request: Request) {
  try {
    const originCheck = verifySameOriginMutation(request);
    if (!originCheck.ok) {
      return NextResponse.json({ error: originCheck.reason }, { status: 403 });
    }

    const ctx = await requireRole('admin');
    const isSuperAdmin = await resolveCallerIsSuperAdmin(ctx, request);
    if (!isSuperAdmin) {
      throw new ForbiddenError(
        'Only the Platform Super Admin may modify tenant plans, quotas, or suspension status.',
      );
    }

    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid payload' }, { status: 400 });
    }

    const targetAccountId =
      typeof body.targetAccountId === 'string' && body.targetAccountId.trim()
        ? body.targetAccountId.trim()
        : ctx.account.id;

    const admin = supabaseAdmin();
    const { data: targetAccount } = await admin
      .from('accounts')
      .select('id, name')
      .eq('id', targetAccountId)
      .maybeSingle();

    if (!targetAccount?.id) {
      return NextResponse.json({ error: 'Target company workspace not found.' }, { status: 404 });
    }

    const patch: Record<string, unknown> = {};
    if (typeof body.plan === 'string' && body.plan.trim()) {
      patch.plan = body.plan.trim().slice(0, 40);
    }
    if (body.status === 'active' || body.status === 'suspended' || body.status === 'trial') {
      patch.status = body.status;
    }
    if (
      body.monthly_ai_token_limit !== undefined &&
      Number.isFinite(Number(body.monthly_ai_token_limit))
    ) {
      patch.monthly_ai_token_limit = Math.min(
        100_000_000,
        Math.max(10_000, Math.round(Number(body.monthly_ai_token_limit))),
      );
    }
    if (
      body.monthly_broadcast_limit !== undefined &&
      Number.isFinite(Number(body.monthly_broadcast_limit))
    ) {
      patch.monthly_broadcast_limit = Math.min(
        10_000_000,
        Math.max(100, Math.round(Number(body.monthly_broadcast_limit))),
      );
    }
    if (body.seat_limit !== undefined && Number.isFinite(Number(body.seat_limit))) {
      patch.seat_limit = Math.min(1_000, Math.max(1, Math.round(Number(body.seat_limit))));
    }

    if (Object.keys(patch).length === 0) {
      return NextResponse.json({ error: 'No valid governance fields supplied.' }, { status: 400 });
    }

    const { data: existingTenant } = await admin
      .from('platform_tenants')
      .select('id')
      .eq('account_id', targetAccountId)
      .maybeSingle();

    let updatedTenant: Record<string, unknown> | null = null;
    if (existingTenant?.id) {
      const { data, error } = await admin
        .from('platform_tenants')
        .update(patch)
        .eq('account_id', targetAccountId)
        .select('*')
        .maybeSingle();
      if (error) throw error;
      updatedTenant = (data as Record<string, unknown> | null) ?? null;
    } else {
      const { data, error } = await admin
        .from('platform_tenants')
        .insert({
          id: targetAccountId,
          account_id: targetAccountId,
          name: String(targetAccount.name ?? 'Workspace'),
          plan: String(patch.plan ?? 'starter'),
          status: String(patch.status ?? 'active'),
          monthly_ai_token_limit: Number(patch.monthly_ai_token_limit ?? 100000),
          monthly_broadcast_limit: Number(patch.monthly_broadcast_limit ?? 1000),
          seat_limit: Number(patch.seat_limit ?? 3),
        })
        .select('*')
        .maybeSingle();
      if (error) throw error;
      updatedTenant = (data as Record<string, unknown> | null) ?? null;
    }

    // Keep saas_subscriptions synchronized so quota gates reflect suspension & plan changes immediately
    const subPatch: Record<string, unknown> = {};
    if (isPlanId(patch.plan)) subPatch.plan_id = patch.plan;
    if (patch.status === 'active' || patch.status === 'suspended' || patch.status === 'trial') {
      subPatch.status = toSubscriptionStatus(patch.status);
    }
    if (Object.keys(subPatch).length > 0) {
      await admin
        .from('saas_subscriptions')
        .update(subPatch)
        .eq('account_id', targetAccountId);
    }

    await recordAuditLog(admin, {
      accountId: targetAccountId,
      actorUserId: ctx.userId,
      actorRole: ctx.role,
      action: 'platform.quota_updated',
      entityType: 'platform_tenant',
      entityId: targetAccountId,
      summary: `Updated tenant governance settings (${Object.keys(patch).join(', ')})`,
    });

    invalidateTenantStatusCache(targetAccountId);
    invalidateMysqlSessionCacheByAccount(targetAccountId);

    return NextResponse.json({ tenant: updatedTenant });
  } catch (err) {
    return toErrorResponse(err);
  }
}
