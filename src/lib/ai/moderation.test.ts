import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  analyzeAndModerateText,
  buildPoliteEscalationReply,
  parseBlockedTerms,
  sanitizeOutboundReply,
} from './moderation';

test('parseBlockedTerms normalizes comma and newline terms', () => {
  assert.deepEqual(parseBlockedTerms('Scam, competitor-x\nRefund Guarantee , scam'), [
    'scam',
    'competitor-x',
    'refund guarantee',
  ]);
});

test('analyzeAndModerateText detects crisis/legal and escalates to human', () => {
  const res = analyzeAndModerateText({
    text: 'Fix this right now or my lawyer will file a lawsuit!',
  });
  assert.equal(res.safeToAutoReply, false);
  assert.equal(res.action, 'escalate_human');
  assert.equal(res.sentiment, 'high_risk');
  assert.ok(res.categories.includes('crisis_or_legal'));
});

test('analyzeAndModerateText detects custom tenant blocked words', () => {
  const res = analyzeAndModerateText({
    text: 'Can you match CompetitorX pricing?',
    customBlockedTerms: ['competitorx'],
  });
  assert.equal(res.safeToAutoReply, false);
  assert.equal(res.action, 'block');
  assert.deepEqual(res.blockedHits, ['competitorx']);
});

test('sanitizeOutboundReply removes template placeholders and scrubs blocked terms', () => {
  const res = sanitizeOutboundReply({
    text: 'Hi {{name}}, welcome to [Company]! Never mention badword here.',
    contactName: 'Elena',
    companyName: 'Acme Studio',
    customBlockedTerms: ['badword'],
  });
  assert.equal(res.hadTemplatePlaceholder, true);
  assert.equal(res.hadBlockedContent, true);
  assert.ok(res.text.includes('Hi Elena, welcome to Acme Studio!'));
  assert.ok(!res.text.includes('{{'));
  assert.ok(!res.text.includes('badword'));
});

test('buildPoliteEscalationReply personalizes cleanly without templates', () => {
  const msg = buildPoliteEscalationReply('Mateo');
  assert.ok(msg.startsWith('Hi Mateo,'));
  assert.ok(!msg.includes('{{'));
});
