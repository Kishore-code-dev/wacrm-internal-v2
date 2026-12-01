import type {
  AfterSalesRecord,
  Automation,
  Campaign,
  Contact,
  CrmTask,
  CustomerRequirement,
  Deal,
  Lead,
  Product,
  RecoveryOpportunity,
} from '@/types';
import { computeProductAvailability } from '@/lib/requirements/matcher';

export interface AnalyticsInput {
  contacts: Contact[];
  leads: Lead[];
  deals: Deal[];
  campaigns: Campaign[];
  tasks: CrmTask[];
  automations: Automation[];
  conversations: Array<{
    id: string;
    status: string;
    unread_count: number;
    assigned_agent_id?: string | null;
    channel?: string | null;
    channel_external_id?: string | null;
    channel_metadata?: Record<string, unknown> | null;
    created_at: string;
  }>;
  members: Array<{ user_id: string; full_name: string; role: string }>;
  requirements?: CustomerRequirement[];
  recoveryOpportunities?: RecoveryOpportunity[];
  afterSalesRecords?: AfterSalesRecord[];
  products?: Product[];
  days: 7 | 30 | 90;
  nowMs?: number;
}

export interface ChannelBreakdownRow {
  channel: 'whatsapp' | 'instagram' | 'facebook' | 'website';
  label: string;
  conversations: number;
  openConversations: number;
  leads: number;
  qualifiedLeads: number;
  wonDeals: number;
  revenueUsd: number;
}

export interface ReportsPayload {
  days: 7 | 30 | 90;
  generatedAt: string;
  definitions: Record<string, string>;
  byChannel: ChannelBreakdownRow[];
  business: {
    totalContacts: number;
    newContactsInPeriod: number;
    openConversations: number;
    unreadConversations: number;
    wonRevenue: number;
    openPipelineValue: number;
    completedTasks: number;
    overdueTasks: number;
  };
  leads: {
    total: number;
    qualified: number;
    converted: number;
    conversionRatePercent: number;
    avgScore: number;
    byStage: Array<{ stage: string; count: number }>;
    bySource: Array<{ source: string; count: number }>;
  };
  marketing: {
    totalCampaigns: number;
    activeCampaigns: number;
    totalBudgetUsd: number;
    totalSpentUsd: number;
    attributedLeads: number;
    conversions: number;
    attributedRevenueUsd: number;
    campaigns: Array<{
      id: string;
      name: string;
      channel: string;
      status: string;
      leads: number;
      conversions: number;
      revenue: number;
    }>;
  };
  sales: {
    totalDeals: number;
    openDeals: number;
    wonDeals: number;
    lostDeals: number;
    winRatePercent: number;
    avgDealValue: number;
    wonRevenue: number;
    openPipelineValue: number;
  };
  team: Array<{
    userId: string;
    name: string;
    role: string;
    assignedLeads: number;
    openTasks: number;
    completedTasks: number;
    openDealsValue: number;
  }>;
  automation: {
    totalAutomations: number;
    activeAutomations: number;
    totalExecutions: number;
  };
  recovery: {
    total: number;
    ready: number;
    contacted: number;
    converted: number;
    recoverableRevenueUsd: number;
    recoveredRevenueUsd: number;
    recoveryConversionRatePercent: number;
  };
  requirements: {
    total: number;
    waiting: number;
    matched: number;
    converted: number;
    unfulfilledDemandValueUsd: number;
  };
  retention: {
    totalRecords: number;
    openTickets: number;
    complaints: number;
    expiringWarranties: number;
    avgCsat: number | null;
    totalPurchaseValueUsd: number;
  };
  inventory: {
    totalProducts: number;
    outOfStock: number;
    lowStock: number;
    totalAvailableUnits: number;
  };
}

function resolveConversationBucket(conv: AnalyticsInput['conversations'][number]): 'whatsapp' | 'instagram' | 'facebook' | 'website' {
  if (
    (typeof conv.channel_external_id === 'string' &&
      conv.channel_external_id.startsWith('website-widget-')) ||
    conv.channel_metadata?.source === 'website_widget'
  ) {
    return 'website';
  }
  if (conv.channel === 'instagram') return 'instagram';
  if (conv.channel === 'facebook') return 'facebook';
  return 'whatsapp';
}

