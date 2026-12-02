-- Migration 064: Multi-agent failover + SaaS brand profile + blocked terms guardrails
ALTER TABLE public.ai_configs
  ADD COLUMN IF NOT EXISTS fallback_provider TEXT,
  ADD COLUMN IF NOT EXISTS fallback_model TEXT,
  ADD COLUMN IF NOT EXISTS fallback_base_url TEXT,
  ADD COLUMN IF NOT EXISTS fallback_api_key TEXT,
  ADD COLUMN IF NOT EXISTS blocked_terms TEXT[] NOT NULL DEFAULT '{}'::TEXT[],
  ADD COLUMN IF NOT EXISTS company_profile TEXT;

ALTER TABLE public.lead_signals
  ADD COLUMN IF NOT EXISTS sentiment TEXT DEFAULT 'neutral',
  ADD COLUMN IF NOT EXISTS urgency TEXT DEFAULT 'normal',
  ADD COLUMN IF NOT EXISTS moderation_flag TEXT;
