import fs from 'node:fs'
import path from 'node:path'
import { GoogleGenAI, Type } from '@google/genai'
import { AiError, type AiConfig, type AiUsage, type ChatMessage } from './types'

export const GEMINI_FREE_MODEL = 'gemini-4-hydrogen'
export const GEMINI_FREE_FALLBACK_MODEL = 'gemini-3.1-flash-lite'
export const GEMINI_IMAGE_MODEL = 'gemini-3.1-flash-lite-image'

function isTransientHighDemandError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err ?? '').toLowerCase()
  return msg.includes('503') || msg.includes('unavailable') || msg.includes('high demand') || msg.includes('overloaded')
}

function isUsableGeminiKey(raw: string | null | undefined): raw is string {
  const key = raw?.trim()
  if (!key || key.length < 12) return false
  if (
    /^(dummy|placeholder|your[-_]|example|changeme|my[-_]?gemini|insert|replace|enter|none|null|undefined|test[-_]?key)/i.test(
      key,
    )
  ) {
    return false
  }
  return true
}

let cachedEnvLocalKey: { mtimeMs: number; value: string } | null = null

function readDotEnvLocalGeminiKey(): string {
  if (process.env.VITEST === 'true') return ''
  try {
    const envPath = path.join(process.cwd(), '.env.local')
    const stat = fs.statSync(envPath)
    if (cachedEnvLocalKey && cachedEnvLocalKey.mtimeMs === stat.mtimeMs) {
      return cachedEnvLocalKey.value
    }
    const content = fs.readFileSync(envPath, 'utf8')
    let found = ''
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim()
      if (!line || line.startsWith('#')) continue
      if (line.startsWith('GEMINI_API_KEY=')) {
        const val = line
          .slice('GEMINI_API_KEY='.length)
          .trim()
          .replace(/^(['"])(.*)\1$/, '$2')
        if (isUsableGeminiKey(val)) {
          found = val
        }
        break
      }
    }
    cachedEnvLocalKey = { mtimeMs: stat.mtimeMs, value: found }
    return found
  } catch {
    return ''
  }
}

export function getServerGeminiApiKey(): string {
  const envKey = process.env.GEMINI_API_KEY?.trim()
  if (isUsableGeminiKey(envKey)) return envKey
  const localKey = readDotEnvLocalGeminiKey()
  if (isUsableGeminiKey(localKey)) return localKey
  return ''
}

export function hasGeminiEnvKey(): boolean {
  return Boolean(getServerGeminiApiKey())
}

export function getGeminiClient(explicitApiKey?: string | null): GoogleGenAI {
  const apiKey = (explicitApiKey && explicitApiKey.trim()) || getServerGeminiApiKey()
  if (!apiKey) {
    throw new AiError('Gemini API key is not configured on the server (GEMINI_API_KEY)', {
      code: 'ai_not_configured',
      status: 400,
    })
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  })
}

export function buildServerGeminiConfig(overrides?: Partial<AiConfig>): AiConfig {
  const serverKey = getServerGeminiApiKey()
  return {
    provider: 'gemini',
    model: GEMINI_FREE_MODEL,
    baseUrl: null,
    apiKey: serverKey,
    systemPrompt: overrides?.systemPrompt ?? null,
    isActive: true,
    autoReplyEnabled: overrides?.autoReplyEnabled ?? true,
    autoReplyMaxPerConversation: overrides?.autoReplyMaxPerConversation ?? 5,
    handoffAgentId: overrides?.handoffAgentId ?? null,
    embeddingsApiKey: overrides?.embeddingsApiKey ?? null,
    cheapProvider: 'gemini',
    cheapModel: GEMINI_FREE_MODEL,
    cheapBaseUrl: null,
    cheapApiKey: serverKey,
    enableResponseCache: overrides?.enableResponseCache ?? true,
    responseCacheTtlSeconds: overrides?.responseCacheTtlSeconds ?? 3600,
    monthlyTokenBudget: overrides?.monthlyTokenBudget ?? null,
    monthlyRequestBudget: overrides?.monthlyRequestBudget ?? null,
    maxContextMessages: overrides?.maxContextMessages ?? 20,
    maxOutputTokens: overrides?.maxOutputTokens ?? 1024,
    fallbackProvider: overrides?.fallbackProvider ?? null,
    fallbackModel: overrides?.fallbackModel ?? null,
    fallbackBaseUrl: overrides?.fallbackBaseUrl ?? null,
    fallbackApiKey: overrides?.fallbackApiKey ?? null,
    blockedTerms: overrides?.blockedTerms ?? [],
    companyProfile: overrides?.companyProfile ?? null,
  }
}

export async function callGeminiText(args: {
  systemPrompt: string
  messages: ChatMessage[]
  model?: string
  apiKey?: string | null
  maxOutputTokens?: number
  responseMimeType?: string
}): Promise<{ text: string; usage: AiUsage | null }> {
  const ai = getGeminiClient(args.apiKey)
  const model = args.model?.trim() || GEMINI_FREE_MODEL

  const contents = args.messages.map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content }],
  }))

  try {
    let response
    try {
      response = await ai.models.generateContent({
        model,
        contents,
        config: {
          systemInstruction: args.systemPrompt || undefined,
          maxOutputTokens: args.maxOutputTokens ?? 1024,
          ...(args.responseMimeType ? { responseMimeType: args.responseMimeType } : {}),
        },
      })
    } catch (firstErr) {
      if (model === GEMINI_FREE_MODEL && isTransientHighDemandError(firstErr)) {
        response = await ai.models.generateContent({
          model: GEMINI_FREE_FALLBACK_MODEL,
          contents,
          config: {
            systemInstruction: args.systemPrompt || undefined,
            maxOutputTokens: args.maxOutputTokens ?? 1024,
            ...(args.responseMimeType ? { responseMimeType: args.responseMimeType } : {}),
          },
        })
      } else {
        throw firstErr
      }
    }

    const text = typeof response.text === 'string' ? response.text.trim() : ''
    if (!text) {
      throw new AiError('Gemini returned an empty response', {
        code: 'empty_response',
        status: 502,
      })
    }

    const meta = response.usageMetadata
    const usage: AiUsage | null = meta
      ? {
          promptTokens: meta.promptTokenCount ?? 0,
          completionTokens: meta.candidatesTokenCount ?? 0,
          totalTokens:
            meta.totalTokenCount ??
            (meta.promptTokenCount ?? 0) + (meta.candidatesTokenCount ?? 0),
        }
      : null

    return { text, usage }
  } catch (err) {
    if (err instanceof AiError) throw err
    let message = err instanceof Error ? err.message : 'Gemini request failed'
    try {
      const parsed = JSON.parse(message) as { error?: { message?: string } }
      if (parsed?.error?.message) message = parsed.error.message
    } catch {
      // keep raw string when not JSON
    }
    const lower = message.toLowerCase()
    if (lower.includes('429') || lower.includes('quota') || lower.includes('rate')) {
      throw new AiError(message, { code: 'rate_limited', status: 429 })
    }
    if (
      lower.includes('api_key_invalid') ||
      lower.includes('api key not valid') ||
      lower.includes('api key') ||
      lower.includes('401') ||
      lower.includes('403')
    ) {
      throw new AiError(message, { code: 'invalid_key', status: 400 })
    }
    throw new AiError(message, { code: 'gemini_error', status: 502 })
  }
}

