import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import { buildPriorityItems } from '@/lib/workforce/scoring';
import type { AfterSalesRecord, CrmTask, Lead, RecoveryOpportunity } from '@/types';

export async function GET(request: Request) {
  try {
    const ctx = await requireRole('viewer');
    const url = new URL(request.url);
    const mineOnly = url.searchParams.get('mine') === 'true';
    const rawDays = Number(url.searchParams.get('days'));
    const cutoffMs = Number.isFinite(rawDays) && rawDays > 0 ? Date.now() - rawDays * 86_400_000 : null;
    const inRange = (iso?: string | null) => {
      if (cutoffMs === null) return true;
      if (!iso) return false;
      const ms = Date.parse(iso);
      return Number.isFinite(ms) && ms >= cutoffMs;
    };
    const db = supabaseAdmin();
    const accountId = ctx.account.id;

    const [convsRes, leadsRes, tasksRes, campaignsRes, recsRes, oppsRes, afterSalesRes] = await Promise.all([
      db
        .from('conversations')
        .select('id, contact_id, unread_count, status, assigned_agent_id, last_message_text, last_inbound_at, last_message_at, updated_at, created_at, contact:contacts(name, phone)')
        .eq('account_id', accountId),
      db
        .from('leads')
        .select('id, name, company, source, stage, score, assigned_to, created_at, updated_at')
        .eq('account_id', accountId),
      db
        .from('tasks')
        .select('id, title, status, priority, escalated, due_at, snoozed_until, assigned_to, contact_id, lead_id, created_at, updated_at, contact:contacts(id, name), lead:leads(id, name)')
        .eq('account_id', accountId),
      db
        .from('campaigns')
        .select('id, name, status, approval_status, audience_count, created_at, updated_at')
        .eq('account_id', accountId),
      db
        .from('ai_recommendations')
        .select('id, title, summary, status, category, created_at, updated_at')
        .eq('account_id', accountId),
      db
        .from('recovery_opportunities')
        .select('id, status, match_type, estimated_value_usd, match_reason, assigned_to, contact_id, product_id, created_at, updated_at, contact:contacts(id, name, phone), product:products(id, name, currency)')
        .eq('account_id', accountId),
      db
        .from('after_sales_records')
        .select('id, title, record_type, status, priority, warranty_expires_at, next_service_at, assigned_to, contact_id, company_id, created_at, updated_at, contact:contacts(id, name), company:companies(id, name)')
        .eq('account_id', accountId),
    ]);

    const filteredConvs = ((convsRes.data ?? []) as Array<{
      last_inbound_at?: string | null;
      last_message_at?: string | null;
      updated_at?: string | null;
      created_at?: string | null;
    }>).filter((c) => inRange(c.last_inbound_at || c.last_message_at || c.updated_at || c.created_at));
    const filteredLeads = ((leadsRes.data ?? []) as unknown as Lead[]).filter((l) =>
      inRange(l.updated_at || l.created_at),
    );
    const filteredTasks = ((tasksRes.data ?? []) as unknown as CrmTask[]).filter((t) =>
      inRange(t.updated_at || t.created_at),
    );
    const filteredCampaigns = ((campaignsRes.data ?? []) as Array<{
      updated_at?: string | null;
      created_at?: string | null;
    }>).filter((c) => inRange(c.updated_at || c.created_at));
    const filteredRecs = ((recsRes.data ?? []) as Array<{
      updated_at?: string | null;
      created_at?: string | null;
    }>).filter((r) => inRange(r.updated_at || r.created_at));
    const filteredOpps = ((oppsRes.data ?? []) as unknown as RecoveryOpportunity[]).filter((o) =>
      inRange(o.updated_at || o.created_at),
    );
    const filteredAfterSales = ((afterSalesRes.data ?? []) as unknown as AfterSalesRecord[]).filter((a) =>
      inRange(a.updated_at || a.created_at),
    );

    let items = buildPriorityItems({
      conversations: filteredConvs as never[],
      leads: filteredLeads,
      tasks: filteredTasks,
      campaigns: filteredCampaigns as never[],
      recommendations: filteredRecs as never[],
      recoveryOpportunities: filteredOpps,
      afterSalesRecords: filteredAfterSales,
    });

    if (mineOnly) {
      items = items.filter((item) => !item.assigned_to || item.assigned_to === ctx.userId);
    }

    return NextResponse.json({
      items,
      counts: {
        total: items.length,
        critical: items.filter((i) => i.urgency === 'critical').length,
        high: items.filter((i) => i.urgency === 'high').length,
        approvals: items.filter((i) => i.kind === 'pending_approval').length,
        recovery: items.filter((i) => i.kind === 'recovery_opportunity').length,
        afterSales: items.filter((i) => i.kind === 'after_sales_urgent').length,
      },
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
