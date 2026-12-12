import type {
  AfterSalesRecord,
  CrmTask,
  Lead,
  LeadScoringRule,
  LeadStage,
  PriorityItem,
  RecoveryOpportunity,
} from '@/types';
import { formatCurrency } from '@/lib/currency';

export const LEAD_STAGES: readonly LeadStage[] = [
  'new',
  'discovered',
  'validated',
  'qualified',
  'assigned',
  'contacted',
  'interested',
  'negotiation',
  'won',
  'lost',
] as const;

export const ACTIVE_LEAD_STAGES: readonly LeadStage[] = [
  'new',
  'discovered',
  'validated',
  'qualified',
  'assigned',
  'contacted',
  'interested',
  'negotiation',
] as const;

export function isValidLeadStage(value: unknown): value is LeadStage {
  return typeof value === 'string' && (LEAD_STAGES as readonly string[]).includes(value);
}

export interface ScoreEvaluationResult {
  score: number;
  reasons: string[];
  qualified: boolean;
}

/**
 * Pure deterministic lead scoring evaluator.
 * Combines rule matches with verifiable contact/profile completeness signals.
 * Never fabricates external facts — every point is tied to an explicit rule or field.
 */
export function evaluateLeadScore(
  lead: Partial<Lead>,
  rules: LeadScoringRule[],
  qualificationThreshold = 60,
): ScoreEvaluationResult {
  let total = 0;
  const reasons: string[] = [];

  for (const rule of rules) {
    if (!rule.is_active) continue;
    const rawVal = getLeadFieldValue(lead, rule.field);
    let matched = false;

    if (rule.operator === 'exists') {
      matched = rawVal !== undefined && rawVal !== null && String(rawVal).trim().length > 0;
    } else if (rule.operator === 'equals') {
      matched =
        String(rawVal ?? '').trim().toLowerCase() === rule.match_value.trim().toLowerCase();
    } else if (rule.operator === 'contains') {
      const hay = Array.isArray(rawVal)
        ? rawVal.join(' ').toLowerCase()
        : String(rawVal ?? '').toLowerCase();
      matched = Boolean(rule.match_value.trim()) && hay.includes(rule.match_value.trim().toLowerCase());
    } else if (rule.operator === 'gte') {
      const numVal = Number(rawVal);
      const target = Number(rule.match_value);
      matched = Number.isFinite(numVal) && Number.isFinite(target) && numVal >= target;
    }

    if (matched) {
      total += Number(rule.points ?? 0);
      reasons.push(`${rule.name} (+${rule.points})`);
    }
  }

  const clamped = Math.max(0, Math.min(100, Math.round(total)));
  return {
    score: clamped,
    reasons,
    qualified: clamped >= qualificationThreshold,
  };
}

function getLeadFieldValue(lead: Partial<Lead>, field: string): unknown {
  switch (field) {
    case 'email':
      return lead.email;
    case 'phone':
      return lead.phone;
    case 'company':
      return lead.company;
    case 'industry':
      return lead.industry;
    case 'location':
      return lead.location;
    case 'source':
      return lead.source;
    case 'stage':
      return lead.stage;
    case 'role_title':
      return lead.role_title;
    case 'notes':
      return lead.notes;
    case 'tags':
      return lead.tags;
    default:
      return undefined;
  }
}

export interface PriorityBuildInput {
  conversations: Array<{
    id: string;
    contact_id?: string | null;
    unread_count?: number | null;
    status?: string | null;
    assigned_agent_id?: string | null;
    last_message_text?: string | null;
    last_inbound_at?: string | null;
    contact?: { name?: string | null; phone?: string | null } | null;
  }>;
  leads: Lead[];
  tasks: CrmTask[];
  campaigns: Array<{
    id: string;
    name: string;
    status: string;
    approval_status?: string | null;
    audience_count?: number | null;
  }>;
  recommendations: Array<{
    id: string;
    title: string;
    summary: string;
    status: string;
    category: string;
  }>;
  recoveryOpportunities?: RecoveryOpportunity[];
  afterSalesRecords?: AfterSalesRecord[];
  nowMs?: number;
}

