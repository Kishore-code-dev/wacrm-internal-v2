import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import { recordAuditLog } from '@/lib/audit';

export async function GET(request: Request) {
  try {
    const ctx = await requireRole('viewer');
    const url = new URL(request.url);
    const view = url.searchParams.get('view') || 'all';
    const contactId = url.searchParams.get('contact_id');
    const dealId = url.searchParams.get('deal_id');
    const leadId = url.searchParams.get('lead_id');

    const { data, error } = await supabaseAdmin()
      .from('tasks')
      .select('*, contact:contacts(id, name, phone, primary_channel), lead:leads(id, name, company, score)')
      .eq('account_id', ctx.account.id)
      .order('due_at', { ascending: true });
    if (error) throw error;

    const nowMs = Date.now();
    let rows = data ?? [];
    if (contactId) rows = rows.filter((t) => t.contact_id === contactId);
    if (dealId) rows = rows.filter((t) => t.deal_id === dealId);
    if (leadId) rows = rows.filter((t) => t.lead_id === leadId);

    if (view === 'mine') {
      rows = rows.filter((t) => t.assigned_to === ctx.userId || !t.assigned_to);
    } else if (view === 'overdue') {
      rows = rows.filter((t) => {
        if (t.status === 'completed' || t.status === 'cancelled') return false;
        if (!t.due_at) return false;
        const ms = Date.parse(String(t.due_at));
        return Number.isFinite(ms) && ms < nowMs;
      });
    }

    return NextResponse.json({ data: rows });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(request: Request) {
  try {
    const ctx = await requireRole('agent');
    const body = await request.json().catch(() => null);
    const title = typeof body?.title === 'string' ? body.title.trim() : '';
    if (!title) {
      return NextResponse.json({ error: 'Task title is required' }, { status: 400 });
    }

    const priority =
      body?.priority === 'low' ||
      body?.priority === 'medium' ||
      body?.priority === 'high' ||
      body?.priority === 'urgent'
        ? body.priority
        : 'medium';

    const db = supabaseAdmin();
    const { data, error } = await db
      .from('tasks')
      .insert({
        account_id: ctx.account.id,
        title,
        description: typeof body?.description === 'string' ? body.description.trim() || null : null,
        status: 'open',
        priority,
        due_at:
          typeof body?.due_at === 'string' && body.due_at.trim()
            ? body.due_at
            : new Date(Date.now() + 86_400_000).toISOString(),
        assigned_to:
          typeof body?.assigned_to === 'string' && body.assigned_to.trim()
            ? body.assigned_to.trim()
            : ctx.userId,
        created_by: ctx.userId,
        escalated: false,
        contact_id: typeof body?.contact_id === 'string' && body.contact_id ? body.contact_id : null,
        company_id: typeof body?.company_id === 'string' && body.company_id ? body.company_id : null,
        lead_id: typeof body?.lead_id === 'string' && body.lead_id ? body.lead_id : null,
        deal_id: typeof body?.deal_id === 'string' && body.deal_id ? body.deal_id : null,
        conversation_id:
          typeof body?.conversation_id === 'string' && body.conversation_id
            ? body.conversation_id
            : null,
        campaign_id: typeof body?.campaign_id === 'string' && body.campaign_id ? body.campaign_id : null,
        requirement_id:
          typeof body?.requirement_id === 'string' && body.requirement_id
            ? body.requirement_id
            : null,
        opportunity_id:
          typeof body?.opportunity_id === 'string' && body.opportunity_id
            ? body.opportunity_id
            : null,
        after_sales_id:
          typeof body?.after_sales_id === 'string' && body.after_sales_id
            ? body.after_sales_id
            : null,
      })
      .select('*, contact:contacts(id, name, phone, primary_channel), lead:leads(id, name, company, score)')
      .single();
    if (error) throw error;

    await recordAuditLog(db, {
      accountId: ctx.account.id,
      actorUserId: ctx.userId,
      actorRole: ctx.role,
      action: 'task.created',
      entityType: 'task',
      entityId: String(data.id),
      summary: `Created ${priority} task "${title}"`,
    });

    return NextResponse.json({ data }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
