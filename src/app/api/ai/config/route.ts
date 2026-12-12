import { NextResponse } from 'next/server'
import {
  getCurrentAccount,
  requireRole,
  toErrorResponse,
} from '@/lib/auth/account'
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit'
import { encrypt, decrypt } from '@/lib/whatsapp/encryption'
import { validateAiCredentials } from '@/lib/ai/validate'
import { embedTexts } from '@/lib/ai/embeddings'
import { AiError, type AiProvider } from '@/lib/ai/types'
import { normalizeOpenAiCompatibleBaseUrl } from '@/lib/ai/providers/openai-compatible'
import { canReuseStoredAiKey } from '@/lib/ai/stored-key'
import { getServerGeminiApiKey, hasGeminiEnvKey } from '@/lib/ai/gemini'
import { isDummySupabaseEnv } from '@/lib/supabase/dummy-fetch'
import { parseBlockedTerms } from '@/lib/ai/moderation'
import { getT } from '@/lib/i18n/translate'
import { verifySameOriginMutation } from '@/lib/security/origin'
import { assertTenantNotSuspended } from '@/lib/saas/quotas'

const t = getT('Api')

function bad(message: string) {
  return NextResponse.json({ error: message }, { status: 400 })
}

/**
 * GET /api/ai/config
 *
 * Any member may read the config so the inbox/settings can reflect
 * whether AI is set up. The encrypted key is NEVER returned — only a
 * `has_key` flag; the settings form shows a masked placeholder.
 */
export async function GET() {
  try {
    const { supabase, accountId } = await getCurrentAccount()

    let { data, error } = await supabase
      .from('ai_configs')
      // `api_key` is selected only to derive `has_key` — it is stripped
      // out below and never returned to the client.
      .select(
        'provider, model, base_url, system_prompt, is_active, auto_reply_enabled, auto_reply_max_per_conversation, handoff_agent_id, api_key, embeddings_api_key, fallback_provider, fallback_model, fallback_base_url, fallback_api_key, blocked_terms, company_profile',
      )
      .eq('account_id', accountId)
      .maybeSingle()

    if (error) {
      const baseRes = await supabase
        .from('ai_configs')
        .select(
          'provider, model, base_url, system_prompt, is_active, auto_reply_enabled, auto_reply_max_per_conversation, handoff_agent_id, api_key, embeddings_api_key',
        )
        .eq('account_id', accountId)
        .maybeSingle()
      data = baseRes.data as typeof data
      error = baseRes.error
    }

    if (error) {
      console.error('[ai/config GET] fetch error:', error)
      return NextResponse.json(
        { error: t('ai.loadConfigFailed') },
        { status: 500 },
      )
    }

    const localMode = isDummySupabaseEnv()
    const serverGeminiAvailable = hasGeminiEnvKey()

    if (!data) {
      return NextResponse.json({
        configured: false,
        local_mode: localMode,
        server_gemini_available: serverGeminiAvailable,
      })
    }
    // The keys are selected only to derive the has_* flags; none are
    // returned to the client.
    const { api_key, embeddings_api_key, fallback_api_key, ...safe } = data as Record<string, unknown>
    return NextResponse.json({
      configured: true,
      has_key: !!api_key,
      has_embeddings_key: !!embeddings_api_key,
      has_fallback_key: !!fallback_api_key,
      local_mode: localMode,
      server_gemini_available: serverGeminiAvailable,
      ...safe,
      blocked_terms: parseBlockedTerms(safe.blocked_terms as string[] | string | null | undefined),
    })
  } catch (err) {
    return toErrorResponse(err)
  }
}

/**
 * POST /api/ai/config  (admin+)
 *
 * Upsert the account's AI config. Validates the key with the provider
 * before persisting (mirrors the WhatsApp config verifying with Meta
 * first), then stores the key AES-256-GCM-encrypted. When `api_key` is
 * omitted the existing stored key is reused (the form sends it only
 * when the user re-enters it).
 */
