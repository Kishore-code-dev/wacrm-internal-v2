import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  evaluateComposerSession,
  getChannelCapabilities,
  getChannelDisplayLabel,
  isWidgetConversation,
} from './composer-policy';

test('instagram and facebook threads are disabled for external messaging', () => {
  const old = new Date(Date.now() - 72 * 3_600_000).toISOString();

  const ig = evaluateComposerSession({
    channel: 'instagram',
    messages: [{ sender_type: 'customer', created_at: old }],
  });
  assert.equal(ig.expired, false);
  assert.equal(ig.isFreeformAllowed, false);
  assert.equal(ig.needsTemplateOnly, false);
  assert.equal(ig.isDisabled, true);
  assert.equal(ig.remainingLabel, 'Disabled');

  const fbEmptyCustomer = evaluateComposerSession({
    channel: 'facebook',
    messages: [{ sender_type: 'agent', created_at: old }],
  });
  assert.equal(fbEmptyCustomer.expired, false);
  assert.equal(fbEmptyCustomer.isFreeformAllowed, false);
  assert.equal(fbEmptyCustomer.isDisabled, true);
  assert.equal(fbEmptyCustomer.remainingLabel, 'Disabled');

  const igCaps = getChannelCapabilities('instagram', false, 'connected');
  assert.equal(igCaps.isDisabled, true);
  assert.equal(igCaps.supportsInternalNotes, true);
  assert.equal(igCaps.supportsTemplates, false);

  const fbCaps = getChannelCapabilities('facebook', false, 'connected');
  assert.equal(fbCaps.isDisabled, true);
  assert.equal(fbCaps.supportsInternalNotes, true);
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
  assert.equal(widget.isDisabled, false);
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
  assert.equal(waOutboundOnly.isDisabled, false);
});

test('whatsapp composer remains unlocked anytime even after 24h without requiring Meta templates', () => {
  const now = new Date('2026-11-30T12:00:00Z');
  const recent = evaluateComposerSession({
    channel: 'whatsapp',
    messages: [{ sender_type: 'customer', created_at: '2026-11-30T02:00:00Z' }],
    now,
  });
  assert.equal(recent.expired, false);
  assert.equal(recent.isFreeformAllowed, true);
  assert.equal(recent.needsTemplateOnly, false);
  assert.equal(recent.remainingLabel, '14h left');

  const olderThan24h = evaluateComposerSession({
    channel: 'whatsapp',
    messages: [{ sender_type: 'customer', created_at: '2026-11-29T10:00:00Z' }],
    now,
  });
  assert.equal(olderThan24h.expired, false);
  assert.equal(olderThan24h.isFreeformAllowed, true);
  assert.equal(olderThan24h.needsTemplateOnly, false);
  assert.equal(olderThan24h.isDisabled, false);
  assert.equal(olderThan24h.remainingLabel, 'WhatsApp active');
});
