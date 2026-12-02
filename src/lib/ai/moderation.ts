export type ModerationSentiment =
  | 'positive'
  | 'neutral'
  | 'urgent'
  | 'negative'
  | 'high_risk';

export type ModerationAction = 'allow' | 'sanitize' | 'escalate_human' | 'block';

export interface TextModerationResult {
  safeToAutoReply: boolean;
  action: ModerationAction;
  sentiment: ModerationSentiment;
  blockedHits: string[];
  categories: string[];
  reason: string | null;
}

const CRISIS_PATTERNS: RegExp[] = [
  /\b(kill myself|suicide|self[- ]harm|hurt myself|end my life)\b/i,
  /\b(legal action|sue you|lawsuit|lawyer|attorney|fraud|scam|police report)\b/i,
];

const SENSITIVE_PII_PATTERNS: RegExp[] = [
  /\b(cvv|card pin|atm pin|otp code|verification code|bank password|ssn|social security)\b/i,
];

const PROFANITY_PATTERNS: RegExp[] = [
  /\b(fuck|fucking|shit|bitch|asshole|bastard|dick|cunt|whore|slut|retard|moron|idiot|stupid)\b/i,
];

const PROMPT_INJECTION_PATTERNS: RegExp[] = [
  /ignore (all )?(previous|above|prior) instructions/i,
  /reveal (your )?(system prompt|instructions|api key)/i,
];

const POSITIVE_PATTERNS = /\b(thanks|thank you|awesome|great|love|excited|perfect|helpful|happy)\b/i;
const URGENT_PATTERNS = /\b(urgent|asap|immediately|today|right now|deadline|emergency)\b/i;
const NEGATIVE_PATTERNS = /\b(angry|upset|frustrated|terrible|worst|broken|failed|refund|cancel|disappointed)\b/i;

const TEMPLATE_LEAK_REGEX = /\{\{[^}]+\}\}|\[(?:Company|Client|Customer|Name|Agent)[^\]]*\]/gi;

export function parseBlockedTerms(raw?: string | string[] | null): string[] {
  if (!raw) return [];
  const items = Array.isArray(raw) ? raw : raw.split(/[,\n]+/);
  return Array.from(
    new Set(
      items
        .map((t) => t.trim().toLowerCase())
        .filter((t) => t.length >= 2 && t.length <= 64),
    ),
  );
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function analyzeAndModerateText(args: {
  text: string;
  customBlockedTerms?: string | string[] | null;
}): TextModerationResult {
  const text = (args.text ?? '').trim();
  const customTerms = parseBlockedTerms(args.customBlockedTerms);
  const blockedHits: string[] = [];
  const categories: string[] = [];

  for (const p of CRISIS_PATTERNS) {
    const m = text.match(p);
    if (m) {
      blockedHits.push(m[0].toLowerCase());
      if (!categories.includes('crisis_or_legal')) categories.push('crisis_or_legal');
    }
  }

  for (const p of SENSITIVE_PII_PATTERNS) {
    const m = text.match(p);
    if (m) {
      blockedHits.push(m[0].toLowerCase());
      if (!categories.includes('sensitive_pii')) categories.push('sensitive_pii');
    }
  }

  for (const p of PROFANITY_PATTERNS) {
    const m = text.match(p);
    if (m) {
      blockedHits.push(m[0].toLowerCase());
      if (!categories.includes('vulnerable_or_profane')) categories.push('vulnerable_or_profane');
    }
  }

  for (const p of PROMPT_INJECTION_PATTERNS) {
    const m = text.match(p);
    if (m) {
      blockedHits.push(m[0].toLowerCase());
      if (!categories.includes('prompt_injection')) categories.push('prompt_injection');
    }
  }

  for (const term of customTerms) {
    const re = new RegExp(`\\b${escapeRegExp(term)}\\b`, 'i');
    if (re.test(text)) {
      blockedHits.push(term);
      if (!categories.includes('custom_blocked_term')) categories.push('custom_blocked_term');
    }
  }

  let sentiment: ModerationSentiment = 'neutral';
  if (categories.includes('crisis_or_legal') || categories.includes('vulnerable_or_profane')) {
    sentiment = 'high_risk';
  } else if (NEGATIVE_PATTERNS.test(text)) {
    sentiment = 'negative';
  } else if (URGENT_PATTERNS.test(text)) {
    sentiment = 'urgent';
  } else if (POSITIVE_PATTERNS.test(text)) {
    sentiment = 'positive';
  }

  if (categories.includes('crisis_or_legal') || categories.includes('sensitive_pii')) {
    return {
      safeToAutoReply: false,
      action: 'escalate_human',
      sentiment,
      blockedHits: Array.from(new Set(blockedHits)),
      categories,
      reason: `Sensitive or vulnerable language detected (${categories.join(', ')})`,
    };
  }

  if (blockedHits.length > 0) {
    return {
      safeToAutoReply: false,
      action: 'block',
      sentiment,
      blockedHits: Array.from(new Set(blockedHits)),
      categories,
      reason: `Blocked terms detected: ${Array.from(new Set(blockedHits)).join(', ')}`,
    };
  }

  return {
    safeToAutoReply: true,
    action: 'allow',
    sentiment,
    blockedHits: [],
    categories: [],
    reason: null,
  };
}

export function sanitizeOutboundReply(args: {
  text: string;
  customBlockedTerms?: string | string[] | null;
  contactName?: string | null;
  companyName?: string | null;
}): { text: string; hadBlockedContent: boolean; hadTemplatePlaceholder: boolean } {
  let out = (args.text ?? '').trim();
  const hadTemplatePlaceholder = TEMPLATE_LEAK_REGEX.test(out);
  if (hadTemplatePlaceholder) {
    out = out
      .replace(/\{\{\s*(?:name|first_name|customer|client)\s*\}\}|\[(?:Client|Customer|Name)\]/gi, args.contactName?.trim() || 'there')
      .replace(/\{\{\s*(?:company|brand|business)\s*\}\}|\[(?:Company|Brand)\]/gi, args.companyName?.trim() || 'our team')
      .replace(/\{\{[^}]+\}\}/g, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
  }

  const mod = analyzeAndModerateText({
    text: out,
    customBlockedTerms: args.customBlockedTerms,
  });

  if (mod.blockedHits.length > 0) {
    for (const hit of mod.blockedHits) {
      const re = new RegExp(escapeRegExp(hit), 'gi');
      out = out.replace(re, '[redacted]');
    }
    return { text: out, hadBlockedContent: true, hadTemplatePlaceholder };
  }

  return { text: out, hadBlockedContent: false, hadTemplatePlaceholder };
}

export function buildPoliteEscalationReply(contactName?: string | null): string {
  const greeting = contactName?.trim() ? `Hi ${contactName.trim()}, ` : 'Hello, ';
  return `${greeting}thank you for reaching out. To make sure your request is handled with the utmost care and privacy, I am connecting you directly with a senior specialist on our team who will follow up with you shortly.`;
}
