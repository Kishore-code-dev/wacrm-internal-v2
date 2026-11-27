import type { SupabaseClient } from '@supabase/supabase-js'
import type { AiProvider, AiUsage } from './types'

export interface LogAiUsageArgs {
  accountId: string
  /** Null for a draft not tied to one thread, or when the row was
   *  deleted between generation and logging. */
  conversationId: string | null
  mode: 'auto_reply' | 'draft'
  provider: AiProvider
  model: string
  /** Provider usage; a no-op when null (nothing worth recording). */
  usage: AiUsage | null
  taskType?: string
  estimatedCostUsd?: number
  cacheHit?: boolean
}

/**
 * Best-effort append to `ai_usage_log` — one row per LLM call, for cost
 * visibility on the account's BYO key. NEVER throws: usage accounting
 * must not fail a reply the customer is waiting on, so any DB error is
 * logged and swallowed. Skips entirely when the provider didn't report
 * usage (we'd only be writing zeros).
 *
 * Pass the service-role admin client from the webhook, or the RLS-scoped
 * SSR client from a route — writes land either way (there's no
 * `authenticated` INSERT policy, so an SSR write relies on the service
 * role; callers that must persist from a route should pass the admin
 * client).
 */
export async function logAiUsage(
  db: SupabaseClient,
  args: LogAiUsageArgs,
): Promise<void> {
  if (!args.usage) return
  try {
    const { error } = await db.from('ai_usage_log').insert({
      account_id: args.accountId,
      conversation_id: args.conversationId,
      mode: args.mode,
      provider: args.provider,
      model: args.model,
      prompt_tokens: args.usage.promptTokens,
      completion_tokens: args.usage.completionTokens,
      total_tokens: args.usage.totalTokens,
      task_type: args.taskType ?? (args.mode === 'draft' ? 'draft' : 'reply'),
      estimated_cost_usd: args.estimatedCostUsd ?? 0,
      cache_hit: args.cacheHit ?? false,
    })
    if (error) {
      console.error('[ai usage] log insert failed:', error)
    }
  } catch (err) {
    console.error('[ai usage] log insert threw:', err)
  }
}

export async function getMonthlyAiUsage(db: SupabaseClient, accountId: string) {
  const start = new Date();
  start.setUTCDate(1);
  start.setUTCHours(0, 0, 0, 0);
  const { data, error } = await db
    .from('ai_usage_log')
    .select('total_tokens, estimated_cost_usd')
    .eq('account_id', accountId)
    .gte('created_at', start.toISOString())
    .limit(20000);
  if (error) throw error;
  const rows = data ?? [];
  return {
    requests: rows.length,
    totalTokens: rows.reduce((s, r) => s + (r.total_tokens ?? 0), 0),
    estimatedCostUsd: rows.reduce((s, r) => s + Number(r.estimated_cost_usd ?? 0), 0),
  };
}
