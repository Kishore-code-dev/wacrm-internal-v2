import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import { recordAuditLog } from '@/lib/audit';

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const ctx = await requireRole('agent');
    const { id } = await context.params;
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid payload' }, { status: 400 });
    }

    const db = supabaseAdmin();
    const { data: existing } = await db
      .from('campaigns')
      .select('*')
      .eq('id', id)
      .eq('account_id', ctx.account.id)
      .maybeSingle();
    if (!existing) {
      return NextResponse.json({ error: 'Campaign not found' }, { status: 404 });
    }

    const action = typeof body.action === 'string' ? body.action : null;
    const patch: Record<string, unknown> = {};

    if (action === 'submit_approval') {
      patch.status = 'pending_approval';
      patch.approval_status = 'pending';
    } else if (action === 'approve') {
      await requireRole('admin');
      patch.approval_status = 'approved';
      patch.approved_by = ctx.userId;
      patch.approved_at = new Date().toISOString();
      patch.status = existing.start_date ? 'scheduled' : 'approved';
    } else if (action === 'reject') {
      await requireRole('admin');
      patch.approval_status = 'rejected';
      patch.status = 'draft';
    } else if (action === 'launch' || action === 'resume') {
      const audienceCount = Number(body.audience_count ?? existing.audience_count ?? 0);
      if (audienceCount <= 0 && !existing.audience_segment_id) {
        return NextResponse.json(
          { error: 'Cannot launch campaign without a target audience segment or contacts.' },
          { status: 400 },
        );
      }
      if (existing.approval_status === 'pending' || existing.approval_status === 'rejected') {
        await requireRole('admin');
        patch.approval_status = 'approved';
        patch.approved_by = ctx.userId;
        patch.approved_at = new Date().toISOString();
      }
      patch.status = 'active';
    } else if (action === 'pause') {
      patch.status = 'paused';
    } else if (action === 'cancel') {
      patch.status = 'cancelled';
    } else if (action === 'complete') {
      patch.status = 'completed';
    }

    if (typeof body.name === 'string' && body.name.trim()) patch.name = body.name.trim();
    if ('objective' in body) patch.objective = body.objective ?? null;
    if ('content_text' in body) patch.content_text = body.content_text ?? null;
    if ('audience_segment_id' in body) patch.audience_segment_id = body.audience_segment_id ?? null;
    if (Number.isFinite(Number(body.audience_count))) patch.audience_count = Number(body.audience_count);
    if (Number.isFinite(Number(body.budget_usd))) patch.budget_usd = Number(body.budget_usd);
    if ('start_date' in body) patch.start_date = body.start_date ?? null;
    if ('end_date' in body) patch.end_date = body.end_date ?? null;

    const { data, error } = await db
      .from('campaigns')
      .update(patch)
      .eq('id', id)
      .eq('account_id', ctx.account.id)
      .select('*')
      .single();
    if (error) throw error;

    await recordAuditLog(db, {
      accountId: ctx.account.id,
      actorUserId: ctx.userId,
      actorRole: ctx.role,
      action: action ? `campaign.${action}` : 'campaign.updated',
      entityType: 'campaign',
      entityId: id,
      summary: `${action ? action : 'updated'} campaign "${data.name}"`,
    });

    return NextResponse.json({ data });
  } catch (err) {
    return toErrorResponse(err);
  }
}
