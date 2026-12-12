import type { SupabaseClient } from '@supabase/supabase-js'
import { decrypt } from '@/lib/whatsapp/encryption'
import {
  GEMINI_FREE_MODEL,
  buildServerGeminiConfig,
  getServerGeminiApiKey,
  hasGeminiEnvKey,
} from './gemini'
import type { AiConfig, AiProvider } from './types'

import { parseBlockedTerms } from './moderation'

interface AiConfigRow {
  provider: AiProvider
  model: string
  base_url: string | null
  api_key: string
  system_prompt: string | null
  is_active: boolean
  auto_reply_enabled: boolean
  auto_reply_max_per_conversation: number
  handoff_agent_id: string | null
  embeddings_api_key: string | null
  cheap_provider: AiProvider | null
  cheap_model: string | null
  cheap_base_url: string | null
  cheap_api_key: string | null
  enable_response_cache: boolean | null
  response_cache_ttl_seconds: number | null
  monthly_token_budget: number | null
  monthly_request_budget: number | null
  max_context_messages: number | null
  max_output_tokens: number | null
  fallback_provider?: AiProvider | null
  fallback_model?: string | null
  fallback_base_url?: string | null
  fallback_api_key?: string | null
  blocked_terms?: string[] | string | null
  company_profile?: string | null
}

const BASE_CONFIG_COLUMNS =
  'provider, model, base_url, api_key, system_prompt, is_active, auto_reply_enabled, auto_reply_max_per_conversation, handoff_agent_id, embeddings_api_key, cheap_provider, cheap_model, cheap_base_url, cheap_api_key, enable_response_cache, response_cache_ttl_seconds, monthly_token_budget, monthly_request_budget, max_context_messages, max_output_tokens'

const EXTENDED_CONFIG_COLUMNS = `${BASE_CONFIG_COLUMNS}, fallback_provider, fallback_model, fallback_base_url, fallback_api_key, blocked_terms, company_profile`

import { isDummySupabaseEnv } from '@/lib/supabase/dummy-fetch'

function safeDecrypt(ciphertext: string): string | null {
  try {
    return decrypt(ciphertext)
  } catch {
    return null
  }
}

export async function loadAiConfig(
  db: SupabaseClient,
  accountId: string,
  opts: { requireActive?: boolean } = {},
): Promise<AiConfig | null> {
  const { requireActive = true } = opts
  let { data, error } = await db
    .from('ai_configs')
    .select(EXTENDED_CONFIG_COLUMNS)
    .eq('account_id', accountId)
    .maybeSingle()

  if (error) {
    // Graceful fallback if migration 064 has not been applied on a remote DB yet
    const fallbackRes = await db
      .from('ai_configs')
      .select(BASE_CONFIG_COLUMNS)
      .eq('account_id', accountId)
      .maybeSingle()
    if (fallbackRes.error) throw fallbackRes.error
    data = fallbackRes.data as typeof data
    error = null
  }
  if (!data) return null

  const row = data as AiConfigRow
  if (requireActive && !row.is_active) return null

  const dummyEnv = isDummySupabaseEnv()
  const isGemini = row.provider === 'gemini'
  if (!row.api_key && !isGemini && !dummyEnv) return null

  let plainKey = ''
  if (row.api_key) {
    const decrypted = safeDecrypt(row.api_key)
    if (decrypted === null) {
      if (!dummyEnv) {
        throw new Error('Failed to decrypt AI key')
      }
      plainKey = ''
    } else {
      plainKey = decrypted
    }
  } else if (isGemini) {
    plainKey = getServerGeminiApiKey()
  }

  let embeddingsApiKey: string | null = null
  if (row.embeddings_api_key) {
    embeddingsApiKey = safeDecrypt(row.embeddings_api_key)
    if (embeddingsApiKey === null) {
      console.error(
        `[ai config] embeddings key for account ${accountId} could not be decrypted — check ENCRYPTION_KEY; semantic search is disabled until it is re-entered.`,
      )
    }
  }

  let cheapApiKey: string | null = null
  if (row.cheap_api_key) {
    cheapApiKey = safeDecrypt(row.cheap_api_key)
    if (cheapApiKey === null) {
      console.error(
        `[ai config] cheap key for account ${accountId} could not be decrypted — check ENCRYPTION_KEY; cheap model routing disabled until it is re-entered.`,
      )
    }
  }

  let fallbackApiKey: string | null = null
  if (row.fallback_api_key) {
    fallbackApiKey = safeDecrypt(row.fallback_api_key)
    if (fallbackApiKey === null) {
      console.error(
        `[ai config] backup failover key for account ${accountId} could not be decrypted — check ENCRYPTION_KEY.`,
      )
    }
  } else if (row.fallback_provider === 'gemini') {
    fallbackApiKey = getServerGeminiApiKey() || null
  }

  const resolvedModel =
    isGemini && (!row.model || row.model === 'gemini-2.5-flash')
      ? GEMINI_FREE_MODEL
      : row.model

  return {
    provider: row.provider,
    model: resolvedModel,
    baseUrl: row.base_url,
    apiKey: plainKey,
    systemPrompt: row.system_prompt,
    isActive: row.is_active,
    autoReplyEnabled: row.auto_reply_enabled,
    autoReplyMaxPerConversation: row.auto_reply_max_per_conversation,
    handoffAgentId: row.handoff_agent_id,
    embeddingsApiKey,
    cheapProvider: row.cheap_provider,
    cheapModel: row.cheap_model,
    cheapBaseUrl: row.cheap_base_url,
    cheapApiKey,
    enableResponseCache: row.enable_response_cache ?? true,
    responseCacheTtlSeconds: row.response_cache_ttl_seconds ?? 3600,
    monthlyTokenBudget: row.monthly_token_budget,
    monthlyRequestBudget: row.monthly_request_budget,
    maxContextMessages: row.max_context_messages ?? 20,
    maxOutputTokens: row.max_output_tokens ?? 512,
    fallbackProvider: row.fallback_provider ?? null,
    fallbackModel: row.fallback_model ?? null,
    fallbackBaseUrl: row.fallback_base_url ?? null,
    fallbackApiKey,
    blockedTerms: parseBlockedTerms(row.blocked_terms),
    companyProfile: row.company_profile ?? null,
  }
}

