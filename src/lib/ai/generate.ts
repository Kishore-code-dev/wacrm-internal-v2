import type { SupabaseClient } from '@supabase/supabase-js'
import {
  AiError,
  type AiConfig,
  type AiProvider,
  type AiUsage,
  type ChatMessage,
  type GenerateResult,
} from './types'
import { HANDOFF_SENTINEL, aiRequestTimeoutMs } from './defaults'
import { generateOpenAi } from './providers/openai'
import { generateOpenAiCompatible } from './providers/openai-compatible'
import { generateAnthropic } from './providers/anthropic'
import { generateGemini } from './providers/gemini'
import { buildAiCacheKey, getCachedAiResponse, setCachedAiResponse } from './cache'
import { getEffectiveModelForTask, estimateAiCostUsd } from './cost'

export interface GenerateArgs {
  config: AiConfig
  /** Fully-built system prompt (see `buildSystemPrompt`). */
  systemPrompt: string
  /** Recent conversation turns, oldest first. */
  messages: ChatMessage[]
  /** Optional cost/routing controls */
  taskType?: 'reply' | 'draft' | 'classify' | 'summary' | 'content'
  accountId?: string
  db?: SupabaseClient
  cacheEnabled?: boolean
}

export type GenerateResultWithMeta = GenerateResult & {
  cacheHit?: boolean
  estimatedCostUsd?: number
  providerUsed?: AiProvider
  modelUsed?: string
}

/**
 * Generate the next reply from the account's configured provider.
 * Supports cheap-model routing, response cache, and cost estimation.
 */
export async function generateReply(args: GenerateArgs): Promise<GenerateResultWithMeta> {
  const { config, systemPrompt, messages } = args
  const includeMeta = Boolean(args.taskType || args.accountId || args.db)
  const taskType = args.taskType ?? 'reply'
  const timeoutMs = aiRequestTimeoutMs()
  const routed = getEffectiveModelForTask(config, taskType)
  const cacheEnabled = args.cacheEnabled ?? config.enableResponseCache

  if (cacheEnabled && args.db && args.accountId) {
    const cacheKey = buildAiCacheKey({
      taskType,
      provider: routed.provider,
      model: routed.model,
      systemPrompt,
      messages,
    })
    const cached = await getCachedAiResponse(args.db, args.accountId, cacheKey)
    if (cached?.response_text) {
      const parsed = parseGeneration(cached.response_text, {
        promptTokens: cached.prompt_tokens ?? 0,
        completionTokens: cached.completion_tokens ?? 0,
        totalTokens: (cached.prompt_tokens ?? 0) + (cached.completion_tokens ?? 0),
      })
      return includeMeta
        ? {
            ...parsed,
            cacheHit: true,
            estimatedCostUsd: 0,
            providerUsed: routed.provider,
            modelUsed: routed.model,
          }
        : parsed
    }
  }

  const providerArgs = {
    apiKey: routed.apiKey,
    model: routed.model,
    systemPrompt,
    messages,
    timeoutMs,
    baseUrl: routed.baseUrl,
  }

  let result: { text: string; usage: AiUsage | null }
  switch (routed.provider) {
    case 'openai':
      result = await generateOpenAi(providerArgs)
      break
    case 'openai_compatible':
    case 'nvidia':
      result = await generateOpenAiCompatible(providerArgs)
      break
    case 'anthropic':
      result = await generateAnthropic(providerArgs)
      break
    case 'gemini':
      result = await generateGemini({
        apiKey: routed.apiKey,
        model: routed.model,
        systemPrompt,
        messages,
        maxOutputTokens: routed.maxOutputTokens,
      })
      break
    default:
      throw new AiError(`Unsupported AI provider: ${routed.provider}`, {
        code: 'unsupported_provider',
        status: 400,
      })
  }

  const parsed = parseGeneration(result.text, result.usage)
  const estimatedCostUsd = estimateAiCostUsd({
    provider: routed.provider,
    model: routed.model,
    promptTokens: result.usage?.promptTokens ?? 0,
    completionTokens: result.usage?.completionTokens ?? 0,
  })

  if (cacheEnabled && args.db && args.accountId) {
    const cacheKey = buildAiCacheKey({
      taskType,
      provider: routed.provider,
      model: routed.model,
      systemPrompt,
      messages,
    })
    await setCachedAiResponse(args.db, {
      accountId: args.accountId,
      cacheKey,
      taskType,
      provider: routed.provider,
      model: routed.model,
      responseText: result.text,
      responseJson: { handoff: parsed.handoff },
      promptTokens: result.usage?.promptTokens ?? 0,
      completionTokens: result.usage?.completionTokens ?? 0,
      ttlSeconds: config.responseCacheTtlSeconds,
    })
  }

  return includeMeta
    ? {
        ...parsed,
        cacheHit: false,
        estimatedCostUsd,
        providerUsed: routed.provider,
        modelUsed: routed.model,
      }
    : parsed
}

/**
 * Split the raw model output into `{ text, handoff, usage }`.
 */
export function parseGeneration(
  raw: string,
  usage: AiUsage | null = null,
): GenerateResult {
  const handoff = raw.includes(HANDOFF_SENTINEL)
  const text = raw.split(HANDOFF_SENTINEL).join('').trim()
  return { text, handoff, usage }
}
