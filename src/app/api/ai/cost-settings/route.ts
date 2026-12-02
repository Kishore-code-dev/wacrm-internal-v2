import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { encrypt } from '@/lib/whatsapp/encryption';

export async function GET() {
  try {
    const { supabase, accountId } = await requireRole('admin');
    const { data, error } = await supabase.from('ai_configs').select('cheap_provider,cheap_model,cheap_base_url,enable_response_cache,response_cache_ttl_seconds,monthly_token_budget,monthly_request_budget,max_context_messages,max_output_tokens').eq('account_id', accountId).maybeSingle();
    if (error) throw error;
    return NextResponse.json({ data: data ?? {} });
  } catch (err) { return toErrorResponse(err); }
}

export async function POST(request: Request) {
  try {
    const { supabase, accountId } = await requireRole('admin');
    const body = await request.json().catch(() => ({}));
    const patch: Record<string, unknown> = {};
    if ('cheap_provider' in body) patch.cheap_provider = ['openai','anthropic','openai_compatible','gemini'].includes(body.cheap_provider) ? body.cheap_provider : null;
    if ('cheap_model' in body) patch.cheap_model = typeof body.cheap_model === 'string' && body.cheap_model.trim() ? body.cheap_model.trim() : null;
    if ('cheap_base_url' in body) patch.cheap_base_url = typeof body.cheap_base_url === 'string' && body.cheap_base_url.trim() ? body.cheap_base_url.trim() : null;
    if ('cheap_api_key' in body) {
      if (body.cheap_api_key === null) patch.cheap_api_key = null;
      else if (typeof body.cheap_api_key === 'string' && body.cheap_api_key.trim()) patch.cheap_api_key = encrypt(body.cheap_api_key.trim());
    }
    if ('enable_response_cache' in body) patch.enable_response_cache = body.enable_response_cache !== false;
    if ('response_cache_ttl_seconds' in body) patch.response_cache_ttl_seconds = Math.min(604800, Math.max(60, Number(body.response_cache_ttl_seconds)||3600));
    if ('monthly_token_budget' in body) patch.monthly_token_budget = body.monthly_token_budget === null || body.monthly_token_budget === '' ? null : Math.max(0, Math.floor(Number(body.monthly_token_budget)||0));
    if ('monthly_request_budget' in body) patch.monthly_request_budget = body.monthly_request_budget === null || body.monthly_request_budget === '' ? null : Math.max(0, Math.floor(Number(body.monthly_request_budget)||0));
    if ('max_context_messages' in body) patch.max_context_messages = Math.min(50, Math.max(1, Math.floor(Number(body.max_context_messages)||20)));
    if ('max_output_tokens' in body) patch.max_output_tokens = Math.min(4096, Math.max(64, Math.floor(Number(body.max_output_tokens)||512)));

    const { data, error } = await supabase.from('ai_configs').update(patch).eq('account_id', accountId).select('cheap_provider,cheap_model,cheap_base_url,enable_response_cache,response_cache_ttl_seconds,monthly_token_budget,monthly_request_budget,max_context_messages,max_output_tokens').maybeSingle();
    if (error) throw error;
    return NextResponse.json({ data: data ?? {} });
  } catch (err) { return toErrorResponse(err); }
}
