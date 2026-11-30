import { supabaseAdmin } from '@/lib/flows/admin-client';
import { loadEffectiveAiConfig } from '@/lib/ai/config';
import { generateReply } from '@/lib/ai/generate';
import { buildSystemPrompt } from '@/lib/ai/defaults';
import { estimateAiCostUsd } from '@/lib/ai/cost';
import {
  GEMINI_FREE_MODEL,
  generateGeminiMarketingGraphicSpec,
  hasGeminiEnvKey,
  type MarketingGraphicSpec,
} from '@/lib/ai/gemini';
import { isDummySupabaseEnv } from '@/lib/supabase/dummy-fetch';
import { AiError } from '@/lib/ai/types';

function escapeXml(raw: string): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildMarketingVisualSvgDataUri(spec: MarketingGraphicSpec): string {
  const isSquare = spec.layoutVariant === 'square';
  const width = isSquare ? 1080 : 1200;
  const height = isSquare ? 1080 : 630;
  const accent = /^#[0-9a-fA-F]{6}$/.test(spec.accentHex) ? spec.accentHex : '#dc2626';

  const headline = escapeXml((spec.headline || 'Omnichannel Campaign').slice(0, 48));
  const subheadline = escapeXml(
    (spec.subheadline || 'Instant WhatsApp, Instagram & Facebook engagement').slice(0, 92),
  );
  const badge = escapeXml((spec.badgeText || 'WACRM STUDIO').slice(0, 24));
  const cta = escapeXml((spec.ctaText || 'Chat on WhatsApp').slice(0, 28));

  const padX = isSquare ? 96 : 88;
  const headlineY = isSquare ? 430 : 280;
  const subY = isSquare ? 530 : 360;
  const ctaY = isSquare ? 740 : 455;
  const headlineSize = isSquare ? 64 : 56;
  const subSize = isSquare ? 32 : 28;

  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    '<defs>',
    '<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">',
    '<stop offset="0%" stop-color="#0f172a"/>',
    '<stop offset="100%" stop-color="#1e293b"/>',
    '</linearGradient>',
    '</defs>',
    `<rect width="${width}" height="${height}" fill="url(#bg)"/>`,
    `<rect x="0" y="0" width="16" height="${height}" fill="${accent}"/>`,
    `<rect x="${padX}" y="${isSquare ? 110 : 72}" width="${Math.max(180, badge.length * 16 + 44)}" height="44" rx="8" fill="${accent}" fill-opacity="0.18" stroke="${accent}" stroke-width="1.5"/>`,
    `<text x="${padX + 22}" y="${isSquare ? 139 : 101}" fill="#f8fafc" font-family="system-ui,-apple-system,sans-serif" font-size="20" font-weight="700" letter-spacing="1.5">${badge}</text>`,
    `<text x="${padX}" y="${headlineY}" fill="#f8fafc" font-family="system-ui,-apple-system,sans-serif" font-size="${headlineSize}" font-weight="700">${headline}</text>`,
    `<text x="${padX}" y="${subY}" fill="#cbd5e1" font-family="system-ui,-apple-system,sans-serif" font-size="${subSize}" font-weight="400">${subheadline}</text>`,
    `<rect x="${padX}" y="${ctaY}" width="${Math.max(250, cta.length * 14 + 56)}" height="66" rx="12" fill="${accent}"/>`,
    `<text x="${padX + 28}" y="${ctaY + 42}" fill="#ffffff" font-family="system-ui,-apple-system,sans-serif" font-size="26" font-weight="600">${cta}</text>`,
    `<text x="${width - padX}" y="${height - 48}" text-anchor="end" fill="#64748b" font-family="monospace" font-size="18">WACRM · WA / IG / FB</text>`,
    '</svg>',
  ].join('');

  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

function buildOfflineCopyFallback(args: {
  prompt: string;
  type: 'caption' | 'description' | 'campaign_pack';
}): string {
  const topic = args.prompt.trim().slice(0, 140);
  if (args.type === 'campaign_pack') {
    return [
      `Campaign Angle: ${topic}`,
      '1) Instagram & Facebook Hook: Turn every DM or ad click into an instant WhatsApp conversation.',
      '2) WhatsApp Follow-Up: "Hi! Saw you checked out our offer—want pricing tiers or a 10-minute walkthrough?"',
      '3) Call to Action: Tap WhatsApp to get personalized recommendations in under 60 seconds.',
    ].join('\n\n');
  }
  if (args.type === 'description') {
    return `${topic} — Automate replies across WhatsApp, Instagram, and Facebook Messenger, capture lead intent in real time, and route qualified prospects straight to your sales pipeline.`;
  }
  return `${topic} 🚀 Connect on WhatsApp or DM us on Instagram for instant pricing, live demos, and fast onboarding.`;
}

