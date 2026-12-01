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
      .from('tasks')
      .select('*')
      .eq('id', id)
      .eq('account_id', ctx.account.id)
      .maybeSingle();
    if (!existing) {
      return NextResponse.json({ error: 'Task not found' }, { status: 404 });
    }

    const patch: Record<string, unknown> = {};
    const action = typeof body.action === 'string' ? body.action : null;

    if (action === 'complete') {
      patch.status = 'completed';
      patch.completed_at = new Date().toISOString();
    } else if (action === 'reopen') {
      patch.status = 'open';
      patch.completed_at = null;
    } else if (action === 'cancel') {
      patch.status = 'cancelled';
    } else if (action === 'snooze') {
      const hours = Number.isFinite(Number(body.hours)) ? Number(body.hours) : 24;
      patch.status = 'snoozed';
      patch.snoozed_until = new Date(Date.now() + hours * 3600_000).toISOString();
    } else if (action === 'escalate') {
      patch.escalated = true;
      patch.escalated_at = new Date().toISOString();
      patch.priority = 'urgent';
    }

    if (typeof body.title === 'string' && body.title.trim()) patch.title = body.title.trim();
    if ('description' in body) patch.description = body.description ?? null;
    if (
      body.status === 'open' ||
      body.status === 'in_progress' ||
      body.status === 'snoozed' ||
      body.status === 'completed' ||
      body.status === 'cancelled'
    ) {
      patch.status = body.status;
    }
    if (
      body.priority === 'low' ||
      body.priority === 'medium' ||
      body.priority === 'high' ||
      body.priority === 'urgent'
    ) {
      patch.priority = body.priority;
    }
    if ('due_at' in body) patch.due_at = body.due_at ?? null;
    if ('assigned_to' in body) patch.assigned_to = body.assigned_to ?? null;
    if ('ai_followup_draft' in body) patch.ai_followup_draft = body.ai_followup_draft ?? null;

    const { data, error } = await db
      .from('tasks')
      .update(patch)
      .eq('id', id)
      .eq('account_id', ctx.account.id)
      .select('*, contact:contacts(id, name, phone, primary_channel), lead:leads(id, name, company, score)')
      .single();
    if (error) throw error;

    await recordAuditLog(db, {
      accountId: ctx.account.id,
      actorUserId: ctx.userId,
      actorRole: ctx.role,
      action: action ? `task.${action}` : 'task.updated',
      entityType: 'task',
      entityId: id,
      summary: `${action ? action : 'updated'} task "${data.title}"`,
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
      .from('tasks')
      .delete()
      .eq('id', id)
      .eq('account_id', ctx.account.id)
      .select('id, title')
      .maybeSingle();
    if (error) throw error;
    if (!data) return NextResponse.json({ error: 'Task not found' }, { status: 404 });

    return NextResponse.json({ deleted: true });
  } catch (err) {
    return toErrorResponse(err);
  }
}
