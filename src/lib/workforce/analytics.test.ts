import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { computePlatformReports } from './analytics';
import { canPerformPlatformAction, getRoleCapabilities } from './permissions';

describe('computePlatformReports', () => {
  it('computes factual pipeline, lead, marketing, and team metrics without fabrication', () => {
    const nowMs = Date.parse('2026-11-30T12:00:00Z');
    const report = computePlatformReports({
      days: 30,
      nowMs,
      contacts: [
        {
          id: 'c1',
          user_id: 'u1',
          account_id: 'a1',
          phone: '+1',
          created_at: '2026-11-28T10:00:00Z',
          updated_at: '2026-11-28T10:00:00Z',
        },
        {
          id: 'c2',
          user_id: 'u1',
          account_id: 'a1',
          phone: '+2',
          archived_at: '2026-11-29T10:00:00Z',
          created_at: '2026-11-20T10:00:00Z',
          updated_at: '2026-11-29T10:00:00Z',
        },
      ],
      leads: [
        {
          id: 'l1',
          account_id: 'a1',
          name: 'Lead 1',
          source: 'whatsapp',
          stage: 'won',
          score: 90,
          assigned_to: 'u1',
          converted_at: '2026-11-29T10:00:00Z',
          created_at: '2026-11-25T10:00:00Z',
          updated_at: '2026-11-29T10:00:00Z',
        },
        {
          id: 'l2',
          account_id: 'a1',
          name: 'Lead 2',
          source: 'instagram',
          stage: 'qualified',
          score: 70,
          assigned_to: 'u1',
          created_at: '2026-11-26T10:00:00Z',
          updated_at: '2026-11-26T10:00:00Z',
        },
      ],
      deals: [
        {
          id: 'd1',
          user_id: 'u1',
          pipeline_id: 'p1',
          stage_id: 's4',
          contact_id: 'c1',
          assigned_to: 'u1',
          title: 'Won Deal',
          value: 4800,
          status: 'won',
          created_at: '2026-11-20T10:00:00Z',
        },
        {
          id: 'd2',
          user_id: 'u1',
          pipeline_id: 'p1',
          stage_id: 's2',
          contact_id: 'c1',
          assigned_to: 'u1',
          title: 'Open Deal',
          value: 2400,
          status: 'open',
          created_at: '2026-11-25T10:00:00Z',
        },
      ],
      campaigns: [
        {
          id: 'camp-1',
          account_id: 'a1',
          name: 'Meta Retarget',
          channel: 'instagram',
          status: 'active',
          budget_usd: 800,
          spent_usd: 200,
          leads_count: 10,
          conversions: 2,
          attributed_revenue: 4800,
          created_at: '2026-11-15T10:00:00Z',
          updated_at: '2026-11-25T10:00:00Z',
        },
      ],
      tasks: [
        {
          id: 't1',
          account_id: 'a1',
          title: 'Done task',
          status: 'completed',
          priority: 'medium',
          assigned_to: 'u1',
          created_at: '2026-11-25T10:00:00Z',
          updated_at: '2026-11-26T10:00:00Z',
        },
        {
          id: 't2',
          account_id: 'a1',
          title: 'Late task',
          status: 'open',
          priority: 'high',
          due_at: '2026-11-29T10:00:00Z',
          assigned_to: 'u1',
          created_at: '2026-11-25T10:00:00Z',
          updated_at: '2026-11-25T10:00:00Z',
        },
      ],
      automations: [
        {
          id: 'auto-1',
          account_id: 'a1',
          user_id: 'u1',
          name: 'Tag rule',
          trigger_type: 'keyword_match',
          trigger_config: {},
          is_active: true,
          execution_count: 14,
          created_at: '2026-11-10T10:00:00Z',
          updated_at: '2026-11-25T10:00:00Z',
        },
      ],
      conversations: [
        {
          id: 'conv-1',
          status: 'open',
          unread_count: 1,
          assigned_agent_id: 'u1',
          created_at: '2026-11-28T10:00:00Z',
        },
      ],
      members: [{ user_id: 'u1', full_name: 'Alice Owner', role: 'owner' }],
    });

    assert.equal(report.business.totalContacts, 1);
    assert.equal(report.business.wonRevenue, 4800);
    assert.equal(report.business.openPipelineValue, 2400);
    assert.equal(report.business.overdueTasks, 1);
    assert.equal(report.leads.conversionRatePercent, 50);
    assert.equal(report.leads.avgScore, 80);
    assert.equal(report.sales.winRatePercent, 100);
    assert.equal(report.team[0].assignedLeads, 2);
    assert.equal(report.automation.totalExecutions, 14);
  });
});

describe('permissions matrix', () => {
  it('enforces approval and platform governance boundaries by role', () => {
    assert.equal(canPerformPlatformAction('owner', 'manage_platform'), true);
    assert.equal(canPerformPlatformAction('admin', 'approve_campaign'), true);
    assert.equal(canPerformPlatformAction('agent', 'approve_campaign'), false);
    assert.equal(canPerformPlatformAction('agent', 'create_lead'), true);
    assert.equal(canPerformPlatformAction('viewer', 'create_lead'), false);

    const agentCaps = getRoleCapabilities('agent');
    assert.equal(agentCaps.canOperateCrm, true);
    assert.equal(agentCaps.canApproveWorkflows, false);
    assert.equal(agentCaps.canAccessPlatformAdmin, false);
  });
});
