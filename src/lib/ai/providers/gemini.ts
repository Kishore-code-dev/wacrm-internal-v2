import { callGeminiText, GEMINI_FREE_MODEL } from '../gemini'
import type { ChatMessage, ProviderResult } from '../types'

export async function generateGemini(args: {
  apiKey?: string | null
  model?: string
  systemPrompt: string
  messages: ChatMessage[]
  maxOutputTokens?: number
}): Promise<ProviderResult> {
  return callGeminiText({
    apiKey: args.apiKey,
    model: args.model || GEMINI_FREE_MODEL,
    systemPrompt: args.systemPrompt,
    messages: args.messages,
    maxOutputTokens: args.maxOutputTokens ?? 1024,
  })
}
