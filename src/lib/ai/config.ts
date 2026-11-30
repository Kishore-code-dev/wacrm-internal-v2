import type { SupabaseClient } from '@supabase/supabase-js'
import { decrypt } from '@/lib/whatsapp/encryption'
import { buildServerGeminiConfig, hasGeminiEnvKey } from './gemini'
import type { AiConfig, AiProvider } from './types'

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
}

const CONFIG_COLUMNS =
  'provider, model, base_url, api_key, system_prompt, is_active, auto_reply_enabled, auto_reply_max_per_conversation, handoff_agent_id, embeddings_api_key, cheap_provider, cheap_model, cheap_base_url, cheap_api_key, enable_response_cache, response_cache_ttl_seconds, monthly_token_budget, monthly_request_budget, max_context_messages, max_output_tokens'

export async function loadAiConfig(
  db: SupabaseClient,
  accountId: string,
  opts: { requireActive?: boolean } = {},
): Promise<AiConfig | null> {
  const { requireActive = true } = opts
  const { data, error } = await db
    .from('ai_configs')
    .select(CONFIG_COLUMNS)
    .eq('account_id', accountId)
    .maybeSingle()

  if (error) throw error
  if (!data) return null

  const row = data as AiConfigRow
  if (requireActive && !row.is_active) return null
  if (!row.api_key) return null

  let embeddingsApiKey: string | null = null
  if (row.embeddings_api_key) {
    try {
      embeddingsApiKey = decrypt(row.embeddings_api_key)
    } catch {
      console.error(
        `[ai config] embeddings key for account ${accountId} could not be decrypted — check ENCRYPTION_KEY; semantic search is disabled until it is re-entered.`,
      )
      embeddingsApiKey = null
    }
  }

  let cheapApiKey: string | null = null
  if (row.cheap_api_key) {
    try {
      cheapApiKey = decrypt(row.cheap_api_key)
    } catch {
      console.error(
        `[ai config] cheap key for account ${accountId} could not be decrypted — check ENCRYPTION_KEY; cheap model routing disabled until it is re-entered.`,
      )
      cheapApiKey = null
    }
  }

  return {
    provider: row.provider,
    model: row.model,
    baseUrl: row.base_url,
    apiKey: decrypt(row.api_key),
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
  }
}

/**
 * Loads BYO config if configured and active, otherwise falls back to
 * server-side free-tier Gemini (`GEMINI_API_KEY`) when present.
 */
export async function loadEffectiveAiConfig(
  db: SupabaseClient,
  accountId: string,
  opts: { requireActive?: boolean } = {},
): Promise<AiConfig | null> {
  const byo = await loadAiConfig(db, accountId, opts).catch(() => null)
  if (byo) return byo
  if (hasGeminiEnvKey()) {
    return buildServerGeminiConfig()
  }
  return null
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
