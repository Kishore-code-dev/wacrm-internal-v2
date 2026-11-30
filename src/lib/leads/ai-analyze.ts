import { supabaseAdmin } from '@/lib/flows/admin-client';
import { loadEffectiveAiConfig } from '@/lib/ai/config';
import { generateReply } from '@/lib/ai/generate';
import { buildServerGeminiConfig, GEMINI_FREE_MODEL, hasGeminiEnvKey } from '@/lib/ai/gemini';
import { AiError } from '@/lib/ai/types';
import { isDummySupabaseEnv } from '@/lib/supabase/dummy-fetch';
import { classifyLeadIntent, type LeadIntent } from './classify';

export type LeadUrgency = 'high' | 'medium' | 'low';

export interface AiLeadAnalysis {
  intent: LeadIntent;
  score: number;
  confidence: number;
  urgency: LeadUrgency;
  budget: string | null;
  timeline: string | null;
  summary: string;
  buyingSignals: string[];
  recommendedAction: string;
  suggestedReply: string;
  provider: string;
  model: string;
}

export interface ConversationTurnInput {
  sender_type: string;
  content_text?: string | null;
  created_at?: string;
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

const VALID_URGENCY = new Set<LeadUrgency>(['high', 'medium', 'low']);

export function analyzeConversationHeuristic(args: {
  messages: ReadonlyArray<ConversationTurnInput>;
  channel?: string | null;
  contactName?: string | null;
}): AiLeadAnalysis {
  const customerTurns = args.messages
    .filter((m) => m.sender_type === 'customer' && typeof m.content_text === 'string' && m.content_text.trim())
    .map((m) => String(m.content_text).trim());

  const combined = customerTurns.join(' \n ').trim();
  const base = classifyLeadIntent(combined || args.messages.map((m) => m.content_text || '').join(' '));

  const signals: string[] = [];
  let bonus = 0;

  // Budget extraction ($500, 5k, budget ...)
  const budgetMatch = combined.match(/(\$\s?\d[\d,]*(?:\.\d+)?[kKmM]?|\b\d{2,5}\s?(?:usd|inr|eur|\/mo|per month)\b)/i);
  const budget = budgetMatch ? budgetMatch[0].trim() : null;
  if (budget) {
    signals.push(`Budget mentioned (${budget})`);
    bonus += 15;
  }

  // Timeline & urgency extraction
  const urgentTimelineMatch = combined.match(/\b(today|asap|right away|this week|urgent|immediately|tomorrow|now)\b/i);
  const plannedTimelineMatch = combined.match(/\b(next week|this month|next month|q[1-4]|quarter)\b/i);
  const timeline = urgentTimelineMatch
    ? urgentTimelineMatch[0]
    : plannedTimelineMatch
      ? plannedTimelineMatch[0]
      : null;
  if (urgentTimelineMatch) {
    signals.push(`Urgent timeline (${urgentTimelineMatch[0]})`);
    bonus += 15;
  } else if (plannedTimelineMatch) {
    signals.push(`Target timeline (${plannedTimelineMatch[0]})`);
    bonus += 8;
  }

  // Team / volume indicator
  const teamMatch = combined.match(/\b(\d+\s+(?:agents|seats|users|people|members|stores|branches)|team of \d+)\b/i);
  if (teamMatch) {
    signals.push(`Scale indicator (${teamMatch[0]})`);
    bonus += 10;
  }

  // Multi-channel / CRM intent signals
  if (/\b(whatsapp|instagram|facebook|meta|ig|fb|omnichannel|crm)\b/i.test(combined)) {
    signals.push('Multi-channel Meta requirement');
    bonus += 8;
  }

  if (customerTurns.length >= 2) {
    signals.push(`Engaged multi-turn prospect (${customerTurns.length} customer messages)`);
    bonus += 6;
  }

  if (signals.length === 0 && base.reasons.length > 0) {
    signals.push(...base.reasons);
  }

  const finalScore =
    base.intent === 'unsubscribe'
      ? Math.min(20, base.score)
      : Math.min(98, Math.max(base.score, base.score + bonus));

  const urgency: LeadUrgency =
    base.intent === 'unsubscribe'
      ? 'low'
      : finalScore >= 72 || Boolean(urgentTimelineMatch)
        ? 'high'
        : finalScore >= 45
          ? 'medium'
          : 'low';

  const contactLabel = args.contactName?.trim() || 'Prospect';
  const channelLabel = args.channel ? args.channel.toUpperCase() : 'CRM';

  const summary = customerTurns.length > 0
    ? `${contactLabel} on ${channelLabel} expressed ${base.intent} intent${budget ? ` with budget ${budget}` : ''}${timeline ? ` (${timeline})` : ''}: "${customerTurns[customerTurns.length - 1].slice(0, 120)}".`
    : `No customer messages received yet for ${contactLabel}.`;

  let suggestedReply = '';
  switch (base.intent) {
    case 'pricing':
      suggestedReply = `Hi ${contactLabel}! Happy to share transparent plans tailored for your team. Are you looking to connect WhatsApp, Instagram, and Facebook together? I can send exact tiers right away.`;
      break;
    case 'demo':
      suggestedReply = `Hi ${contactLabel}! We can walk you through the live omnichannel inbox, AI auto-replies, and broadcasts in 15 minutes. Would today or tomorrow work better for a quick call?`;
      break;
    case 'purchase':
      suggestedReply = `Awesome, ${contactLabel}! Let's get your workspace set up with WhatsApp, Instagram, and Facebook routing today. Should I send over the onboarding link now?`;
      break;
    case 'partnership':
      suggestedReply = `Thanks for reaching out about partnering, ${contactLabel}! How many client workspaces do you manage so we can share our agency setup?`;
      break;
    case 'support':
      suggestedReply = `Hi ${contactLabel}, we are looking into this right away for you. Could you share any screenshot or error details so our team can resolve it fast?`;
      break;
    case 'unsubscribe':
      suggestedReply = `Understood, ${contactLabel}. We have opted your contact out of promotional updates immediately.`;
      break;
    default:
      suggestedReply = `Hi ${contactLabel}! Thanks for reaching out. Let us know what goals you have for WhatsApp, Instagram, or Facebook marketing so we can help.`;
  }

  return {
    intent: base.intent,
    score: Math.round(finalScore),
    confidence: Number(Math.min(0.96, Math.max(base.confidence, signals.length * 0.22 + 0.3)).toFixed(2)),
    urgency,
    budget,
    timeline,
    summary,
    buyingSignals: signals.length > 0 ? signals : ['General inquiry'],
    recommendedAction: base.recommendedAction,
    suggestedReply,
    provider: 'heuristic',
    model: 'rules-v2',
  };
}

export function normalizeAiLeadAnalysis(
  rawJson: string,
  fallback: AiLeadAnalysis,
  meta: { provider: string; model: string },
): AiLeadAnalysis {
  try {
    const cleaned = rawJson
      .trim()
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '');
    const parsed = JSON.parse(cleaned) as Record<string, unknown>;

    const rawIntent = typeof parsed.intent === 'string' ? parsed.intent.trim().toLowerCase() : '';
    const intent: LeadIntent = VALID_INTENTS.has(rawIntent as LeadIntent)
      ? (rawIntent as LeadIntent)
      : fallback.intent;

    const numScore = Number(parsed.score);
    const score = Number.isFinite(numScore)
      ? Math.min(100, Math.max(0, Math.round(numScore)))
      : fallback.score;

    const numConf = Number(parsed.confidence);
    const confidence = Number.isFinite(numConf)
      ? Number(Math.min(1, Math.max(0, numConf)).toFixed(2))
      : fallback.confidence;

    const rawUrgency = typeof parsed.urgency === 'string' ? parsed.urgency.trim().toLowerCase() : '';
    const urgency: LeadUrgency = VALID_URGENCY.has(rawUrgency as LeadUrgency)
      ? (rawUrgency as LeadUrgency)
      : fallback.urgency;

    const buyingSignals = Array.isArray(parsed.buyingSignals)
      ? parsed.buyingSignals
          .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
          .map((s) => s.trim().slice(0, 120))
          .slice(0, 6)
      : fallback.buyingSignals;

    return {
      intent,
      score,
      confidence,
      urgency,
      budget: typeof parsed.budget === 'string' && parsed.budget.trim() ? parsed.budget.trim().slice(0, 60) : fallback.budget,
      timeline: typeof parsed.timeline === 'string' && parsed.timeline.trim() ? parsed.timeline.trim().slice(0, 60) : fallback.timeline,
      summary:
        typeof parsed.summary === 'string' && parsed.summary.trim()
          ? parsed.summary.trim().slice(0, 400)
          : fallback.summary,
      buyingSignals: buyingSignals.length > 0 ? buyingSignals : fallback.buyingSignals,
      recommendedAction:
        typeof parsed.recommendedAction === 'string' && parsed.recommendedAction.trim()
          ? parsed.recommendedAction.trim().slice(0, 200)
          : fallback.recommendedAction,
      suggestedReply:
        typeof parsed.suggestedReply === 'string' && parsed.suggestedReply.trim()
          ? parsed.suggestedReply.trim().slice(0, 500)
          : fallback.suggestedReply,
      provider: meta.provider,
      model: meta.model,
    };
  } catch {
    return fallback;
  }
}

