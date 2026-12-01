import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import { recordAuditLog } from '@/lib/audit';

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const ctx = await requireRole('agent');
    const { id } = await context.params;
    const body = await request.json().catch(() => null);
    const action = typeof body?.action === 'string' ? body.action : '';

    if (!['approve', 'apply', 'reject', 'dismiss', 'edit', 'report_incorrect'].includes(action)) {
      return NextResponse.json({ error: 'Invalid recommendation action' }, { status: 400 });
    }
    if (action === 'approve' || action === 'reject') {
      await requireRole('admin');
    }

    const db = supabaseAdmin();
    const { data: rec, error: recErr } = await db
      .from('ai_recommendations')
      .select('*')
      .eq('id', id)
      .eq('account_id', ctx.account.id)
      .maybeSingle();
    if (recErr) throw recErr;
    if (!rec) {
      return NextResponse.json({ error: 'Recommendation not found' }, { status: 404 });
    }

    const editedSummary =
      typeof body?.summary === 'string' && body.summary.trim() ? body.summary.trim() : rec.summary;
    const editedPayload =
      body?.suggested_payload && typeof body.suggested_payload === 'object'
        ? body.suggested_payload
        : rec.suggested_payload;

    let executedNote = '';
    if (action === 'approve' || action === 'apply') {
      const payload = (editedPayload ?? {}) as Record<string, unknown>;
      if (rec.suggested_action_type === 'assign_lead_and_task' && payload.lead_id) {
        await db
          .from('leads')
          .update({
            assigned_to: String(payload.assign_to || ctx.userId),
            stage: 'assigned',
          })
          .eq('id', String(payload.lead_id))
          .eq('account_id', ctx.account.id);
        await db.from('tasks').insert({
          account_id: ctx.account.id,
          title: String(payload.task_title || rec.title),
          description: editedSummary,
          status: 'open',
          priority: 'high',
          due_at: new Date(Date.now() + 4 * 3600_000).toISOString(),
          assigned_to: String(payload.assign_to || ctx.userId),
          created_by: ctx.userId,
          lead_id: String(payload.lead_id),
        });
        executedNote = 'Assigned lead and created follow-up task.';
      } else if (rec.suggested_action_type === 'create_followup_task') {
        await db.from('tasks').insert({
          account_id: ctx.account.id,
          title: String(payload.task_title || rec.title),
          description: editedSummary,
          status: 'open',
          priority: 'urgent',
          due_at: new Date(Date.now() + 2 * 3600_000).toISOString(),
          assigned_to: ctx.userId,
          created_by: ctx.userId,
          contact_id: payload.contact_id ? String(payload.contact_id) : null,
          deal_id: payload.deal_id ? String(payload.deal_id) : null,
        });
        executedNote = 'Created urgent follow-up task.';
      }
    }

    const nextStatus =
      action === 'edit'
        ? rec.status
        : action === 'approve'
          ? 'approved'
          : action === 'apply'
            ? 'applied'
            : action === 'reject'
              ? 'rejected'
              : action === 'report_incorrect'
                ? 'reported_incorrect'
                : 'dismissed';

    const updatePayload: Record<string, unknown> = {
      status: nextStatus,
      summary: editedSummary,
      suggested_payload: editedPayload,
      acted_by: ctx.userId,
      acted_at: new Date().toISOString(),
    };
    if (typeof body?.feedback_note === 'string') {
      updatePayload.feedback_note = body.feedback_note.trim() || null;
    }

    const { data: updated, error: updErr } = await db
      .from('ai_recommendations')
      .update(updatePayload)
      .eq('id', id)
      .eq('account_id', ctx.account.id)
      .select('*')
      .single();
    if (updErr) throw updErr;

    await recordAuditLog(db, {
      accountId: ctx.account.id,
      actorUserId: ctx.userId,
      actorRole: ctx.role,
      action: `ai_recommendation.${action}`,
      entityType: 'ai_recommendation',
      entityId: id,
      summary: `${action} recommendation "${rec.title}"${executedNote ? ` — ${executedNote}` : ''}`,
    });

    return NextResponse.json({ data: updated, executedNote });
  } catch (err) {
    return toErrorResponse(err);
  }
}
