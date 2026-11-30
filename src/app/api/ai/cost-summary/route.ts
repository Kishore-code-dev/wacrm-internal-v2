import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/flows/admin-client';

export async function GET(request: Request) {
  try {
    const ctx = await requireRole('admin');
    const url = new URL(request.url);
    const days = Math.min(90, Math.max(1, Number(url.searchParams.get('days') || 30)));
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();

    const { data, error } = await supabaseAdmin()
      .from('ai_usage_log')
      .select('task_type, provider, model, prompt_tokens, completion_tokens, total_tokens, estimated_cost_usd, cache_hit, created_at')
      .eq('account_id', ctx.account.id)
      .gte('created_at', since)
      .limit(10000);
    if (error) throw error;

    const rows = data ?? [];
    const byTask: Record<
      string,
      { requests: number; total_tokens: number; estimated_cost_usd: number; cache_hits: number }
    > = {};
    const summary = {
      days,
      totals: { requests: rows.length, prompt_tokens: 0, completion_tokens: 0, total_tokens: 0, estimated_cost_usd: 0, cache_hits: 0 },
      by_task: byTask,
    };
    for (const r of rows) {
      summary.totals.prompt_tokens += r.prompt_tokens ?? 0;
      summary.totals.completion_tokens += r.completion_tokens ?? 0;
      summary.totals.total_tokens += r.total_tokens ?? 0;
      summary.totals.estimated_cost_usd += Number(r.estimated_cost_usd ?? 0);
      if (r.cache_hit) summary.totals.cache_hits += 1;
      const task = r.task_type ?? 'unknown';
      summary.by_task[task] ??= { requests: 0, total_tokens: 0, estimated_cost_usd: 0, cache_hits: 0 };
      summary.by_task[task].requests += 1;
      summary.by_task[task].total_tokens += r.total_tokens ?? 0;
      summary.by_task[task].estimated_cost_usd += Number(r.estimated_cost_usd ?? 0);
      if (r.cache_hit) summary.by_task[task].cache_hits += 1;
    }
    summary.totals.estimated_cost_usd = Number(summary.totals.estimated_cost_usd.toFixed(6));
    for (const k of Object.keys(summary.by_task)) summary.by_task[k].estimated_cost_usd = Number(summary.by_task[k].estimated_cost_usd.toFixed(6));

    return NextResponse.json({ data: summary });
  } catch (err) {
    return toErrorResponse(err);
  }
}
