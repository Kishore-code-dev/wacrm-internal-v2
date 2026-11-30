import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import { analyzeConversationAndStoreLeadSignal } from '@/lib/leads/store';
import { isSupportedChannel } from '@/lib/channels/registry';

export async function POST(request: Request) {
  try {
    const ctx = await requireRole('agent');
    const body = await request.json().catch(() => null);

    const existingConversationId =
      typeof body?.conversation_id === 'string' && body.conversation_id.trim()
        ? body.conversation_id.trim()
        : null;

    const rawChannel = typeof body?.channel === 'string' ? body.channel : 'instagram';
    let channel = isSupportedChannel(rawChannel) ? rawChannel : 'instagram';
    const rawText =
      typeof body?.message === 'string' && body.message.trim()
        ? body.message.trim()
        : typeof body?.text === 'string' && body.text.trim()
          ? body.text.trim()
          : '';
    const text =
      rawText || 'Hi! Saw your Meta campaign—can you send pricing and book a demo?';

    const db = supabaseAdmin();
    const nowIso = new Date().toISOString();

    let contactId: string;
    let contactName: string | null = null;
    let conversationId: string;

    if (existingConversationId) {
      const { data: existingConv, error: existingErr } = await db
        .from('conversations')
        .select('id, contact_id, channel, unread_count, status, contact:contacts(id, name)')
        .eq('id', existingConversationId)
        .eq('account_id', ctx.account.id)
        .maybeSingle();

      if (existingErr || !existingConv) {
        return NextResponse.json({ error: 'Conversation not found' }, { status: 404 });
      }

      conversationId = String(existingConv.id);
      contactId = String(existingConv.contact_id);
      channel =
        typeof existingConv.channel === 'string' && isSupportedChannel(existingConv.channel)
          ? existingConv.channel
          : channel;
      const contactObj = existingConv.contact as { id?: string; name?: string | null } | null;
      contactName = contactObj?.name ?? null;

      await db
        .from('conversations')
        .update({
          last_message_text: text,
          last_message_at: nowIso,
          last_inbound_at: nowIso,
          unread_count: Number(existingConv.unread_count ?? 0) + 1,
          status: 'open',
          closed_at: null,
          updated_at: nowIso,
        })
        .eq('id', conversationId);
    } else {
      const senderName =
        typeof body?.senderName === 'string' && body.senderName.trim()
          ? body.senderName.trim()
          : `${channel.toUpperCase()} Prospect`;
      const senderHandle =
        typeof body?.senderHandle === 'string' && body.senderHandle.trim()
          ? body.senderHandle.trim()
          : `${channel}-sim-${Date.now().toString().slice(-5)}`;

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

      contactId = String(contact.id);
      contactName = contact.name ?? senderName;

      const { data: conv, error: convErr } = await db
        .from('conversations')
        .insert({
          account_id: ctx.account.id,
          user_id: ctx.userId,
          contact_id: contactId,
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
      conversationId = String(conv.id);
    }

    const { data: inboundMsg, error: msgErr } = await db
      .from('messages')
      .insert({
        conversation_id: conversationId,
        channel,
        sender_type: 'customer',
        content_type: 'text',
        content_text: text,
        message_id: `sim.${channel}.${Date.now()}.${Math.random().toString(36).slice(2, 6)}`,
        status: 'delivered',
        created_at: nowIso,
      })
      .select('*')
      .single();
    if (msgErr) throw msgErr;

    const { analysis } = await analyzeConversationAndStoreLeadSignal({
      accountId: ctx.account.id,
      contactId,
      conversationId,
      sourceMessageId: inboundMsg?.id ? String(inboundMsg.id) : null,
      fallbackText: text,
      channel,
      contactName,
      createdBy: ctx.userId,
    });

    return NextResponse.json({
      ok: true,
      channel,
      contactId,
      conversationId,
      message: inboundMsg,
      lead: analysis,
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
