import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import { computeProductAvailability } from '@/lib/requirements/matcher';
import { sendMessageToConversation, SendMessageError } from '@/lib/whatsapp/send-message';
import { recordAuditLog } from '@/lib/audit';
import type { Product, RecoveryOpportunity } from '@/types';

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const ctx = await requireRole('agent');
    const { id } = await context.params;
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid action payload' }, { status: 400 });
    }

    const action = typeof body.action === 'string' ? body.action : '';
    const db = supabaseAdmin();
    const { data: existing, error: fetchErr } = await db
      .from('recovery_opportunities')
      .select('*, contact:contacts(*), requirement:customer_requirements(*), product:products(*)')
      .eq('id', id)
      .eq('account_id', ctx.account.id)
      .maybeSingle();

    if (fetchErr) throw fetchErr;
    if (!existing) {
      return NextResponse.json({ error: 'Recovery opportunity not found' }, { status: 404 });
    }

    const opp = existing as RecoveryOpportunity;
    const now = new Date().toISOString();

    // Live inventory verification before approving, sending, or converting
    const { data: liveProductRow } = await db
      .from('products')
      .select('*')
      .eq('id', opp.product_id)
      .eq('account_id', ctx.account.id)
      .maybeSingle();

    const liveProduct = (liveProductRow ?? opp.product) as Product | null;
    const liveAvail = liveProduct
      ? computeProductAvailability(liveProduct)
      : { availableQty: 0, status: 'out_of_stock' as const };
    const neededQty = Math.max(1, Number(opp.requirement?.quantity ?? 1));

    if (action === 'approve' || action === 'verify' || action === 'send_reply' || action === 'convert') {
      if (opp.status === 'converted' && action === 'convert') {
        return NextResponse.json(
          { error: 'Recovery opportunity has already been converted into a deal.' },
          { status: 409 },
        );
      }
      if (!liveProduct || liveAvail.status === 'discontinued' || liveAvail.availableQty < neededQty) {
        return NextResponse.json(
          {
            error: `Live inventory check failed: ${liveProduct?.name || 'Product'} currently has ${liveAvail.availableQty} available units (${neededQty} required).`,
            code: 'insufficient_inventory',
            availableQty: liveAvail.availableQty,
          },
          { status: 409 },
        );
      }
    }

    const updates: Record<string, unknown> = {
      inventory_verified_at: now,
      inventory_available_qty: liveAvail.availableQty,
    };

    if (typeof body.prepared_message === 'string') {
      updates.prepared_message = body.prepared_message.trim();
    }

    let createdDealId: string | null = opp.converted_deal_id ?? null;
    let sentMessageId: string | null = null;

    if (action === 'verify' || action === 'approve') {
      updates.status = 'approved';
      updates.approved_by = ctx.userId;
      updates.approved_at = now;
    } else if (action === 'prepare_message') {
      if (!updates.prepared_message) {
        return NextResponse.json({ error: 'Prepared message text is required' }, { status: 400 });
      }
    } else if (action === 'send_reply') {
      const textToSend =
        (typeof body.prepared_message === 'string' ? body.prepared_message.trim() : '') ||
        opp.prepared_message?.trim() ||
        '';
      if (!textToSend) {
        return NextResponse.json({ error: 'Reply message text cannot be empty' }, { status: 400 });
      }
      if (!opp.conversation_id) {
        return NextResponse.json(
          { error: 'No linked Inbox conversation for this customer. Create or open a conversation first.' },
          { status: 400 },
        );
      }
      try {
        const res = await sendMessageToConversation(db as never, ctx.account.id, {
          conversationId: opp.conversation_id,
          messageType: 'text',
          contentText: textToSend,
          senderId: ctx.userId,
        });
        sentMessageId = res.messageId;
      } catch (err) {
        if (err instanceof SendMessageError) {
          return NextResponse.json({ error: err.message }, { status: err.status });
        }
        throw err;
      }
      updates.prepared_message = textToSend;
      updates.status = 'contacted';
      updates.approved_by = opp.approved_by ?? ctx.userId;
      updates.approved_at = opp.approved_at ?? now;
      updates.contacted_at = now;

      if (opp.requirement_id) {
        await db
          .from('customer_requirements')
          .update({ status: 'reengagement_recommended' })
          .eq('id', opp.requirement_id)
          .eq('account_id', ctx.account.id);
      }
    } else if (action === 'convert') {
      const [{ data: pipelines }, { data: stages }] = await Promise.all([
        db.from('pipelines').select('id').eq('account_id', ctx.account.id).limit(1),
        db.from('pipeline_stages').select('id, position').order('position', { ascending: true }).limit(4),
      ]);
      const pipelineId = pipelines?.[0]?.id ? String(pipelines[0].id) : 'pipeline-1';
      const wonStage = stages?.[stages.length - 1]?.id ? String(stages[stages.length - 1].id) : 'stage-3';
      const dealValue = Number.isFinite(Number(body.deal_value_usd))
        ? Number(body.deal_value_usd)
        : Number(opp.estimated_value_usd || liveProduct?.price_usd || 0);

      const { data: deal, error: dErr } = await db
        .from('deals')
        .insert({
          account_id: ctx.account.id,
          user_id: ctx.userId,
          pipeline_id: pipelineId,
          stage_id: wonStage,
          contact_id: opp.contact_id,
          conversation_id: opp.conversation_id ?? undefined,
          assigned_to: opp.assigned_to || ctx.userId,
          title:
            typeof body.deal_title === 'string' && body.deal_title.trim()
              ? body.deal_title.trim()
              : `${opp.contact?.name || 'Customer'} — ${liveProduct?.name || 'Recovered Order'}`,
          value: dealValue,
          currency: liveProduct?.currency || 'INR',
          status: 'won',
          notes: `Recovered from demand "${opp.requirement?.title || opp.requirement_id}" (${opp.match_type.replace('_', ' ')}).`,
        })
        .select('id')
        .single();
      if (dErr) throw dErr;
      createdDealId = String(deal.id);

      // Deduct stock on conversion
      if (liveProduct) {
        const nextStock = Math.max(0, liveProduct.stock_qty - neededQty);
        const nextReserved = Math.min(nextStock, liveProduct.reserved_qty);
        const nextAvail = computeProductAvailability({
          stock_qty: nextStock,
          reserved_qty: nextReserved,
          availability_status: nextStock > 0 ? 'in_stock' : 'out_of_stock',
        });
        await db
          .from('products')
          .update({
            stock_qty: nextStock,
            reserved_qty: nextReserved,
            available_qty: nextAvail.availableQty,
            availability_status: nextAvail.status,
          })
          .eq('id', liveProduct.id)
          .eq('account_id', ctx.account.id);
      }

      if (opp.requirement_id) {
        const prevHist = Array.isArray(opp.requirement?.audit_history)
          ? opp.requirement.audit_history
          : [];
        await db
          .from('customer_requirements')
          .update({
            status: 'converted',
            audit_history: [
              ...prevHist,
              {
                id: `raud-${Date.now()}`,
                action: 'converted_to_deal',
                actor_user_id: ctx.userId,
                actor_name: 'Employee',
                previous_value: opp.requirement?.status ?? null,
                new_value: 'converted',
                note: `Converted via recovery opportunity (${liveProduct?.name}) -> Deal ${createdDealId}`,
                created_at: now,
              },
            ],
          })
          .eq('id', opp.requirement_id)
          .eq('account_id', ctx.account.id);
      }

      updates.status = 'converted';
      updates.converted_deal_id = createdDealId;
      updates.estimated_value_usd = dealValue;
    } else if (action === 'reject') {
      updates.status = 'rejected';
      updates.lost_reason = typeof body.reason === 'string' ? body.reason.trim() || null : null;
    } else if (action === 'mark_lost') {
      const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
      if (!reason) {
        return NextResponse.json({ error: 'Lost reason is required' }, { status: 400 });
      }
      updates.status = 'lost';
      updates.lost_reason = reason;
      if (opp.requirement_id) {
        await db
          .from('customer_requirements')
          .update({ status: 'lost', reason_unavailable: reason })
          .eq('id', opp.requirement_id)
          .eq('account_id', ctx.account.id);
      }
    } else if (action === 'reopen') {
      updates.status = 'ready_to_contact';
      updates.lost_reason = null;
    } else {
      return NextResponse.json({ error: `Unsupported action "${action}"` }, { status: 400 });
    }

    const { data: updated, error: updErr } = await db
      .from('recovery_opportunities')
      .update(updates)
      .eq('id', id)
      .eq('account_id', ctx.account.id)
      .select('*, contact:contacts(*), requirement:customer_requirements(*), product:products(*)')
      .single();

    if (updErr) throw updErr;

    await recordAuditLog(db, {
      accountId: ctx.account.id,
      actorUserId: ctx.userId,
      actorRole: ctx.role,
      action: `recovery.${action}`,
      entityType: 'recovery_opportunity',
      entityId: id,
      summary: `${action} recovery opportunity for ${opp.contact?.name || opp.contact_id} (${opp.product?.name || opp.product_id})`,
      metadata: { createdDealId, sentMessageId },
    });

    return NextResponse.json({
      data: updated,
      dealId: createdDealId,
      messageId: sentMessageId,
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
