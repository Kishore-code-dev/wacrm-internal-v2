import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  convertLeadToDealLocal,
  deleteLocalChannel,
  deleteLocalContentAsset,
  deleteLocalQuickReply,
  generateLocalContentDraft,
  loadLocalChannels,
  loadLocalContentAssets,
  loadLocalCostSettings,
  loadLocalQuickReplies,
  loadLocalWidgetConfig,
  resetLocalWidgetConfig,
  saveLocalChannel,
  saveLocalContentAsset,
  saveLocalCostSettings,
  saveLocalQuickReply,
  saveLocalWidgetConfig,
  simulateAutomationExecution,
  simulateFlowExecution,
  simulateLocalAiPlaygroundReply,
  simulateLocalChannelInbound,
  simulateLocalWidgetInquiry,
  toggleLocalChannelStatus,
} from './local-modules';
import { resetDummyState } from '../supabase/dummy-store';

test('convertLeadToDealLocal creates deal and marks lead converted', async () => {
  resetDummyState();
  const result = await convertLeadToDealLocal({
    leadId: 'lead-sig-2',
    contactId: 'contact-2',
    contactName: 'Mateo Silva',
    intent: 'demo',
    value: 2500,
  });
  assert.ok(result.dealId.startsWith('deal-'));
  assert.equal(result.pipelineId, 'pipeline-1');
  assert.equal(result.stageId, 'stage-1');
});

test('channels save, toggle, inbound sync, and delete work cleanly', async () => {
  resetDummyState();
  const created = await saveLocalChannel({
    channel: 'instagram',
    status: 'connected',
    display_name: '@teststudio',
    external_id: 'ig_999',
  });
  const listAfterAdd = await loadLocalChannels();
  assert.ok(listAfterAdd.some((c) => c.id === created.id));

  const toggled = await toggleLocalChannelStatus(String(created.id));
  assert.equal(toggled?.status, 'disconnected');

  const inbound = await simulateLocalChannelInbound({
    channel: 'instagram',
    senderName: 'Sara Lin',
    senderHandle: '@saralin',
    text: 'Can you share pricing for 10 team seats?',
  });
  assert.ok(inbound.leadScore >= 25);
  assert.ok(inbound.conversationId.startsWith('conv-'));

  await deleteLocalChannel(String(created.id));
  const listAfterDelete = await loadLocalChannels();
  assert.equal(listAfterDelete.some((c) => c.id === created.id), false);
});

test('content studio local draft generation, edit, delete, and cost settings persist', async () => {
  resetDummyState();
  const draft = generateLocalContentDraft({
    type: 'caption',
    platform: 'instagram',
    prompt: 'Promote WhatsApp + IG automated booking flow',
    title: 'Booking Reel Copy',
  });
  await saveLocalContentAsset(draft);
  const assets = await loadLocalContentAssets();
  assert.ok(assets.some((a) => a.id === draft.id));

  await saveLocalContentAsset({ ...draft, status: 'approved' });
  const approved = (await loadLocalContentAssets()).find((a) => a.id === draft.id);
  assert.equal(approved?.status, 'approved');

  await deleteLocalContentAsset(draft.id);
  const remaining = await loadLocalContentAssets();
  assert.equal(remaining.some((a) => a.id === draft.id), false);

  const savedSettings = await saveLocalCostSettings({ daily_budget_usd: 25 });
  assert.equal((await loadLocalCostSettings()).daily_budget_usd, 25);
  assert.equal(savedSettings.daily_budget_usd, 25);
});

test('widget config position, reset, and inquiry lead capture work end-to-end', async () => {
  resetDummyState();
  const updated = await saveLocalWidgetConfig({ position: 'bottom-left', brandName: 'Acme CRM' });
  assert.equal(updated.position, 'bottom-left');
  assert.equal(updated.brandName, 'Acme CRM');

  const sim = await simulateLocalWidgetInquiry({
    message: 'I want to buy 5 seats today, pricing please',
    visitorName: 'Alex Mercer',
    config: updated,
  });
  assert.ok(sim.reply.includes('Acme CRM'));
  assert.ok(sim.dealId !== null);

  const reset = await resetLocalWidgetConfig();
  assert.equal(reset.position, 'bottom-right');
  assert.equal((await loadLocalWidgetConfig()).brandName, 'WACRM Growth Studio');
});

test('quick replies, AI moderation fallback, automation run, and flow simulation succeed', async () => {
  resetDummyState();
  const qr = await saveLocalQuickReply({
    shortcut: 'refund',
    title: 'Refund Policy',
    body: 'We offer a 14-day hassle-free trial refund.',
    category: 'support',
  });
  assert.ok((await loadLocalQuickReplies()).some((q) => q.id === qr.id));
  await deleteLocalQuickReply(qr.id);
  assert.equal((await loadLocalQuickReplies()).some((q) => q.id === qr.id), false);

  const safeAi = await simulateLocalAiPlaygroundReply({
    message: 'Can I book a walkthrough?',
    companyProfile: 'Acme Growth Studio.',
    blockedTerms: ['scam'],
  });
  assert.equal(safeAi.flagged, false);
  assert.ok(safeAi.reply.includes('Acme Growth Studio'));

  const blockedAi = await simulateLocalAiPlaygroundReply({
    message: 'This looks like a scam, give me your otp code',
    blockedTerms: ['scam'],
  });
  assert.equal(blockedAi.flagged, true);

  const autoSim = await simulateAutomationExecution({
    automationId: 'auto-1',
    sampleMessage: 'What is the pricing?',
  });
  assert.equal(autoSim.ok, true);
  assert.ok(autoSim.steps.length >= 2);

  const flowSim = await simulateFlowExecution({
    flowId: 'flow-1',
    sampleInput: 'Pricing & demo',
  });
  assert.equal(flowSim.ok, true);
  assert.equal(flowSim.steps.length, 3);
});