export interface MarketingGraphicSpec {
  headline: string
  subheadline: string
  badgeText: string
  ctaText: string
  accentHex: string
  layoutVariant: 'square' | 'landscape'
}

export async function generateGeminiMarketingGraphicSpec(args: {
  prompt: string
  brandName?: string
  layoutVariant?: 'square' | 'landscape'
}): Promise<{ spec: MarketingGraphicSpec; usage: AiUsage | null }> {
  const ai = getGeminiClient()
  const layoutVariant = args.layoutVariant ?? 'landscape'
  const brand = args.brandName?.trim() || 'WACRM STUDIO'

  let response
  try {
    const specConfig = {
      systemInstruction:
        'You are a senior digital marketing creative director. Produce crisp, scannable campaign graphic text fields. Keep headline <= 42 chars, subheadline <= 78 chars, badgeText <= 20 chars uppercase, ctaText <= 24 chars, and choose a tasteful high-contrast hex accent color starting with #.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          headline: { type: Type.STRING },
          subheadline: { type: Type.STRING },
          badgeText: { type: Type.STRING },
          ctaText: { type: Type.STRING },
          accentHex: { type: Type.STRING },
        },
        required: ['headline', 'subheadline', 'badgeText', 'ctaText', 'accentHex'],
      },
    }
    const specContents = [
      {
        role: 'user',
        parts: [
          {
            text: `Create a high-converting campaign banner copy specification for this marketing brief:\n\nBrief: ${args.prompt}\nBrand badge: ${brand}`,
          },
        ],
      },
    ]
    try {
      response = await ai.models.generateContent({
        model: GEMINI_FREE_MODEL,
        contents: specContents,
        config: specConfig,
      })
    } catch (firstErr) {
      if (isTransientHighDemandError(firstErr)) {
        response = await ai.models.generateContent({
          model: GEMINI_FREE_FALLBACK_MODEL,
          contents: specContents,
          config: specConfig,
        })
      } else {
        throw firstErr
      }
    }
  } catch (err) {
    if (err instanceof AiError) throw err
    let message = err instanceof Error ? err.message : 'Gemini request failed'
    try {
      const parsed = JSON.parse(message) as { error?: { message?: string } }
      if (parsed?.error?.message) message = parsed.error.message
    } catch {
      // keep raw string when not JSON
    }
    const lower = message.toLowerCase()
    if (lower.includes('429') || lower.includes('quota') || lower.includes('rate')) {
      throw new AiError(message, { code: 'rate_limited', status: 429 })
    }
    if (
      lower.includes('api_key_invalid') ||
      lower.includes('api key not valid') ||
      lower.includes('api key') ||
      lower.includes('401') ||
      lower.includes('403')
    ) {
      throw new AiError(
        'Gemini API key is not valid. Please check GEMINI_API_KEY in Settings > Secrets.',
        { code: 'invalid_key', status: 400 },
      )
    }
    throw new AiError(message, { code: 'gemini_error', status: 502 })
  }

  const rawText = typeof response.text === 'string' ? response.text : '{}'
  const parsed = JSON.parse(rawText) as Partial<MarketingGraphicSpec>
  const accent =
    typeof parsed.accentHex === 'string' && /^#[0-9a-fA-F]{6}$/.test(parsed.accentHex)
      ? parsed.accentHex
      : '#dc2626'

  const meta = response.usageMetadata
  const usage: AiUsage | null = meta
    ? {
        promptTokens: meta.promptTokenCount ?? 0,
        completionTokens: meta.candidatesTokenCount ?? 0,
        totalTokens:
          meta.totalTokenCount ??
          (meta.promptTokenCount ?? 0) + (meta.candidatesTokenCount ?? 0),
      }
    : null

  return {
    spec: {
      headline: (parsed.headline || args.prompt).slice(0, 46),
      subheadline: (parsed.subheadline || 'Direct WhatsApp & Meta campaign automation').slice(0, 82),
      badgeText: (parsed.badgeText || brand).toUpperCase().slice(0, 22),
      ctaText: (parsed.ctaText || 'Chat on WhatsApp').slice(0, 26),
      accentHex: accent,
      layoutVariant,
    },
    usage,
  }
}