function resolveLeadBucket(lead: Lead, convChannelById: Map<string, 'whatsapp' | 'instagram' | 'facebook' | 'website'>): 'whatsapp' | 'instagram' | 'facebook' | 'website' {
  const sp = (lead.source_platform || lead.source || '').toLowerCase();
  if (sp.includes('instagram')) return 'instagram';
  if (sp.includes('facebook')) return 'facebook';
  if (sp.includes('website') || sp.includes('landing') || sp.includes('widget') || sp.includes('csv')) {
    return 'website';
  }
  if (lead.conversation_id && convChannelById.has(lead.conversation_id)) {
    return convChannelById.get(lead.conversation_id)!;
  }
  return 'whatsapp';
}

export function computePlatformReports(input: AnalyticsInput): ReportsPayload {
  const nowMs = input.nowMs ?? Date.now();
  const periodStartMs = nowMs - input.days * 86_400_000;

  const activeContacts = input.contacts.filter((c) => !c.archived_at);
  const newContactsInPeriod = activeContacts.filter((c) => {
    const ms = Date.parse(c.created_at);
    return Number.isFinite(ms) && ms >= periodStartMs;
  }).length;

  const openConversations = input.conversations.filter((c) => c.status === 'open').length;
  const unreadConversations = input.conversations.filter(
    (c) => c.status === 'open' && Number(c.unread_count ?? 0) > 0,
  ).length;

  const wonDeals = input.deals.filter((d) => d.status === 'won');
  const lostDeals = input.deals.filter((d) => d.status === 'lost');
  const openDeals = input.deals.filter((d) => d.status !== 'won' && d.status !== 'lost');

  const wonRevenue = wonDeals.reduce((sum, d) => sum + Number(d.value ?? 0), 0);
  const openPipelineValue = openDeals.reduce((sum, d) => sum + Number(d.value ?? 0), 0);
  const closedCount = wonDeals.length + lostDeals.length;
  const winRatePercent = closedCount > 0 ? Math.round((wonDeals.length / closedCount) * 100) : 0;
  const avgDealValue =
    input.deals.length > 0
      ? Math.round(input.deals.reduce((s, d) => s + Number(d.value ?? 0), 0) / input.deals.length)
      : 0;

  const completedTasks = input.tasks.filter((t) => t.status === 'completed').length;
  const overdueTasks = input.tasks.filter((t) => {
    if (t.status === 'completed' || t.status === 'cancelled') return false;
    if (!t.due_at) return false;
    const ms = Date.parse(t.due_at);
    return Number.isFinite(ms) && ms < nowMs;
  }).length;

  const qualifiedStages = new Set(['qualified', 'assigned', 'contacted', 'interested', 'negotiation', 'won']);
  const qualifiedLeads = input.leads.filter((l) => qualifiedStages.has(l.stage)).length;
  const convertedLeads = input.leads.filter((l) => l.stage === 'won' || Boolean(l.converted_at)).length;
  const conversionRatePercent =
    input.leads.length > 0 ? Math.round((convertedLeads / input.leads.length) * 100) : 0;
  const avgScore =
    input.leads.length > 0
      ? Math.round(input.leads.reduce((s, l) => s + Number(l.score ?? 0), 0) / input.leads.length)
      : 0;

  const stageCounts = new Map<string, number>();
  const sourceCounts = new Map<string, number>();
  for (const lead of input.leads) {
    stageCounts.set(lead.stage, (stageCounts.get(lead.stage) ?? 0) + 1);
    const src = lead.source_platform || lead.source || 'manual';
    sourceCounts.set(src, (sourceCounts.get(src) ?? 0) + 1);
  }

  // Channel attribution breakdown
  const convChannelById = new Map<string, 'whatsapp' | 'instagram' | 'facebook' | 'website'>();
  const contactPrimaryChannel = new Map<string, 'whatsapp' | 'instagram' | 'facebook' | 'website'>();
  for (const c of activeContacts) {
    const ch = c.primary_channel === 'instagram' || c.primary_channel === 'facebook' ? c.primary_channel : 'whatsapp';
    contactPrimaryChannel.set(c.id, ch);
  }
  const channelOrder: Array<{ key: 'whatsapp' | 'instagram' | 'facebook' | 'website'; label: string }> = [
    { key: 'whatsapp', label: 'WhatsApp Business' },
    { key: 'instagram', label: 'Instagram' },
    { key: 'facebook', label: 'Facebook' },
    { key: 'website', label: 'Website & Landing Pages' },
  ];
  const buckets = new Map<string, ChannelBreakdownRow>(
    channelOrder.map((c) => [
      c.key,
      {
        channel: c.key,
        label: c.label,
        conversations: 0,
        openConversations: 0,
        leads: 0,
        qualifiedLeads: 0,
        wonDeals: 0,
        revenueUsd: 0,
      },
    ]),
  );

  for (const conv of input.conversations) {
    const bucketKey = resolveConversationBucket(conv);
    convChannelById.set(conv.id, bucketKey);
    const row = buckets.get(bucketKey)!;
    row.conversations += 1;
    if (conv.status === 'open') row.openConversations += 1;
  }

  for (const lead of input.leads) {
    const bucketKey = resolveLeadBucket(lead, convChannelById);
    const row = buckets.get(bucketKey)!;
    row.leads += 1;
    if (qualifiedStages.has(lead.stage)) row.qualifiedLeads += 1;
  }

  for (const deal of wonDeals) {
    const bucketKey =
      (deal.conversation_id && convChannelById.get(deal.conversation_id)) ||
      (deal.contact_id && contactPrimaryChannel.get(deal.contact_id)) ||
      'whatsapp';
    const row = buckets.get(bucketKey)!;
    row.wonDeals += 1;
    row.revenueUsd += Number(deal.value ?? 0);
  }

  const totalBudgetUsd = input.campaigns.reduce((s, c) => s + Number(c.budget_usd ?? 0), 0);
  const totalSpentUsd = input.campaigns.reduce((s, c) => s + Number(c.spent_usd ?? 0), 0);
  const attributedLeads = input.campaigns.reduce((s, c) => s + Number(c.leads_count ?? 0), 0);
  const campaignConversions = input.campaigns.reduce((s, c) => s + Number(c.conversions ?? 0), 0);
  const attributedRevenueUsd = input.campaigns.reduce(
    (s, c) => s + Number(c.attributed_revenue ?? 0),
    0,
  );

  const team = input.members.map((m) => {
    const assignedLeads = input.leads.filter((l) => l.assigned_to === m.user_id).length;
    const memberTasks = input.tasks.filter((t) => t.assigned_to === m.user_id);
    const memberOpenTasks = memberTasks.filter(
      (t) => t.status !== 'completed' && t.status !== 'cancelled',
    ).length;
    const memberCompletedTasks = memberTasks.filter((t) => t.status === 'completed').length;
    const openDealsValue = openDeals
      .filter((d) => d.assigned_to === m.user_id)
      .reduce((s, d) => s + Number(d.value ?? 0), 0);

    return {
      userId: m.user_id,
      name: m.full_name,
      role: m.role,
      assignedLeads,
      openTasks: memberOpenTasks,
      completedTasks: memberCompletedTasks,
      openDealsValue,
    };
  });

  const requirements = input.requirements ?? [];
  const recoveryOpps = input.recoveryOpportunities ?? [];
  const afterSales = input.afterSalesRecords ?? [];
  const products = input.products ?? [];

  const waitingReqStatuses = new Set([
    'waiting_for_stock',
    'waiting_for_price',
    'waiting_for_supplier',
    'waiting_for_launch',
    'waiting_for_customer',
  ]);
  const unfulfilledDemandValueUsd = requirements
    .filter((r) => !['converted', 'lost', 'cancelled', 'expired'].includes(r.status))
    .reduce((sum, r) => sum + Number(r.max_budget_usd ?? 0) * Math.max(1, Number(r.quantity ?? 1)), 0);

  const recReady = recoveryOpps.filter((o) => o.status === 'ready_to_contact' || o.status === 'pending_verification' || o.status === 'approved').length;
  const recContacted = recoveryOpps.filter((o) => o.status === 'contacted').length;
  const recConverted = recoveryOpps.filter((o) => o.status === 'converted').length;
  const recoveredRevenueUsd = recoveryOpps
    .filter((o) => o.status === 'converted')
    .reduce((s, o) => s + Number(o.estimated_value_usd ?? 0), 0);
  const recoverableRevenueUsd = recoveryOpps
    .filter((o) => !['converted', 'rejected', 'lost', 'expired'].includes(o.status))
    .reduce((s, o) => s + Number(o.estimated_value_usd ?? 0), 0);
  const recoveryConversionRatePercent =
    recoveryOpps.length > 0 ? Math.round((recConverted / recoveryOpps.length) * 100) : 0;

  const in30DaysMs = nowMs + 30 * 86_400_000;
  const csatList = afterSales
    .map((r) => r.csat_score)
    .filter((s): s is number => typeof s === 'number' && Number.isFinite(s));

  let outOfStock = 0;
  let lowStock = 0;
  let totalAvailableUnits = 0;
  for (const prod of products) {
    const avail = computeProductAvailability(prod);
    totalAvailableUnits += avail.availableQty;
    if (avail.availableQty === 0) outOfStock += 1;
    else if (avail.status === 'low_stock') lowStock += 1;
  }

  return {
    days: input.days,
    generatedAt: new Date(nowMs).toISOString(),
    definitions: {
      wonRevenue: 'Sum of deal value across all deals marked Closed Won.',
      conversionRatePercent: 'Percentage of total leads in stage "won" or with a converted_at timestamp.',
      winRatePercent: 'Won deals divided by total closed deals (won + lost).',
      byChannel: 'Conversations, leads, and won revenue attributed by original platform identity (WhatsApp, Instagram, Facebook, Website/Landing Pages).',
      recoveredRevenueUsd: 'Revenue captured from converted opportunity recovery workflows (e.g., restock re-engagement).',
    },
    byChannel: channelOrder.map((c) => buckets.get(c.key)!),
    business: {
      totalContacts: activeContacts.length,
      newContactsInPeriod,
      openConversations,
      unreadConversations,
      wonRevenue,
      openPipelineValue,
      completedTasks,
      overdueTasks,
    },
    leads: {
      total: input.leads.length,
      qualified: qualifiedLeads,
      converted: convertedLeads,
      conversionRatePercent,
      avgScore,
      byStage: Array.from(stageCounts.entries()).map(([stage, count]) => ({ stage, count })),
      bySource: Array.from(sourceCounts.entries()).map(([source, count]) => ({ source, count })),
    },
    marketing: {
      totalCampaigns: input.campaigns.length,
      activeCampaigns: input.campaigns.filter((c) => c.status === 'active').length,
      totalBudgetUsd,
      totalSpentUsd,
      attributedLeads,
      conversions: campaignConversions,
      attributedRevenueUsd,
      campaigns: input.campaigns.map((c) => ({
        id: c.id,
        name: c.name,
        channel: c.channel,
        status: c.status,
        leads: Number(c.leads_count ?? 0),
        conversions: Number(c.conversions ?? 0),
        revenue: Number(c.attributed_revenue ?? 0),
      })),
    },
    sales: {
      totalDeals: input.deals.length,
      openDeals: openDeals.length,
      wonDeals: wonDeals.length,
      lostDeals: lostDeals.length,
      winRatePercent,
      avgDealValue,
      wonRevenue,
      openPipelineValue,
    },
    team,
    automation: {
      totalAutomations: input.automations.length,
      activeAutomations: input.automations.filter((a) => a.is_active).length,
      totalExecutions: input.automations.reduce((s, a) => s + Number(a.execution_count ?? 0), 0),
    },
    recovery: {
      total: recoveryOpps.length,
      ready: recReady,
      contacted: recContacted,
      converted: recConverted,
      recoverableRevenueUsd,
      recoveredRevenueUsd,
      recoveryConversionRatePercent,
    },
    requirements: {
      total: requirements.length,
      waiting: requirements.filter((r) => waitingReqStatuses.has(r.status)).length,
      matched: requirements.filter((r) => r.status === 'matching_opportunity_found' || r.status === 'reengagement_recommended').length,
      converted: requirements.filter((r) => r.status === 'converted').length,
      unfulfilledDemandValueUsd,
    },
    retention: {
      totalRecords: afterSales.length,
      openTickets: afterSales.filter((r) => ['open', 'in_progress', 'churn_risk'].includes(r.status)).length,
      complaints: afterSales.filter((r) => r.record_type === 'complaint' && r.status !== 'resolved' && r.status !== 'closed').length,
      expiringWarranties: afterSales.filter((r) => {
        if (!r.warranty_expires_at) return false;
        const ms = Date.parse(r.warranty_expires_at);
        return Number.isFinite(ms) && ms >= nowMs && ms <= in30DaysMs;
      }).length,
      avgCsat: csatList.length > 0 ? Number((csatList.reduce((a, b) => a + b, 0) / csatList.length).toFixed(1)) : null,
      totalPurchaseValueUsd: afterSales.reduce((s, r) => s + Number(r.purchase_value_usd ?? 0), 0),
    },
    inventory: {
      totalProducts: products.length,
      outOfStock,
      lowStock,
      totalAvailableUnits,
    },
  };
}
