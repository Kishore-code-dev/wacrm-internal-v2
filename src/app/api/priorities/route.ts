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
    const db = supabaseAdmin();
    const accountId = ctx.account.id;

    const [convsRes, leadsRes, tasksRes, campaignsRes, recsRes, oppsRes, afterSalesRes] = await Promise.all([
      db
        .from('conversations')
        .select('id, contact_id, unread_count, status, assigned_agent_id, last_message_text, last_inbound_at, contact:contacts(name, phone)')
        .eq('account_id', accountId),
      db.from('leads').select('*').eq('account_id', accountId),
      db
        .from('tasks')
        .select('*, contact:contacts(id, name), lead:leads(id, name)')
        .eq('account_id', accountId),
      db
        .from('campaigns')
        .select('id, name, status, approval_status, audience_count')
        .eq('account_id', accountId),
      db
        .from('ai_recommendations')
        .select('id, title, summary, status, category')
        .eq('account_id', accountId),
      db
        .from('recovery_opportunities')
        .select('*, contact:contacts(*), product:products(*), requirement:customer_requirements(*)')
        .eq('account_id', accountId),
      db
        .from('after_sales_records')
        .select('*, contact:contacts(*), company:companies(*)')
        .eq('account_id', accountId),
    ]);

    let items = buildPriorityItems({
      conversations: (convsRes.data ?? []) as never[],
      leads: (leadsRes.data ?? []) as Lead[],
      tasks: (tasksRes.data ?? []) as CrmTask[],
      campaigns: (campaignsRes.data ?? []) as never[],
      recommendations: (recsRes.data ?? []) as never[],
      recoveryOpportunities: (oppsRes.data ?? []) as RecoveryOpportunity[],
      afterSalesRecords: (afterSalesRes.data ?? []) as AfterSalesRecord[],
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
