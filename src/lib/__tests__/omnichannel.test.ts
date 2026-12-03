import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  getChannelCapabilities,
  evaluateComposerSession,
} from '../inbox/composer-policy';
import { applyInboxFilter } from '../inbox/inbox-filters';
import { normalizeMetaWebhookPayload } from '../channels/meta-webhook';
import {
  findDuplicatePairs,
  validateMergeSafety,
} from '../contacts/identity';
import { computePlatformReports } from '../workforce/analytics';
import type { Contact, Conversation, Message } from '@/types';

test('getChannelCapabilities enforces per-channel media & template capabilities', () => {
  const wa = getChannelCapabilities('whatsapp', false, 'connected');
  assert.equal(wa.supportsTemplates, true);
  assert.equal(wa.supportsInteractive, true);
  assert.equal(wa.supportsDocument, true);
  assert.equal(wa.isDisconnected, false);

  const ig = getChannelCapabilities('instagram', false, 'connected');
  assert.equal(ig.supportsTemplates, false);
  assert.equal(ig.supportsInteractive, false);
  assert.equal(ig.supportsDocument, false);
  assert.equal(ig.supportsAudio, false);
  assert.equal(ig.supportsImage, true);
  assert.equal(ig.supportsVideo, true);

  const fb = getChannelCapabilities('facebook', false, 'disconnected');
  assert.equal(fb.supportsTemplates, false);
  assert.equal(fb.supportsDocument, true);
  assert.equal(fb.supportsAudio, true);
  assert.equal(fb.isDisconnected, true);

  const widget = getChannelCapabilities('whatsapp', true);
  assert.equal(widget.isWidget, true);
  assert.equal(widget.supportsTemplates, false);
  assert.equal(widget.supportsInteractive, false);
});

test('evaluateComposerSession ignores internal notes and enforces 24h window only on WhatsApp', () => {
  const now = Date.parse('2026-12-01T12:00:00Z');
  const oldInbound: Message = {
    id: 'm1',
    conversation_id: 'c1',
    channel: 'whatsapp',
    sender_type: 'customer',
    content_type: 'text',
    content_text: 'Hello',
    status: 'delivered',
    is_internal: false,
    created_at: new Date(now - 30 * 3_600_000).toISOString(),
  };
  const recentInternalNote: Message = {
    id: 'm2',
    conversation_id: 'c1',
    channel: 'whatsapp',
    sender_type: 'agent',
    content_type: 'text',
    content_text: 'Internal handoff note',
    status: 'sent',
    is_internal: true,
    created_at: new Date(now - 10 * 60_000).toISOString(),
  };

  const waState = evaluateComposerSession({
    channel: 'whatsapp',
    messages: [oldInbound, recentInternalNote],
    now: new Date(now),
  });
  assert.equal(waState.expired, true);
  assert.equal(waState.needsTemplateOnly, true);

  const igState = evaluateComposerSession({
    channel: 'instagram',
    messages: [oldInbound],
    now: new Date(now),
  });
  assert.equal(igState.isFreeformAllowed, true);
  assert.equal(igState.needsTemplateOnly, false);
});

test('applyInboxFilter supports assigned filter and excludes archived conversations', () => {
  const now = Date.now();
  const base: Conversation = {
    id: 'c1',
    user_id: 'u1',
    contact_id: 'ct-1',
    channel: 'whatsapp',
    status: 'open',
    unread_count: 0,
    assigned_agent_id: 'u1',
    created_at: new Date(now).toISOString(),
    updated_at: new Date(now).toISOString(),
  };
  const archived: Conversation = {
    ...base,
    id: 'c2',
    archived_at: new Date(now).toISOString(),
  };
  const unassigned: Conversation = {
    ...base,
    id: 'c3',
    assigned_agent_id: undefined,
  };

  const assigned = applyInboxFilter([base, archived, unassigned], 'assigned', now);
  assert.deepEqual(
    assigned.map((c) => c.id),
    ['c1'],
  );
  const all = applyInboxFilter([base, archived, unassigned], 'all', now);
  assert.deepEqual(
    all.map((c) => c.id),
    ['c1', 'c3'],
  );
});

