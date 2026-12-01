import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import { isValidLeadStage } from '@/lib/workforce/scoring';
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
    const { data: existingLead } = await db
      .from('leads')
      .select('id, stage, stage_history')
      .eq('id', id)
      .eq('account_id', ctx.account.id)
      .maybeSingle();

    const patch: Record<string, unknown> = {};
    if (typeof body.name === 'string' && body.name.trim()) patch.name = body.name.trim();
    if ('company' in body) patch.company = body.company ?? null;
    if ('company_id' in body) patch.company_id = body.company_id || null;
    if ('product_id' in body) patch.product_id = body.product_id || null;
    if ('role_title' in body) patch.role_title = body.role_title ?? null;
    if ('email' in body) patch.email = body.email ?? null;
    if ('phone' in body) patch.phone = body.phone ?? null;
    if ('industry' in body) patch.industry = body.industry ?? null;
    if ('location' in body) patch.location = body.location ?? null;
    if ('notes' in body) patch.notes = body.notes ?? null;
    if ('lost_reason' in body) patch.lost_reason = body.lost_reason ?? null;
    if ('assigned_to' in body) patch.assigned_to = body.assigned_to || null;
    if (Array.isArray(body.tags)) patch.tags = body.tags.map(String);
    if (isValidLeadStage(body.stage)) {
      patch.stage = body.stage;
      if (body.stage === 'contacted') {
        patch.last_contacted_at = new Date().toISOString();
      }
      if (existingLead && existingLead.stage !== body.stage) {
        const prevHist = Array.isArray(existingLead.stage_history) ? existingLead.stage_history : [];
        patch.stage_history = [
          ...prevHist,
          { stage: body.stage, changed_at: new Date().toISOString(), changed_by: ctx.userId },
        ];
      }
    }
    if (Number.isFinite(Number(body.score))) {
      patch.score = Math.max(0, Math.min(100, Math.round(Number(body.score))));
    }

    const { data, error } = await db
      .from('leads')
      .update(patch)
      .eq('id', id)
      .eq('account_id', ctx.account.id)
      .select('*')
      .maybeSingle();
    if (error) throw error;
    if (!data) return NextResponse.json({ error: 'Lead not found' }, { status: 404 });

    await recordAuditLog(db, {
      accountId: ctx.account.id,
      actorUserId: ctx.userId,
      actorRole: ctx.role,
      action: 'lead.updated',
      entityType: 'lead',
      entityId: id,
      summary: `Updated lead "${data.name}"${patch.stage ? ` (stage: ${patch.stage})` : ''}`,
    });

    return NextResponse.json({ data });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const ctx = await requireRole('admin');
    const { id } = await context.params;
    const db = supabaseAdmin();
    const { data, error } = await db
      .from('leads')
      .delete()
      .eq('id', id)
      .eq('account_id', ctx.account.id)
      .select('id, name')
      .maybeSingle();
    if (error) throw error;
    if (!data) return NextResponse.json({ error: 'Lead not found' }, { status: 404 });

    await recordAuditLog(db, {
      accountId: ctx.account.id,
      actorUserId: ctx.userId,
      actorRole: ctx.role,
      action: 'lead.deleted',
      entityType: 'lead',
      entityId: id,
      summary: `Deleted lead "${data.name}"`,
    });

    return NextResponse.json({ deleted: true });
  } catch (err) {
    return toErrorResponse(err);
  }
}