export async function generateTextContent(args: {
  accountId: string;
  prompt: string;
  type: 'caption' | 'description' | 'campaign_pack';
}) {
  const db = supabaseAdmin();
  const config = await loadEffectiveAiConfig(db, args.accountId);
  if (!config) {
    if (isDummySupabaseEnv()) {
      return {
        text: buildOfflineCopyFallback({ prompt: args.prompt, type: args.type }),
        provider: 'gemini-fallback',
        model: GEMINI_FREE_MODEL,
        estimatedCostUsd: 0,
      };
    }
    throw new Error('AI not configured');
  }

  const systemPrompt = buildSystemPrompt({
    userPrompt: `You are a digital marketing content strategist. Generate crisp, high-converting ${args.type.replace('_', ' ')} copy ready for WhatsApp, Instagram, and Facebook campaigns. Return plain text only.`,
    mode: 'draft',
  });

  try {
    const result = await generateReply({
      config,
      systemPrompt,
      messages: [{ role: 'user', content: args.prompt }],
      taskType: 'content',
      accountId: args.accountId,
      db: isDummySupabaseEnv() ? undefined : db,
      cacheEnabled: !isDummySupabaseEnv(),
    });
    const usedProvider = result.providerUsed ?? config.provider;
    const usedModel = result.modelUsed ?? config.model;
    return {
      text: result.text,
      provider: usedProvider,
      model: usedModel,
      estimatedCostUsd:
        result.estimatedCostUsd ??
        estimateAiCostUsd({
          provider: usedProvider,
          model: usedModel,
          promptTokens: result.usage?.promptTokens ?? 0,
          completionTokens: result.usage?.completionTokens ?? 0,
        }),
    };
  } catch (err) {
    if (isDummySupabaseEnv() && err instanceof AiError) {
      return {
        text: buildOfflineCopyFallback({ prompt: args.prompt, type: args.type }),
        provider: 'gemini-fallback',
        model: GEMINI_FREE_MODEL,
        estimatedCostUsd: 0,
      };
    }
    throw err;
  }
}

export async function generateImageContent(args: {
  prompt: string;
  layoutVariant?: 'square' | 'landscape';
}) {
  const layoutVariant = args.layoutVariant ?? 'square';

  if (hasGeminiEnvKey()) {
    try {
      const { spec } = await generateGeminiMarketingGraphicSpec({
        prompt: args.prompt,
        layoutVariant,
      });
      return {
        status: 'ok' as const,
        provider: 'gemini',
        model: GEMINI_FREE_MODEL,
        url: buildMarketingVisualSvgDataUri(spec),
        b64_json: null,
      };
    } catch (err) {
      if (!isDummySupabaseEnv()) {
        return {
          status: 'error' as const,
          message: err instanceof Error ? err.message : 'Gemini visual generation failed',
        };
      }
    }
  }

  const provider = process.env.IMAGE_GENERATION_PROVIDER ?? 'none';
  if (provider === 'openai' || provider === 'openai_compatible') {
    const apiKey = process.env.IMAGE_GENERATION_API_KEY;
    const baseUrl = (process.env.IMAGE_GENERATION_BASE_URL || 'https://api.openai.com/v1').replace(
      /\/$/,
      '',
    );
    const model = process.env.IMAGE_GENERATION_MODEL || 'gpt-image-1';
    if (!apiKey) {
      return { status: 'not_configured' as const, message: 'IMAGE_GENERATION_API_KEY missing.' };
    }
    const res = await fetch(`${baseUrl}/images/generations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ model, prompt: args.prompt, size: '1024x1024' }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        status: 'error' as const,
        message: json?.error?.message || `Image generation failed (${res.status})`,
      };
    }
    const url = json?.data?.[0]?.url || null;
    const b64 = json?.data?.[0]?.b64_json || null;
    return { status: 'ok' as const, provider, model, url, b64_json: b64 };
  }

  // Zero-dependency campaign graphic SVG creative fallback (works offline + zero cost)
  const fallbackSpec: MarketingGraphicSpec = {
    headline: args.prompt.trim().slice(0, 44) || 'Omnichannel Campaign',
    subheadline: 'Turn WhatsApp, Instagram & Facebook replies into pipeline revenue',
    badgeText: 'WACRM CAMPAIGN',
    ctaText: 'Message on WhatsApp',
    accentHex: '#dc2626',
    layoutVariant,
  };

  return {
    status: 'ok' as const,
    provider: isDummySupabaseEnv() ? 'gemini-svg-studio' : 'svg-studio',
    model: GEMINI_FREE_MODEL,
    url: buildMarketingVisualSvgDataUri(fallbackSpec),
    b64_json: null,
  };
}
