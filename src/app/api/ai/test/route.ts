import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit'
import { decrypt } from '@/lib/whatsapp/encryption'
import { validateAiCredentials } from '@/lib/ai/validate'
import { AiError, type AiProvider } from '@/lib/ai/types'
import { normalizeOpenAiCompatibleBaseUrl } from '@/lib/ai/providers/openai-compatible'
import { canReuseStoredAiKey } from '@/lib/ai/stored-key'
import { getServerGeminiApiKey } from '@/lib/ai/gemini'
import { isDummySupabaseEnv } from '@/lib/supabase/dummy-fetch'
import { getT } from '@/lib/i18n/translate'

const t = getT('Api')

/**
 * POST /api/ai/test  (admin+)
 *
 * "Test key" button: validate a candidate provider/model/key against
 * the provider WITHOUT saving. When `api_key` is omitted the stored
 * key is used, so an admin can re-test an existing config (e.g. after
 * changing the model). Returns `{ ok: true }` on success, 400 with the
 * provider's message on failure.
 */
export async function POST(request: Request) {
  try {
    const { supabase, accountId, userId } = await requireRole('admin')

    const limit = checkRateLimit(`ai-test:${userId}`, RATE_LIMITS.adminAction)
    if (!limit.success) return rateLimitResponse(limit)

    const body = await request.json().catch(() => null)
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: t('common.invalidRequestBody') }, { status: 400 })
    }

    const provider = body.provider as AiProvider
    if (
      provider !== 'openai' &&
      provider !== 'anthropic' &&
      provider !== 'openai_compatible' &&
      provider !== 'gemini'
    ) {
      return NextResponse.json(
        { error: t('ai.providerInvalid') },
        { status: 400 },
      )
    }
    const model = typeof body.model === 'string' ? body.model.trim() : ''
    if (!model) {
      return NextResponse.json({ error: t('ai.modelRequired') }, { status: 400 })
    }
    const baseUrlProvided = 'base_url' in body
    const requestedBaseUrl = typeof body.base_url === 'string' ? body.base_url.trim() : ''
    const isBackupTarget = body.target === 'backup'
    interface ExistingTestRow {
      api_key: string
      provider: AiProvider
      base_url: string | null
      fallback_api_key?: string | null
      fallback_provider?: AiProvider | null
      fallback_base_url?: string | null
    }
    let existing: ExistingTestRow | null = null

    const rawKey = typeof body.api_key === 'string' ? body.api_key.trim() : ''
    let apiKeyPlain = rawKey
    if (!apiKeyPlain || provider === 'openai_compatible') {
      const selectCols = isBackupTarget
        ? 'api_key, provider, base_url, fallback_api_key, fallback_provider, fallback_base_url'
        : 'api_key, provider, base_url'
      const { data } = await supabase
        .from('ai_configs')
        .select(selectCols)
        .eq('account_id', accountId)
        .maybeSingle()
      existing = (data as unknown as ExistingTestRow | null) ?? null
    }
    const storedRowSnapshot: ExistingTestRow | null = existing
    let baseUrl: string | null = null
    if (provider === 'openai_compatible') {
      const storedBase = isBackupTarget ? storedRowSnapshot?.fallback_base_url : storedRowSnapshot?.base_url
      const storedProv = isBackupTarget ? storedRowSnapshot?.fallback_provider : storedRowSnapshot?.provider
      const candidate = baseUrlProvided
        ? requestedBaseUrl
        : storedProv === 'openai_compatible'
          ? (storedBase ?? '').trim()
          : ''
      if (!candidate) return NextResponse.json({ error: t('ai.baseUrlRequired'), code: 'invalid_base_url' }, { status: 400 })
      try {
        normalizeOpenAiCompatibleBaseUrl(candidate)
      } catch (err) {
        return NextResponse.json({ error: err instanceof AiError ? err.message : t('ai.baseUrlInvalid'), code: 'invalid_base_url' }, { status: 400 })
      }
      baseUrl = candidate
    }

    if (provider === 'gemini') {
      const effectiveGeminiKey = apiKeyPlain || getServerGeminiApiKey()
      if (!effectiveGeminiKey) {
        if (isDummySupabaseEnv()) {
          return NextResponse.json({ ok: true, simulated: true })
        }
        return NextResponse.json(
          {
            error:
              'Gemini free-tier workspace is selected, but GEMINI_API_KEY is not attached in Secrets yet (you can still Save now and connect a free AI Studio key or upgrade later).',
          },
          { status: 400 },
        )
      }
      apiKeyPlain = effectiveGeminiKey
    }

    if (!apiKeyPlain) {
      if (isDummySupabaseEnv()) {
        return NextResponse.json({ ok: true, simulated: true })
      }
      const storedCipher = isBackupTarget ? storedRowSnapshot?.fallback_api_key : storedRowSnapshot?.api_key
      const storedRowForReuse = isBackupTarget
        ? {
            provider: storedRowSnapshot?.fallback_provider ?? provider,
            base_url: storedRowSnapshot?.fallback_base_url ?? null,
          }
        : storedRowSnapshot
      if (!storedCipher || !storedRowForReuse || !canReuseStoredAiKey(storedRowForReuse, provider, baseUrl)) {
        return NextResponse.json(
          { error: t('ai.enterApiKey') },
          { status: 400 },
        )
      }
      try {
        apiKeyPlain = decrypt(storedCipher)
      } catch {
        return NextResponse.json(
          { error: t('ai.storedKeyReenter') },
          { status: 400 },
        )
      }
    }

    if (isDummySupabaseEnv() && (apiKeyPlain.startsWith('dummy') || apiKeyPlain === 'test-key')) {
      return NextResponse.json({ ok: true, simulated: true })
    }

    try {
      await validateAiCredentials({
        provider,
        model,
        apiKey: apiKeyPlain,
        baseUrl,
        systemPrompt: null,
        isActive: true,
        autoReplyEnabled: false,
        autoReplyMaxPerConversation: 3,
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
      console.error('[ai/test] validation error:', err)
      return NextResponse.json(
        { error: t('ai.validateFailed') },
        { status: 400 },
      )
    }

    return NextResponse.json({ ok: true })
  } catch (err) {
    return toErrorResponse(err)
  }
}
