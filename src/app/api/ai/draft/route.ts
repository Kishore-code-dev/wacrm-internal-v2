import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit'
import { loadEffectiveAiConfig } from '@/lib/ai/config'
import { buildConversationContext } from '@/lib/ai/context'
import { retrieveKnowledge } from '@/lib/ai/knowledge'
import { generateReply } from '@/lib/ai/generate'
import { buildSystemPrompt } from '@/lib/ai/defaults'
import { latestUserMessage } from '@/lib/ai/query'
import { logAiUsage, getMonthlyAiUsage } from '@/lib/ai/usage'
import { supabaseAdmin } from '@/lib/ai/admin-client'
import { AiError, type AiProvider } from '@/lib/ai/types'
import { getT } from '@/lib/i18n/translate'
import {
  analyzeAndModerateText,
  buildPoliteEscalationReply,
  sanitizeOutboundReply,
} from '@/lib/ai/moderation'
import { loadSaasConversationContext } from '@/lib/ai/saas-context'
import {
  formatTemplatesForPrompt,
  loadWorkspaceReplyContext,
} from '@/lib/ai/templates-matcher'

const t = getT('Api')

/**
 * POST /api/ai/draft  (agent+)
 *
 * Body: { conversation_id }
 * Returns: { draft } — a suggested reply for the agent to edit + send.
 */
export async function POST(request: Request) {
  try {
    const { supabase, accountId, userId } = await requireRole('agent')

    const userLimit = checkRateLimit(`ai-draft:${userId}`, RATE_LIMITS.aiDraft)
    if (!userLimit.success) return rateLimitResponse(userLimit)
    const accountLimit = checkRateLimit(
      `ai-draft-acct:${accountId}`,
      RATE_LIMITS.aiDraftAccount,
    )
    if (!accountLimit.success) return rateLimitResponse(accountLimit)

    const body = await request.json().catch(() => null)
    const conversationId =
      body && typeof body.conversation_id === 'string' ? body.conversation_id : ''
    if (!conversationId) {
      return NextResponse.json(
        { error: t('ai.conversationIdRequired') },
        { status: 400 },
      )
    }

    const { data: conversation, error: convErr } = await supabase
      .from('conversations')
      .select('id, last_message_text')
      .eq('id', conversationId)
      .maybeSingle()
    if (convErr) {
      console.error('[ai/draft] conversation lookup error:', convErr)
      return NextResponse.json({ error: t('common.failedToLoadConversation') }, { status: 500 })
    }
    if (!conversation) {
      return NextResponse.json({ error: t('common.conversationNotFound') }, { status: 404 })
    }

    const config = await loadEffectiveAiConfig(supabase, accountId).catch((err) => {
      console.error('[ai/draft] loadAiConfig error:', err)
      throw new AiError(t('ai.storedKeyUndecryptable'), {
        code: 'key_decrypt_failed',
        status: 400,
      })
    })
    if (!config) {
      return NextResponse.json(
        {
          error: t('ai.notConfigured'),
          code: 'ai_not_configured',
        },
        { status: 400 },
      )
    }

    if (config.monthlyTokenBudget != null || config.monthlyRequestBudget != null) {
      const usageMonth = await getMonthlyAiUsage(supabaseAdmin(), accountId)
      if (config.monthlyRequestBudget != null && usageMonth.requests >= config.monthlyRequestBudget) {
        return NextResponse.json({ error: 'Monthly AI request budget reached', code: 'ai_budget_exceeded' }, { status: 429 })
      }
      if (config.monthlyTokenBudget != null && usageMonth.totalTokens >= config.monthlyTokenBudget) {
        return NextResponse.json({ error: 'Monthly AI token budget reached', code: 'ai_budget_exceeded' }, { status: 429 })
      }
    }

    const messages = await buildConversationContext(supabase, conversationId)
    if (messages.length === 0) {
      return NextResponse.json(
        {
          error: t('ai.noMessages'),
          code: 'no_messages',
        },
        { status: 400 },
      )
    }

    const adminDb = supabaseAdmin()
    const latestMsg = latestUserMessage(messages)
    const [saas, knowledge, replyCtx] = await Promise.all([
      loadSaasConversationContext({
        db: adminDb,
        accountId,
        conversationId,
        companyProfile: config.companyProfile,
      }).catch(() => null),
      retrieveKnowledge(supabase, accountId, config, latestMsg),
      loadWorkspaceReplyContext(supabase, accountId),
    ])

    const mod = analyzeAndModerateText({
      text: latestMsg,
      customBlockedTerms: config.blockedTerms,
    })

    const templatesContext = formatTemplatesForPrompt(replyCtx, {
      contactName: saas?.contactName,
      query: latestMsg,
    })

    const systemPrompt = buildSystemPrompt({
      userPrompt: config.systemPrompt,
      mode: 'draft',
      knowledge,
      saasContext: saas?.saasContext,
      blockedTerms: config.blockedTerms,
      templatesContext,
    })

    let text = ''
    let usage = null
    let estimatedCostUsd = 0
    let cacheHit = false
    let providerUsed: string | undefined
    let modelUsed: string | undefined
    let failoverUsed = false
    let failoverFrom: string | undefined

    if (!mod.safeToAutoReply) {
      text = buildPoliteEscalationReply(saas?.contactName)
    } else {
      const gen = await generateReply({
        config,
        systemPrompt,
        messages,
        taskType: 'draft',
        accountId,
        db: adminDb,
      })
      text = gen.text
      usage = gen.usage
      estimatedCostUsd = gen.estimatedCostUsd ?? 0
      cacheHit = gen.cacheHit ?? false
      providerUsed = gen.providerUsed
      modelUsed = gen.modelUsed
      failoverUsed = Boolean(gen.failoverUsed)
      failoverFrom = gen.failoverFrom
    }

    const sanitized = sanitizeOutboundReply({
      text,
      customBlockedTerms: config.blockedTerms,
      contactName: saas?.contactName,
      companyName: saas?.companyName,
    })
    text = sanitized.text

    try {
      void logAiUsage(adminDb, {
        accountId,
        conversationId,
        mode: 'draft',
        provider: (providerUsed ?? config.provider) as AiProvider,
        model: modelUsed ?? config.model,
        usage,
        taskType: 'draft',
        estimatedCostUsd: estimatedCostUsd ?? 0,
        cacheHit: cacheHit ?? false,
      })
    } catch (logErr) {
      console.error('[ai/draft] usage log skipped:', logErr)
    }

    return NextResponse.json({
      draft: text,
      cacheHit: cacheHit ?? false,
      estimatedCostUsd: estimatedCostUsd ?? 0,
      providerUsed: providerUsed ?? config.provider,
      modelUsed: modelUsed ?? config.model,
      failoverUsed,
      failoverFrom,
      moderation: mod,
      lifecycle: saas?.lifecycle ?? null,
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
