import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import { evaluateLeadScore } from '@/lib/workforce/scoring';
import { normalizePhone } from '@/lib/whatsapp/phone-utils';
import { recordAuditLog } from '@/lib/audit';
import type { LeadScoringRule } from '@/types';

export async function POST(request: Request) {
  try {
    const ctx = await requireRole('agent');
    const body = await request.json().catch(() => null);

    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    const email = typeof body?.email === 'string' ? body.email.trim() || null : null;
    const phone = typeof body?.phone === 'string' ? body.phone.trim() || null : null;
    const company = typeof body?.company === 'string' ? body.company.trim() || null : null;
    const sourcePlatform =
      typeof body?.source_platform === 'string' && body.source_platform.trim()
        ? body.source_platform.trim().toLowerCase()
        : 'website';
    const source =
      typeof body?.source === 'string' && body.source.trim()
        ? body.source.trim()
        : sourcePlatform === 'facebook'
          ? 'facebook_lead_ad'
          : sourcePlatform === 'landing_page'
            ? 'landing_page_enquiry'
            : 'website_enquiry';
    const externalEventId =
      typeof body?.external_event_id === 'string' && body.external_event_id.trim()
        ? body.external_event_id.trim()
        : null;
    const notes = typeof body?.notes === 'string' ? body.notes.trim() || null : null;
    const enquiryDetails =
      body?.enquiry_details && typeof body.enquiry_details === 'object'
        ? body.enquiry_details
        : {
            page_url: typeof body?.page_url === 'string' ? body.page_url.trim() || null : null,
            campaign: typeof body?.campaign === 'string' ? body.campaign.trim() || null : null,
            message: typeof body?.message === 'string' ? body.message.trim() || null : null,
          };

    if (!name && !email && !phone) {
      return NextResponse.json(
        { error: 'At least a name, email, or phone number is required for an enquiry' },
        { status: 400 },
      );
    }

    const db = supabaseAdmin();

    if (externalEventId) {
      const { data: existingLead } = await db
        .from('leads')
        .select('*')
        .eq('account_id', ctx.account.id)
        .eq('external_event_id', externalEventId)
        .limit(1)
        .maybeSingle();
      if (existingLead) {
        return NextResponse.json({ data: existingLead, deduped: true });
      }
    }

    // Match or create unified contact
    let contactId: string | null = null;
    const phoneNorm = normalizePhone(phone ?? '');
    if (phoneNorm) {
      const { data: byPhone } = await db
        .from('contacts')
        .select('id')
        .eq('account_id', ctx.account.id)
        .eq('phone_normalized', phoneNorm)
        .is('archived_at', null)
        .limit(1)
        .maybeSingle();
      if (byPhone?.id) contactId = String(byPhone.id);
    }
    if (!contactId && email) {
      const { data: byEmail } = await db
        .from('contacts')
        .select('id')
        .eq('account_id', ctx.account.id)
        .ilike('email', email)
        .is('archived_at', null)
        .limit(1)
        .maybeSingle();
      if (byEmail?.id) contactId = String(byEmail.id);
    }

    if (!contactId) {
      const { data: createdContact } = await db
        .from('contacts')
        .insert({
          account_id: ctx.account.id,
          user_id: ctx.userId,
          name: name || email || phone || 'Website Prospect',
          phone: phone ?? '',
          phone_normalized: phoneNorm || '',
          email,
          company,
          primary_channel:
            sourcePlatform === 'instagram' || sourcePlatform === 'facebook'
              ? sourcePlatform
              : 'whatsapp',
          lifecycle_stage: 'lead',
        })
        .select('id')
        .single();
      if (createdContact?.id) contactId = String(createdContact.id);
    }

    const { data: rules } = await db
      .from('lead_scoring_rules')
      .select('*')
      .eq('account_id', ctx.account.id);

    const candidate = {
      name: name || email || phone || 'Website Enquiry',
      company,
      email,
      phone,
      source,
      stage: 'new' as const,
      notes,
    };
    const evalResult = evaluateLeadScore(candidate, (rules ?? []) as LeadScoringRule[]);

    const { data: lead, error } = await db
      .from('leads')
      .insert({
        account_id: ctx.account.id,
        user_id: ctx.userId,
        contact_id: contactId,
        ...candidate,
        source_platform: sourcePlatform,
        connected_account_id:
          typeof body?.connected_account_id === 'string' ? body.connected_account_id : null,
        enquiry_details: enquiryDetails,
        external_event_id: externalEventId,
        score: evalResult.score,
        score_reasons: evalResult.reasons,
        qualification_summary:
          (enquiryDetails as Record<string, unknown>)?.message
            ? String((enquiryDetails as Record<string, unknown>).message)
            : `Captured via ${sourcePlatform} enquiry form.`,
        tags: [sourcePlatform === 'landing_page' ? 'Landing Page' : `${sourcePlatform} Enquiry`],
        ai_generated: false,
      })
      .select('*')
      .single();

    if (error) throw error;

    await db.from('notifications').insert({
      account_id: ctx.account.id,
      user_id: ctx.userId,
      contact_id: contactId,
      type: 'conversation_assigned',
      title: `New ${sourcePlatform} enquiry`,
      body: `${candidate.name}${company ? ` (${company})` : ''} submitted an enquiry`,
      read: false,
    });

    await recordAuditLog(db, {
      accountId: ctx.account.id,
      actorUserId: ctx.userId,
      actorRole: ctx.role,
      action: 'lead.enquiry_captured',
      entityType: 'lead',
      entityId: String(lead.id),
      summary: `Captured ${sourcePlatform} enquiry for "${candidate.name}"`,
    });

    return NextResponse.json({ data: lead, contactId }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