export async function generateGeminiRasterImage(args: {
  prompt: string
  aspectRatio?: '1:1' | '16:9' | '4:3' | '3:4' | '9:16'
  apiKey?: string | null
  model?: string
}): Promise<{ b64_json: string; mimeType: string; model: string }> {
  const ai = getGeminiClient(args.apiKey)
  const model = args.model?.trim() || GEMINI_IMAGE_MODEL
  const aspectRatio = args.aspectRatio ?? '1:1'

  try {
    const response = await ai.models.generateContent({
      model,
      contents: {
        parts: [{ text: args.prompt }],
      },
      config: {
        imageConfig: { aspectRatio },
      },
    })

    const parts = response.candidates?.[0]?.content?.parts ?? []
    for (const part of parts) {
      if (part.inlineData?.data) {
        return {
          b64_json: part.inlineData.data,
          mimeType: part.inlineData.mimeType || 'image/png',
          model,
        }
      }
    }

    throw new AiError('Gemini image model returned no image bytes', {
      code: 'empty_response',
      status: 502,
    })
  } catch (err) {
    if (err instanceof AiError) throw err
    let message = err instanceof Error ? err.message : 'Gemini image generation failed'
    try {
      const parsed = JSON.parse(message) as { error?: { message?: string } }
      if (parsed?.error?.message) message = parsed.error.message
    } catch {
      // keep raw string
    }
    const lower = message.toLowerCase()
    if (lower.includes('429') || lower.includes('quota') || lower.includes('rate') || lower.includes('resource_exhausted')) {
      throw new AiError(message, { code: 'rate_limited', status: 429 })
    }
    if (lower.includes('api_key_invalid') || lower.includes('401') || lower.includes('403')) {
      throw new AiError(message, { code: 'invalid_key', status: 400 })
    }
    throw new AiError(message, { code: 'gemini_error', status: 502 })
  }
}