/**
 * Loads BYO config if configured and active, otherwise falls back to
 * server-side free-tier Gemini (`GEMINI_API_KEY`) when present while
 * preserving the account's system prompt and routing preferences.
 */
export async function loadEffectiveAiConfig(
  db: SupabaseClient,
  accountId: string,
  opts: { requireActive?: boolean } = {},
): Promise<AiConfig | null> {
  const byo = await loadAiConfig(db, accountId, opts).catch(() => null)
  if (
    byo &&
    (byo.apiKey ||
      byo.fallbackApiKey ||
      (byo.provider === 'gemini' && hasGeminiEnvKey()) ||
      (byo.fallbackProvider === 'gemini' && hasGeminiEnvKey()))
  ) {
    return byo
  }
  if (hasGeminiEnvKey()) {
    // Respect requireActive if an explicit config exists and is disabled
    if (opts.requireActive !== false) {
      const inactiveCheck = await loadAiConfig(db, accountId, { requireActive: false }).catch(() => null)
      if (inactiveCheck && !inactiveCheck.isActive) return null
    }
    return buildServerGeminiConfig(
      byo
        ? {
            systemPrompt: byo.systemPrompt,
            autoReplyEnabled: byo.autoReplyEnabled,
            autoReplyMaxPerConversation: byo.autoReplyMaxPerConversation,
            handoffAgentId: byo.handoffAgentId,
            enableResponseCache: byo.enableResponseCache,
            responseCacheTtlSeconds: byo.responseCacheTtlSeconds,
            monthlyTokenBudget: byo.monthlyTokenBudget,
            monthlyRequestBudget: byo.monthlyRequestBudget,
            maxContextMessages: byo.maxContextMessages,
            maxOutputTokens: byo.maxOutputTokens,
            fallbackProvider: byo.fallbackProvider,
            fallbackModel: byo.fallbackModel,
            fallbackBaseUrl: byo.fallbackBaseUrl,
            fallbackApiKey: byo.fallbackApiKey,
            blockedTerms: byo.blockedTerms,
            companyProfile: byo.companyProfile,
          }
        : undefined,
    )
  }
  return byo
}

export async function loadEmbeddingsKey(
  db: SupabaseClient,
  accountId: string,
): Promise<{ key: string | null; corrupt: boolean }> {
  const { data, error } = await db
    .from('ai_configs')
    .select('embeddings_api_key')
    .eq('account_id', accountId)
    .maybeSingle()
  if (error || !data?.embeddings_api_key) return { key: null, corrupt: false }
  try {
    return { key: decrypt(data.embeddings_api_key), corrupt: false }
  } catch {
    console.error(
      `[ai config] embeddings key for account ${accountId} could not be decrypted — check ENCRYPTION_KEY.`,
    )
    return { key: null, corrupt: true }
  }
}
