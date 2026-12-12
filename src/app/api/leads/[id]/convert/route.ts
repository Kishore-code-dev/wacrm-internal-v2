import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import { canConvertLeadToDeal } from '@/lib/requirements/matcher';
import { recordAuditLog } from '@/lib/audit';
import type { Lead } from '@/types';

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const ctx = await requireRole('agent');
    const { id } = await context.params;
    const body = await request.json().catch(() => ({}));
    const createDeal = body?.createDeal !== false;
    const dealValue = Number.isFinite(Number(body?.dealValue)) ? Number(body.dealValue) : 1500;
    const db = supabaseAdmin();

    const { data: lead, error: leadErr } = await db
      .from('leads')
      .select('*')
      .eq('id', id)
      .eq('account_id', ctx.account.id)
      .maybeSingle();
    if (leadErr) throw leadErr;
    if (!lead) return NextResponse.json({ error: 'Lead not found' }, { status: 404 });

    const convCheck = canConvertLeadToDeal(lead as Lead);
    if (!convCheck.allowed) {
      return NextResponse.json(
        { error: convCheck.reason || 'Lead already converted', code: 'already_converted' },
        { status: 409 },
      );
    }

    let contactId = lead.contact_id ? String(lead.contact_id) : null;
    if (!contactId) {
      const { data: contact, error: cErr } = await db
        .from('contacts')
        .insert({
          account_id: ctx.account.id,
          user_id: ctx.userId,
          name: String(lead.name),
          phone: String(lead.phone || ''),
          email: lead.email || null,
          company: lead.company || null,
          primary_channel:
            lead.source === 'instagram' || lead.source === 'facebook' ? lead.source : 'whatsapp',
          owner_user_id: lead.assigned_to || ctx.userId,
          lifecycle_stage: 'opportunity',
        })
        .select('id')
        .single();
      if (cErr) throw cErr;
      contactId = String(contact.id);
    }

    let dealId = lead.deal_id ? String(lead.deal_id) : null;
    if (createDeal && !dealId) {
      const [{ data: pipelines }, { data: stages }] = await Promise.all([
        db.from('pipelines').select('id').eq('account_id', ctx.account.id).limit(1),
        db.from('pipeline_stages').select('id, position').order('position', { ascending: true }).limit(2),
      ]);
      const pipelineId = pipelines?.[0]?.id ? String(pipelines[0].id) : 'pipeline-1';
      const stageId = stages?.[1]?.id
        ? String(stages[1].id)
        : stages?.[0]?.id
          ? String(stages[0].id)
          : 'stage-2';

      const { data: deal, error: dErr } = await db
        .from('deals')
        .insert({
          account_id: ctx.account.id,
          user_id: ctx.userId,
          pipeline_id: pipelineId,
          stage_id: stageId,
          contact_id: contactId,
          assigned_to: lead.assigned_to || ctx.userId,
          title:
            typeof body?.dealTitle === 'string' && body.dealTitle.trim()
              ? body.dealTitle.trim()
              : `${lead.company || lead.name} — Opportunity`,
          value: dealValue,
          currency: lead.currency || 'INR',
          status: 'open',
          notes: lead.notes || lead.qualification_summary || null,
        })
        .select('id')
        .single();
      if (dErr) throw dErr;
      dealId = String(deal.id);
    }

    const now = new Date().toISOString();
    const { data: updatedLead, error: updErr } = await db
      .from('leads')
      .update({
        contact_id: contactId,
        deal_id: dealId,
        stage: lead.stage === 'new' || lead.stage === 'discovered' ? 'qualified' : lead.stage,
        converted_at: now,
      })
      .eq('id', id)
      .eq('account_id', ctx.account.id)
      .select('*')
      .single();
    if (updErr) throw updErr;

    await recordAuditLog(db, {
      accountId: ctx.account.id,
      actorUserId: ctx.userId,
      actorRole: ctx.role,
      action: 'lead.converted',
      entityType: 'lead',
      entityId: id,
      summary: `Converted lead "${lead.name}" to Contact${dealId ? ' + Pipeline Deal' : ''}`,
      metadata: { contactId, dealId },
    });

    return NextResponse.json({
      data: updatedLead,
      contactId,
      dealId,
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
