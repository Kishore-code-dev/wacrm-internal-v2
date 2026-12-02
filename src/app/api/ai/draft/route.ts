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
import { isDummySupabaseEnv } from '@/lib/supabase/dummy-fetch'
import { getT } from '@/lib/i18n/translate'
import {
  analyzeAndModerateText,
  buildPoliteEscalationReply,
  sanitizeOutboundReply,
} from '@/lib/ai/moderation'
import { loadSaasConversationContext } from '@/lib/ai/saas-context'

const t = getT('Api')

/**
 * POST /api/ai/draft  (agent+)
 *
 * Body: { conversation_id }
 * Returns: { draft } — a suggested reply for the agent to edit + send.
 *
 * Uses the account's configured provider/key (BYO). Read-only: it never
 * sends or stores anything, just hands text back to the composer.
 */
export async function POST(request: Request) {
  try {
    const { supabase, accountId, userId } = await requireRole('agent')

    const userLimit = checkRateLimit(`ai-draft:${userId}`, RATE_LIMITS.aiDraft)
    if (!userLimit.success) return rateLimitResponse(userLimit)
    // Also cap the whole team's draws on the shared BYO provider key.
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

    // RLS scopes the SSR client to the caller's account, so a missing
    // row means "not yours / not found" either way.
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
      // Decrypt failure — surface distinctly from "not configured".
      console.error('[ai/draft] loadAiConfig error:', err)
      throw new AiError(t('ai.storedKeyUndecryptable'), {
        code: 'key_decrypt_failed',
        status: 400,
      })
    })
    if (!config) {
      if (isDummySupabaseEnv()) {
        const draftText = `Thanks for reaching out! We've reviewed your inquiry${conversation.last_message_text ? ` regarding "${String(conversation.last_message_text).slice(0, 60)}"` : ''} and can help right away. Would you like me to share pricing or book a quick walkthrough?`
        return NextResponse.json({ draft: draftText, cacheHit: false, estimatedCostUsd: 0 })
      }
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
    // Nothing to draft from — a brand-new thread with no customer text
    // would otherwise produce a nonsensical reply-to-nothing.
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
    const saas = await loadSaasConversationContext({
      db: adminDb,
      accountId,
      conversationId,
      companyProfile: config.companyProfile,
    }).catch(() => null)

    const mod = analyzeAndModerateText({
      text: latestMsg,
      customBlockedTerms: config.blockedTerms,
    })

    // Ground the draft in the account's knowledge base (best-effort —
    // returns [] when there's no KB or retrieval fails).
    const knowledge = await retrieveKnowledge(
      supabase,
      accountId,
      config,
      latestMsg,
    )

    const systemPrompt = buildSystemPrompt({
      userPrompt: config.systemPrompt,
      mode: 'draft',
      knowledge,
      saasContext: saas?.saasContext,
      blockedTerms: config.blockedTerms,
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
      try {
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
      } catch (aiErr) {
        if (isDummySupabaseEnv() || (aiErr instanceof AiError && aiErr.code === 'invalid_key' && isDummySupabaseEnv())) {
          const clientGreeting = saas?.contactName ? `Hi ${saas.contactName}, ` : 'Hello! '
          const companyTag = saas?.companyName ? ` from ${saas.companyName}` : ''
          text = `${clientGreeting}thanks for reaching out to us${companyTag}. We've reviewed your note${conversation.last_message_text ? ` regarding "${String(conversation.last_message_text).slice(0, 60)}"` : ''} and would be glad to help right away. Would you like tailored pricing details or a quick walkthrough?`
          failoverUsed = true
        } else {
          throw aiErr
        }
      }
    }

    const sanitized = sanitizeOutboundReply({
      text,
      customBlockedTerms: config.blockedTerms,
      contactName: saas?.contactName,
      companyName: saas?.companyName,
    })
    text = sanitized.text

    // Record spend on the account's BYO key. Best-effort + via the
    // service role (the log has no `authenticated` INSERT policy). This
    // must not fail or delay the draft the agent is waiting on, so:
    //  - the whole thing is wrapped (constructing the admin client throws
    //    if the service-role key is unset — that must not 500 the draft);
    //  - it's fire-and-forget (`void`), not awaited, so the response
    //    isn't held for a DB round-trip.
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
