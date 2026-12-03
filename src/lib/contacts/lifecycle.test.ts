import { test } from 'vitest';
import assert from 'node:assert/strict';
import { buildSaasContextPrompt, classifyClientLifecycle } from './lifecycle';

test('classifyClientLifecycle identifies present, past, and future clients accurately', () => {
  const now = new Date('2026-12-01T12:00:00Z').getTime();

  const present = classifyClientLifecycle({
    deals: [{ status: 'won', updated_at: '2026-11-25T10:00:00Z' }],
    nowMs: now,
  });
  assert.equal(present.stage, 'present');

  const past = classifyClientLifecycle({
    deals: [{ status: 'won', updated_at: '2026-08-01T10:00:00Z' }],
    nowMs: now,
  });
  assert.equal(past.stage, 'past');

  const future = classifyClientLifecycle({
    deals: [{ status: 'open', updated_at: '2026-11-28T10:00:00Z' }],
    nowMs: now,
  });
  assert.equal(future.stage, 'future');

  const explicitPast = classifyClientLifecycle({
    customFields: { lifecycle_stage: 'past' },
    deals: [{ status: 'won', updated_at: '2026-11-30T10:00:00Z' }],
    nowMs: now,
  });
  assert.equal(explicitPast.stage, 'past');
});

test('buildSaasContextPrompt grounds company and client without cross-tenant ambiguity', () => {
  const prompt = buildSaasContextPrompt({
    companyName: 'Nordic Retail',
    companyProfile: 'Omnichannel D2C commerce platform',
    contactName: 'Elena Rostova',
    channel: 'instagram',
    lifecycle: classifyClientLifecycle({ customFields: { lifecycle_stage: 'present' } }),
    tags: ['VIP'],
    activeDealSummary: 'Growth Stack ($2,400 open)',
  });
  assert.ok(prompt.includes('Nordic Retail'));
  assert.ok(prompt.includes('Elena Rostova'));
  assert.ok(prompt.includes('Present Client'));
  assert.ok(prompt.includes('Strict communication rules'));
});
