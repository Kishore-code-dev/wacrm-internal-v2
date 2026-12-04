import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import { recordAuditLog } from '@/lib/audit';
import type { AfterSalesRecord } from '@/types';

export async function GET(request: Request) {
  try {
    const ctx = await requireRole('viewer');
    const url = new URL(request.url);
    const recordType = url.searchParams.get('record_type') || 'all';
    const status = url.searchParams.get('status') || 'all';
    const contactId = url.searchParams.get('contact_id');
    const companyId = url.searchParams.get('company_id');
    const search = (url.searchParams.get('search') ?? '').trim().toLowerCase();
    const rawDays = Number(url.searchParams.get('days'));
    const cutoffMs = Number.isFinite(rawDays) && rawDays > 0 ? Date.now() - rawDays * 86_400_000 : null;

    const db = supabaseAdmin();
    const { data, error } = await db
      .from('after_sales_records')
      .select('*, contact:contacts(*), product:products(*), company:companies(*)')
      .eq('account_id', ctx.account.id)
      .order('updated_at', { ascending: false });

    if (error) throw error;

    const all = ((data ?? []) as AfterSalesRecord[]).filter((r) => {
      if (cutoffMs === null) return true;
      const ms = Date.parse(r.updated_at || r.created_at || '');
      return Number.isFinite(ms) && ms >= cutoffMs;
    });

    let rows = all;
    if (recordType !== 'all') rows = rows.filter((r) => r.record_type === recordType);
    if (status !== 'all') rows = rows.filter((r) => r.status === status);
    if (contactId) rows = rows.filter((r) => r.contact_id === contactId);
    if (companyId) rows = rows.filter((r) => r.company_id === companyId);
    if (search) {
      rows = rows.filter((r) => {
        const hay = `${r.title} ${r.description ?? ''} ${r.contact?.name ?? ''} ${r.company?.name ?? ''} ${r.product?.name ?? ''}`.toLowerCase();
        return hay.includes(search);
      });
    }

    const nowMs = Date.now();
    const in30Days = nowMs + 30 * 86_400_000;
    const csatScores = all
      .map((r) => r.csat_score)
      .filter((s): s is number => typeof s === 'number' && Number.isFinite(s));

    const summary = {
      total: all.length,
      openTickets: all.filter((r) => ['open', 'in_progress', 'churn_risk'].includes(r.status)).length,
      complaints: all.filter((r) => r.record_type === 'complaint' && r.status !== 'resolved' && r.status !== 'closed').length,
      expiringWarranties: all.filter((r) => {
        if (!r.warranty_expires_at) return false;
        const ms = Date.parse(r.warranty_expires_at);
        return Number.isFinite(ms) && ms >= nowMs && ms <= in30Days;
      }).length,
      avgCsat: csatScores.length > 0 ? Number((csatScores.reduce((a, b) => a + b, 0) / csatScores.length).toFixed(1)) : null,
      totalPurchaseValueUsd: all.reduce((s, r) => s + Number(r.purchase_value_usd ?? 0), 0),
    };

    return NextResponse.json({ data: rows, summary });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(request: Request) {
  try {
    const ctx = await requireRole('agent');
    const body = await request.json().catch(() => null);
    const title = typeof body?.title === 'string' ? body.title.trim() : '';
    const contactId = typeof body?.contact_id === 'string' ? body.contact_id.trim() : '';
    if (!title || !contactId) {
      return NextResponse.json({ error: 'Title and customer contact are required' }, { status: 400 });
    }

    const db = supabaseAdmin();
    const { data, error } = await db
      .from('after_sales_records')
      .insert({
        account_id: ctx.account.id,
        contact_id: contactId,
        company_id: typeof body?.company_id === 'string' && body.company_id ? body.company_id : null,
        product_id: typeof body?.product_id === 'string' && body.product_id ? body.product_id : null,
        deal_id: typeof body?.deal_id === 'string' && body.deal_id ? body.deal_id : null,
        conversation_id:
          typeof body?.conversation_id === 'string' && body.conversation_id
            ? body.conversation_id
            : null,
        record_type: body?.record_type || 'service_request',
        title,
        description: typeof body?.description === 'string' ? body.description.trim() || null : null,
        status: body?.status || 'open',
        priority: body?.priority || 'medium',
        purchase_value_usd: Number.isFinite(Number(body?.purchase_value_usd))
          ? Math.max(0, Number(body.purchase_value_usd))
          : 0,
        warranty_expires_at: body?.warranty_expires_at || null,
        next_service_at: body?.next_service_at || null,
        assigned_to: body?.assigned_to || ctx.userId,
        csat_score: Number.isFinite(Number(body?.csat_score)) ? Number(body.csat_score) : null,
        resolution_notes: null,
        resolved_at: null,
      })
      .select('*, contact:contacts(*), product:products(*), company:companies(*)')
      .single();

    if (error) throw error;

    await recordAuditLog(db, {
      accountId: ctx.account.id,
      actorUserId: ctx.userId,
      actorRole: ctx.role,
      action: 'after_sales.created',
      entityType: 'after_sales_record',
      entityId: String(data.id),
      summary: `Logged ${data.record_type}: "${title}"`,
    });

    return NextResponse.json({ data }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
