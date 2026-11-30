-- ============================================================
-- 064_saas_campaigns_and_widget_key.sql
-- Multi-tenant SaaS campaigns table + widgetKey lookup support
-- ============================================================

CREATE TABLE IF NOT EXISTS public.campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  channel channel_type_enum NOT NULL DEFAULT 'whatsapp',
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'active', 'paused', 'completed', 'archived')),
  budget_usd NUMERIC(12, 2) NOT NULL DEFAULT 0,
  spent_usd NUMERIC(12, 2) NOT NULL DEFAULT 0,
  leads_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_campaigns_account_created
  ON public.campaigns(account_id, created_at DESC);

ALTER TABLE public.campaigns ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS campaigns_select ON public.campaigns;
DROP POLICY IF EXISTS campaigns_insert ON public.campaigns;
DROP POLICY IF EXISTS campaigns_update ON public.campaigns;
DROP POLICY IF EXISTS campaigns_delete ON public.campaigns;

CREATE POLICY campaigns_select ON public.campaigns
  FOR SELECT USING (is_account_member(account_id, 'viewer'));
CREATE POLICY campaigns_insert ON public.campaigns
  FOR INSERT WITH CHECK (is_account_member(account_id, 'agent'));
CREATE POLICY campaigns_update ON public.campaigns
  FOR UPDATE USING (is_account_member(account_id, 'agent'))
  WITH CHECK (is_account_member(account_id, 'agent'));
CREATE POLICY campaigns_delete ON public.campaigns
  FOR DELETE USING (is_account_member(account_id, 'admin'));

DROP TRIGGER IF EXISTS set_updated_at_campaigns ON public.campaigns;
CREATE TRIGGER set_updated_at_campaigns
  BEFORE UPDATE ON public.campaigns
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- Speed up public Website Widget config lookup by tenant widgetKey
CREATE INDEX IF NOT EXISTS idx_channel_connections_widget_key
  ON public.channel_connections ((config -> 'widget' ->> 'widgetKey'))
  WHERE config -> 'widget' ->> 'widgetKey' IS NOT NULL;