export async function analyzeConversationForLead(args: {
  accountId: string;
  messages: ReadonlyArray<ConversationTurnInput>;
  channel?: string | null;
  contactName?: string | null;
}): Promise<AiLeadAnalysis> {
  const heuristic = analyzeConversationHeuristic({
    messages: args.messages,
    channel: args.channel,
    contactName: args.contactName,
  });

  if (args.messages.length === 0) return heuristic;

  const db = supabaseAdmin();
  const config = await loadEffectiveAiConfig(db, args.accountId).catch(() => null)
    ?? (hasGeminiEnvKey() ? buildServerGeminiConfig() : null);

  if (!config || (isDummySupabaseEnv() && !hasGeminiEnvKey())) {
    return heuristic;
  }

  const transcript = args.messages
    .slice(-15)
    .map((m) => `${m.sender_type === 'customer' ? 'Customer' : 'Agent'}: ${m.content_text ?? ''}`)
    .join('\n');

  const systemPrompt = [
    'You are an expert B2B/B2C CRM lead qualification analyst for an omnichannel WhatsApp, Instagram, Facebook, and Website Chat CRM.',
    'Analyze the conversation transcript and respond ONLY with a valid JSON object matching this exact schema:',
    '{"intent":"pricing|demo|purchase|support|partnership|unsubscribe|unknown","score":0-100,"confidence":0-1,"urgency":"high|medium|low","budget":string|null,"timeline":string|null,"summary":string,"buyingSignals":string[],"recommendedAction":string,"suggestedReply":string}',
    'Keep summary under 2 sentences and suggestedReply natural, concise, and ready for the agent to send.',
  ].join('\n');

  try {
    const result = await generateReply({
      config,
      systemPrompt,
      messages: [
        {
          role: 'user',
          content: `Channel: ${args.channel ?? 'whatsapp'}\nContact: ${args.contactName ?? 'Prospect'}\n\nTranscript:\n${transcript}`,
        },
      ],
      taskType: 'classify',
      accountId: args.accountId,
      db: isDummySupabaseEnv() ? undefined : db,
      cacheEnabled: !isDummySupabaseEnv(),
    });

    return normalizeAiLeadAnalysis(result.text, heuristic, {
      provider: result.providerUsed ?? config.provider ?? 'gemini',
      model: result.modelUsed ?? config.model ?? GEMINI_FREE_MODEL,
    });
  } catch (err) {
    if (err instanceof AiError) {
      return heuristic;
    }
    return heuristic;
  }
}
