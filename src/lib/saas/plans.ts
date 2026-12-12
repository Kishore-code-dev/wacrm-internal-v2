export type PlanId = 'starter' | 'growth' | 'enterprise';

export interface SaasPlan {
  id: PlanId;
  name: string;
  tagline: string;
  monthlyPriceInr: number;
  monthlyPriceUsd: number;
  seatLimit: number;
  monthlyBroadcastLimit: number;
  monthlyAiTokenLimit: number;
  stripePriceEnvKey: 'STRIPE_PRICE_STARTER' | 'STRIPE_PRICE_GROWTH' | 'STRIPE_PRICE_ENTERPRISE';
  highlighted?: boolean;
  features: readonly string[];
}

export const SAAS_PLANS: readonly SaasPlan[] = [
  {
    id: 'starter',
    name: 'Starter',
    tagline: 'Launch WhatsApp & Omnichannel CRM for small teams.',
    monthlyPriceInr: 2499,
    monthlyPriceUsd: 29,
    seatLimit: 3,
    monthlyBroadcastLimit: 1_000,
    monthlyAiTokenLimit: 100_000,
    stripePriceEnvKey: 'STRIPE_PRICE_STARTER',
    features: [
      'Up to 3 team seats (Owner, Admin, Agent, Viewer)',
      '1,000 outbound template broadcasts / month',
      '100,000 AI agent tokens / month',
      'Unified WhatsApp, Instagram & Facebook inbox',
      'Visual pipeline boards & web chat widget',
    ],
  },
  {
    id: 'growth',
    name: 'Growth',
    tagline: 'Scale outbound marketing, AI agents & revenue automation.',
    monthlyPriceInr: 6499,
    monthlyPriceUsd: 79,
    seatLimit: 15,
    monthlyBroadcastLimit: 10_000,
    monthlyAiTokenLimit: 1_000_000,
    stripePriceEnvKey: 'STRIPE_PRICE_GROWTH',
    highlighted: true,
    features: [
      'Up to 15 team seats with RBAC & presence',
      '10,000 outbound template broadcasts / month',
      '1,000,000 AI agent tokens / month',
      'Visual Flow Builder + AI Knowledge Base (RAG)',
      'Lead discovery, recovery & after-sales suite',
    ],
  },
  {
    id: 'enterprise',
    name: 'Enterprise',
    tagline: 'High-volume multi-team operations with full governance.',
    monthlyPriceInr: 16999,
    monthlyPriceUsd: 199,
    seatLimit: 50,
    monthlyBroadcastLimit: 100_000,
    monthlyAiTokenLimit: 10_000_000,
    stripePriceEnvKey: 'STRIPE_PRICE_ENTERPRISE',
    features: [
      'Up to 50 team seats across departments',
      '100,000 outbound template broadcasts / month',
      '10,000,000 AI agent tokens / month',
      'Dedicated MySQL storage & public REST API keys',
      'Full audit log & priority SLA reporting',
    ],
  },
] as const;

export function isPlanId(value: unknown): value is PlanId {
  return value === 'starter' || value === 'growth' || value === 'enterprise';
}

export function getSaasPlan(planId: string | null | undefined): SaasPlan {
  if (isPlanId(planId)) {
    return SAAS_PLANS.find((p) => p.id === planId) ?? SAAS_PLANS[0];
  }
  return SAAS_PLANS[0];
}

export function getStripePriceId(planId: PlanId): string | null {
  const plan = getSaasPlan(planId);
  const raw = process.env[plan.stripePriceEnvKey]?.trim();
  return raw || null;
}

export function getPlanIdByStripePriceId(priceId: string | null | undefined): PlanId | null {
  if (!priceId) return null;
  for (const plan of SAAS_PLANS) {
    const configured = process.env[plan.stripePriceEnvKey]?.trim();
    if (configured && configured === priceId) {
      return plan.id;
    }
  }
  return null;
}