test('normalizeMetaWebhookPayload handles IG video DMs, FB comments, and Lead Ads leadgen', () => {
  const events = normalizeMetaWebhookPayload('facebook', {
    entry: [
      {
        id: 'page_123',
        messaging: [
          {
            sender: { id: 'psid_1' },
            recipient: { id: 'page_123' },
            timestamp: 1700000000000,
            message: {
              mid: 'mid_video_1',
              attachments: [{ type: 'video', payload: { url: 'https://cdn.example.com/clip.mp4' } }],
            },
          },
        ],
        changes: [
          {
            field: 'feed',
            value: {
              item: 'comment',
              comment_id: 'cmt_99',
              post_id: 'post_12',
              from: { id: 'user_77', name: 'Devon Brooks' },
              message: 'Do you support enterprise SLA?',
            },
          },
          {
            field: 'leadgen',
            value: {
              leadgen_id: 'lg_88',
              form_id: 'form_10',
              field_data: [
                { name: 'full_name', values: ['Nina Patel'] },
                { name: 'email', values: ['nina@acme.io'] },
              ],
            },
          },
        ],
      },
    ],
  });

  assert.equal(events.length, 3);
  assert.equal(events[0]?.kind, 'message');
  assert.equal(events[0]?.contentType, 'video');
  assert.equal(events[1]?.kind, 'comment');
  assert.equal(events[1]?.commentMeta?.commentId, 'cmt_99');
  assert.equal(events[2]?.kind, 'leadgen');
  assert.equal(events[2]?.leadgenMeta?.email, 'nina@acme.io');
});

test('findDuplicatePairs & validateMergeSafety allow exact matches and block unrelated contacts', () => {
  const elenaWa: Contact = {
    id: 'c1',
    account_id: 'acc-1',
    user_id: 'u1',
    name: 'Elena Rostova',
    phone: '+14155550111',
    email: 'elena@nordic.io',
    primary_channel: 'whatsapp',
    created_at: '2026-11-01T00:00:00Z',
    updated_at: '2026-11-01T00:00:00Z',
  };
  const elenaIg: Contact = {
    id: 'c2',
    account_id: 'acc-1',
    user_id: 'u1',
    name: 'Elena Rostova',
    phone: '',
    email: 'elena@nordic.io',
    ig_user_id: 'ig_999',
    ig_username: 'elena.nordic',
    primary_channel: 'instagram',
    created_at: '2026-11-02T00:00:00Z',
    updated_at: '2026-11-02T00:00:00Z',
  };
  const marcus: Contact = {
    id: 'c3',
    account_id: 'acc-1',
    user_id: 'u1',
    name: 'Marcus Vance',
    phone: '+14155559999',
    email: 'marcus@other.com',
    primary_channel: 'whatsapp',
    created_at: '2026-11-03T00:00:00Z',
    updated_at: '2026-11-03T00:00:00Z',
  };

  const pairs = findDuplicatePairs([elenaWa, elenaIg, marcus]);
  assert.equal(pairs.length, 1);
  assert.equal(pairs[0]?.confidence, 'high_confidence');

  assert.equal(validateMergeSafety(elenaWa, elenaIg, false).ok, true);
  assert.equal(validateMergeSafety(elenaWa, marcus, true).ok, false);
});

test('computePlatformReports produces deterministic omnichannel breakdown & metric definitions', () => {
  const report = computePlatformReports({
    contacts: [],
    leads: [
      {
        id: 'l1',
        account_id: 'acc-1',
        user_id: 'u1',
        name: 'Lead 1',
        source: 'instagram',
        source_platform: 'instagram',
        stage: 'qualified',
        score: 80,
        created_at: '2026-11-30T00:00:00Z',
        updated_at: '2026-11-30T00:00:00Z',
      },
      {
        id: 'l2',
        account_id: 'acc-1',
        user_id: 'u1',
        name: 'Lead 2',
        source: 'website_enquiry',
        source_platform: 'website',
        stage: 'new',
        score: 40,
        created_at: '2026-11-30T00:00:00Z',
        updated_at: '2026-11-30T00:00:00Z',
      },
    ],
    deals: [],
    campaigns: [],
    tasks: [],
    automations: [],
    conversations: [
      {
        id: 'cv1',
        status: 'open',
        unread_count: 1,
        channel: 'instagram',
        created_at: '2026-11-30T00:00:00Z',
      },
      {
        id: 'cv2',
        status: 'open',
        unread_count: 0,
        channel: 'whatsapp',
        channel_external_id: 'website-widget-1',
        created_at: '2026-11-30T00:00:00Z',
      },
    ],
    members: [],
    days: 30,
  });

  const igRow = report.byChannel.find((r) => r.channel === 'instagram');
  const webRow = report.byChannel.find((r) => r.channel === 'website');
  assert.equal(igRow?.leads, 1);
  assert.equal(igRow?.qualifiedLeads, 1);
  assert.equal(igRow?.conversations, 1);
  assert.equal(webRow?.conversations, 1);
  assert.equal(webRow?.leads, 1);
  assert.ok(Object.keys(report.definitions).length >= 3);
});
