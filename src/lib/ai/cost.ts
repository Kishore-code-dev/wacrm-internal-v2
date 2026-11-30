import type { AiConfig, AiProvider } from './types';

// Rough USD estimates per 1M tokens (input/output blended-ish defaults).
// These are configurable fallback estimates, not billing truth.
const DEFAULT_RATES: Record<string, { inPerM: number; outPerM: number }> = {
  'openai:gpt-4o-mini': { inPerM: 0.15, outPerM: 0.60 },
  'openai:gpt-4.1-mini': { inPerM: 0.40, outPerM: 1.60 },
  'anthropic:claude-3-5-haiku-latest': { inPerM: 0.80, outPerM: 4.00 },
  'anthropic:claude-3-5-sonnet-latest': { inPerM: 3.00, outPerM: 15.00 },
  'gemini:gemini-4-hydrogen': { inPerM: 0, outPerM: 0 },
};

export function estimateAiCostUsd(args: {
  provider: AiProvider | string;
  model: string;
  promptTokens: number;
  completionTokens: number;
}): number {
  if (args.provider === 'gemini') return 0;
  const key = `${args.provider}:${args.model}`;
  const rate = DEFAULT_RATES[key] ?? { inPerM: 0.50, outPerM: 1.50 };
  const cost =
    (args.promptTokens / 1_000_000) * rate.inPerM +
    (args.completionTokens / 1_000_000) * rate.outPerM;
  return Math.max(0, Number(cost.toFixed(6)));
}

export function getEffectiveModelForTask(
  config: AiConfig,
  taskType: 'reply' | 'draft' | 'classify' | 'summary' | 'content',
) {
  const useCheap = taskType === 'classify' || taskType === 'summary';
  if (useCheap && config.cheapProvider && config.cheapModel) {
    return {
      provider: config.cheapProvider,
      model: config.cheapModel,
      baseUrl: config.cheapBaseUrl,
      apiKey: config.cheapApiKey ?? config.apiKey,
      maxOutputTokens: Math.min(config.maxOutputTokens, 256),
    };
  }
  return {
    provider: config.provider,
    model: config.model,
    baseUrl: config.baseUrl,
    apiKey: config.apiKey,
    maxOutputTokens: config.maxOutputTokens,
  };
}
