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
    const action = typeof body?.action === 'string' ? body.action : '';

    const db = supabaseAdmin();
    const { data: existing } = await db
      .from('lead_discovery_jobs')
      .select('*')
      .eq('id', id)
      .eq('account_id', ctx.account.id)
      .maybeSingle();
    if (!existing) {
      return NextResponse.json({ error: 'Discovery job not found' }, { status: 404 });
    }

    let nextStatus = existing.status;
    let notice = existing.notice;
    if (action === 'pause') nextStatus = 'paused';
    else if (action === 'cancel') nextStatus = 'cancelled';
    else if (action === 'resume' || action === 'run') {
      if (!existing.provider_configured) {
        return NextResponse.json(
          {
            error:
              'Cannot run external B2B discovery without an enrichment provider key configured (APOLLO_API_KEY or CLEARBIT_API_KEY).',
          },
          { status: 400 },
        );
      }
      nextStatus = 'running';
      notice = 'Discovery job running.';
    } else {
      return NextResponse.json({ error: 'Unsupported action' }, { status: 400 });
    }

    const { data, error } = await db
      .from('lead_discovery_jobs')
      .update({ status: nextStatus, notice })
      .eq('id', id)
      .eq('account_id', ctx.account.id)
      .select('*')
      .single();
    if (error) throw error;

    await recordAuditLog(db, {
      accountId: ctx.account.id,
      actorUserId: ctx.userId,
      actorRole: ctx.role,
      action: `lead_discovery.${action}`,
      entityType: 'lead_discovery_job',
      entityId: id,
      summary: `${action} lead discovery job "${existing.name}"`,
    });

    return NextResponse.json({ data });
  } catch (err) {
    return toErrorResponse(err);
  }
}
