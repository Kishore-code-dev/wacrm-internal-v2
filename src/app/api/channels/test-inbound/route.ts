import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import { analyzeConversationAndStoreLeadSignal } from '@/lib/leads/store';
import { captureLeadFromSocialComment } from '@/lib/leads/comment-lead';
import { isSupportedChannel } from '@/lib/channels/registry';
import { channelDisplayLabel } from '@/lib/notifications/browser-notify';
import { runAutomationsForTrigger } from '@/lib/automations/engine';
import { dispatchInboundToAiReply } from '@/lib/ai/auto-reply';

export async function POST(request: Request) {
  try {
    const ctx = await requireRole('agent');
    const body = await request.json().catch(() => null);
    const kind =
      body?.kind === 'comment' || body?.kind === 'leadgen' ? body.kind : 'message';

    const existingConversationId =
      typeof body?.conversation_id === 'string' && body.conversation_id.trim()
        ? body.conversation_id.trim()
        : null;

    const rawChannel = typeof body?.channel === 'string' ? body.channel : 'whatsapp';
    let channel = isSupportedChannel(rawChannel) ? rawChannel : 'whatsapp';
    if (!existingConversationId && (channel === 'instagram' || channel === 'facebook')) {
      return NextResponse.json(
        { error: 'Instagram DM and Facebook Messenger are disabled. Only WhatsApp simulation is active.' },
        { status: 403 },
      );
    }
    if (kind === 'comment' || kind === 'leadgen') {
      return NextResponse.json(
        { error: 'Instagram and Facebook simulations are disabled. Only WhatsApp is active.' },
        { status: 403 },
      );
    }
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

    if (kind === 'comment') {
      const socialChannel: 'instagram' | 'facebook' =
        channel === 'facebook' ? 'facebook' : 'instagram';
      const authorName =
        typeof body?.senderName === 'string' && body.senderName.trim()
          ? body.senderName.trim()
          : socialChannel === 'instagram'
            ? '@sandbox.prospect'
            : 'Sandbox Page Visitor';
      const extPostId = `sim_post_${Date.now()}`;
      const extCommentId = `sim_cmt_${Date.now()}`;
      const authorExternalId = `sim_author_${Date.now().toString().slice(-5)}`;

      const { data: comment, error } = await db
        .from('social_comments')
        .insert({
          account_id: ctx.account.id,
          channel: socialChannel,
          external_post_id: extPostId,
          external_comment_id: extCommentId,
          author_external_id: authorExternalId,
          author_name: authorName,
          comment_text: text,
          status: 'open',
          created_at: nowIso,
          updated_at: nowIso,
        })
        .select('*')
        .single();

      if (error) throw error;

      const leadResult = await captureLeadFromSocialComment({
        accountId: ctx.account.id,
        userId: ctx.userId,
        channel: socialChannel,
        socialCommentId: comment?.id ? String(comment.id) : null,
        externalCommentId: extCommentId,
        externalPostId: extPostId,
        authorExternalId,
        authorName,
        commentText: text,
      }).catch(() => null);

      if (!leadResult?.captured) {
        try {
          await db.from('notifications').insert({
            account_id: ctx.account.id,
            user_id: ctx.userId,
            type: 'conversation_assigned',
            title: `New ${socialChannel === 'instagram' ? 'Instagram' : 'Facebook'} post comment`,
            body: `${authorName}: ${text.slice(0, 90)}`,
            read: false,
          });
        } catch {
          // Non-blocking notification insert.
        }
      }

      return NextResponse.json({
        ok: true,
        kind: 'comment',
        channel: socialChannel,
        comment,
        lead: leadResult?.lead ?? null,
        leadCaptured: Boolean(leadResult?.captured),
      });
    }

    if (kind === 'leadgen') {
      const senderName =
        typeof body?.senderName === 'string' && body.senderName.trim()
          ? body.senderName.trim()
          : 'Alex Morgan (Lead Ad)';
      const email =
        typeof body?.email === 'string' && body.email.trim()
          ? body.email.trim()
          : `alex.${Date.now().toString().slice(-4)}@example-retail.io`;
      const phone = `+1555${Date.now().toString().slice(-7)}`;

      const { data: contact } = await db
        .from('contacts')
        .insert({
          account_id: ctx.account.id,
          user_id: ctx.userId,
          name: senderName,
          phone,
          phone_normalized: phone.replace(/\D/g, ''),
          email,
          primary_channel: 'facebook',
          fb_profile_name: senderName,
          company: 'Sandbox Lead Ad Co',
        })
        .select('id')
        .single();

      const { data: lead, error } = await db
        .from('leads')
        .insert({
          account_id: ctx.account.id,
          user_id: ctx.userId,
          contact_id: contact?.id ?? null,
          name: senderName,
          company: 'Sandbox Lead Ad Co',
          email,
          phone,
          source: 'facebook_lead_ad',
          source_platform: 'facebook',
          connected_account_id: 'page_1022003344',
          external_event_id: `sim_leadgen_${Date.now()}`,
          enquiry_details: {
            form_id: 'sim_fb_form_1',
            message: text,
          },
          stage: 'new',
          score: 80,
          score_reasons: ['Sandbox Facebook Lead Ad simulation'],
          qualification_summary: text,
          tags: ['Facebook Lead Ad', 'Sandbox'],
        })
        .select('*')
        .single();

      if (error) throw error;

      try {
        await db.from('notifications').insert({
          account_id: ctx.account.id,
          user_id: ctx.userId,
          contact_id: contact?.id ?? null,
          type: 'conversation_assigned',
          title: 'New Facebook Lead Ad captured',
          body: `${senderName} submitted a Facebook Lead Ad form`,
          read: false,
        });
      } catch {
        // Non-blocking notification insert.
      }

      return NextResponse.json({ ok: true, kind: 'leadgen', channel: 'facebook', lead, contactId: contact?.id });
    }

    let contactId: string;
    let contactName: string | null = null;
    let conversationId: string;

    if (existingConversationId) {
      const { data: existingConv, error: existingErr } = await db
        .from('conversations')
        .select('id, contact_id, channel, channel_metadata, unread_count, status, contact:contacts(id, name)')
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
      if (channel === 'instagram' || channel === 'facebook') {
        return NextResponse.json(
          { error: 'Instagram DM and Facebook Messenger are disabled. Only WhatsApp is active.' },
          { status: 403 },
        );
      }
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
          channel_metadata: {
            ...((existingConv.channel_metadata as Record<string, unknown>) || {}),
            simulated: true,
            source: `${channel}_simulation`,
          },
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
          ig_username: channel === 'instagram' ? senderHandle.replace(/^@/, '') : null,
          fb_profile_name: channel === 'facebook' ? senderName : null,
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
          priority: 'normal',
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
        account_id: ctx.account.id,
        conversation_id: conversationId,
        contact_id: contactId,
        channel,
        sender_type: 'customer',
        content_type: 'text',
        content_text: text,
        message_id: `sim.${channel}.${Date.now()}.${Math.random().toString(36).slice(2, 6)}`,
        status: 'delivered',
        is_internal: false,
        created_at: nowIso,
      })
      .select('*')
      .single();
    if (msgErr) throw msgErr;

    try {
      await db.from('notifications').insert({
        account_id: ctx.account.id,
        user_id: ctx.userId,
        contact_id: contactId,
        conversation_id: conversationId,
        type: 'conversation_assigned',
        title: `New ${channelDisplayLabel(channel)} message`,
        body: `${contactName || 'Customer'}: ${text.slice(0, 90)}`,
        read: false,
      });
    } catch {
      // Non-blocking notification insert.
    }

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

    const autoReplyStartIso = nowIso;
    const triggers: Array<
      'first_inbound_message' | 'new_message_received' | 'keyword_match'
    > = ['new_message_received', 'keyword_match'];
    if (!existingConversationId) {
      triggers.unshift('first_inbound_message');
    }
    for (const triggerType of triggers) {
      await runAutomationsForTrigger({
        accountId: ctx.account.id,
        triggerType,
        contactId,
        context: {
          message_text: text,
          conversation_id: conversationId,
          vars: { channel },
        },
      }).catch((err) => console.error(`[test-inbound] automation failed:`, err));
    }

    await dispatchInboundToAiReply({
      accountId: ctx.account.id,
      conversationId,
      contactId,
      configOwnerUserId: ctx.userId,
      inboundMessageId: inboundMsg?.message_id ? String(inboundMsg.message_id) : undefined,
    }).catch((err) => console.error(`[test-inbound] auto-reply failed:`, err));

    const { data: autoReplyRows } = await db
      .from('messages')
      .select('*')
      .eq('conversation_id', conversationId)
      .in('sender_type', ['bot', 'agent'])
      .gte('created_at', autoReplyStartIso)
      .order('created_at', { ascending: false })
      .limit(1);

    const autoReply = Array.isArray(autoReplyRows) && autoReplyRows.length > 0
      ? autoReplyRows[0]
      : null;

    return NextResponse.json({
      ok: true,
      kind: 'message',
      channel,
      contactId,
      conversationId,
      message: inboundMsg,
      autoReply,
      lead: analysis,
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