export async function POST(request: Request) {
  try {
    const originCheck = verifySameOriginMutation(request)
    if (!originCheck.ok) {
      return NextResponse.json({ error: originCheck.reason }, { status: 403 })
    }
    const { supabase, accountId, userId } = await requireRole('admin')
    await assertTenantNotSuspended(accountId)

    const limit = checkRateLimit(`ai-config:${userId}`, RATE_LIMITS.adminAction)
    if (!limit.success) return rateLimitResponse(limit)

    const body = await request.json().catch(() => null)
    if (!body || typeof body !== 'object') return bad(t('common.invalidRequestBody'))

    const provider = body.provider as AiProvider
    if (
      provider !== 'openai' &&
      provider !== 'anthropic' &&
      provider !== 'openai_compatible' &&
      provider !== 'gemini'
    ) {
      return bad(t('ai.providerInvalid'))
    }
    const model = typeof body.model === 'string' ? body.model.trim() : ''
    if (!model) return bad(t('ai.modelRequired'))

    const baseUrlProvided = 'base_url' in body
    const requestedBaseUrl = typeof body.base_url === 'string' ? body.base_url.trim() : ''

    const systemPrompt =
      typeof body.system_prompt === 'string' && body.system_prompt.trim()
        ? body.system_prompt.trim()
        : null
    const isActive = body.is_active === true
    const autoReplyEnabled = body.auto_reply_enabled === true

    let maxPer = Number(body.auto_reply_max_per_conversation)
    if (!Number.isFinite(maxPer)) maxPer = 3
    maxPer = Math.min(20, Math.max(1, Math.floor(maxPer)))

    // Cost optimization fields (migration 062)
    const cheapProviderRaw = typeof body.cheap_provider === 'string' ? body.cheap_provider : null
    const cheapProvider =
      cheapProviderRaw === 'openai' ||
      cheapProviderRaw === 'anthropic' ||
      cheapProviderRaw === 'openai_compatible' ||
      cheapProviderRaw === 'gemini'
        ? cheapProviderRaw
        : null
    const cheapModel = typeof body.cheap_model === 'string' && body.cheap_model.trim() ? body.cheap_model.trim() : null
    const cheapBaseUrl = typeof body.cheap_base_url === 'string' && body.cheap_base_url.trim() ? body.cheap_base_url.trim() : null
    const rawCheapKey = typeof body.cheap_api_key === 'string' ? body.cheap_api_key.trim() : ''
    const clearCheapKey = body.cheap_api_key === null
    const enableResponseCache = body.enable_response_cache !== false
    let responseCacheTtlSeconds = Number(body.response_cache_ttl_seconds)
    if (!Number.isFinite(responseCacheTtlSeconds)) responseCacheTtlSeconds = 3600
    responseCacheTtlSeconds = Math.min(604800, Math.max(60, Math.floor(responseCacheTtlSeconds)))
    const monthlyTokenBudget = body.monthly_token_budget === null || body.monthly_token_budget === '' ? null : Number(body.monthly_token_budget)
    const monthlyRequestBudget = body.monthly_request_budget === null || body.monthly_request_budget === '' ? null : Number(body.monthly_request_budget)
    let maxContextMessages = Number(body.max_context_messages)
    if (!Number.isFinite(maxContextMessages)) maxContextMessages = 20
    maxContextMessages = Math.min(50, Math.max(1, Math.floor(maxContextMessages)))
    let maxOutputTokens = Number(body.max_output_tokens)
    if (!Number.isFinite(maxOutputTokens)) maxOutputTokens = 512
    maxOutputTokens = Math.min(4096, Math.max(64, Math.floor(maxOutputTokens)))

    // Handoff routing target for auto-reply. A non-empty string must be a
    // member of this account (else the conversation would be assigned to a
    // stranger); an empty string / null means "leave unassigned" (the
    // shared queue). Absent → left unchanged on update below.
    const rawHandoff =
      typeof body.handoff_agent_id === 'string' ? body.handoff_agent_id.trim() : ''
    const handoffProvided = 'handoff_agent_id' in body
    let handoffAgentId: string | null = null
    if (rawHandoff) {
      const { data: member } = await supabase
        .from('profiles')
        .select('user_id')
        .eq('account_id', accountId)
        .eq('user_id', rawHandoff)
        .maybeSingle()
      if (!member) return bad(t('ai.handoffNotMember'))
      handoffAgentId = rawHandoff
    }

    const rawKey = typeof body.api_key === 'string' ? body.api_key.trim() : ''

    // Embeddings key (optional, for semantic KB search): a non-empty
    // string sets/replaces it; an explicit null clears it; absent leaves
    // it unchanged. The form only sends it when the admin edits it.
    const rawEmbeddingsKey =
      typeof body.embeddings_api_key === 'string'
        ? body.embeddings_api_key.trim()
        : ''
    const clearEmbeddingsKey = body.embeddings_api_key === null

    // Reuse the stored key when the form didn't send a fresh one.
    const { data: existing } = await supabase
      .from('ai_configs')
      .select('id, provider, model, base_url, api_key, cheap_api_key')
      .eq('account_id', accountId)
      .maybeSingle()

    let apiKeyPlain: string
    let baseUrl: string | null = null
    if (provider === 'openai_compatible') {
      const candidate = baseUrlProvided
        ? requestedBaseUrl
        : existing?.provider === 'openai_compatible'
          ? (existing.base_url ?? '').trim()
          : ''
      if (!candidate) return bad(t('ai.baseUrlRequired'))
      try {
        normalizeOpenAiCompatibleBaseUrl(candidate)
      } catch (err) {
        return bad(err instanceof AiError ? err.message : t('ai.baseUrlInvalid'))
      }
      baseUrl = candidate
    }
    const localMode = isDummySupabaseEnv()

    if (rawKey) {
      apiKeyPlain = rawKey
    } else if (existing?.api_key && canReuseStoredAiKey(existing, provider, baseUrl)) {
      try {
        apiKeyPlain = decrypt(existing.api_key)
      } catch {
        return bad(t('ai.storedKeyReenter'))
      }
    } else if (provider === 'gemini') {
      apiKeyPlain = getServerGeminiApiKey()
    } else if (localMode) {
      apiKeyPlain = ''
    } else {
      return bad(t('ai.apiKeyRequired'))
    }

    // Only spend a provider round-trip when the credentials that affect
    // reachability actually changed and a live key is being validated.
    const credentialsChanged =
      !existing ||
      rawKey !== '' ||
      provider !== existing.provider ||
      model !== existing.model ||
      baseUrl !== (existing.base_url ?? null)

    const shouldValidateRemote =
      credentialsChanged &&
      Boolean(apiKeyPlain) &&
      !(localMode && (apiKeyPlain.startsWith('dummy') || apiKeyPlain === 'test-key'))

    if (shouldValidateRemote) {
      try {
        await validateAiCredentials({
          provider,
          model,
          apiKey: apiKeyPlain,
          baseUrl,
          systemPrompt,
          isActive,
          autoReplyEnabled,
          autoReplyMaxPerConversation: maxPer,
          handoffAgentId: null,
          embeddingsApiKey: null,
          cheapProvider: null,
          cheapModel: null,
          cheapBaseUrl: null,
          cheapApiKey: null,
          enableResponseCache: true,
          responseCacheTtlSeconds: 3600,
          monthlyTokenBudget: null,
          monthlyRequestBudget: null,
          maxContextMessages: 20,
          maxOutputTokens: 512,
        })
      } catch (err) {
        if (err instanceof AiError) {
          return NextResponse.json(
            { error: err.message, code: err.code },
            { status: 400 },
          )
        }
        console.error('[ai/config POST] validation error:', err)
        return bad(t('ai.validateWithProviderFailed'))
      }
    }

    // Validate a new embeddings key before storing (a cheap 1-input
    // embed), same "verify before save" discipline as the chat key.
    if (rawEmbeddingsKey) {
      try {
        await embedTexts(rawEmbeddingsKey, ['ping'])
      } catch (err) {
        if (err instanceof AiError) {
          return NextResponse.json(
            { error: t('ai.embeddingsKeyError', { message: err.message }), code: err.code },
            { status: 400 },
          )
        }
        console.error('[ai/config POST] embeddings validation error:', err)
        return bad(t('ai.validateEmbeddingsFailed'))
      }
    }

    const encryptedKey = rawKey ? encrypt(rawKey) : null
    const encryptedCheapKey = rawCheapKey ? encrypt(rawCheapKey) : null
    const shared: Record<string, unknown> = {
      provider,
      model,
      base_url: baseUrl,
      system_prompt: systemPrompt,
      is_active: isActive,
      auto_reply_enabled: autoReplyEnabled,
      auto_reply_max_per_conversation: maxPer,
      cheap_provider: cheapProvider,
      cheap_model: cheapModel,
      cheap_base_url: cheapBaseUrl,
      enable_response_cache: enableResponseCache,
      response_cache_ttl_seconds: responseCacheTtlSeconds,
      monthly_token_budget: Number.isFinite(monthlyTokenBudget as number) ? monthlyTokenBudget : null,
      monthly_request_budget: Number.isFinite(monthlyRequestBudget as number) ? monthlyRequestBudget : null,
      max_context_messages: maxContextMessages,
      max_output_tokens: maxOutputTokens,
    }
    if (rawCheapKey) shared.cheap_api_key = encryptedCheapKey
    else if (clearCheapKey) shared.cheap_api_key = null

    // Multi-agent failover & SaaS guardrails (migration 064) — only applied when sent
    if ('fallback_provider' in body) {
      const fpRaw = typeof body.fallback_provider === 'string' ? body.fallback_provider : null
      const fp =
        fpRaw === 'openai' ||
        fpRaw === 'anthropic' ||
        fpRaw === 'openai_compatible' ||
        fpRaw === 'gemini'
          ? fpRaw
          : null
      shared.fallback_provider = fp
      shared.fallback_model =
        fp && typeof body.fallback_model === 'string' && body.fallback_model.trim()
          ? body.fallback_model.trim()
          : null
      let fbBase: string | null = null
      if (fp === 'openai_compatible' && typeof body.fallback_base_url === 'string' && body.fallback_base_url.trim()) {
        try {
          normalizeOpenAiCompatibleBaseUrl(body.fallback_base_url.trim())
        } catch (err) {
          return bad(err instanceof AiError ? err.message : t('ai.baseUrlInvalid'))
        }
        fbBase = body.fallback_base_url.trim()
      }
      shared.fallback_base_url = fbBase
    }
    if ('fallback_api_key' in body) {
      const rawFallbackKey = typeof body.fallback_api_key === 'string' ? body.fallback_api_key.trim() : ''
      if (rawFallbackKey) shared.fallback_api_key = encrypt(rawFallbackKey)
      else if (body.fallback_api_key === null) shared.fallback_api_key = null
    }
    if ('blocked_terms' in body) {
      shared.blocked_terms = parseBlockedTerms(
        body.blocked_terms as string[] | string | null | undefined,
      )
    }
    if ('company_profile' in body) {
      shared.company_profile =
        typeof body.company_profile === 'string' && body.company_profile.trim()
          ? body.company_profile.trim()
          : null
    }

    // Only touch the handoff target when the form actually sent the field,
    // so a partial save (e.g. flipping a toggle) doesn't wipe it.
    if (handoffProvided) shared.handoff_agent_id = handoffAgentId
    if (rawEmbeddingsKey) {
      shared.embeddings_api_key = encrypt(rawEmbeddingsKey)
    } else if (clearEmbeddingsKey) {
      shared.embeddings_api_key = null
    }

    if (existing) {
      const clearOldProviderKey =
        provider === 'gemini' && existing.provider !== 'gemini' && !rawKey
      const updatePayload = encryptedKey
        ? { ...shared, api_key: encryptedKey }
        : clearOldProviderKey
          ? { ...shared, api_key: null }
          : shared
      const { error: upErr } = await supabase
        .from('ai_configs')
        .update(updatePayload)
        .eq('account_id', accountId)
      if (upErr) {
        console.error('[ai/config POST] update error:', upErr)
        return NextResponse.json(
          { error: t('ai.saveConfigFailed') },
          { status: 500 },
        )
      }
    } else {
      const { error: insErr } = await supabase.from('ai_configs').insert({
        account_id: accountId,
        created_by: userId,
        api_key: encryptedKey, // nullable for free-tier Gemini using server GEMINI_API_KEY
        ...shared,
      })
      if (insErr) {
        console.error('[ai/config POST] insert error:', insErr)
        return NextResponse.json(
          { error: t('ai.saveConfigFailed') },
          { status: 500 },
        )
      }
    }

    return NextResponse.json({ success: true })
  } catch (err) {
    return toErrorResponse(err)
  }
}

/**
 * DELETE /api/ai/config  (admin+)
 *
 * Removes the account's AI config (turns everything off and forgets the
 * key). Also used to recover from a corrupted encrypted key.
 */
export async function DELETE(request: Request): Promise<Response | NextResponse>
export async function DELETE(): Promise<Response | NextResponse>
export async function DELETE(request?: Request): Promise<Response | NextResponse> {
  try {
    const originCheck = verifySameOriginMutation(request)
    if (!originCheck.ok) {
      return NextResponse.json({ error: originCheck.reason }, { status: 403 })
    }
    const { supabase, accountId } = await requireRole('admin')
    const { error } = await supabase
      .from('ai_configs')
      .delete()
      .eq('account_id', accountId)
    if (error) {
      console.error('[ai/config DELETE] error:', error)
      return NextResponse.json(
        { error: t('ai.deleteConfigFailed') },
        { status: 500 },
      )
    }
    return NextResponse.json({ success: true })
  } catch (err) {
    return toErrorResponse(err)
  }
}
