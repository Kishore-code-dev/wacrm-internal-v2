import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import { recordAuditLog } from '@/lib/audit';

export async function POST(request: Request) {
  try {
    const ctx = await requireRole('agent');
    const body = await request.json().catch(() => null);
    const taskId = typeof body?.task_id === 'string' ? body.task_id : '';
    const note = typeof body?.feedback_note === 'string' ? body.feedback_note.trim() : '';
    if (!taskId) {
      return NextResponse.json({ error: 'task_id is required' }, { status: 400 });
    }

    const db = supabaseAdmin();
    const { data, error } = await db
      .from('ai_workforce_tasks')
      .update({
        reported_incorrect: body?.reported_incorrect !== false,
        feedback_note: note || 'Flagged as inaccurate by operator',
      })
      .eq('id', taskId)
      .eq('account_id', ctx.account.id)
      .select('*')
      .maybeSingle();

    if (error) throw error;
    if (!data) {
      return NextResponse.json({ error: 'AI Workforce execution record not found' }, { status: 404 });
    }

    await recordAuditLog(db, {
      accountId: ctx.account.id,
      actorUserId: ctx.userId,
      actorRole: ctx.role,
      action: 'ai_workforce.reported_incorrect',
      entityType: 'ai_workforce_task',
      entityId: taskId,
      summary: `Flagged AI Workforce output "${data.intent}" as incorrect${note ? `: ${note}` : ''}`,
    });

    return NextResponse.json({ data });
  } catch (err) {
    return toErrorResponse(err);
  }
}
