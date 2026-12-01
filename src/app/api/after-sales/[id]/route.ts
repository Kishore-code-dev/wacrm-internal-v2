import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import { recordAuditLog } from '@/lib/audit';
import type { AfterSalesRecord } from '@/types';

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const ctx = await requireRole('agent');
    const { id } = await context.params;
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid after-sales payload' }, { status: 400 });
    }

    const db = supabaseAdmin();
    const { data: existing, error: fetchErr } = await db
      .from('after_sales_records')
      .select('*, contact:contacts(*), product:products(*)')
      .eq('id', id)
      .eq('account_id', ctx.account.id)
      .maybeSingle();

    if (fetchErr) throw fetchErr;
    if (!existing) {
      return NextResponse.json({ error: 'After-sales record not found' }, { status: 404 });
    }

    const rec = existing as AfterSalesRecord;
    const now = new Date().toISOString();

    if (body.action === 'create_replacement_requirement') {
      const { data: createdReq, error: reqErr } = await db
        .from('customer_requirements')
        .insert({
          account_id: ctx.account.id,
          contact_id: rec.contact_id,
          company_id: rec.company_id ?? null,
          conversation_id: rec.conversation_id ?? null,
          channel: rec.contact?.primary_channel ?? 'whatsapp',
          product_id: rec.product_id ?? null,
          product_category: rec.product?.category ?? 'Replacement / Upgrade',
          title:
            typeof body.requirement_title === 'string' && body.requirement_title.trim()
              ? body.requirement_title.trim()
              : `Replacement / Upgrade from "${rec.title}"`,
          requested_specs: rec.product?.specs ?? {},
          quantity: 1,
          max_budget_usd: rec.purchase_value_usd ?? null,
          urgency: rec.priority === 'urgent' ? 'high' : 'medium',
          status: 'qualified',
          reason_unavailable: 'Created from after-sales service/replacement flow',
          memory_source: 'employee_verified',
          confidence: 0.96,
          source_quote: rec.description || rec.title,
          verified_by: ctx.userId,
          verified_at: now,
          assigned_to: ctx.userId,
          audit_history: [
            {
              id: `raud-${Date.now()}`,
              action: 'created_from_after_sales',
              actor_user_id: ctx.userId,
              actor_name: 'Employee',
              new_value: 'qualified',
              note: `Created from after-sales record ${rec.id}`,
              created_at: now,
            },
          ],
        })
        .select('*')
        .single();
      if (reqErr) throw reqErr;

      await recordAuditLog(db, {
        accountId: ctx.account.id,
        actorUserId: ctx.userId,
        actorRole: ctx.role,
        action: 'after_sales.replacement_requirement',
        entityType: 'customer_requirement',
        entityId: String(createdReq.id),
        summary: `Created replacement/upgrade requirement from after-sales "${rec.title}"`,
      });

      return NextResponse.json({ requirement: createdReq }, { status: 201 });
    }

    const patch: Record<string, unknown> = {};
    if (typeof body.status === 'string') {
      patch.status = body.status;
      if (body.status === 'resolved' || body.status === 'closed') {
        patch.resolved_at = now;
      }
    }
    if (typeof body.priority === 'string') patch.priority = body.priority;
    if (typeof body.resolution_notes === 'string') patch.resolution_notes = body.resolution_notes.trim() || null;
    if ('csat_score' in body && Number.isFinite(Number(body.csat_score))) {
      patch.csat_score = Math.max(1, Math.min(5, Number(body.csat_score)));
    }
    if (body.action === 'resolve') {
      patch.status = 'resolved';
      patch.resolved_at = now;
      if (typeof body.resolution_notes === 'string') {
        patch.resolution_notes = body.resolution_notes.trim() || 'Resolved by team';
      }
    } else if (body.action === 'renew_warranty') {
      patch.status = 'active';
      patch.warranty_expires_at = new Date(Date.now() + 365 * 86_400_000).toISOString();
    }

    const { data: updated, error: updErr } = await db
      .from('after_sales_records')
      .update(patch)
      .eq('id', id)
      .eq('account_id', ctx.account.id)
      .select('*, contact:contacts(*), product:products(*), company:companies(*)')
      .single();

    if (updErr) throw updErr;

    await recordAuditLog(db, {
      accountId: ctx.account.id,
      actorUserId: ctx.userId,
      actorRole: ctx.role,
      action: 'after_sales.updated',
      entityType: 'after_sales_record',
      entityId: id,
      summary: `Updated after-sales record "${rec.title}" (${patch.status || 'updated'})`,
    });

    return NextResponse.json({ data: updated });
  } catch (err) {
    return toErrorResponse(err);
  }
}
