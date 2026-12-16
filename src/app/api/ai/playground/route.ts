import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit'
import { loadEffectiveAiConfig } from '@/lib/ai/config'
import { retrieveKnowledge } from '@/lib/ai/knowledge'
import { generateReply } from '@/lib/ai/generate'
import { buildSystemPrompt } from '@/lib/ai/defaults'
import { latestUserMessage } from '@/lib/ai/query'
import { AiError, type ChatMessage } from '@/lib/ai/types'
import { getT } from '@/lib/i18n/translate'
import {
  analyzeAndModerateText,
  buildPoliteEscalationReply,
  sanitizeOutboundReply,
} from '@/lib/ai/moderation'
import { buildSaasContextPrompt, classifyClientLifecycle } from '@/lib/contacts/lifecycle'
import {
  formatTemplatesForPrompt,
  loadWorkspaceReplyContext,
} from '@/lib/ai/templates-matcher'

const t = getT('Api')

const MAX_TURNS = 20

/**
 * POST /api/ai/playground  (agent+)
 *
 * Test-chat with the account's agent WITHOUT touching external messaging channels.
 * Runs the same path the auto-reply engine uses — templates/catalog grounding,
 * knowledge-base retrieval, `auto_reply` system prompt, and the configured provider.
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

    const [knowledge, replyCtx] = await Promise.all([
      retrieveKnowledge(supabase, accountId, config, latestMsg),
      loadWorkspaceReplyContext(supabase, accountId),
    ])
    const templatesContext = formatTemplatesForPrompt(replyCtx, { query: latestMsg })

    const systemPrompt = buildSystemPrompt({
      userPrompt: config.systemPrompt,
      mode: 'auto_reply',
      knowledge,
      saasContext,
      blockedTerms: config.blockedTerms,
      templatesContext,
    })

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
