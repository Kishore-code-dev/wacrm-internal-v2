import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import { hasGeminiEnvKey } from '@/lib/ai/gemini';
import { recordAuditLog } from '@/lib/audit';

export async function GET() {
  try {
    const ctx = await requireRole('admin');
    const db = supabaseAdmin();
    const accountId = ctx.account.id;

    const [tenantRes, membersRes, logsRes, channelsRes, usageRes, contactsRes, broadcastsRes] =
      await Promise.all([
        db.from('platform_tenants').select('*').eq('id', accountId).maybeSingle(),
        db.from('account_members').select('*').eq('account_id', accountId),
        db.from('audit_logs').select('*').eq('account_id', accountId).order('created_at', { ascending: false }).limit(50),
        db.from('channel_connections').select('id, channel, status, display_name, last_error, updated_at').eq('account_id', accountId),
        db.from('ai_usage_log').select('total_tokens, estimated_cost_usd').eq('account_id', accountId),
        db.from('contacts').select('id').eq('account_id', accountId),
        db.from('broadcasts').select('sent_count').eq('account_id', accountId),
      ]);

    const totalTokensUsed = (usageRes.data ?? []).reduce(
      (s, r) => s + Number(r.total_tokens ?? 0),
      0,
    );
    const totalBroadcastsSent = (broadcastsRes.data ?? []).reduce(
      (s, r) => s + Number(r.sent_count ?? 0),
      0,
    );

    return NextResponse.json({
      tenant: tenantRes.data ?? {
        id: accountId,
        name: ctx.account.name,
        plan: 'Growth AI',
        status: 'active',
        monthly_ai_token_limit: 500000,
        monthly_broadcast_limit: 5000,
        seat_limit: 15,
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

export async function PATCH(request: Request) {
  try {
    const ctx = await requireRole('admin');
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid payload' }, { status: 400 });
    }

    const patch: Record<string, unknown> = {};
    if (typeof body.plan === 'string' && body.plan.trim()) patch.plan = body.plan.trim();
    if (body.status === 'active' || body.status === 'suspended' || body.status === 'trial') {
      patch.status = body.status;
    }
    if (Number.isFinite(Number(body.monthly_ai_token_limit))) {
      patch.monthly_ai_token_limit = Math.max(10_000, Number(body.monthly_ai_token_limit));
    }
    if (Number.isFinite(Number(body.monthly_broadcast_limit))) {
      patch.monthly_broadcast_limit = Math.max(100, Number(body.monthly_broadcast_limit));
    }
    if (Number.isFinite(Number(body.seat_limit))) {
      patch.seat_limit = Math.max(1, Number(body.seat_limit));
    }

    const db = supabaseAdmin();
    const { data, error } = await db
      .from('platform_tenants')
      .update(patch)
      .eq('id', ctx.account.id)
      .select('*')
      .maybeSingle();
    if (error) throw error;

    await recordAuditLog(db, {
      accountId: ctx.account.id,
      actorUserId: ctx.userId,
      actorRole: ctx.role,
      action: 'platform.quota_updated',
      entityType: 'platform_tenant',
      entityId: ctx.account.id,
      summary: `Updated tenant governance settings (${Object.keys(patch).join(', ')})`,
    });

    return NextResponse.json({ tenant: data });
  } catch (err) {
    return toErrorResponse(err);
  }
}
