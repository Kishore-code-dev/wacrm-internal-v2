import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import {
  computeProductAvailability,
  matchRequirementsToProduct,
} from '@/lib/requirements/matcher';
import { recordAuditLog } from '@/lib/audit';
import { formatCurrency } from '@/lib/currency';
import type { CustomerRequirement, Product, RecoveryOpportunity } from '@/types';

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const ctx = await requireRole('agent');
    const { id } = await context.params;
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid product update payload' }, { status: 400 });
    }

    const db = supabaseAdmin();
    const { data: existing, error: fetchErr } = await db
      .from('products')
      .select('*')
      .eq('id', id)
      .eq('account_id', ctx.account.id)
      .maybeSingle();

    if (fetchErr) throw fetchErr;
    if (!existing) {
      return NextResponse.json({ error: 'Product not found' }, { status: 404 });
    }

    const prevProd = existing as Product;
    const prevAvailable = computeProductAvailability(prevProd).availableQty;

    const nextStock =
      'stock_qty' in body ? Math.max(0, Math.floor(Number(body.stock_qty))) : prevProd.stock_qty;
    const nextReserved =
      'reserved_qty' in body
        ? Math.max(0, Math.min(nextStock, Math.floor(Number(body.reserved_qty))))
        : Math.min(nextStock, prevProd.reserved_qty);
    const nextPrice =
      'price_usd' in body ? Math.max(0, Number(body.price_usd)) : prevProd.price_usd;

    const avail = computeProductAvailability({
      stock_qty: nextStock,
      reserved_qty: nextReserved,
      availability_status:
        typeof body.availability_status === 'string'
          ? (body.availability_status as Product['availability_status'])
          : nextStock > 0
            ? 'in_stock'
            : prevProd.availability_status,
    });

    const now = new Date().toISOString();
    const updates: Record<string, unknown> = {
      stock_qty: nextStock,
      reserved_qty: nextReserved,
      available_qty: avail.availableQty,
      availability_status: avail.status,
      price_usd: nextPrice,
    };
    if (typeof body.name === 'string' && body.name.trim()) updates.name = body.name.trim();
    if (typeof body.supplier_name === 'string') updates.supplier_name = body.supplier_name.trim() || null;
    if ('lead_time_days' in body) updates.lead_time_days = Number(body.lead_time_days);
    if (prevAvailable === 0 && avail.availableQty > 0) {
      updates.restocked_at = now;
    }

    const { data: updatedProduct, error: updErr } = await db
      .from('products')
      .update(updates)
      .eq('id', id)
      .eq('account_id', ctx.account.id)
      .select('*')
      .single();

    if (updErr) throw updErr;

    const prod = updatedProduct as Product;
    let newlySurfacedOpportunities: RecoveryOpportunity[] = [];

    // Trigger automatic requirement matching when inventory becomes available or price drops
    const restocked = prevAvailable === 0 && avail.availableQty > 0;
    const priceDropped = nextPrice < prevProd.price_usd;
    const forceMatch = Boolean(body.run_matching);

    if (avail.availableQty > 0 && (restocked || priceDropped || forceMatch)) {
      const [reqsRes, oppsRes, autoRes] = await Promise.all([
        db.from('customer_requirements').select('*, contact:contacts(*)').eq('account_id', ctx.account.id),
        db.from('recovery_opportunities').select('*').eq('account_id', ctx.account.id),
        db.from('automations').select('*').eq('account_id', ctx.account.id).eq('is_active', true),
      ]);

      const triggerEvent = restocked
        ? 'inventory_restocked'
        : priceDropped
          ? 'price_updated'
          : 'inventory_revalidated';

      const newOpps = matchRequirementsToProduct({
        product: prod,
        requirements: (reqsRes.data ?? []) as CustomerRequirement[],
        existingOpportunities: (oppsRes.data ?? []) as RecoveryOpportunity[],
        triggerEvent,
        nowIso: now,
      });

      if (newOpps.length > 0) {
        const { data: insertedOpps } = await db
          .from('recovery_opportunities')
          .insert(newOpps)
          .select('*, contact:contacts(*), requirement:customer_requirements(*), product:products(*)');
        newlySurfacedOpportunities = (insertedOpps ?? []) as RecoveryOpportunity[];

        for (const opp of newlySurfacedOpportunities) {
          // Update matched requirement status so intent memory stays synchronized
          const existingReq = (reqsRes.data ?? []).find((r) => r.id === opp.requirement_id);
          const nextHistory = Array.isArray(existingReq?.audit_history)
            ? [
                ...existingReq.audit_history,
                {
                  id: `raud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                  action: 'opportunity_matched',
                  actor_user_id: ctx.userId,
                  actor_name: 'Inventory Matcher',
                  previous_value: existingReq?.status ?? null,
                  new_value: 'matching_opportunity_found',
                  note: opp.match_reason,
                  created_at: now,
                },
              ]
            : [];
          await db
            .from('customer_requirements')
            .update({
              status: 'matching_opportunity_found',
              audit_history: nextHistory,
            })
            .eq('id', opp.requirement_id)
            .eq('account_id', ctx.account.id);

          // Notify assigned employee
          await db.from('notifications').insert({
            account_id: ctx.account.id,
            user_id: opp.assigned_to || ctx.userId,
            actor_user_id: ctx.userId,
            contact_id: opp.contact_id,
            conversation_id: opp.conversation_id ?? undefined,
            type: 'conversation_assigned',
            title: `Recovery Match: ${prod.name}`,
            body: `${opp.contact?.name || 'Customer'} matches (${opp.match_type.replace('_', ' ')}). Ready to approve & reply.`,
            read: false,
            read_at: null,
          });
        }

        // Increment matching restock automation execution log if present
        const restockAuto = (autoRes.data ?? []).find(
          (a) => (a.trigger_config as Record<string, unknown> | undefined)?.event === 'product_restocked',
        );
        if (restockAuto) {
          await db
            .from('automations')
            .update({
              run_count: Number(restockAuto.run_count ?? 0) + 1,
              execution_count: Number(restockAuto.execution_count ?? 0) + 1,
              last_executed_at: now,
            })
            .eq('id', restockAuto.id);
          await db.from('automation_logs').insert({
            account_id: ctx.account.id,
            automation_id: restockAuto.id,
            contact_id: newlySurfacedOpportunities[0]?.contact_id ?? null,
            status: 'success',
            trigger_event: triggerEvent,
            steps_executed: [
              {
                step_id: 'match-reqs',
                step_type: 'condition',
                status: 'success',
                detail: `Matched ${newlySurfacedOpportunities.length} customer requirement(s) for ${prod.name}`,
              },
            ],
            error_message: null,
          });
        }
      }
    }

    await recordAuditLog(db, {
      accountId: ctx.account.id,
      actorUserId: ctx.userId,
      actorRole: ctx.role,
      action: restocked ? 'product.restocked' : 'product.updated',
      entityType: 'product',
      entityId: id,
      summary: `${restocked ? 'Restocked' : 'Updated'} ${prod.name}: ${avail.availableQty} available @ ${formatCurrency(Number(prod.price_usd ?? 0), String(prod.currency || 'INR'))}. Matched ${newlySurfacedOpportunities.length} recovery opportunit${newlySurfacedOpportunities.length === 1 ? 'y' : 'ies'}.`,
    });

    return NextResponse.json({
      data: prod,
      matchedOpportunitiesCount: newlySurfacedOpportunities.length,
      matchedOpportunities: newlySurfacedOpportunities,
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
