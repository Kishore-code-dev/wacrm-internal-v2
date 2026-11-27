import crypto from 'crypto';
import type { SupabaseClient } from '@supabase/supabase-js';

export function buildAiCacheKey(parts: Record<string, unknown>): string {
  const json = JSON.stringify(parts, Object.keys(parts).sort());
  return crypto.createHash('sha256').update(json).digest('hex');
}

export async function getCachedAiResponse(
  db: SupabaseClient,
  accountId: string,
  cacheKey: string,
) {
  const now = new Date().toISOString();
  const { data, error } = await db
    .from('ai_response_cache')
    .select('id, response_text, response_json, prompt_tokens, completion_tokens, expires_at, hit_count')
    .eq('account_id', accountId)
    .eq('cache_key', cacheKey)
    .gt('expires_at', now)
    .maybeSingle();
  if (error || !data) return null;

  // Best-effort hit stats update
  void db
    .from('ai_response_cache')
    .update({ hit_count: (data.hit_count ?? 0) + 1, last_hit_at: now })
    .eq('id', data.id)
    .then(() => undefined);

  return data;
}

export async function setCachedAiResponse(
  db: SupabaseClient,
  args: {
    accountId: string;
    cacheKey: string;
    taskType: string;
    provider?: string | null;
    model?: string | null;
    responseText: string;
    responseJson?: Record<string, unknown>;
    promptTokens?: number;
    completionTokens?: number;
    ttlSeconds: number;
  },
) {
  const expiresAt = new Date(Date.now() + args.ttlSeconds * 1000).toISOString();
  await db.from('ai_response_cache').upsert({
    account_id: args.accountId,
    cache_key: args.cacheKey,
    task_type: args.taskType,
    provider: args.provider ?? null,
    model: args.model ?? null,
    response_text: args.responseText,
    response_json: args.responseJson ?? {},
    prompt_tokens: args.promptTokens ?? 0,
    completion_tokens: args.completionTokens ?? 0,
    expires_at: expiresAt,
  }, { onConflict: 'account_id,cache_key' });
}
