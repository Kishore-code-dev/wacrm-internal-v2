export type ClientLifecycleStage = 'present' | 'future' | 'past';

export interface LifecycleClassification {
  stage: ClientLifecycleStage;
  label: 'Present Client' | 'Future Lead' | 'Past Client';
  guidance: string;
}

const PAST_DORMANT_DAYS = 45;

export function classifyClientLifecycle(args: {
  customFields?: Record<string, unknown> | null;
  tags?: Array<{ name?: string | null } | string> | null;
  deals?: Array<{ status?: string | null; updated_at?: string | null; created_at?: string | null }> | null;
  conversations?: Array<{ status?: string | null; last_message_at?: string | null }> | null;
  createdAt?: string | null;
  nowMs?: number;
}): LifecycleClassification {
  const now = args.nowMs ?? Date.now();
  const explicitRaw = args.customFields?.lifecycle_stage;
  if (explicitRaw === 'past' || explicitRaw === 'present' || explicitRaw === 'future') {
    return toClassification(explicitRaw);
  }

  const tagNames = (args.tags ?? [])
    .map((t) => (typeof t === 'string' ? t : t?.name ?? '').toLowerCase().trim())
    .filter(Boolean);

  if (tagNames.some((n) => n.includes('past'))) return toClassification('past');
  if (tagNames.some((n) => n.includes('present') || n.includes('active client') || n.includes('customer'))) {
    return toClassification('present');
  }

  const deals = args.deals ?? [];
  const hasOpenDeal = deals.some((d) => !d.status || d.status === 'open');
  const wonDeals = deals.filter((d) => d.status === 'won');
  const hasRecentWonDeal = wonDeals.some((d) => {
    const ts = new Date(d.updated_at || d.created_at || 0).getTime();
    return Number.isFinite(ts) && ts > 0 && now - ts < PAST_DORMANT_DAYS * 86_400_000;
  });

  if (wonDeals.length > 0) {
    if (hasRecentWonDeal || hasOpenDeal) return toClassification('present');
    return toClassification('past');
  }

  const convs = args.conversations ?? [];
  const hasClosedHistory = convs.some((c) => {
    if (c.status !== 'closed') return false;
    const ts = new Date(c.last_message_at || 0).getTime();
    return Number.isFinite(ts) && ts > 0 && now - ts >= 30 * 86_400_000;
  });
  if (hasClosedHistory && !hasOpenDeal && !convs.some((c) => c.status === 'open')) {
    return toClassification('past');
  }

  if (deals.some((d) => d.status === 'lost') && !hasOpenDeal) {
    return toClassification('past');
  }

  return toClassification('future');
}

function toClassification(stage: ClientLifecycleStage): LifecycleClassification {
  if (stage === 'present') {
    return {
      stage,
      label: 'Present Client',
      guidance: 'Active customer: prioritize fast care, account continuity, and expansion/upsell helpfulness.',
    };
  }
  if (stage === 'past') {
    return {
      stage,
      label: 'Past Client',
      guidance: 'Returning/past client: acknowledge history warmly, focus on retention and win-back value.',
    };
  }
  return {
    stage: 'future',
    label: 'Future Lead',
    guidance: 'Prospective client: answer questions clearly, build trust, and gently qualify timeline/needs.',
  };
}

export function buildSaasContextPrompt(args: {
  companyName?: string | null;
  companyProfile?: string | null;
  contactName?: string | null;
  contactCompany?: string | null;
  channel?: string | null;
  lifecycle: LifecycleClassification;
  tags?: string[];
  activeDealSummary?: string | null;
}): string {
  const company = args.companyName?.trim() || 'Our Company';
  const lines = [
    `[SaaS Tenant Grounding — ${company}]`,
    args.companyProfile?.trim() ? `Company profile: ${args.companyProfile.trim()}` : null,
    `Channel: ${args.channel || 'whatsapp'}`,
    `Client: ${args.contactName?.trim() || 'Customer'}${args.contactCompany?.trim() ? ` (${args.contactCompany.trim()})` : ''} · Relationship: ${args.lifecycle.label}`,
    `Relationship tone: ${args.lifecycle.guidance}`,
    args.tags && args.tags.length > 0 ? `CRM tags: ${args.tags.join(', ')}` : null,
    args.activeDealSummary ? `Deal context: ${args.activeDealSummary}` : null,
    'Strict communication rules: Always speak strictly on behalf of THIS company and THIS client record only—never invent another company, confuse another client, or emit template placeholders like {{name}}. Write a natural, polite, tailored human response.',
  ].filter(Boolean);
  return lines.join('\n');
}
