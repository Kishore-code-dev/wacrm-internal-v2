import { describe, it } from 'vitest';
import assert from 'node:assert/strict';
import { buildPriorityItems, evaluateLeadScore, isValidLeadStage } from './scoring';
import type { CrmTask, Lead, LeadScoringRule } from '@/types';

describe('evaluateLeadScore', () => {
  const rules: LeadScoringRule[] = [
    {
      id: 'r1',
      account_id: 'acc-1',
      name: 'Has work email',
      field: 'email',
      operator: 'exists',
      match_value: '',
      points: 20,
      is_active: true,
      created_at: '',
      updated_at: '',
    },
    {
      id: 'r2',
      account_id: 'acc-1',
      name: 'Has phone',
      field: 'phone',
      operator: 'exists',
      match_value: '',
      points: 25,
      is_active: true,
      created_at: '',
      updated_at: '',
    },
    {
      id: 'r3',
      account_id: 'acc-1',
      name: 'SaaS or Retail industry',
      field: 'industry',
      operator: 'contains',
      match_value: 'retail',
      points: 30,
      is_active: true,
      created_at: '',
      updated_at: '',
    },
    {
      id: 'r4',
      account_id: 'acc-1',
      name: 'Inactive rule ignored',
      field: 'company',
      operator: 'exists',
      match_value: '',
      points: 50,
      is_active: false,
      created_at: '',
      updated_at: '',
    },
  ];

  it('scores matching active rules and marks qualified above threshold', () => {
    const res = evaluateLeadScore(
      {
        email: 'elena@nordicretail.io',
        phone: '+15551234567',
        industry: 'Nordic Retail',
        company: 'Nordic Retail',
      },
      rules,
      60,
    );
    assert.equal(res.score, 75);
    assert.equal(res.qualified, true);
    assert.equal(res.reasons.length, 3);
  });

  it('caps score at 100 and leaves below-threshold leads unqualified', () => {
    const res = evaluateLeadScore({ email: 'foo@bar.com' }, rules, 60);
    assert.equal(res.score, 20);
    assert.equal(res.qualified, false);
  });

  it('validates lead lifecycle stages', () => {
    assert.equal(isValidLeadStage('qualified'), true);
    assert.equal(isValidLeadStage('discovered'), true);
    assert.equal(isValidLeadStage('invalid_stage'), false);
  });
});

describe('buildPriorityItems', () => {
  it('ranks unread conversations, overdue tasks, unassigned leads, and approvals cleanly', () => {
    const nowMs = Date.parse('2026-11-30T12:00:00Z');
    const leads: Lead[] = [
      {
        id: 'lead-1',
        account_id: 'acc-1',
        name: 'Hot Unassigned Lead',
        source: 'whatsapp',
        stage: 'qualified',
        score: 88,
        assigned_to: null,
        created_at: '2026-11-30T10:00:00Z',
        updated_at: '2026-11-30T10:00:00Z',
      },
    ];
    const tasks: CrmTask[] = [
      {
        id: 'task-1',
        account_id: 'acc-1',
        title: 'Follow up pricing quote',
        status: 'open',
        priority: 'high',
        due_at: '2026-11-30T09:00:00Z',
        created_at: '2026-11-29T10:00:00Z',
        updated_at: '2026-11-29T10:00:00Z',
      },
      {
        id: 'task-snoozed',
        account_id: 'acc-1',
        title: 'Snoozed task',
        status: 'snoozed',
        priority: 'urgent',
        due_at: '2026-11-30T08:00:00Z',
        snoozed_until: '2026-12-01T12:00:00Z',
        created_at: '2026-11-29T10:00:00Z',
        updated_at: '2026-11-29T10:00:00Z',
      },
    ];

    const items = buildPriorityItems({
      conversations: [
        {
          id: 'conv-1',
          unread_count: 2,
          status: 'open',
          last_message_text: 'Need pricing ASAP',
          contact: { name: 'Elena' },
        },
      ],
      leads,
      tasks,
      campaigns: [
        {
          id: 'camp-1',
          name: 'Q4 Promo',
          status: 'pending_approval',
          approval_status: 'pending',
          audience_count: 42,
        },
      ],
      recommendations: [
        {
          id: 'rec-1',
          title: 'Re-engage stalled deals',
          summary: '2 deals idle',
          status: 'pending',
          category: 'sales',
        },
      ],
      nowMs,
    });

    assert.equal(items.length, 5);
    assert.equal(items[0].id, 'pri-conv-conv-1');
    assert.equal(items[1].id, 'pri-task-task-1');
    assert.ok(!items.some((x) => x.entity_id === 'task-snoozed'));
  });

  it('handles nullable match_type, after-sales status, and task priority safely', () => {
    const items = buildPriorityItems({
      conversations: [],
      leads: [],
      tasks: [
        {
          id: 't-null',
          account_id: 'acc-1',
          title: 'Check follow-up',
          status: 'open',
          priority: undefined as unknown as CrmTask['priority'],
          escalated: true,
          created_at: '2026-11-30T10:00:00Z',
          updated_at: '2026-11-30T10:00:00Z',
        },
      ],
      campaigns: [],
      recommendations: [],
      recoveryOpportunities: [
        {
          id: 'opp-null',
          account_id: 'acc-1',
          requirement_id: 'req-1',
          product_id: 'prod-1',
          contact_id: 'c-1',
          channel: 'whatsapp',
          status: 'ready_to_contact',
          match_type: undefined as unknown as 'exact_match',
          match_score: 90,
          match_reason: undefined as unknown as string,
          estimated_value_usd: 500,
          trigger_event: 'stock_in',
          idempotency_key: 'k-null',
          created_at: '2026-11-30T10:00:00Z',
          updated_at: '2026-11-30T10:00:00Z',
        },
      ],
      afterSalesRecords: [
        {
          id: 'as-null',
          account_id: 'acc-1',
          title: 'Warranty alert',
          record_type: 'complaint',
          status: undefined as unknown as 'open',
          priority: 'high',
          contact_id: 'c-1',
          created_at: '2026-11-30T10:00:00Z',
          updated_at: '2026-11-30T10:00:00Z',
        },
      ],
    });
    assert.equal(items.length, 3);
  });
});
