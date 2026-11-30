import type { SupabaseClient } from '@supabase/supabase-js'
import type { AiProvider, AiUsage } from './types'

export interface LogAiUsageArgs {
  accountId: string
  conversationId: string | null
  mode: 'auto_reply' | 'draft'
  provider: AiProvider
  model: string
  usage: AiUsage | null
  taskType?: string
  estimatedCostUsd?: number
  cacheHit?: boolean
}

export async function logAiUsage(
  db: SupabaseClient,
  args: LogAiUsageArgs,
): Promise<void> {
  if (!args.usage) return
  try {
    const row: Record<string, unknown> = {
      account_id: args.accountId,
      conversation_id: args.conversationId,
      mode: args.mode,
      provider: args.provider,
      model: args.model,
      prompt_tokens: args.usage.promptTokens,
      completion_tokens: args.usage.completionTokens,
      total_tokens: args.usage.totalTokens,
    }
    if (args.taskType !== undefined) row.task_type = args.taskType
    if (args.estimatedCostUsd !== undefined) row.estimated_cost_usd = args.estimatedCostUsd
    if (args.cacheHit !== undefined) row.cache_hit = args.cacheHit

    const { error } = await db.from('ai_usage_log').insert(row)
    if (error) {
      console.error('[ai usage] log insert failed:', error)
    }
  } catch (err) {
    console.error('[ai usage] log insert threw:', err)
  }
}

export async function getMonthlyAiUsage(db: SupabaseClient, accountId: string) {
  const start = new Date()
  start.setUTCDate(1)
  start.setUTCHours(0, 0, 0, 0)
  const { data, error } = await db
    .from('ai_usage_log')
    .select('total_tokens, estimated_cost_usd')
    .eq('account_id', accountId)
    .gte('created_at', start.toISOString())
    .limit(20000)
  if (error) throw error
  const rows = data ?? []
  return {
    requests: rows.length,
    totalTokens: rows.reduce((s, r) => s + (r.total_tokens ?? 0), 0),
    estimatedCostUsd: rows.reduce((s, r) => s + Number(r.estimated_cost_usd ?? 0), 0),
  }
}
