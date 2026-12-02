import type { SupabaseClient } from '@supabase/supabase-js';
import { loadEffectiveAiConfig } from '@/lib/ai/config';
import { generateReply } from '@/lib/ai/generate';
import { analyzeAndModerateText, type ModerationSentiment } from '@/lib/ai/moderation';
import {
  classifyLeadIntent,
  type LeadClassification,
  type LeadIntent,
} from './intent-classifier';

export { classifyLeadIntent, type LeadClassification, type LeadIntent };

export interface LeadAiTextAnalysis extends LeadClassification {
  sentiment: ModerationSentiment;
  urgency: 'high' | 'normal' | 'low';
  budgetOrTimeline: string | null;
  blockedTermsDetected: string[];
  moderationFlag: string | null;
  providerUsed: string;
  failoverUsed: boolean;
}

const VALID_INTENTS = new Set<LeadIntent>([
  'pricing',
  'demo',
  'purchase',
  'support',
  'partnership',
  'unsubscribe',
  'unknown',
]);

export async function analyzeLeadTextWithAi(args: {
  db: SupabaseClient;
  accountId: string;
  text: string;
}): Promise<LeadAiTextAnalysis> {
  const base = classifyLeadIntent(args.text);
  const config = await loadEffectiveAiConfig(args.db, args.accountId, { requireActive: false }).catch(() => null);
  const mod = analyzeAndModerateText({
    text: args.text,
    customBlockedTerms: config?.blockedTerms,
  });

  const urgencyFromMod: 'high' | 'normal' | 'low' =
    mod.sentiment === 'urgent' || mod.sentiment === 'high_risk'
      ? 'high'
      : base.score >= 45
        ? 'normal'
        : 'low';

  const budgetMatch = args.text.match(/(\$[\d,]+(?:\s*(?:k|\/mo|\/yr|per month))?|\b(?:today|tomorrow|this week|this month|q[1-4])\b)/i);
  const heuristicFallback: LeadAiTextAnalysis = {
    ...base,
    sentiment: mod.sentiment,
    urgency: urgencyFromMod,
    budgetOrTimeline: budgetMatch ? budgetMatch[0] : null,
    blockedTermsDetected: mod.blockedHits,
    moderationFlag: mod.blockedHits.length > 0 ? mod.categories.join(', ') : null,
    providerUsed: 'heuristic',
    failoverUsed: false,
  };

  if (!config || !args.text.trim()) {
    return heuristicFallback;
  }

  const systemPrompt = [
    'You are a B2B/D2C SaaS CRM Lead Intelligence & Text Analysis engine.',
    'Analyze the conversation excerpt below and return ONLY valid compact JSON with keys:',
    '{"intent":"pricing|demo|purchase|support|partnership|unsubscribe|unknown","score":0-100,"sentiment":"positive|neutral|urgent|negative|high_risk","urgency":"high|normal|low","budgetOrTimeline":string|null,"recommendedAction":string}',
  ].join('\n');

  try {
    const gen = await generateReply({
      config,
      systemPrompt,
      messages: [{ role: 'user', content: args.text.slice(0, 1200) }],
      taskType: 'classify',
      accountId: args.accountId,
    });
    const jsonMatch = gen.text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return heuristicFallback;
    const parsed = JSON.parse(jsonMatch[0]) as {
      intent?: string;
      score?: number;
      sentiment?: ModerationSentiment;
      urgency?: 'high' | 'normal' | 'low';
      budgetOrTimeline?: string | null;
      recommendedAction?: string;
    };
    const intent = VALID_INTENTS.has(parsed.intent as LeadIntent)
      ? (parsed.intent as LeadIntent)
      : base.intent;
    const score =
      typeof parsed.score === 'number' && Number.isFinite(parsed.score)
        ? Math.min(100, Math.max(0, Math.round(parsed.score)))
        : base.score;

    return {
      intent,
      score,
      confidence: Math.max(base.confidence, 0.78),
      recommendedAction: parsed.recommendedAction?.trim() || base.recommendedAction,
      reasons: base.reasons,
      sentiment:
        mod.blockedHits.length > 0
          ? mod.sentiment
          : parsed.sentiment || mod.sentiment,
      urgency: parsed.urgency || urgencyFromMod,
      budgetOrTimeline: parsed.budgetOrTimeline ?? heuristicFallback.budgetOrTimeline,
      blockedTermsDetected: mod.blockedHits,
      moderationFlag: mod.blockedHits.length > 0 ? mod.categories.join(', ') : null,
      providerUsed: gen.providerUsed ?? config.provider,
      failoverUsed: Boolean(gen.failoverUsed),
    };
  } catch {
    return heuristicFallback;
  }
}
