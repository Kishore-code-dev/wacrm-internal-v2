import { NextResponse } from 'next/server';
import { getCurrentAccount, toErrorResponse } from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import { DUMMY_ACCOUNT_ID, DUMMY_USER_ID } from '@/lib/supabase/dummy-store';
import {
  buildWhatsAppHandoffUrl,
  generateContextualMarketingReply,
  loadWidgetConfig,
} from '@/lib/widget/config';
import { classifyLeadIntent } from '@/lib/leads/classify';
import { processLeadSignal } from '@/lib/leads/process';
import { buildServerGeminiConfig, GEMINI_FREE_MODEL, hasGeminiEnvKey } from '@/lib/ai/gemini';
import { loadEffectiveAiConfig } from '@/lib/ai/config';
import { generateReply } from '@/lib/ai/generate';
import { isDummySupabaseEnv } from '@/lib/supabase/dummy-fetch';
import { retrieveKnowledge } from '@/lib/ai/knowledge';
import { AiError, type ChatMessage } from '@/lib/ai/types';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    const message = typeof body?.message === 'string' ? body.message.trim() : '';
    if (!message) {
      return NextResponse.json(
        { error: 'Message text is required' },
        { status: 400, headers: CORS_HEADERS },
      );
    }

    const visitorNameRaw = typeof body?.visitorName === 'string' ? body.visitorName.trim() : '';
    const visitorPhoneRaw = typeof body?.visitorPhone === 'string' ? body.visitorPhone.trim() : '';
    const visitorEmailRaw = typeof body?.visitorEmail === 'string' ? body.visitorEmail.trim() : '';
    const requestedConversationId =
      typeof body?.conversationId === 'string' && body.conversationId.trim()
        ? body.conversationId.trim()
        : null;
    const pageUrl = typeof body?.pageUrl === 'string' ? body.pageUrl.trim() : '';

    let accountId = DUMMY_ACCOUNT_ID;
    let userId = DUMMY_USER_ID;
    try {
      const ctx = await getCurrentAccount();
      accountId = ctx.accountId;
      userId = ctx.userId;
    } catch {
      accountId = DUMMY_ACCOUNT_ID;
      userId = DUMMY_USER_ID;
    }

    const db = supabaseAdmin();
    const config = await loadWidgetConfig(accountId);
    const nowIso = new Date().toISOString();

    const phoneNormalized = visitorPhoneRaw.replace(/[^0-9]/g, '');
    const syntheticPhone = phoneNormalized || `web-${Date.now().toString().slice(-8)}`;
    const visitorName =
      visitorNameRaw ||
      (visitorEmailRaw ? visitorEmailRaw.split('@')[0] : '') ||
      (phoneNormalized ? `Visitor +${phoneNormalized.slice(-4)}` : 'Website Visitor');

    let conversationId = requestedConversationId;
    let contactId: string | null = null;

    if (conversationId) {
      const { data: existingConv } = await db
        .from('conversations')
        .select('id, contact_id')
        .eq('id', conversationId)
        .eq('account_id', accountId)
        .maybeSingle();
      if (existingConv?.id) {
        contactId = (existingConv.contact_id as string | null) ?? null;
      } else {
        conversationId = null;
      }
    }

    if (!contactId && phoneNormalized) {
      const { data: byPhone } = await db
        .from('contacts')
        .select('id')
        .eq('account_id', accountId)
        .eq('phone_normalized', phoneNormalized)
        .maybeSingle();
      if (byPhone?.id) contactId = String(byPhone.id);
    }

    if (!contactId && visitorEmailRaw) {
      const { data: byEmail } = await db
        .from('contacts')
        .select('id')
        .eq('account_id', accountId)
        .eq('email', visitorEmailRaw)
        .maybeSingle();
      if (byEmail?.id) contactId = String(byEmail.id);
    }

    if (!contactId) {
      const { data: createdContact, error: contactErr } = await db
        .from('contacts')
        .insert({
          account_id: accountId,
          user_id: userId,
          name: visitorName,
          phone: visitorPhoneRaw || `+1${syntheticPhone.replace(/\D/g, '').slice(0, 10).padEnd(10, '0')}`,
          phone_normalized: phoneNormalized || syntheticPhone,
          email: visitorEmailRaw || null,
          company: pageUrl ? `Web: ${pageUrl.slice(0, 60)}` : 'Website Widget',
          primary_channel: 'whatsapp',
          updated_at: nowIso,
        })
        .select('id')
        .single();
      if (contactErr) throw contactErr;
      contactId = String(createdContact.id);
    }

    if (!conversationId) {
      const { data: createdConv, error: convErr } = await db
        .from('conversations')
        .insert({
          account_id: accountId,
          user_id: userId,
          contact_id: contactId,
          channel: 'whatsapp',
          channel_external_id: `website-widget-${contactId}`,
          channel_metadata: { source: 'website_widget', page_url: pageUrl || null },
          status: 'open',
          unread_count: 1,
          last_message_at: nowIso,
          last_inbound_at: nowIso,
          last_message_text: message,
          ai_reply_count: 1,
        })
        .select('id')
        .single();
      if (convErr) throw convErr;
      conversationId = String(createdConv.id);
    } else {
      await db
        .from('conversations')
        .update({
          last_message_at: nowIso,
          last_inbound_at: nowIso,
          last_message_text: message,
          status: 'open',
        })
        .eq('id', conversationId);
    }

    const inboundMsgId = `widget.in.${Date.now()}.${Math.random().toString(36).slice(2, 7)}`;
    const { data: inboundRow } = await db
      .from('messages')
      .insert({
        conversation_id: conversationId,
        channel: 'whatsapp',
        sender_type: 'customer',
        content_type: 'text',
        content_text: message,
        message_id: inboundMsgId,
        status: 'delivered',
        created_at: nowIso,
      })
      .select('id')
      .maybeSingle();

    const lead = classifyLeadIntent(message);
    await db.from('lead_signals').insert({
      account_id: accountId,
      contact_id: contactId,
      conversation_id: conversationId,
      source_message_id: inboundRow?.id ?? null,
      score: lead.score,
      intent: lead.intent,
      confidence: lead.confidence,
      qualification: { reasons: lead.reasons, source: 'website_widget' },
      signals: ['website_widget', lead.intent],
      recommended_action: lead.recommendedAction,
      status: lead.score >= 65 ? 'qualified' : 'new',
      created_by: userId,
      created_at: nowIso,
    });

    let dealCreated = false;
    if (config.autoCreateDeal && ['pricing', 'demo', 'purchase'].includes(lead.intent) && lead.score >= 60) {
      await processLeadSignal({
        accountId,
        contactId,
        conversationId,
        intent: lead.intent,
        score: lead.score,
      });
      dealCreated = true;
    } else if (lead.intent !== 'unknown') {
      await processLeadSignal({
        accountId,
        contactId,
        conversationId,
        intent: lead.intent,
        score: lead.score,
      });
    }

    const { data: recentRows } = await db
      .from('messages')
      .select('sender_type, content_text')
      .eq('conversation_id', conversationId)
      .order('created_at', { ascending: true })
      .limit(12);

    const history: ChatMessage[] = (recentRows ?? [])
      .filter((r) => typeof r.content_text === 'string' && r.content_text.trim().length > 0)
      .map((r) => ({
        role: r.sender_type === 'customer' ? 'user' : 'assistant',
        content: String(r.content_text),
      }));

    if (history.length === 0) {
      history.push({ role: 'user', content: message });
    }

    let replyText = '';
    let providerUsed = 'gemini';
    let modelUsed = GEMINI_FREE_MODEL;

    const aiConfig = hasGeminiEnvKey()
      ? buildServerGeminiConfig()
      : isDummySupabaseEnv()
        ? null
        : await loadEffectiveAiConfig(db, accountId).catch(() => null);

    if (aiConfig) {
      const knowledge = isDummySupabaseEnv()
        ? []
        : await retrieveKnowledge(db, accountId, aiConfig, message).catch(() => []);
      const systemPrompt = [
        `You are the Website WhatsApp & Digital Marketing Agent for "${config.brandName}".`,
        `Goal: ${config.agentGoal}`,
        `Lead signals detected for this message: intent=${lead.intent}, score=${lead.score}/100.`,
        `Available channels: WhatsApp (${config.whatsappNumber}), Instagram (${config.instagramHandle}), Facebook (${config.facebookPageUrl}).`,
        'Write concise, helpful, conversion-oriented replies (2-3 sentences max). Mention that the visitor can continue directly on WhatsApp for fast follow-up when appropriate.',
        knowledge.length > 0 ? `Reference Knowledge:\n${knowledge.join('\n\n')}` : '',
      ]
        .filter(Boolean)
        .join('\n\n');

      try {
        const generated = await generateReply({
          config: aiConfig,
          systemPrompt,
          messages: history,
          taskType: 'reply',
          accountId,
          db: isDummySupabaseEnv() ? undefined : db,
          cacheEnabled: !isDummySupabaseEnv(),
        });
        replyText = generated.text;
        providerUsed = generated.providerUsed ?? aiConfig.provider;
        modelUsed = generated.modelUsed ?? aiConfig.model;
      } catch (aiErr) {
        if (isDummySupabaseEnv() && aiErr instanceof AiError && aiErr.code === 'invalid_key') {
          console.warn('[widget/message] sandbox Gemini key invalid, using contextual marketing reply');
          replyText = generateContextualMarketingReply({ message, config, lead });
          providerUsed = 'gemini-fallback';
          modelUsed = GEMINI_FREE_MODEL;
        } else {
          throw aiErr;
        }
      }
    } else {
      replyText = generateContextualMarketingReply({ message, config, lead });
      providerUsed = 'gemini-fallback';
      modelUsed = GEMINI_FREE_MODEL;
    }

    const replyIso = new Date().toISOString();
    const outMsgId = `widget.out.${Date.now()}.${Math.random().toString(36).slice(2, 7)}`;
    await db.from('messages').insert({
      conversation_id: conversationId,
      channel: 'whatsapp',
      sender_type: 'bot',
      sender_id: userId,
      content_type: 'text',
      content_text: replyText,
      message_id: outMsgId,
      status: 'delivered',
      ai_generated: true,
      created_at: replyIso,
    });

    await db
      .from('conversations')
      .update({
        last_message_at: replyIso,
        last_reply_at: replyIso,
        last_message_text: replyText,
      })
      .eq('id', conversationId);

    const handoffText = `Hi ${config.brandName}, continuing from your website chat: ${message.slice(0, 160)}`;
    const whatsappHandoffUrl = buildWhatsAppHandoffUrl(config.whatsappNumber, handoffText);

    return NextResponse.json(
      {
        reply: replyText,
        conversationId,
        contactId,
        visitorName,
        lead: {
          intent: lead.intent,
          score: lead.score,
          confidence: lead.confidence,
          recommendedAction: lead.recommendedAction,
          reasons: lead.reasons,
          dealCreated,
        },
        whatsappHandoffUrl,
        provider: providerUsed,
        model: modelUsed,
      },
      { headers: CORS_HEADERS },
    );
  } catch (err) {
    if (err instanceof AiError) {
      console.error('[widget/message] AiError:', err.code, err.message);
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.status, headers: CORS_HEADERS },
      );
    }
    return toErrorResponse(err);
  }
}
