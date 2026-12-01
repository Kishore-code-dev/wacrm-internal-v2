import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import { computePlatformReports } from '@/lib/workforce/analytics';

export async function GET(request: Request) {
  try {
    const ctx = await requireRole('viewer');
    const url = new URL(request.url);
    const rawDays = Number(url.searchParams.get('days') || 30);
    const days: 7 | 30 | 90 = rawDays === 7 ? 7 : rawDays === 90 ? 90 : 30;

    const db = supabaseAdmin();
    const accountId = ctx.account.id;
    const [
      contactsRes,
      leadsRes,
      dealsRes,
      campaignsRes,
      tasksRes,
      autosRes,
      convsRes,
      membersRes,
      reqsRes,
      oppsRes,
      afterSalesRes,
      productsRes,
    ] = await Promise.all([
      db.from('contacts').select('*').eq('account_id', accountId),
      db.from('leads').select('*').eq('account_id', accountId),
      db.from('deals').select('*').eq('account_id', accountId),
      db.from('campaigns').select('*').eq('account_id', accountId),
      db.from('tasks').select('*').eq('account_id', accountId),
      db.from('automations').select('*').eq('account_id', accountId),
      db.from('conversations').select('id, status, unread_count, assigned_agent_id, channel, channel_external_id, channel_metadata, created_at').eq('account_id', accountId),
      db.from('account_members').select('user_id, full_name, role').eq('account_id', accountId),
      db.from('customer_requirements').select('*').eq('account_id', accountId),
      db.from('recovery_opportunities').select('*').eq('account_id', accountId),
      db.from('after_sales_records').select('*').eq('account_id', accountId),
      db.from('products').select('*').eq('account_id', accountId),
    ]);

    const report = computePlatformReports({
      contacts: (contactsRes.data ?? []) as never[],
      leads: (leadsRes.data ?? []) as never[],
      deals: (dealsRes.data ?? []) as never[],
      campaigns: (campaignsRes.data ?? []) as never[],
      tasks: (tasksRes.data ?? []) as never[],
      automations: (autosRes.data ?? []) as never[],
      conversations: (convsRes.data ?? []) as never[],
      members: (membersRes.data ?? []) as never[],
      requirements: (reqsRes.data ?? []) as never[],
      recoveryOpportunities: (oppsRes.data ?? []) as never[],
      afterSalesRecords: (afterSalesRes.data ?? []) as never[],
      products: (productsRes.data ?? []) as never[],
      days,
    });

    return NextResponse.json({ report, role: ctx.role });
  } catch (err) {
    return toErrorResponse(err);
  }
}
