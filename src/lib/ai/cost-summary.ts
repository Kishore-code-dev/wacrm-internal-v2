import { supabaseAdmin } from '@/lib/flows/admin-client';

export interface CostSummaryData {
  days: number;
  totals: {
    requests: number;
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
    estimated_cost_usd: number;
    cache_hits: number;
  };
  by_task: Record<
    string,
    {
      requests: number;
      total_tokens: number;
      estimated_cost_usd: number;
      cache_hits: number;
    }
  >;
}

export interface CostSettingsData {
  enable_response_cache: boolean;
  response_cache_ttl_seconds: number;
  monthly_token_budget: number | null;
  monthly_request_budget: number | null;
  max_context_messages: number;
  max_output_tokens: number;
}

export const DEFAULT_COST_SETTINGS: CostSettingsData = {
  enable_response_cache: true,
  response_cache_ttl_seconds: 3600,
  monthly_token_budget: 500000,
  monthly_request_budget: 5000,
  max_context_messages: 20,
  max_output_tokens: 512,
};

interface UsageLogRow {
  task_type?: string | null;
  prompt_tokens?: number | null;
  completion_tokens?: number | null;
  total_tokens?: number | null;
  estimated_cost_usd?: number | string | null;
  cache_hit?: boolean | null;
}

export function summarizeAiUsage(rows: UsageLogRow[], days = 30): CostSummaryData {
  const byTask: CostSummaryData['by_task'] = {};
  const summary: CostSummaryData = {
    days,
    totals: {
      requests: rows.length,
      prompt_tokens: 0,
      completion_tokens: 0,
      total_tokens: 0,
      estimated_cost_usd: 0,
      cache_hits: 0,
    },
    by_task: byTask,
  };

  for (const r of rows) {
    summary.totals.prompt_tokens += r.prompt_tokens ?? 0;
    summary.totals.completion_tokens += r.completion_tokens ?? 0;
    summary.totals.total_tokens += r.total_tokens ?? 0;
    summary.totals.estimated_cost_usd += Number(r.estimated_cost_usd ?? 0);
    if (r.cache_hit) summary.totals.cache_hits += 1;

    const task = r.task_type ?? 'unknown';
    summary.by_task[task] ??= {
      requests: 0,
      total_tokens: 0,
      estimated_cost_usd: 0,
      cache_hits: 0,
    };
    summary.by_task[task].requests += 1;
    summary.by_task[task].total_tokens += r.total_tokens ?? 0;
    summary.by_task[task].estimated_cost_usd += Number(r.estimated_cost_usd ?? 0);
    if (r.cache_hit) summary.by_task[task].cache_hits += 1;
  }

  summary.totals.estimated_cost_usd = Number(
    summary.totals.estimated_cost_usd.toFixed(6),
  );
  for (const k of Object.keys(summary.by_task)) {
    summary.by_task[k].estimated_cost_usd = Number(
      summary.by_task[k].estimated_cost_usd.toFixed(6),
    );
  }

  return summary;
}

export async function loadCostSummary(
  accountId: string,
  days = 30,
): Promise<CostSummaryData> {
  const clampedDays = Math.min(90, Math.max(1, days));
  const since = new Date(
    Date.now() - clampedDays * 24 * 60 * 60 * 1000,
  ).toISOString();

  const { data, error } = await supabaseAdmin()
    .from('ai_usage_log')
    .select(
      'task_type, provider, model, prompt_tokens, completion_tokens, total_tokens, estimated_cost_usd, cache_hit, created_at',
    )
    .eq('account_id', accountId)
    .gte('created_at', since)
    .limit(10000);

  if (error) throw error;
  return summarizeAiUsage((data ?? []) as UsageLogRow[], clampedDays);
}

export async function loadCostSettings(
  accountId: string,
): Promise<CostSettingsData> {
  const { data } = await supabaseAdmin()
    .from('ai_configs')
    .select(
      'enable_response_cache,response_cache_ttl_seconds,monthly_token_budget,monthly_request_budget,max_context_messages,max_output_tokens',
    )
    .eq('account_id', accountId)
    .maybeSingle();

  if (!data) return { ...DEFAULT_COST_SETTINGS };

  return {
    enable_response_cache:
      typeof data.enable_response_cache === 'boolean'
        ? data.enable_response_cache
        : DEFAULT_COST_SETTINGS.enable_response_cache,
    response_cache_ttl_seconds:
      typeof data.response_cache_ttl_seconds === 'number'
        ? data.response_cache_ttl_seconds
        : DEFAULT_COST_SETTINGS.response_cache_ttl_seconds,
    monthly_token_budget:
      data.monthly_token_budget === null || typeof data.monthly_token_budget === 'number'
        ? (data.monthly_token_budget as number | null)
        : DEFAULT_COST_SETTINGS.monthly_token_budget,
    monthly_request_budget:
      data.monthly_request_budget === null ||
      typeof data.monthly_request_budget === 'number'
        ? (data.monthly_request_budget as number | null)
        : DEFAULT_COST_SETTINGS.monthly_request_budget,
    max_context_messages:
      typeof data.max_context_messages === 'number'
        ? data.max_context_messages
        : DEFAULT_COST_SETTINGS.max_context_messages,
    max_output_tokens:
      typeof data.max_output_tokens === 'number'
        ? data.max_output_tokens
        : DEFAULT_COST_SETTINGS.max_output_tokens,
  };
}
