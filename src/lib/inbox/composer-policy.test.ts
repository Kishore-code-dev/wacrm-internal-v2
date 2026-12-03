import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  evaluateComposerSession,
  getChannelDisplayLabel,
  isWidgetConversation,
} from './composer-policy';

test('instagram and facebook threads never expire the chat composer', () => {
  const old = new Date(Date.now() - 72 * 3_600_000).toISOString();

  const ig = evaluateComposerSession({
    channel: 'instagram',
    messages: [{ sender_type: 'customer', created_at: old }],
  });
  assert.equal(ig.expired, false);
  assert.equal(ig.isFreeformAllowed, true);
  assert.equal(ig.needsTemplateOnly, false);

  const fbEmptyCustomer = evaluateComposerSession({
    channel: 'facebook',
    messages: [{ sender_type: 'agent', created_at: old }],
  });
  assert.equal(fbEmptyCustomer.expired, false);
  assert.equal(fbEmptyCustomer.isFreeformAllowed, true);
});

test('website widget threads stay open regardless of message age', () => {
  const old = new Date(Date.now() - 96 * 3_600_000).toISOString();
  assert.equal(
    isWidgetConversation({ channel_external_id: 'website-widget-c1', channel_metadata: {} }),
    true,
  );
  assert.equal(getChannelDisplayLabel('whatsapp', true), 'Website Widget');

  const widget = evaluateComposerSession({
    channel: 'whatsapp',
    channelExternalId: 'website-widget-c1',
    messages: [{ sender_type: 'customer', created_at: old }],
  });
  assert.equal(widget.isWidget, true);
  assert.equal(widget.expired, false);
  assert.equal(widget.isFreeformAllowed, true);
});

test('whatsapp outbound-only threads remain unlocked', () => {
  const now = new Date('2026-11-30T12:00:00Z');
  const waOutboundOnly = evaluateComposerSession({
    channel: 'whatsapp',
    messages: [{ sender_type: 'agent', created_at: '2026-11-28T10:00:00Z' }],
    now,
  });
  assert.equal(waOutboundOnly.expired, false);
  assert.equal(waOutboundOnly.isFreeformAllowed, true);
  assert.equal(waOutboundOnly.needsTemplateOnly, false);
});

test('whatsapp customer session locks only after 24h from last customer message', () => {
  const now = new Date('2026-11-30T12:00:00Z');
  const recent = evaluateComposerSession({
    channel: 'whatsapp',
    messages: [{ sender_type: 'customer', created_at: '2026-11-30T02:00:00Z' }],
    now,
  });
  assert.equal(recent.expired, false);
  assert.equal(recent.isFreeformAllowed, true);
  assert.equal(recent.remainingLabel, '14h left');

  const expired = evaluateComposerSession({
    channel: 'whatsapp',
    messages: [{ sender_type: 'customer', created_at: '2026-11-29T10:00:00Z' }],
    now,
  });
  assert.equal(expired.expired, true);
  assert.equal(expired.isFreeformAllowed, false);
  assert.equal(expired.needsTemplateOnly, true);
});