/**
 * Pure priority queue builder ranking operational items by urgency & business impact.
 */
export function buildPriorityItems(input: PriorityBuildInput): PriorityItem[] {
  const now = input.nowMs ?? Date.now();
  const items: PriorityItem[] = [];

  for (const opp of input.recoveryOpportunities ?? []) {
    if (opp.status === 'ready_to_contact' || opp.status === 'pending_verification' || opp.status === 'approved') {
      const contactLabel = opp.contact?.name || opp.contact?.phone || 'Customer';
      const productLabel = opp.product?.name || 'Requested product';
      items.push({
        id: `pri-rec-opp-${opp.id}`,
        kind: 'recovery_opportunity',
        urgency: opp.match_type === 'exact_match' ? 'critical' : 'high',
        title: `Recovery match: ${contactLabel} · ${productLabel}`,
        subtitle: `${(opp.match_type || 'exact_match').replace(/_/g, ' ')} (${formatCurrency(Number(opp.estimated_value_usd || 0), opp.product?.currency || 'INR')}) · ${opp.match_reason || ''}`,
        href: `/recovery?oppId=${opp.id}`,
        entity_type: 'recovery_opportunity',
        entity_id: opp.id,
        assigned_to: opp.assigned_to ?? null,
        score: opp.match_type === 'exact_match' ? 97 : 86,
      });
    }
  }

  for (const rec of input.afterSalesRecords ?? []) {
    if (rec.status === 'resolved' || rec.status === 'closed') continue;
    const isUrgent =
      rec.record_type === 'complaint' ||
      rec.status === 'churn_risk' ||
      rec.priority === 'urgent' ||
      rec.priority === 'high';
    const warrantySoon =
      Boolean(rec.warranty_expires_at) &&
      Date.parse(String(rec.warranty_expires_at)) - now <= 30 * 86_400_000;
    if (isUrgent || warrantySoon) {
      items.push({
        id: `pri-as-${rec.id}`,
        kind: 'after_sales_urgent',
        urgency: rec.priority === 'urgent' || rec.status === 'churn_risk' ? 'critical' : 'high',
        title: `${rec.record_type === 'complaint' ? 'Customer complaint' : 'After-sales alert'}: ${rec.title}`,
        subtitle: `${rec.contact?.name || 'Customer'}${rec.company?.name ? ` (${rec.company.name})` : ''} · ${(rec.status || 'open').replace(/_/g, ' ')}`,
        href: `/after-sales?recordId=${rec.id}`,
        entity_type: 'after_sales_record',
        entity_id: rec.id,
        assigned_to: rec.assigned_to ?? null,
        due_at: rec.warranty_expires_at || rec.next_service_at || null,
        score: rec.record_type === 'complaint' ? 94 : 83,
      });
    }
  }

  for (const conv of input.conversations) {
    if (conv.status === 'open' && Number(conv.unread_count ?? 0) > 0) {
      const contactLabel = conv.contact?.name || conv.contact?.phone || 'Customer';
      items.push({
        id: `pri-conv-${conv.id}`,
        kind: 'reply_needed',
        urgency: Number(conv.unread_count ?? 0) >= 2 ? 'critical' : 'high',
        title: `Reply to ${contactLabel}`,
        subtitle: conv.last_message_text || 'Unread customer message waiting',
        href: `/inbox?c=${conv.id}`,
        entity_type: 'conversation',
        entity_id: conv.id,
        assigned_to: conv.assigned_agent_id ?? null,
        due_at: conv.last_inbound_at ?? null,
        score: 95 + Math.min(5, Number(conv.unread_count ?? 0)),
      });
    }
  }

  for (const task of input.tasks) {
    if (task.status === 'completed' || task.status === 'cancelled') continue;
    if (task.status === 'snoozed' && task.snoozed_until) {
      const snoozeMs = Date.parse(task.snoozed_until);
      if (Number.isFinite(snoozeMs) && snoozeMs > now) continue;
    }
    const dueMs = task.due_at ? Date.parse(task.due_at) : NaN;
    const isOverdue = Number.isFinite(dueMs) && dueMs < now;
    const isUrgent = task.priority === 'urgent' || task.priority === 'high' || Boolean(task.escalated);
    if (isOverdue || isUrgent) {
      items.push({
        id: `pri-task-${task.id}`,
        kind: 'overdue_task',
        urgency: isOverdue || task.escalated ? 'critical' : 'high',
        title: task.title,
        subtitle: isOverdue
          ? `Overdue follow-up · ${task.contact?.name || task.lead?.name || 'CRM Task'}`
          : `${(task.priority || 'medium').toUpperCase()} priority task`,
        href: `/tasks?taskId=${task.id}`,
        entity_type: 'task',
        entity_id: task.id,
        assigned_to: task.assigned_to ?? null,
        due_at: task.due_at ?? null,
        score: isOverdue ? 92 : 82,
      });
    }
  }

  for (const lead of input.leads) {
    if (lead.stage === 'won' || lead.stage === 'lost') continue;
    if (!lead.assigned_to) {
      items.push({
        id: `pri-lead-unassigned-${lead.id}`,
        kind: 'unassigned_lead',
        urgency: lead.score >= 75 ? 'high' : 'medium',
        title: `Assign lead: ${lead.name}`,
        subtitle: `${lead.company || lead.source} · Score ${lead.score}/100`,
        href: `/leads?leadId=${lead.id}`,
        entity_type: 'lead',
        entity_id: lead.id,
        assigned_to: null,
        score: Math.max(65, lead.score),
      });
    } else if (lead.score >= 75 && (lead.stage === 'qualified' || lead.stage === 'new')) {
      items.push({
        id: `pri-lead-hot-${lead.id}`,
        kind: 'high_score_lead',
        urgency: 'high',
        title: `Follow up hot lead: ${lead.name}`,
        subtitle: `${lead.company || lead.source} · Score ${lead.score}/100 (${lead.stage})`,
        href: `/leads?leadId=${lead.id}`,
        entity_type: 'lead',
        entity_id: lead.id,
        assigned_to: lead.assigned_to,
        score: lead.score,
      });
    }
  }

  for (const camp of input.campaigns) {
    if (camp.approval_status === 'pending' || camp.status === 'pending_approval') {
      items.push({
        id: `pri-camp-approval-${camp.id}`,
        kind: 'pending_approval',
        urgency: 'high',
        title: `Approve campaign: ${camp.name}`,
        subtitle: 'Waiting for owner/admin campaign sign-off before launch',
        href: `/marketing?campaignId=${camp.id}`,
        entity_type: 'campaign',
        entity_id: camp.id,
        score: 84,
      });
    } else if (camp.status === 'active' && Number(camp.audience_count ?? 1) === 0) {
      items.push({
        id: `pri-camp-issue-${camp.id}`,
        kind: 'campaign_attention',
        urgency: 'medium',
        title: `Campaign needs audience: ${camp.name}`,
        subtitle: 'Active campaign currently has 0 matched contacts',
        href: `/marketing?campaignId=${camp.id}`,
        entity_type: 'campaign',
        entity_id: camp.id,
        score: 70,
      });
    }
  }

  for (const rec of input.recommendations) {
    if (rec.status === 'pending') {
      items.push({
        id: `pri-rec-${rec.id}`,
        kind: 'pending_approval',
        urgency: 'medium',
        title: `Review AI Recommendation: ${rec.title}`,
        subtitle: rec.summary,
        href: `/agents?tab=recommendations&recId=${rec.id}`,
        entity_type: 'ai_recommendation',
        entity_id: rec.id,
        score: 76,
      });
    }
  }

  const urgencyRank = { critical: 3, high: 2, medium: 1 } as const;
  return items.sort((a, b) => {
    const uDiff = urgencyRank[b.urgency] - urgencyRank[a.urgency];
    if (uDiff !== 0) return uDiff;
    return b.score - a.score;
  });
}
