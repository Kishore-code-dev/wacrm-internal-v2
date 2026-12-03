import { test } from 'vitest';
import assert from 'node:assert/strict';
import { buildFailoverCandidates, isLimitOrTransientError } from './failover';
import type { AiConfig } from './types';

function makeConfig(overrides: Partial<AiConfig> = {}): AiConfig {
  return {
    provider: 'openai',
    model: 'gpt-5.4-mini',
    baseUrl: null,
    apiKey: 'sk-primary-123',
    systemPrompt: null,
    isActive: true,
    autoReplyEnabled: true,
    autoReplyMaxPerConversation: 5,
    handoffAgentId: null,
    embeddingsApiKey: null,
    cheapProvider: null,
    cheapModel: null,
    cheapBaseUrl: null,
    cheapApiKey: null,
    enableResponseCache: true,
    responseCacheTtlSeconds: 3600,
    monthlyTokenBudget: null,
    monthlyRequestBudget: null,
    maxContextMessages: 20,
    maxOutputTokens: 512,
    fallbackProvider: 'anthropic',
    fallbackModel: 'claude-haiku-4-5-20251001',
    fallbackBaseUrl: null,
    fallbackApiKey: 'sk-ant-backup-456',
    ...overrides,
  };
}

test('isLimitOrTransientError recognizes rate limit, quota, and 5xx codes', () => {
  assert.equal(isLimitOrTransientError({ status: 429, code: 'rate_limited', message: 'Too many requests' }), true);
  assert.equal(isLimitOrTransientError({ status: 400, code: 'ai_error', message: 'RESOURCE_EXHAUSTED quota limit reached' }), true);
  assert.equal(isLimitOrTransientError({ status: 401, code: 'invalid_key', message: 'Bad API key' }), false);
});

test('buildFailoverCandidates orders primary then explicit backup without duplicates', () => {
  const candidates = buildFailoverCandidates(makeConfig(), 'reply');
  assert.equal(candidates[0]?.label, 'primary');
  assert.equal(candidates[0]?.provider, 'openai');
  assert.equal(candidates[1]?.label, 'backup');
  assert.equal(candidates[1]?.provider, 'anthropic');
});

test('buildFailoverCandidates routes cheap first on classify tasks', () => {
  const candidates = buildFailoverCandidates(
    makeConfig({
      cheapProvider: 'openai_compatible',
      cheapModel: 'nvidia/nemotron-3-ultra',
      cheapBaseUrl: 'https://integrate.api.nvidia.com/v1',
      cheapApiKey: 'nvapi-cheap',
    }),
    'classify',
  );
  assert.equal(candidates[0]?.label, 'cheap');
  assert.equal(candidates[1]?.label, 'primary');
  assert.equal(candidates[2]?.label, 'backup');
});
