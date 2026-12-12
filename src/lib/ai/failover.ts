import type { AiConfig, AiProvider } from './types'
import { GEMINI_FREE_MODEL, getServerGeminiApiKey, hasGeminiEnvKey } from './gemini'

export interface AgentCandidate {
  label: 'primary' | 'backup' | 'cheap' | 'server_gemini'
  provider: AiProvider
  model: string
  baseUrl: string | null
  apiKey: string
  maxOutputTokens: number
}

export function isLimitOrTransientError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false
  const e = err as { code?: string; status?: number; message?: string }
  const code = String(e.code ?? '').toLowerCase()
  const status = Number(e.status ?? 0)
  const msg = String(e.message ?? '').toLowerCase()

  if (status === 429 || status === 402 || status === 408 || status >= 500) {
    return true
  }
  if (
    code === 'rate_limited' ||
    code === 'quota_exceeded' ||
    code === 'timeout' ||
    code === 'empty_response' ||
    code === 'gemini_error' ||
    code === 'upstream_error'
  ) {
    return true
  }
  return (
    msg.includes('rate limit') ||
    msg.includes('quota') ||
    msg.includes('resource_exhausted') ||
    msg.includes('limit reached') ||
    msg.includes('too many requests') ||
    msg.includes('429') ||
    msg.includes('insufficient_quota') ||
    msg.includes('overloaded')
  )
}

export function buildFailoverCandidates(
  config: AiConfig,
  taskType: 'reply' | 'draft' | 'classify' | 'summary' | 'content',
): AgentCandidate[] {
  const candidates: AgentCandidate[] = []
  const seen = new Set<string>()

  const pushUnique = (c: AgentCandidate | null) => {
    if (!c) return
    if (!c.provider || !c.model) return
    if (c.provider !== 'gemini' && !c.apiKey) return
    if (c.provider === 'gemini' && !c.apiKey && !hasGeminiEnvKey()) return
    const key = `${c.provider}::${c.model}::${c.baseUrl ?? ''}::${c.apiKey.slice(-6)}`
    if (seen.has(key)) return
    seen.add(key)
    candidates.push(c)
  }

  const useCheapFirst = taskType === 'classify' || taskType === 'summary'
  if (useCheapFirst && config.cheapProvider && config.cheapModel) {
    pushUnique({
      label: 'cheap',
      provider: config.cheapProvider,
      model: config.cheapModel,
      baseUrl: config.cheapBaseUrl,
      apiKey: config.cheapApiKey ?? config.apiKey,
      maxOutputTokens: Math.min(config.maxOutputTokens, 256),
    })
  }

  pushUnique({
    label: 'primary',
    provider: config.provider,
    model: config.model,
    baseUrl: config.baseUrl,
    apiKey: config.apiKey,
    maxOutputTokens: config.maxOutputTokens,
  })

  if (config.fallbackProvider && config.fallbackModel) {
    pushUnique({
      label: 'backup',
      provider: config.fallbackProvider,
      model: config.fallbackModel,
      baseUrl: config.fallbackBaseUrl ?? null,
      apiKey: config.fallbackApiKey ?? '',
      maxOutputTokens: config.maxOutputTokens,
    })
  }

  if (config.cheapProvider && config.cheapModel) {
    pushUnique({
      label: 'cheap',
      provider: config.cheapProvider,
      model: config.cheapModel,
      baseUrl: config.cheapBaseUrl,
      apiKey: config.cheapApiKey ?? config.apiKey,
      maxOutputTokens: config.maxOutputTokens,
    })
  }

  if (hasGeminiEnvKey()) {
    pushUnique({
      label: 'server_gemini',
      provider: 'gemini',
      model: GEMINI_FREE_MODEL,
      baseUrl: null,
      apiKey: getServerGeminiApiKey(),
      maxOutputTokens: config.maxOutputTokens,
    })
  }

  return candidates
}
