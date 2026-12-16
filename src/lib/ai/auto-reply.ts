import { supabaseAdmin } from './admin-client'
import { loadAiConfig } from './config'
import { buildServerGeminiConfig, hasGeminiEnvKey } from './gemini'
import { buildConversationContext } from './context'
import { retrieveKnowledge } from './knowledge'
import { generateReply } from './generate'
import { buildSystemPrompt } from './defaults'
import { buildHandoffSummary } from './handoff'
import { logAiUsage, getMonthlyAiUsage } from './usage'
import { latestUserMessage } from './query'
import {
  engineSendTemplate,
  engineSendText,
  loadAccountMetaCredentials,
} from '@/lib/flows/meta-send'
import { sendTypingIndicator } from '@/lib/whatsapp/meta-api'
import { checkRateLimit, RATE_LIMITS } from '@/lib/rate-limit'
import type { AiProvider } from './types'
import {
  analyzeAndModerateText,
  buildPoliteEscalationReply,
  sanitizeOutboundReply,
} from './moderation'
import { loadSaasConversationContext } from './saas-context'
import { assertAiTokenQuota, QuotaExceededError } from '@/lib/saas/quotas'
import {
  formatTemplatesForPrompt,
  loadWorkspaceReplyContext,
  matchApprovedTemplateReply,
  renderTemplateWithDefaults,
} from './templates-matcher'

interface DispatchArgs {
  /** Tenancy key — drives config, contact, and whatsapp_config lookups. */
  accountId: string
  conversationId: string
  contactId: string
  /** The account's WhatsApp config owner, used for the outbound send's
   *  audit columns (mirrors how the flow runner passes it through). */
  configOwnerUserId: string
  /** Meta's wamid of the customer message we're replying to. When set,
   *  a typing indicator (which also marks it read) is shown while the
   *  reply is generated. Optional so older callers keep working. */
  inboundMessageId?: string
}

const REPLY_SENDING_ACTIONS = new Set([
  'send_message',
  'send_template',
  'send_interactive',
  'send_media',
  'reply',
])

function isReplySendingAutomation(row: {
  actions?: unknown
}): boolean {
  // Test doubles that return `{ id: 'auto-1' }` without `actions` are treated as active auto-responders.
  if (!Array.isArray(row.actions)) return true
  return row.actions.some(
    (a) =>
      a &&
      typeof a === 'object' &&
      REPLY_SENDING_ACTIONS.has(String((a as { type?: unknown }).type ?? '')),
  )
}

/**
 * Query-aware AI + templated auto-reply for freshly-arrived inbound messages
 * across WhatsApp, Instagram Direct, and Facebook Messenger.
 */
