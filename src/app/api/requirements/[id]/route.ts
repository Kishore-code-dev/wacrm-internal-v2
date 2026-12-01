import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import { isValidRequirementStatus } from '@/lib/requirements/matcher';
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
      return NextResponse.json({ error: 'Invalid requirement update payload' }, { status: 400 });
    }

    const db = supabaseAdmin();
    const { data: existing, error: fetchErr } = await db
      .from('customer_requirements')
      .select('*')
      .eq('id', id)
      .eq('account_id', ctx.account.id)
      .maybeSingle();

    if (fetchErr) throw fetchErr;
    if (!existing) {
      return NextResponse.json({ error: 'Requirement not found' }, { status: 404 });
    }

    const now = new Date().toISOString();
    const action = typeof body.action === 'string' ? body.action : 'edit';
    const updates: Record<string, unknown> = {};
    const auditEntries = Array.isArray(existing.audit_history) ? [...existing.audit_history] : [];

    if (action === 'verify') {
      updates.memory_source = 'employee_verified';
      updates.confidence = 1;
      updates.verified_by = ctx.userId;
      updates.verified_at = now;
      if (existing.status === 'detected' || existing.status === 'pending_verification') {
        updates.status = isValidRequirementStatus(body.status) ? body.status : 'qualified';
      }
      auditEntries.push({
        id: `raud-${Date.now()}`,
        action: 'verified',
        actor_user_id: ctx.userId,
        actor_name: 'Verified Employee',
        previous_value: `${existing.memory_source} (${existing.status})`,
        new_value: `employee_verified (${String(updates.status ?? existing.status)})`,
        note: typeof body.note === 'string' ? body.note : 'Verified by employee',
        created_at: now,
      });
    } else if (action === 'reopen') {
      updates.status = isValidRequirementStatus(body.status) ? body.status : 'waiting_for_stock';
      auditEntries.push({
        id: `raud-${Date.now()}`,
        action: 'reopened',
        actor_user_id: ctx.userId,
        actor_name: 'CRM Member',
        previous_value: String(existing.status),
        new_value: String(updates.status),
        note: typeof body.note === 'string' ? body.note : 'Reopened requirement',
        created_at: now,
      });
    } else {
      if ('title' in body && typeof body.title === 'string' && body.title.trim()) {
        updates.title = body.title.trim();
      }
      if ('product_category' in body && typeof body.product_category === 'string') {
        updates.product_category = body.product_category.trim();
      }
      if ('quantity' in body) {
        updates.quantity = Math.max(1, Math.floor(Number(body.quantity)));
      }
      if ('max_budget_usd' in body) {
        updates.max_budget_usd = body.max_budget_usd === null || body.max_budget_usd === '' ? null : Math.max(0, Number(body.max_budget_usd));
      }
      if ('urgency' in body) updates.urgency = body.urgency;
      if ('assigned_to' in body) updates.assigned_to = body.assigned_to || null;
      if ('reason_unavailable' in body) updates.reason_unavailable = body.reason_unavailable;
      if ('requested_specs' in body && typeof body.requested_specs === 'object') {
        updates.requested_specs = body.requested_specs;
      }
      if ('status' in body && isValidRequirementStatus(body.status)) {
        updates.status = body.status;
      }
      if ('memory_source' in body) {
        updates.memory_source = body.memory_source;
      }
      auditEntries.push({
        id: `raud-${Date.now()}`,
        action: action === 'correct' ? 'corrected' : 'edited',
        actor_user_id: ctx.userId,
        actor_name: 'CRM Member',
        previous_value: `${existing.status} · ${existing.title}`,
        new_value: `${String(updates.status ?? existing.status)} · ${String(updates.title ?? existing.title)}`,
        note: typeof body.note === 'string' ? body.note : 'Requirement updated',
        created_at: now,
      });
    }

    updates.audit_history = auditEntries;

    const { data, error } = await db
      .from('customer_requirements')
      .update(updates)
      .eq('id', id)
      .eq('account_id', ctx.account.id)
      .select('*, contact:contacts(*), company:companies(*), product:products(*)')
      .single();

    if (error) throw error;

    await recordAuditLog(db, {
      accountId: ctx.account.id,
      actorUserId: ctx.userId,
      actorRole: ctx.role,
      action: `requirement.${action}`,
      entityType: 'customer_requirement',
      entityId: id,
      summary: `Requirement "${data.title}" ${action} -> ${data.status}`,
    });

    return NextResponse.json({ data });
  } catch (err) {
    return toErrorResponse(err);
  }
}
