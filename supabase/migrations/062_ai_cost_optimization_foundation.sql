-- ============================================================
-- 062_ai_cost_optimization_foundation.sql
-- Cost-reduction foundations: model routing, response cache, usage budgets, cost estimates.
-- Additive/idempotent.
-- ============================================================

-- Extend ai_configs with cost optimization controls
ALTER TABLE ai_configs
  ADD COLUMN IF NOT EXISTS cheap_provider text CHECK (cheap_provider IN ('openai', 'anthropic', 'openai_compatible')),
  ADD COLUMN IF NOT EXISTS cheap_model text,
  ADD COLUMN IF NOT EXISTS cheap_base_url text,
  ADD COLUMN IF NOT EXISTS cheap_api_key text, -- AES-256-GCM encrypted
  ADD COLUMN IF NOT EXISTS enable_response_cache boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS response_cache_ttl_seconds integer NOT NULL DEFAULT 3600 CHECK (response_cache_ttl_seconds BETWEEN 60 AND 604800),
  ADD COLUMN IF NOT EXISTS monthly_token_budget integer CHECK (monthly_token_budget IS NULL OR monthly_token_budget >= 0),
  ADD COLUMN IF NOT EXISTS monthly_request_budget integer CHECK (monthly_request_budget IS NULL OR monthly_request_budget >= 0),
  ADD COLUMN IF NOT EXISTS max_context_messages integer NOT NULL DEFAULT 20 CHECK (max_context_messages BETWEEN 1 AND 50),
  ADD COLUMN IF NOT EXISTS max_output_tokens integer NOT NULL DEFAULT 512 CHECK (max_output_tokens BETWEEN 64 AND 4096);

-- Extend ai_usage_log with cost/task metadata
ALTER TABLE ai_usage_log
  ADD COLUMN IF NOT EXISTS task_type text NOT NULL DEFAULT 'reply',
  ADD COLUMN IF NOT EXISTS estimated_cost_usd numeric(12,6) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS cache_hit boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_ai_usage_log_account_task_created
  ON ai_usage_log(account_id, task_type, created_at DESC);

-- Simple response cache (account-scoped). Stores non-sensitive generated outputs keyed by hash.
CREATE TABLE IF NOT EXISTS ai_response_cache (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  cache_key text NOT NULL,
  task_type text NOT NULL DEFAULT 'reply',
  provider text,
  model text,
  response_text text NOT NULL,
  response_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  prompt_tokens integer NOT NULL DEFAULT 0,
  completion_tokens integer NOT NULL DEFAULT 0,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_hit_at timestamptz,
  hit_count integer NOT NULL DEFAULT 0,
  UNIQUE(account_id, cache_key)
);

CREATE INDEX IF NOT EXISTS idx_ai_response_cache_expires_at ON ai_response_cache(expires_at);
CREATE INDEX IF NOT EXISTS idx_ai_response_cache_account_task ON ai_response_cache(account_id, task_type);

ALTER TABLE ai_response_cache ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ai_response_cache_select ON ai_response_cache;
CREATE POLICY ai_response_cache_select ON ai_response_cache FOR SELECT
  USING (is_account_member(account_id, 'admin'));

-- Writes via service role/admin paths only; no authenticated write policies.

-- Lead intelligence foundation (rule/AI-hybrid)
CREATE TABLE IF NOT EXISTS lead_signals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  contact_id uuid REFERENCES contacts(id) ON DELETE SET NULL,
  conversation_id uuid REFERENCES conversations(id) ON DELETE SET NULL,
  source_message_id uuid REFERENCES messages(id) ON DELETE SET NULL,
  intent text NOT NULL,
  score integer NOT NULL DEFAULT 0 CHECK (score BETWEEN 0 AND 100),
  confidence numeric(4,3) NOT NULL DEFAULT 0 CHECK (confidence >= 0 AND confidence <= 1),
  qualification jsonb NOT NULL DEFAULT '{}'::jsonb,
  recommended_action text,
  created_by text NOT NULL DEFAULT 'system',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_lead_signals_account_created ON lead_signals(account_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_lead_signals_contact_created ON lead_signals(contact_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_lead_signals_conversation_created ON lead_signals(conversation_id, created_at DESC);

ALTER TABLE lead_signals ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS lead_signals_select ON lead_signals;
CREATE POLICY lead_signals_select ON lead_signals FOR SELECT
  USING (is_account_member(account_id, 'viewer'));

DROP POLICY IF EXISTS lead_signals_insert ON lead_signals;
CREATE POLICY lead_signals_insert ON lead_signals FOR INSERT
  WITH CHECK (is_account_member(account_id, 'agent'));

DROP POLICY IF EXISTS lead_signals_update ON lead_signals;
CREATE POLICY lead_signals_update ON lead_signals FOR UPDATE
  USING (is_account_member(account_id, 'agent'));

DROP POLICY IF EXISTS lead_signals_delete ON lead_signals;
CREATE POLICY lead_signals_delete ON lead_signals FOR DELETE
  USING (is_account_member(account_id, 'admin'));

-- Content generation foundation (draft/approval/asset reuse)
CREATE TABLE IF NOT EXISTS content_assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  type text NOT NULL CHECK (type IN ('caption', 'description', 'image', 'thumbnail', 'campaign_pack')),
  title text,
  prompt text,
  content_text text,
  media_url text,
  provider text,
  model text,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'approved', 'archived', 'failed')),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  estimated_cost_usd numeric(12,6) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_content_assets_account_created ON content_assets(account_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_content_assets_account_type_status ON content_assets(account_id, type, status);

ALTER TABLE content_assets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS content_assets_select ON content_assets;
CREATE POLICY content_assets_select ON content_assets FOR SELECT
  USING (is_account_member(account_id, 'viewer'));

DROP POLICY IF EXISTS content_assets_insert ON content_assets;
CREATE POLICY content_assets_insert ON content_assets FOR INSERT
  WITH CHECK (is_account_member(account_id, 'agent'));

DROP POLICY IF EXISTS content_assets_update ON content_assets;
CREATE POLICY content_assets_update ON content_assets FOR UPDATE
  USING (is_account_member(account_id, 'agent'));

DROP POLICY IF EXISTS content_assets_delete ON content_assets;
CREATE POLICY content_assets_delete ON content_assets FOR DELETE
  USING (is_account_member(account_id, 'admin'));

DROP TRIGGER IF EXISTS set_updated_at_content_assets ON content_assets;
CREATE TRIGGER set_updated_at_content_assets
  BEFORE UPDATE ON content_assets
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
