import type { LeadClassification } from '@/lib/leads/intent-classifier';

export interface WidgetConfig {
  widgetKey: string;
  brandName: string;
  whatsappNumber: string;
  instagramHandle: string;
  facebookPageUrl: string;
  welcomeMessage: string;
  quickReplies: string[];
  accentColor: string;
  agentGoal: string;
  autoCreateDeal: boolean;
  position?: 'bottom-right' | 'bottom-left';
}

export const DEFAULT_WIDGET_CONFIG: WidgetConfig = {
  widgetKey: 'wk_local_workspace_default',
  brandName: 'WACRM Growth Studio',
  whatsappNumber: '+15550192834',
  instagramHandle: '@wacrm.studio',
  facebookPageUrl: 'https://facebook.com/wacrmstudio',
  welcomeMessage:
    'Hi! Ask about plans, request a live demo, or jump straight to WhatsApp with our team.',
  quickReplies: [
    'Get pricing & plans',
    'Book a live demo',
    'Connect WhatsApp + Instagram',
  ],
  accentColor: '#16a34a',
  agentGoal:
    'Qualify website visitors, recommend the best plan for their team size, capture high-intent leads into the CRM, and offer 1-click WhatsApp handoff.',
  autoCreateDeal: true,
  position: 'bottom-right',
};

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export function normalizeWidgetConfig(
  raw: Partial<WidgetConfig> | null | undefined,
  base: WidgetConfig = DEFAULT_WIDGET_CONFIG,
): WidgetConfig {
  const input = raw ?? {};
  const cleanStr = (val: unknown, fallback: string, maxLen = 400): string => {
    if (typeof val !== 'string') return fallback;
    const trimmed = val.trim();
    return trimmed ? trimmed.slice(0, maxLen) : fallback;
  };

  const rawReplies = Array.isArray(input.quickReplies)
    ? input.quickReplies
        .filter((item): item is string => typeof item === 'string')
        .map((item) => item.trim())
        .filter(Boolean)
        .slice(0, 5)
    : base.quickReplies;

  const accentCandidate =
    typeof input.accentColor === 'string' ? input.accentColor.trim() : '';

  const position =
    input.position === 'bottom-left' || input.position === 'bottom-right'
      ? input.position
      : (base.position ?? 'bottom-right');

  return {
    widgetKey: cleanStr(input.widgetKey, base.widgetKey, 64),
    brandName: cleanStr(input.brandName, base.brandName, 80),
    whatsappNumber: cleanStr(input.whatsappNumber, base.whatsappNumber, 32),
    instagramHandle: cleanStr(input.instagramHandle, base.instagramHandle, 64),
    facebookPageUrl: cleanStr(input.facebookPageUrl, base.facebookPageUrl, 200),
    welcomeMessage: cleanStr(input.welcomeMessage, base.welcomeMessage, 400),
    quickReplies: rawReplies.length > 0 ? rawReplies : [...base.quickReplies],
    accentColor: HEX_COLOR_RE.test(accentCandidate)
      ? accentCandidate
      : base.accentColor,
    agentGoal: cleanStr(input.agentGoal, base.agentGoal, 600),
    autoCreateDeal:
      typeof input.autoCreateDeal === 'boolean'
        ? input.autoCreateDeal
        : base.autoCreateDeal,
    position,
  };
}

export function buildWhatsAppHandoffUrl(phoneNumber: string, text: string): string {
  const digits = (phoneNumber || '').replace(/[^0-9]/g, '') || '15550192834';
  return `https://wa.me/${digits}?text=${encodeURIComponent(text || 'Hi!')}`;
}

export function generateContextualMarketingReply(args: {
  message: string;
  config: WidgetConfig;
  lead: LeadClassification;
}): string {
  const { config, lead, message } = args;
  const brand = config.brandName || DEFAULT_WIDGET_CONFIG.brandName;
  const wa = config.whatsappNumber || DEFAULT_WIDGET_CONFIG.whatsappNumber;

  switch (lead.intent) {
    case 'pricing':
      return `${brand} connects WhatsApp, Instagram, and Facebook Messenger into a single team inbox with zero per-seat markup. Share your team size or monthly message volume here, or continue on WhatsApp (${wa}) for an instant breakdown.`;
    case 'demo':
      return `We would love to walk you through ${brand} live—including the omnichannel inbox, AI auto-replies, and Content Studio. Drop your preferred time here or tap Continue on WhatsApp (${wa}) to lock in a 15-minute slot.`;
    case 'purchase':
      return `Great—we can get ${brand} deployed for your team right away with WhatsApp Cloud API, Instagram DM, and Facebook Messenger routing enabled. Click Continue on WhatsApp (${wa}) so our onboarding specialist can finalize setup.`;
    case 'partnership':
      return `Thanks for exploring a partnership with ${brand}. Tell us a bit about the client accounts you manage, or continue directly on WhatsApp (${wa}) to connect with our agency team.`;
    case 'support':
      return `Our ${brand} team is happy to help troubleshoot "${message.slice(0, 60)}". Share any details here and you can also switch directly to WhatsApp (${wa}) for priority follow-up.`;
    default:
      return `Thanks for reaching out to ${brand}! We help teams unify WhatsApp, Instagram, and Facebook leads with AI-assisted replies and pipeline tracking. Ask a question anytime or tap Continue on WhatsApp (${wa}) to chat live.`;
  }
}
