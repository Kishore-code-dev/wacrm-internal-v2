export type LeadChannelFilter =
  | 'all'
  | 'whatsapp'
  | 'instagram'
  | 'facebook'
  | 'website_widget';

export type ResolvedLeadChannel = Exclude<LeadChannelFilter, 'all'>;

export interface LeadSignalFilterable {
  id: string;
  intent: string;
  score: number;
  status: string;
  recommended_action: string | null;
  conversation_id: string | null;
  signals?: string[] | null;
  sentiment?: string | null;
  urgency?: string | null;
  moderation_flag?: string | null;
  qualification?: {
    reasons?: string[];
    source?: string | null;
    sentiment?: string | null;
    urgency?: string | null;
    budgetOrTimeline?: string | null;
    blockedTermsDetected?: string[];
  } | null;
  created_at: string;
  contact?: {
    id?: string;
    name?: string | null;
    phone?: string | null;
    email?: string | null;
    primary_channel?: string | null;
  } | null;
  conversation?: {
    id?: string;
    channel?: string | null;
    status?: string | null;
    channel_metadata?: Record<string, unknown> | null;
  } | null;
}

export function resolveLeadChannel(row: LeadSignalFilterable): ResolvedLeadChannel {
  const metaSource = row.conversation?.channel_metadata?.source;
  const qualSource = row.qualification?.source;
  const hasWidgetSignal =
    Array.isArray(row.signals) && row.signals.includes('website_widget');

  if (
    metaSource === 'website_widget' ||
    qualSource === 'website_widget' ||
    hasWidgetSignal
  ) {
    return 'website_widget';
  }

  const ch = row.conversation?.channel ?? row.contact?.primary_channel ?? qualSource;
  if (ch === 'instagram') return 'instagram';
  if (ch === 'facebook') return 'facebook';
  return 'whatsapp';
}

export function filterLeadSignals<T extends LeadSignalFilterable>(
  rows: readonly T[],
  channel: LeadChannelFilter,
): T[] {
  if (channel === 'all') return [...rows];
  return rows.filter((row) => resolveLeadChannel(row) === channel);
}

export function countLeadsByChannel(
  rows: readonly LeadSignalFilterable[],
): Record<LeadChannelFilter, number> {
  const counts: Record<LeadChannelFilter, number> = {
    all: rows.length,
    whatsapp: 0,
    instagram: 0,
    facebook: 0,
    website_widget: 0,
  };
  for (const row of rows) {
    counts[resolveLeadChannel(row)] += 1;
  }
  return counts;
}
