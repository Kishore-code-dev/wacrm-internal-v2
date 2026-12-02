import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit'
import { loadEffectiveAiConfig } from '@/lib/ai/config'
import { retrieveKnowledge } from '@/lib/ai/knowledge'
import { generateReply } from '@/lib/ai/generate'
import { buildSystemPrompt } from '@/lib/ai/defaults'
import { latestUserMessage } from '@/lib/ai/query'
import { AiError, type ChatMessage } from '@/lib/ai/types'
import { isDummySupabaseEnv } from '@/lib/supabase/dummy-fetch'
import { getT } from '@/lib/i18n/translate'
import {
  analyzeAndModerateText,
  buildPoliteEscalationReply,
  sanitizeOutboundReply,
} from '@/lib/ai/moderation'
import { buildSaasContextPrompt, classifyClientLifecycle } from '@/lib/contacts/lifecycle'

const t = getT('Api')

// Keep the tested transcript bounded, mirroring the live context window.
const MAX_TURNS = 20

function buildLocalPlaygroundReply(userText: string, systemPrompt?: string | null): string {
  const q = userText.toLowerCase()
  if (q.includes('channel') || q.includes('whatsapp') || q.includes('instagram') || q.includes('facebook')) {
    return 'We connect WhatsApp Business, Instagram DMs, Facebook Messenger, and an embeddable Web Widget in a single omnichannel inbox with unified contacts, pipelines, and automated flows.'
  }
  if (q.includes('price') || q.includes('pricing') || q.includes('plan') || q.includes('cost')) {
    return 'Pricing scales cleanly by workspace seats and active channels, with direct Meta Cloud API connectivity and bring-your-own AI keys so there is zero per-message markup. Would you like me to open a deal or schedule a 15-minute walkthrough?'
  }
  if (q.includes('demo') || q.includes('human') || q.includes('agent') || q.includes('book')) {
    return 'I would be glad to arrange a live walkthrough for your team. Share your preferred day and time window and I will confirm a slot with a product specialist.'
  }
  const roleHint = systemPrompt?.trim()
    ? 'Configured assistant ready.'
    : 'Local workspace assistant ready.'
  return `${roleHint} Regarding "${userText.trim().slice(0, 120)}": our team handles WhatsApp, Instagram, and Facebook inquiries from one shared pipeline and can automate follow-ups or hand off to an agent anytime.`
}

/**
 * POST /api/ai/playground  (agent+)
 *
 * Test-chat with the account's agent WITHOUT touching WhatsApp. Runs the
 * exact same path the auto-reply bot uses — knowledge-base retrieval +
 * `auto_reply` system prompt + the configured provider — so what you see
 * here is what a real customer would get. Reads the config even when the
 * master switch is off (requireActive:false) so you can try it before
 * going live. Stateless: the client sends the running transcript each turn.
 */
export async function POST(request: Request) {
  try {
    const { supabase, accountId, userId } = await requireRole('agent')

    const limit = checkRateLimit(`ai-playground:${userId}`, RATE_LIMITS.aiDraft)
    if (!limit.success) return rateLimitResponse(limit)

    const body = await request.json().catch(() => null)
    const rawMessages = Array.isArray(body?.messages) ? body.messages : null
    if (!rawMessages) {
      return NextResponse.json({ error: t('ai.messagesRequired') }, { status: 400 })
    }

    const messages: ChatMessage[] = rawMessages
      .filter(
        (m: unknown): m is ChatMessage =>
          !!m &&
          typeof m === 'object' &&
          ((m as ChatMessage).role === 'user' ||
            (m as ChatMessage).role === 'assistant') &&
          typeof (m as ChatMessage).content === 'string' &&
          (m as ChatMessage).content.trim().length > 0,
      )
      .slice(-MAX_TURNS)

    if (messages.length === 0) {
      return NextResponse.json(
        { error: t('ai.sendMessageToTest') },
        { status: 400 },
      )
    }

    const config = await loadEffectiveAiConfig(supabase, accountId, {
      requireActive: false,
    }).catch((err) => {
      console.error('[ai/playground] loadAiConfig error:', err)
      throw new AiError(t('ai.storedKeyUndecryptable'), {
        code: 'key_decrypt_failed',
        status: 400,
      })
    })
    if (!config) {
      if (isDummySupabaseEnv()) {
        const { data: row } = await supabase
          .from('ai_configs')
          .select('system_prompt')
          .eq('account_id', accountId)
          .maybeSingle()
        return NextResponse.json({
          reply: buildLocalPlaygroundReply(
            latestUserMessage(messages),
            row?.system_prompt as string | null | undefined,
          ),
          handoff: false,
        })
      }
      return NextResponse.json(
        {
          error: t('ai.noAgentConfigured'),
          code: 'ai_not_configured',
        },
        { status: 400 },
      )
    }

    const latestMsg = latestUserMessage(messages)
    const mod = analyzeAndModerateText({
      text: latestMsg,
      customBlockedTerms: config.blockedTerms,
    })
    if (!mod.safeToAutoReply) {
      return NextResponse.json({
        reply: buildPoliteEscalationReply(),
        handoff: true,
        moderation: mod,
      })
    }

    const { data: acct } = await supabase
      .from('accounts')
      .select('name')
      .eq('id', accountId)
      .maybeSingle()
    const companyName =
      typeof acct?.name === 'string' && acct.name.trim() ? acct.name.trim() : 'Our Company'
    const saasContext = buildSaasContextPrompt({
      companyName,
      companyProfile: config.companyProfile,
      lifecycle: classifyClientLifecycle({}),
      channel: 'playground',
    })

    const knowledge = await retrieveKnowledge(
      supabase,
      accountId,
      config,
      latestMsg,
    )
    const systemPrompt = buildSystemPrompt({
      userPrompt: config.systemPrompt,
      mode: 'auto_reply',
      knowledge,
      saasContext,
      blockedTerms: config.blockedTerms,
    })

    try {
      const gen = await generateReply({
        config,
        systemPrompt,
        messages,
        taskType: 'reply',
      })
      const sanitized = sanitizeOutboundReply({
        text: gen.text,
        customBlockedTerms: config.blockedTerms,
        companyName,
      })
      return NextResponse.json({
        reply: sanitized.text,
        handoff: gen.handoff,
        providerUsed: gen.providerUsed ?? config.provider,
        modelUsed: gen.modelUsed ?? config.model,
        failoverUsed: Boolean(gen.failoverUsed),
        failoverFrom: gen.failoverFrom,
        moderation: mod,
      })
    } catch (aiErr) {
      if (isDummySupabaseEnv()) {
        const sanitized = sanitizeOutboundReply({
          text: buildLocalPlaygroundReply(latestMsg, config.systemPrompt),
          customBlockedTerms: config.blockedTerms,
          companyName,
        })
        return NextResponse.json({
          reply: sanitized.text,
          handoff: false,
          failoverUsed: true,
          moderation: mod,
        })
      }
      throw aiErr
    }
  } catch (err) {
    if (err instanceof AiError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.status },
      )
    }
    return toErrorResponse(err)
  }
}
