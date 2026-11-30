-- Content Publishing Migration
-- Adds support for publishing content assets to Instagram/Facebook

-- Publish logs table
CREATE TABLE IF NOT EXISTS content_publish_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  asset_id UUID NOT NULL REFERENCES content_assets(id) ON DELETE CASCADE,
  channel TEXT NOT NULL CHECK (channel IN ('instagram', 'facebook', 'whatsapp')),
  connection_id UUID REFERENCES channel_connections(id) ON DELETE SET NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'published', 'failed', 'scheduled')),
  external_post_id TEXT,
  error TEXT,
  scheduled_for TIMESTAMPTZ,
  published_at TIMESTAMPTZ,
  published_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_content_publish_logs_asset ON content_publish_logs(asset_id);
CREATE INDEX idx_content_publish_logs_account ON content_publish_logs(account_id);
CREATE INDEX idx_content_publish_logs_status ON content_publish_logs(status);

-- Add published status to content_assets
ALTER TABLE content_assets 
ADD COLUMN IF NOT EXISTS published_at TIMESTAMPTZ,
ADD COLUMN IF NOT EXISTS publish_channels TEXT[] DEFAULT '{}';

-- Updated_at trigger
CREATE TRIGGER update_content_publish_logs_updated_at
  BEFORE UPDATE ON content_publish_logs
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- RLS Policies
ALTER TABLE content_publish_logs ENABLE ROW LEVEL SECURITY;

-- Users can view publish logs for their account
CREATE POLICY "content_publish_logs_select" ON content_publish_logs
  FOR SELECT USING (
    account_id IN (
      SELECT account_id FROM account_members WHERE user_id = auth.uid()
    )
  );

-- Agents can create publish logs
CREATE POLICY "content_publish_logs_insert" ON content_publish_logs
  FOR INSERT WITH CHECK (
    account_id IN (
      SELECT account_id FROM account_members 
      WHERE user_id = auth.uid() AND role IN ('owner', 'admin', 'agent')
    )
    AND published_by = auth.uid()
  );

-- Only owners/admins can update (for scheduling)
CREATE POLICY "content_publish_logs_update" ON content_publish_logs
  FOR UPDATE USING (
    account_id IN (
      SELECT account_id FROM account_members 
      WHERE user_id = auth.uid() AND role IN ('owner', 'admin')
    )
  );