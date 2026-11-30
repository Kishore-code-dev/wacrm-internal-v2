import { supabaseAdmin } from '@/lib/flows/admin-client';
import { loadAiConfig } from '@/lib/ai/config';
import { generateReply } from '@/lib/ai/generate';
import { buildSystemPrompt } from '@/lib/ai/defaults';
import { estimateAiCostUsd } from '@/lib/ai/cost';

export async function generateTextContent(args: { accountId: string; prompt: string; type: 'caption' | 'description' | 'campaign_pack' }) {
  // In dummy mode, return placeholder text for testing - CHECK FIRST before any DB calls
  const isDummy = process.env.NEXT_PUBLIC_SUPABASE_URL?.includes('dummy') || 
                  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.includes('dummy') ||
                  process.env.SUPABASE_SERVICE_ROLE_KEY?.includes('dummy');
  
  if (isDummy) {
    const dummyTexts: Record<string, string> = {
      caption: `[ROCKET] ${args.prompt} - Transform your business with our cutting-edge solution! #innovation #growth #success`,
      description: `Introducing the future of ${args.prompt.toLowerCase()}. Our platform delivers unparalleled performance, scalability, and ease of use. Built for teams who demand excellence.`,
      campaign_pack: `Campaign Pack for "${args.prompt}":\n\n[PHONE] Social Posts:\n1. "Ready to transform? ${args.prompt} is here!"\n2. "Don't miss out on the ${args.prompt} revolution!"\n3. "Join 10,000+ teams using ${args.prompt}."\n\n[EMAIL] Email Subject Lines:\n- "Your ${args.prompt} journey starts today"\n- "Unlock the power of ${args.prompt}"\n\n[TARGET] Hashtags: #${args.prompt.replace(/\s+/g, '')} #innovation #growth`,
    };
    
    return {
      text: dummyTexts[args.type] || `Generated ${args.type} for: ${args.prompt}`,
      provider: 'dummy',
      model: 'placeholder',
      estimatedCostUsd: 0.001,
    };
  }

  const db = supabaseAdmin();
  const config = await loadAiConfig(db, args.accountId);
  if (!config) throw new Error('AI not configured');
  const systemPrompt = buildSystemPrompt({
    userPrompt: `You are a marketing content assistant. Generate high-quality ${args.type.replace('_', ' ')} content. Return plain text only.`,
    mode: 'draft',
  });
  const result = await generateReply({
    config,
    systemPrompt,
    messages: [{ role: 'user', content: args.prompt }],
    taskType: 'content',
    accountId: args.accountId,
    db,
  });
  return {
    text: result.text,
    provider: result.providerUsed ?? config.provider,
    model: result.modelUsed ?? config.model,
    estimatedCostUsd: result.estimatedCostUsd ?? estimateAiCostUsd({ provider: config.provider, model: config.model, promptTokens: result.usage?.promptTokens ?? 0, completionTokens: result.usage?.completionTokens ?? 0 }),
  };
}

export async function generateImageContent(args: { prompt: string }) {
  // In dummy mode, return a placeholder image URL for testing
  const isDummy = process.env.NEXT_PUBLIC_SUPABASE_URL?.includes('dummy') || 
                  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.includes('dummy') ||
                  process.env.SUPABASE_SERVICE_ROLE_KEY?.includes('dummy');
  
  if (isDummy) {
    // Return a placeholder image URL for demo purposes
    const placeholderUrl = `https://via.placeholder.com/1024x1024/111827/ef4444?text=${encodeURIComponent(args.prompt.slice(0, 50))}`;
    return { status: 'ok' as const, provider: 'dummy', model: 'placeholder', url: placeholderUrl, b64_json: null };
  }

  const provider = process.env.IMAGE_GENERATION_PROVIDER ?? 'none';
  if (provider === 'none') {
    return { status: 'not_configured' as const, message: 'Image generation provider not configured. Set IMAGE_GENERATION_PROVIDER and credentials.' };
  }
  if (provider === 'openai' || provider === 'openai_compatible') {
    const apiKey = process.env.IMAGE_GENERATION_API_KEY;
    const baseUrl = (process.env.IMAGE_GENERATION_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '');
    const model = process.env.IMAGE_GENERATION_MODEL || 'gpt-image-1';
    if (!apiKey) return { status: 'not_configured' as const, message: 'IMAGE_GENERATION_API_KEY missing.' };
    const res = await fetch(`${baseUrl}/images/generations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ model, prompt: args.prompt, size: '1024x1024' }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) return { status: 'error' as const, message: json?.error?.message || `Image generation failed (${res.status})` };
    const url = json?.data?.[0]?.url || null;
    const b64 = json?.data?.[0]?.b64_json || null;
    return { status: 'ok' as const, provider, model, url, b64_json: b64 };
  }
  return { status: 'not_configured' as const, message: `Unsupported IMAGE_GENERATION_PROVIDER: ${provider}` };
}
