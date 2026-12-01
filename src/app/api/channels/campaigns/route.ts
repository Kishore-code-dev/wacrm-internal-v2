import { NextResponse } from 'next/server';
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import { recordAuditLog } from '@/lib/audit';

export async function GET() {
  try {
    const ctx = await getCurrentAccount();
    const { data, error } = await supabaseAdmin()
      .from('campaigns')
      .select('*')
      .eq('account_id', ctx.account.id)
      .order('created_at', { ascending: false })
      .limit(50);
    if (error) throw error;
    return NextResponse.json({ data: data ?? [] });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(request: Request) {
  try {
    const ctx = await requireRole('agent');
    const body = await request.json().catch(() => null);
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    if (!name) {
      return NextResponse.json({ error: 'Campaign name is required' }, { status: 400 });
    }
    const channel =
      body?.channel === 'whatsapp' || body?.channel === 'instagram' || body?.channel === 'facebook'
        ? body.channel
        : 'whatsapp';
    const status = typeof body?.status === 'string' ? body.status : 'draft';
    const contentText =
      typeof body?.content_text === 'string' ? body.content_text.trim() || null : null;

    if (status !== 'draft' && !contentText) {
      return NextResponse.json(
        { error: `Campaign copy/template content is required before setting status to ${status}` },
        { status: 400 },
      );
    }

    const db = supabaseAdmin();
    if (status === 'active' || status === 'scheduled') {
      const { data: conn } = await db
        .from('channel_connections')
        .select('status')
        .eq('account_id', ctx.account.id)
        .eq('channel', channel)
        .limit(1)
        .maybeSingle();
      if (conn && conn.status !== 'connected') {
        return NextResponse.json(
          { error: `Cannot activate ${channel} campaign while the ${channel} channel is ${conn.status}.` },
          { status: 400 },
        );
      }
    }
    const { data, error } = await db
      .from('campaigns')
      .insert({
        account_id: ctx.account.id,
        name,
        channel,
        status: typeof body?.status === 'string' ? body.status : 'draft',
        objective: typeof body?.objective === 'string' ? body.objective.trim() || null : null,
        audience_segment_id:
          typeof body?.audience_segment_id === 'string' && body.audience_segment_id
            ? body.audience_segment_id
            : null,
        audience_count: Number.isFinite(Number(body?.audience_count)) ? Number(body.audience_count) : 0,
        content_text: typeof body?.content_text === 'string' ? body.content_text.trim() || null : null,
        approval_status: body?.status === 'pending_approval' ? 'pending' : 'not_requested',
        budget_usd: Number.isFinite(Number(body?.budget_usd)) ? Number(body.budget_usd) : 0,
        spent_usd: 0,
        leads_count: 0,
        qualified_enquiries: 0,
        conversions: 0,
        attributed_revenue: 0,
        start_date: typeof body?.start_date === 'string' && body.start_date ? body.start_date : null,
        end_date: typeof body?.end_date === 'string' && body.end_date ? body.end_date : null,
      })
      .select('*')
      .single();
    if (error) throw error;

    await recordAuditLog(db, {
      accountId: ctx.account.id,
      actorUserId: ctx.userId,
      actorRole: ctx.role,
      action: 'campaign.created',
      entityType: 'campaign',
      entityId: String(data.id),
      summary: `Created ${channel} campaign "${name}"`,
    });

    return NextResponse.json({ data }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
