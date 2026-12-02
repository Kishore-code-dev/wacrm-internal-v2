import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { buildMarketingVisualSvgDataUri } from '@/lib/content/generate';
import {
  buildWhatsAppHandoffUrl,
  DEFAULT_WIDGET_CONFIG,
  generateContextualMarketingReply,
  normalizeWidgetConfig,
} from '@/lib/widget/config';
import {
  buildServerGeminiConfig,
  GEMINI_FREE_MODEL,
  getGeminiClient,
  hasGeminiEnvKey,
} from '@/lib/ai/gemini';
import { estimateAiCostUsd } from '@/lib/ai/cost';
import { classifyLeadIntent } from '@/lib/leads/classify';

describe('Gemini free-tier configuration & cost', () => {
  const originalKey = process.env.GEMINI_API_KEY;

  beforeEach(() => {
    delete process.env.GEMINI_API_KEY;
  });

  afterEach(() => {
    if (originalKey === undefined) {
      delete process.env.GEMINI_API_KEY;
    } else {
      process.env.GEMINI_API_KEY = originalKey;
    }
  });

  it('detects absence of GEMINI_API_KEY and throws typed AiError', () => {
    expect(hasGeminiEnvKey()).toBe(false);
    expect(() => getGeminiClient()).toThrowError(/GEMINI_API_KEY/i);
  });

  it('builds server Gemini config using free-tier gemini-4-hydrogen at zero cost', () => {
    const cfg = buildServerGeminiConfig();
    expect(cfg.provider).toBe('gemini');
    expect(cfg.model).toBe(GEMINI_FREE_MODEL);
    expect(cfg.model).toBe('gemini-4-hydrogen');
    expect(
      estimateAiCostUsd({
        provider: 'gemini',
        model: GEMINI_FREE_MODEL,
        promptTokens: 2500,
        completionTokens: 900,
      }),
    ).toBe(0);
  });
});

describe('Marketing visual SVG creative composer', () => {
  it('renders landscape 1200x630 and square 1080x1080 SVG data URIs with XML escaping', () => {
    const landscapeUri = buildMarketingVisualSvgDataUri({
      headline: 'Launch <Q4> VIP Offer & Deals',
      subheadline: 'Automate WhatsApp + IG replies',
      badgeText: 'WACRM <PRO>',
      ctaText: 'Chat on WhatsApp',
      accentHex: '#16a34a',
      layoutVariant: 'landscape',
    });
    const decodedLandscape = decodeURIComponent(
      landscapeUri.replace('data:image/svg+xml;utf8,', ''),
    );
    expect(decodedLandscape).toContain('viewBox="0 0 1200 630"');
    expect(decodedLandscape).toContain('&lt;Q4&gt;');
    expect(decodedLandscape).toContain('#16a34a');
    expect(decodedLandscape).not.toContain('<Q4>');

    const squareUri = buildMarketingVisualSvgDataUri({
      headline: 'Instagram Reel Funnel',
      subheadline: 'Convert DMs into qualified pipeline deals',
      badgeText: 'IG GROWTH',
      ctaText: 'Book Demo',
      accentHex: 'invalid-color',
      layoutVariant: 'square',
    });
    const decodedSquare = decodeURIComponent(
      squareUri.replace('data:image/svg+xml;utf8,', ''),
    );
    expect(decodedSquare).toContain('viewBox="0 0 1080 1080"');
    expect(decodedSquare).toContain('#dc2626');
  });
});

describe('Website WhatsApp widget helpers', () => {
  it('sanitizes phone number into valid wa.me handoff link', () => {
    const url = buildWhatsAppHandoffUrl('+1 (555) 019-2834', 'Hi, need pricing');
    expect(url).toBe('https://wa.me/15550192834?text=Hi%2C%20need%20pricing');
  });

  it('normalizes widget config safely with bounds', () => {
    const normalized = normalizeWidgetConfig({
      brandName: '   Studio X   ',
      accentColor: 'not-a-hex',
      quickReplies: ['Pricing', '', 'Demo', 'Support', 'Setup', 'Extra', 'Ignored'],
      autoCreateDeal: false,
    });
    expect(normalized.brandName).toBe('Studio X');
    expect(normalized.accentColor).toBe(DEFAULT_WIDGET_CONFIG.accentColor);
    expect(normalized.quickReplies).toEqual(['Pricing', 'Demo', 'Support', 'Setup', 'Extra']);
    expect(normalized.autoCreateDeal).toBe(false);
  });

  it('generates intent-aware marketing agent replies offline', () => {
    const lead = classifyLeadIntent('Can you share pricing and annual plan seats?');
    const reply = generateContextualMarketingReply({
      message: 'Can you share pricing and annual plan seats?',
      config: DEFAULT_WIDGET_CONFIG,
      lead,
    });
    expect(lead.intent).toBe('pricing');
    expect(reply).toContain(DEFAULT_WIDGET_CONFIG.brandName);
    expect(reply).toContain('WhatsApp');
  });

  it('handles POST /api/widget/message end-to-end and returns reply + lead + handoff URL', async () => {
    const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://dummy.supabase.co';
    try {
      const { POST } = await import('@/app/api/widget/message/route');
      const req = new Request('http://localhost:3000/api/widget/message', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: 'Looking for pricing and demo for 20 team members',
          visitorName: 'Alex Morgan',
          visitorPhone: '+15553334455',
        }),
      });
      const res = await POST(req);
      const json = await res.json();
      expect(res.status).toBe(200);
      expect(typeof json.reply).toBe('string');
      expect(json.reply.length).toBeGreaterThan(10);
      expect(json.conversationId).toBeTruthy();
      expect(json.contactId).toBeTruthy();
      expect(json.whatsappHandoffUrl).toContain('https://wa.me/');
    } finally {
      if (prevUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
      else process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl;
    }
  });
});
