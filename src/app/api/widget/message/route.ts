import { NextResponse } from 'next/server';
import { getCurrentAccount, toErrorResponse } from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import {
  buildWhatsAppHandoffUrl,
  generateContextualMarketingReply,
  loadWidgetConfig,
  resolveWidgetTenant,
} from '@/lib/widget/config';
import { analyzeConversationAndStoreLeadSignal } from '@/lib/leads/store';
import { buildServerGeminiConfig, GEMINI_FREE_MODEL, hasGeminiEnvKey } from '@/lib/ai/gemini';
import { loadEffectiveAiConfig } from '@/lib/ai/config';
import { generateReply } from '@/lib/ai/generate';
import { isDummySupabaseEnv } from '@/lib/supabase/dummy-fetch';
import { retrieveKnowledge } from '@/lib/ai/knowledge';
import { AiError, type ChatMessage } from '@/lib/ai/types';
import { checkRateLimit, getClientIp, rateLimitResponse } from '@/lib/rate-limit';
import { assertTenantNotSuspended, TenantSuspendedError } from '@/lib/saas/quotas';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Cache-Control': 'no-store',
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const conversationId = url.searchParams.get('conversationId')?.trim() || '';
    const widgetKey = url.searchParams.get('widgetKey')?.trim() || null;
    const accountIdParam = url.searchParams.get('accountId')?.trim() || null;

    if (!conversationId) {
      return NextResponse.json(
        { error: 'conversationId is required' },
        { status: 400, headers: CORS_HEADERS },
      );
    }

    let sessionAccountId: string | null = null;
    let sessionUserId: string | null = null;
    try {
      const ctx = await getCurrentAccount();
      sessionAccountId = ctx.accountId;
      sessionUserId = ctx.userId;
    } catch {
      sessionAccountId = null;
    }

    const tenant = await resolveWidgetTenant({
      widgetKey,
      accountId: accountIdParam,
      sessionAccountId,
      sessionUserId,
    });

    if (!tenant) {
      return NextResponse.json(
        { error: 'Widget workspace not found' },
        { status: 404, headers: CORS_HEADERS },
      );
    }

    const db = supabaseAdmin();
    const { data: conv } = await db
      .from('conversations')
      .select('id, channel_external_id, channel_metadata')
      .eq('id', conversationId)
      .eq('account_id', tenant.accountId)
      .maybeSingle();

    if (!conv) {
      return NextResponse.json(
        { error: 'Conversation not found' },
        { status: 404, headers: CORS_HEADERS },
      );
    }

    const { data: rows } = await db
      .from('messages')
      .select('id, sender_type, content_text, created_at, is_internal')
      .eq('conversation_id', conversationId)
      .order('created_at', { ascending: true })
      .limit(50);

    const visibleMessages = (rows ?? []).filter((m) => !m.is_internal);
    return NextResponse.json({ messages: visibleMessages }, { headers: CORS_HEADERS });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    const ipLimit = checkRateLimit(`widget:${ip}`, { limit: 30, windowMs: 60_000 });
    if (!ipLimit.success) {
      return rateLimitResponse(ipLimit);
    }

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
    const widgetKey = typeof body?.widgetKey === 'string' ? body.widgetKey.trim() : null;
    const explicitAccountId = typeof body?.accountId === 'string' ? body.accountId.trim() : null;
    const requestedConversationId =
      typeof body?.conversationId === 'string' && body.conversationId.trim()
        ? body.conversationId.trim()
        : null;
    const pageUrl = typeof body?.pageUrl === 'string' ? body.pageUrl.trim() : '';

    let sessionAccountId: string | null = null;
    let sessionUserId: string | null = null;
    try {
      const ctx = await getCurrentAccount();
      sessionAccountId = ctx.accountId;
      sessionUserId = ctx.userId;
    } catch {
      sessionAccountId = null;
    }

    const tenant = await resolveWidgetTenant({
      widgetKey,
      accountId: explicitAccountId,
      sessionAccountId,
      sessionUserId,
    });

    if (!tenant) {
      return NextResponse.json(
        { error: 'Unknown widget workspace' },
        { status: 404, headers: CORS_HEADERS },
      );
    }

    const { accountId, userId } = tenant;
    await assertTenantNotSuspended(accountId);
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
          channel_metadata: { source: 'website_widget', page_url: pageUrl || null, widget_key: config.widgetKey },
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
        account_id: accountId,
        conversation_id: conversationId,
        contact_id: contactId,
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

    const { analysis: lead } = await analyzeConversationAndStoreLeadSignal({
      accountId,
      contactId,
      conversationId,
      sourceMessageId: (inboundRow?.id as string | undefined) ?? null,
      fallbackText: message,
      channel: 'website_widget',
      contactName: visitorName,
      createdBy: userId,
    });

    const dealCreated =
      config.autoCreateDeal &&
      ['pricing', 'demo', 'purchase'].includes(lead.intent) &&
      lead.score >= 60;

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
        `Lead signals detected for this thread: intent=${lead.intent}, score=${lead.score}/100, urgency=${lead.urgency}.`,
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
          replyText = generateContextualMarketingReply({
            message,
            config,
            lead: {
              intent: lead.intent,
              score: lead.score,
              confidence: lead.confidence,
              reasons: lead.buyingSignals,
              recommendedAction: lead.recommendedAction,
            },
          });
          providerUsed = 'gemini-fallback';
          modelUsed = GEMINI_FREE_MODEL;
        } else {
          throw aiErr;
        }
      }
    } else {
      replyText = generateContextualMarketingReply({
        message,
        config,
        lead: {
          intent: lead.intent,
          score: lead.score,
          confidence: lead.confidence,
          reasons: lead.buyingSignals,
          recommendedAction: lead.recommendedAction,
        },
      });
      providerUsed = 'gemini-fallback';
      modelUsed = GEMINI_FREE_MODEL;
    }

    const replyIso = new Date().toISOString();
    const outMsgId = `widget.out.${Date.now()}.${Math.random().toString(36).slice(2, 7)}`;
    const { data: replyRow } = await db
      .from('messages')
      .insert({
        account_id: accountId,
        conversation_id: conversationId,
        contact_id: contactId,
        channel: 'whatsapp',
        sender_type: 'bot',
        sender_id: userId,
        content_type: 'text',
        content_text: replyText,
        message_id: outMsgId,
        status: 'delivered',
        ai_generated: true,
        created_at: replyIso,
      })
      .select('id')
      .maybeSingle();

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
        inboundMessageId: inboundRow?.id ?? null,
        replyMessageId: replyRow?.id ?? null,
        visitorName,
        lead: {
          intent: lead.intent,
          score: lead.score,
          confidence: lead.confidence,
          urgency: lead.urgency,
          summary: lead.summary,
          recommendedAction: lead.recommendedAction,
          reasons: lead.buyingSignals,
          dealCreated,
        },
        whatsappHandoffUrl,
        provider: providerUsed,
        model: modelUsed,
      },
      { headers: CORS_HEADERS },
    );
  } catch (err) {
    if (err instanceof TenantSuspendedError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: 403, headers: CORS_HEADERS },
      );
    }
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
