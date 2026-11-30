import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import { classifyLeadIntent } from '@/lib/leads/classify';
import { processLeadSignal } from '@/lib/leads/process';
import { isSupportedChannel } from '@/lib/channels/registry';

export async function POST(request: Request) {
  try {
    const ctx = await requireRole('agent');
    const body = await request.json().catch(() => null);

    const rawChannel = typeof body?.channel === 'string' ? body.channel : 'instagram';
    const channel = isSupportedChannel(rawChannel) ? rawChannel : 'instagram';
    const senderName =
      typeof body?.senderName === 'string' && body.senderName.trim()
        ? body.senderName.trim()
        : `${channel.toUpperCase()} Prospect`;
    const senderHandle =
      typeof body?.senderHandle === 'string' && body.senderHandle.trim()
        ? body.senderHandle.trim()
        : `${channel}-sim-${Date.now().toString().slice(-5)}`;
    const text =
      typeof body?.message === 'string' && body.message.trim()
        ? body.message.trim()
        : 'Hi! Saw your Meta campaign—can you send pricing and book a demo?';

    const db = supabaseAdmin();
    const nowIso = new Date().toISOString();

    const phoneDigits =
      channel === 'whatsapp'
        ? senderHandle.replace(/[^0-9]/g, '') || `1555${Date.now().toString().slice(-7)}`
        : '';

    const { data: contact, error: contactErr } = await db
      .from('contacts')
      .insert({
        account_id: ctx.account.id,
        user_id: ctx.userId,
        name: senderName,
        phone: phoneDigits ? `+${phoneDigits}` : `+1555${Date.now().toString().slice(-7)}`,
        phone_normalized: phoneDigits || `${channel}-${senderHandle}`,
        primary_channel: channel,
        ig_user_id: channel === 'instagram' ? senderHandle : null,
        fb_user_id: channel === 'facebook' ? senderHandle : null,
        company: `${channel.toUpperCase()} Inbound`,
      })
      .select('id, name')
      .single();
    if (contactErr) throw contactErr;

    const { data: conv, error: convErr } = await db
      .from('conversations')
      .insert({
        account_id: ctx.account.id,
        user_id: ctx.userId,
        contact_id: contact.id,
        channel,
        channel_external_id: senderHandle,
        channel_metadata: { simulated: true, source: `${channel}_webhook` },
        status: 'open',
        unread_count: 1,
        last_message_at: nowIso,
        last_inbound_at: nowIso,
        last_message_text: text,
      })
      .select('id')
      .single();
    if (convErr) throw convErr;

    const { data: inboundMsg } = await db
      .from('messages')
      .insert({
        conversation_id: conv.id,
        channel,
        sender_type: 'customer',
        content_type: 'text',
        content_text: text,
        message_id: `sim.${channel}.${Date.now()}`,
        status: 'delivered',
        created_at: nowIso,
      })
      .select('id')
      .maybeSingle();

    const lead = classifyLeadIntent(text);
    await db.from('lead_signals').insert({
      account_id: ctx.account.id,
      contact_id: contact.id,
      conversation_id: conv.id,
      source_message_id: inboundMsg?.id ?? null,
      score: lead.score,
      intent: lead.intent,
      confidence: lead.confidence,
      qualification: { reasons: lead.reasons, source: channel },
      signals: [channel, lead.intent],
      recommended_action: lead.recommendedAction,
      status: lead.score >= 65 ? 'qualified' : 'new',
      created_by: ctx.userId,
      created_at: nowIso,
    });

    await processLeadSignal({
      accountId: ctx.account.id,
      contactId: contact.id,
      conversationId: conv.id,
      intent: lead.intent,
      score: lead.score,
    });

    return NextResponse.json({
      ok: true,
      channel,
      contactId: contact.id,
      conversationId: conv.id,
      lead,
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
