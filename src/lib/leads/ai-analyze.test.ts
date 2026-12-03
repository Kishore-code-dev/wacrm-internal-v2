import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  analyzeConversationHeuristic,
  normalizeAiLeadAnalysis,
} from './ai-analyze';

test('analyzeConversationHeuristic extracts multi-turn intent, budget, urgency, and reply', () => {
  const result = analyzeConversationHeuristic({
    channel: 'instagram',
    contactName: 'Sofia Chen',
    messages: [
      { sender_type: 'customer', content_text: 'Hi! Saw your reel about the omnichannel CRM.' },
      { sender_type: 'agent', content_text: 'Happy to help! What channels do you need?' },
      {
        sender_type: 'customer',
        content_text:
          'We need WhatsApp and Instagram for a team of 8 agents asap with budget $500 per month. Can we book a demo today?',
      },
    ],
  });

  assert.equal(result.urgency, 'high');
  assert.ok(result.score >= 80, `Expected high score >= 80, got ${result.score}`);
  assert.ok(result.budget?.includes('500'));
  assert.ok(result.timeline);
  assert.ok(result.buyingSignals.length >= 3);
  assert.ok(result.suggestedReply.includes('Sofia Chen'));
});

test('normalizeAiLeadAnalysis parses fenced JSON and clamps bounds', () => {
  const fallback = analyzeConversationHeuristic({
    channel: 'whatsapp',
    contactName: 'Alex',
    messages: [{ sender_type: 'customer', content_text: 'Send pricing please' }],
  });

  const normalized = normalizeAiLeadAnalysis(
    '```json\n{"intent":"pricing","score":140,"confidence":1.4,"urgency":"high","budget":"$300/mo","timeline":"this week","summary":"Ready for quote.","buyingSignals":["Asked pricing","Mentioned $300/mo"],"recommendedAction":"Send pricing sheet","suggestedReply":"Here are our plans!"}\n```',
    fallback,
    { provider: 'gemini', model: 'gemini-4-hydrogen' },
  );

  assert.equal(normalized.intent, 'pricing');
  assert.equal(normalized.score, 100);
  assert.equal(normalized.confidence, 1);
  assert.equal(normalized.urgency, 'high');
  assert.equal(normalized.budget, '$300/mo');
  assert.equal(normalized.timeline, 'this week');
  assert.equal(normalized.provider, 'gemini');
  assert.equal(normalized.model, 'gemini-4-hydrogen');
});

test('normalizeAiLeadAnalysis falls back gracefully on invalid JSON', () => {
  const fallback = analyzeConversationHeuristic({
    channel: 'facebook',
    contactName: 'Maya',
    messages: [{ sender_type: 'customer', content_text: 'I want to buy now' }],
  });

  const normalized = normalizeAiLeadAnalysis('not valid json', fallback, {
    provider: 'gemini',
    model: 'gemini-4-hydrogen',
  });

  assert.equal(normalized.intent, fallback.intent);
  assert.equal(normalized.score, fallback.score);
  assert.equal(normalized.recommendedAction, fallback.recommendedAction);
});
