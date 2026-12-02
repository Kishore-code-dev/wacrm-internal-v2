export type LeadIntent =
  | 'pricing'
  | 'demo'
  | 'purchase'
  | 'support'
  | 'partnership'
  | 'unsubscribe'
  | 'unknown';

export interface LeadClassification {
  intent: LeadIntent;
  score: number; // 0-100
  confidence: number; // 0-1
  recommendedAction: string;
  reasons: string[];
}

const RULES: Array<{ intent: LeadIntent; weight: number; patterns: RegExp[]; action: string }> = [
  {
    intent: 'purchase',
    weight: 35,
    action: 'Create/advance deal and assign sales owner',
    patterns: [/\b(buy|purchase|order|checkout|pay now|invoice|sign up)\b/i],
  },
  {
    intent: 'demo',
    weight: 30,
    action: 'Offer demo slots and create qualified lead',
    patterns: [/\b(demo|trial|walkthrough|show me|book a call)\b/i],
  },
  {
    intent: 'pricing',
    weight: 25,
    action: 'Send pricing and qualify budget/timeline',
    patterns: [/\b(price|pricing|cost|quote|how much|plan|plans)\b/i],
  },
  {
    intent: 'partnership',
    weight: 20,
    action: 'Route to partnerships/team owner',
    patterns: [/\b(partner|partnership|resell|agency|affiliate)\b/i],
  },
  {
    intent: 'support',
    weight: 10,
    action: 'Route to support flow',
    patterns: [/\b(help|support|issue|problem|bug|not working|broken)\b/i],
  },
  {
    intent: 'unsubscribe',
    weight: 5,
    action: 'Honor opt-out and suppress marketing',
    patterns: [/\b(stop|unsubscribe|remove me|dont message|do not contact)\b/i],
  },
];

export function classifyLeadIntent(text: string): LeadClassification {
  const normalized = (text || '').trim();
  if (!normalized) {
    return {
      intent: 'unknown',
      score: 0,
      confidence: 0,
      recommendedAction: 'No action',
      reasons: ['Empty message'],
    };
  }

  let best: LeadClassification = {
    intent: 'unknown',
    score: 5,
    confidence: 0.2,
    recommendedAction: 'Review manually',
    reasons: [],
  };
  for (const rule of RULES) {
    const hits = rule.patterns.filter((p) => p.test(normalized));
    if (hits.length === 0) continue;
    const score = Math.min(100, rule.weight * hits.length + Math.min(20, normalized.length / 20));
    const confidence = Math.min(0.95, 0.45 + hits.length * 0.2);
    if (score > best.score) {
      best = {
        intent: rule.intent,
        score: Math.round(score),
        confidence: Number(confidence.toFixed(3)),
        recommendedAction: rule.action,
        reasons: hits.map((h) => h.toString()),
      };
    }
  }
  return best;
}