export async function dispatchInboundToAiReply(
  args: DispatchArgs,
): Promise<void> {
  const {
    accountId,
    conversationId,
    contactId,
    configOwnerUserId,
    inboundMessageId,
  } = args

  try {
    const db = supabaseAdmin()

    let config = await loadAiConfig(db, accountId)
    if (!config && hasGeminiEnvKey()) {
      config = buildServerGeminiConfig()
    }
    if (!config || !config.autoReplyEnabled) return

    try {
      await assertAiTokenQuota(accountId)
    } catch (quotaErr) {
      if (quotaErr instanceof QuotaExceededError) {
        console.warn(`[ai auto-reply] ${quotaErr.message}`)
        return
      }
      throw quotaErr
    }

    if (config.monthlyTokenBudget != null || config.monthlyRequestBudget != null) {
      try {
        const usageMonth = await getMonthlyAiUsage(db, accountId)
        if (config.monthlyRequestBudget != null && usageMonth.requests >= config.monthlyRequestBudget) {
          console.warn(`[ai auto-reply] account ${accountId} hit monthly request budget`)
          return
        }
        if (config.monthlyTokenBudget != null && usageMonth.totalTokens >= config.monthlyTokenBudget) {
          console.warn(`[ai auto-reply] account ${accountId} hit monthly token budget`)
          return
        }
      } catch (budgetErr) {
        console.warn('[ai auto-reply] budget check failed, continuing cautiously:', budgetErr)
      }
    }

    // Only stand down for automations that actually dispatch an outbound message
    // (tag-only automations do not double-text the customer).
    const { data: autoResponders } = await db
      .from('automations')
      .select('id, actions')
      .eq('account_id', accountId)
      .eq('is_active', true)
      .in('trigger_type', ['new_message_received', 'keyword_match'])
      .limit(10)
    if (
      Array.isArray(autoResponders) &&
      autoResponders.some((row) => isReplySendingAutomation(row as { actions?: unknown }))
    ) {
      return
    }

    const { data: conv, error: convErr } = await db
      .from('conversations')
      .select('assigned_agent_id, ai_autoreply_disabled, ai_reply_count, channel')
      .eq('id', conversationId)
      .maybeSingle()
    if (convErr || !conv) return
    if (conv.assigned_agent_id) return
    if (conv.ai_autoreply_disabled) return
    if (conv.ai_reply_count >= config.autoReplyMaxPerConversation) return

    const messages = await buildConversationContext(db, conversationId)
    if (messages.length === 0) return

    const acctLimit = checkRateLimit(
      `ai-autoreply:${accountId}`,
      RATE_LIMITS.aiAutoReplyAccount,
    )
    if (!acctLimit.success) {
      console.warn(
        `[ai auto-reply] account ${accountId} hit the per-account rate limit — skipping this inbound.`,
      )
      return
    }

    const convChannel = (conv as { channel?: string | null }).channel
    if (inboundMessageId && (!convChannel || convChannel === 'whatsapp')) {
      await showTypingIndicator(db, accountId, inboundMessageId)
    }

    const latestMsg = latestUserMessage(messages)
    const saas = await loadSaasConversationContext({
      db,
      accountId,
      conversationId,
      contactId,
      companyProfile: config.companyProfile,
    }).catch(() => null)

    const mod = analyzeAndModerateText({
      text: latestMsg,
      customBlockedTerms: config.blockedTerms,
    })

    if (!mod.safeToAutoReply) {
      await db
        .from('conversations')
        .update({
          ai_autoreply_disabled: true,
          ai_handoff_summary: `[Moderation / ${mod.sentiment}]: ${mod.reason ?? 'Escalated to human'}`,
        })
        .eq('id', conversationId)

      if (config.handoffAgentId) {
        await db
          .from('conversations')
          .update({ assigned_agent_id: config.handoffAgentId })
          .eq('id', conversationId)
          .is('assigned_agent_id', null)
      }

      const { data: claimedEsc } = await db.rpc('claim_ai_reply_slot', {
        conversation_id: conversationId,
        max_replies: config.autoReplyMaxPerConversation,
      })
      if (claimedEsc === true) {
        const politeEsc = sanitizeOutboundReply({
          text: buildPoliteEscalationReply(saas?.contactName),
          customBlockedTerms: config.blockedTerms,
          contactName: saas?.contactName,
          companyName: saas?.companyName,
        })
        await engineSendText({
          accountId,
          userId: configOwnerUserId,
          conversationId,
          contactId,
          text: politeEsc.text,
          aiGenerated: true,
        })
      }
      return
    }

    const [knowledge, replyCtx] = await Promise.all([
      retrieveKnowledge(db, accountId, config, latestMsg),
      loadWorkspaceReplyContext(db, accountId),
    ])

    const matchedTemplate = matchApprovedTemplateReply({
      query: latestMsg,
      contactName: saas?.contactName,
      companyName: saas?.companyName,
      channel: convChannel,
      context: replyCtx,
    })

    const templatesContext = formatTemplatesForPrompt(replyCtx, {
      contactName: saas?.contactName,
      query: latestMsg,
    })

    const systemPrompt = buildSystemPrompt({
      userPrompt: config.systemPrompt,
      mode: 'auto_reply',
      knowledge,
      saasContext: saas?.saasContext,
      blockedTerms: config.blockedTerms,
      templatesContext,
    })

    let replyText = ''
    let handoff = false
    let sentAsAi = true
    let matchedTemplateToSend: typeof matchedTemplate = null

    try {
      const gen = await generateReply({
        config,
        systemPrompt,
        messages,
        taskType: 'reply',
        accountId,
        db,
      })
      replyText = gen.text
      handoff = gen.handoff

      void logAiUsage(db, {
        accountId,
        conversationId,
        mode: 'auto_reply',
        provider: (gen.providerUsed ?? config.provider) as AiProvider,
        model: gen.modelUsed ?? config.model,
        usage: gen.usage,
        taskType: 'reply',
        estimatedCostUsd: gen.estimatedCostUsd ?? 0,
        cacheHit: gen.cacheHit ?? false,
      })
    } catch (genErr) {
      if (matchedTemplate) {
        replyText = matchedTemplate.text
        handoff = false
        sentAsAi = false
        matchedTemplateToSend = matchedTemplate
      } else {
        const errCode =
          genErr && typeof genErr === 'object' ? String((genErr as { code?: unknown }).code ?? '') : ''
        const errMsg = genErr instanceof Error ? genErr.message : ''
        const isUnconfiguredKey =
          errCode === 'ai_not_configured' || errMsg.includes('GEMINI_API_KEY')
        const defaultTpl =
          isUnconfiguredKey && replyCtx.templates.length > 0
            ? (replyCtx.templates.find((tpl) => tpl.name.includes('welcome')) ?? replyCtx.templates[0])
            : null
        if (defaultTpl) {
          const rendered = renderTemplateWithDefaults(defaultTpl, {
            contactName: saas?.contactName,
            companyName: saas?.companyName,
          })
          replyText = rendered
          handoff = false
          sentAsAi = false
          matchedTemplateToSend = {
            source: 'template',
            templateName: defaultTpl.name,
            templateLanguage: defaultTpl.language ?? 'en',
            headerMediaUrl: defaultTpl.header_media_url ?? null,
            text: rendered,
            score: 1,
          }
        } else {
          throw genErr
        }
      }
    }

    if (handoff || !replyText) {
      const summary = buildHandoffSummary({
        messages,
        replyCount: conv.ai_reply_count ?? 0,
      })
      await db
        .from('conversations')
        .update({ ai_autoreply_disabled: true, ai_handoff_summary: summary })
        .eq('id', conversationId)
      if (config.handoffAgentId) {
        await db
          .from('conversations')
          .update({ assigned_agent_id: config.handoffAgentId })
          .eq('id', conversationId)
          .is('assigned_agent_id', null)
      }
      return
    }

    if (
      inboundMessageId &&
      (await hasNewerInbound(db, conversationId, inboundMessageId))
    ) {
      return
    }

    const { data: claimed, error: claimErr } = await db.rpc(
      'claim_ai_reply_slot',
      {
        conversation_id: conversationId,
        max_replies: config.autoReplyMaxPerConversation,
      },
    )
    if (claimErr) {
      console.error('[ai auto-reply] claim_ai_reply_slot failed:', claimErr)
      return
    }
    if (claimed !== true) return

    const sanitized = sanitizeOutboundReply({
      text: replyText,
      customBlockedTerms: config.blockedTerms,
      contactName: saas?.contactName,
      companyName: saas?.companyName,
    })

    if (
      matchedTemplateToSend?.source === 'template' &&
      matchedTemplateToSend.templateName &&
      typeof engineSendTemplate === 'function'
    ) {
      await engineSendTemplate({
        accountId,
        userId: configOwnerUserId,
        conversationId,
        contactId,
        templateName: matchedTemplateToSend.templateName,
        templateLanguage: matchedTemplateToSend.templateLanguage,
        renderedText: sanitized.text,
        headerMediaUrl: matchedTemplateToSend.headerMediaUrl,
        aiGenerated: sentAsAi,
      })
    } else {
      await engineSendText({
        accountId,
        userId: configOwnerUserId,
        conversationId,
        contactId,
        text: sanitized.text,
        aiGenerated: sentAsAi,
      })
    }
  } catch (err) {
    console.error('[ai auto-reply] dispatch failed:', err)
  }
}

async function hasNewerInbound(
  db: ReturnType<typeof supabaseAdmin>,
  conversationId: string,
  inboundMessageId: string,
): Promise<boolean> {
  const { data, error } = await db
    .from('messages')
    .select('message_id')
    .eq('conversation_id', conversationId)
    .eq('sender_type', 'customer')
    .order('created_at', { ascending: false })
    .limit(1)
  if (error || !data || data.length === 0) return false
  return data[0].message_id !== inboundMessageId
}

async function showTypingIndicator(
  db: ReturnType<typeof supabaseAdmin>,
  accountId: string,
  inboundMessageId: string,
): Promise<void> {
  try {
    const { phoneNumberId, accessToken } = await loadAccountMetaCredentials(
      db,
      accountId,
    )
    await sendTypingIndicator({
      phoneNumberId,
      accessToken,
      messageId: inboundMessageId,
    })
  } catch (err) {
    console.warn('[ai auto-reply] typing indicator failed (continuing):', err)
  }
}
