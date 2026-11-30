import { supabaseAdmin } from '@/lib/flows/admin-client';
import { isDummySupabaseEnv } from '@/lib/supabase/dummy-fetch';

function nowIso() { return new Date().toISOString(); }

function dummyContentAsset(args: Parameters<typeof createContentAsset>[0]) {
  const now = nowIso();
  return {
    id: `asset-${Date.now()}`,
    account_id: args.accountId,
    created_by: args.createdBy,
    type: args.type,
    title: args.title ?? null,
    prompt: args.prompt ?? null,
    content_text: args.contentText ?? null,
    media_url: args.mediaUrl ?? null,
    provider: args.provider ?? 'dummy',
    model: args.model ?? 'placeholder',
    status: args.status ?? 'draft',
    metadata: args.metadata ?? { generated: true },
    estimated_cost_usd: args.estimatedCostUsd ?? 0.001,
    created_at: now,
    updated_at: now,
    publish_channels: [],
    published_at: null,
  };
}

export async function listContentAssets(accountId: string) {
  const { data, error } = await supabaseAdmin()
    .from('content_assets')
    .select('*')
    .eq('account_id', accountId)
    .order('created_at', { ascending: false })
    .limit(100);
  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function createContentAsset(args: {
  accountId: string;
  createdBy: string | null;
  type: 'caption' | 'description' | 'image' | 'thumbnail' | 'campaign_pack';
  title?: string | null;
  prompt?: string | null;
  contentText?: string | null;
  mediaUrl?: string | null;
  provider?: string | null;
  model?: string | null;
  status?: 'draft' | 'approved' | 'archived' | 'failed';
  metadata?: Record<string, unknown>;
  estimatedCostUsd?: number;
}) {
  // In dummy mode, return mock asset directly to avoid DB issues
  if (isDummySupabaseEnv()) {
    return dummyContentAsset(args);
  }

  const { data, error } = await supabaseAdmin()
    .from('content_assets')
    .insert({
      account_id: args.accountId,
      created_by: args.createdBy,
      type: args.type,
      title: args.title ?? null,
      prompt: args.prompt ?? null,
      content_text: args.contentText ?? null,
      media_url: args.mediaUrl ?? null,
      provider: args.provider ?? null,
      model: args.model ?? null,
      status: args.status ?? 'draft',
      metadata: args.metadata ?? {},
      estimated_cost_usd: args.estimatedCostUsd ?? 0,
    })
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return data;
}
