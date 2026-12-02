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

import { buildFailoverCandidates, isLimitOrTransientError, type AgentCandidate } from './failover'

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
  failoverUsed?: boolean
  failoverFrom?: string
}

async function callCandidate(
  candidate: AgentCandidate,
  systemPrompt: string,
  messages: ChatMessage[],
  timeoutMs: number,
): Promise<{ text: string; usage: AiUsage | null }> {
  const providerArgs = {
    apiKey: candidate.apiKey,
    model: candidate.model,
    systemPrompt,
    messages,
    timeoutMs,
    baseUrl: candidate.baseUrl,
  }

  switch (candidate.provider) {
    case 'openai':
      return generateOpenAi(providerArgs)
    case 'openai_compatible':
      return generateOpenAiCompatible(providerArgs)
    case 'anthropic':
      return generateAnthropic(providerArgs)
    case 'gemini':
      return generateGemini({
        apiKey: candidate.apiKey,
        model: candidate.model,
        systemPrompt,
        messages,
        maxOutputTokens: candidate.maxOutputTokens,
      })
    default:
      throw new AiError(`Unsupported AI provider: ${candidate.provider}`, {
        code: 'unsupported_provider',
        status: 400,
      })
  }
}

/**
 * Generate the next reply from the account's configured provider.
 * Supports automatic multi-agent failover when quota/rate limits are hit,
 * cheap-model routing, response cache, and cost estimation.
 */
export async function generateReply(args: GenerateArgs): Promise<GenerateResultWithMeta> {
  const { config, systemPrompt, messages } = args
  const includeMeta = Boolean(
    args.taskType ||
      args.accountId ||
      args.db ||
      config.fallbackProvider ||
      config.cheapProvider,
  )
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
            failoverUsed: false,
          }
        : parsed
    }
  }

  const candidates = buildFailoverCandidates(config, taskType)
  const effectiveCandidates: AgentCandidate[] =
    candidates.length > 0
      ? candidates
      : [
          {
            label: 'primary',
            provider: routed.provider,
            model: routed.model,
            baseUrl: routed.baseUrl,
            apiKey: routed.apiKey,
            maxOutputTokens: routed.maxOutputTokens,
          },
        ]

  let result: { text: string; usage: AiUsage | null } | null = null
  let chosenCandidate = effectiveCandidates[0]
  let firstFailedCandidate: AgentCandidate | null = null
  let lastError: unknown = null

  for (let i = 0; i < effectiveCandidates.length; i++) {
    const candidate = effectiveCandidates[i]
    try {
      result = await callCandidate(candidate, systemPrompt, messages, timeoutMs)
      chosenCandidate = candidate
      break
    } catch (err) {
      lastError = err
      const hasNext = i < effectiveCandidates.length - 1
      const canSwitch = hasNext && (isLimitOrTransientError(err) || candidate.label !== 'server_gemini')
      if (canSwitch && isLimitOrTransientError(err)) {
        if (!firstFailedCandidate) firstFailedCandidate = candidate
        console.warn(
          `[ai failover] ${candidate.label} (${candidate.provider}:${candidate.model}) hit limit/transient error; switching to next agent.`,
        )
        continue
      }
      // If user explicitly configured a backup agent and primary failed (even e.g. invalid/revoked key), try explicit backup
      if (hasNext && effectiveCandidates[i + 1]?.label === 'backup') {
        if (!firstFailedCandidate) firstFailedCandidate = candidate
        console.warn(
          `[ai failover] ${candidate.label} (${candidate.provider}:${candidate.model}) failed; switching to backup agent.`,
        )
        continue
      }
      throw err
    }
  }

  if (!result) {
    throw lastError ?? new AiError('All configured AI agents failed', { code: 'ai_error', status: 502 })
  }

  const parsed = parseGeneration(result.text, result.usage)
  const estimatedCostUsd = estimateAiCostUsd({
    provider: chosenCandidate.provider,
    model: chosenCandidate.model,
    promptTokens: result.usage?.promptTokens ?? 0,
    completionTokens: result.usage?.completionTokens ?? 0,
  })

  if (cacheEnabled && args.db && args.accountId) {
    const cacheKey = buildAiCacheKey({
      taskType,
      provider: chosenCandidate.provider,
      model: chosenCandidate.model,
      systemPrompt,
      messages,
    })
    await setCachedAiResponse(args.db, {
      accountId: args.accountId,
      cacheKey,
      taskType,
      provider: chosenCandidate.provider,
      model: chosenCandidate.model,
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
        providerUsed: chosenCandidate.provider,
        modelUsed: chosenCandidate.model,
        failoverUsed: Boolean(firstFailedCandidate),
        failoverFrom: firstFailedCandidate
          ? `${firstFailedCandidate.provider}:${firstFailedCandidate.model}`
          : undefined,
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
