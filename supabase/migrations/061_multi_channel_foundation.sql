-- ============================================================
-- 061_multi_channel_foundation.sql
-- Additive foundation for multi-channel messaging (WhatsApp, Instagram, Facebook Messenger).
-- Keeps existing WhatsApp behavior working by defaulting channel='whatsapp'.
-- ============================================================

-- Channel enum (idempotent)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'channel_type_enum') THEN
    CREATE TYPE channel_type_enum AS ENUM ('whatsapp', 'instagram', 'facebook');
  END IF;
END $$;

-- Conversations: channel metadata
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS channel channel_type_enum NOT NULL DEFAULT 'whatsapp';
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS channel_external_id TEXT;
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS channel_metadata JSONB NOT NULL DEFAULT '{}'::jsonb;

CREATE INDEX IF NOT EXISTS idx_conversations_account_channel
  ON conversations(account_id, channel);
CREATE INDEX IF NOT EXISTS idx_conversations_channel_external_id
  ON conversations(account_id, channel, channel_external_id)
  WHERE channel_external_id IS NOT NULL;

-- Messages: channel metadata
ALTER TABLE messages ADD COLUMN IF NOT EXISTS channel channel_type_enum NOT NULL DEFAULT 'whatsapp';
ALTER TABLE messages ADD COLUMN IF NOT EXISTS channel_external_id TEXT;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS channel_metadata JSONB NOT NULL DEFAULT '{}'::jsonb;

CREATE INDEX IF NOT EXISTS idx_messages_channel_external_id
  ON messages(conversation_id, channel, channel_external_id)
  WHERE channel_external_id IS NOT NULL;

-- Contacts: channel identity helpers (additive; phone remains primary for WhatsApp)
ALTER TABLE contacts ADD COLUMN IF NOT EXISTS ig_user_id TEXT;
ALTER TABLE contacts ADD COLUMN IF NOT EXISTS fb_user_id TEXT;
ALTER TABLE contacts ADD COLUMN IF NOT EXISTS primary_channel channel_type_enum NOT NULL DEFAULT 'whatsapp';

CREATE INDEX IF NOT EXISTS idx_contacts_account_ig_user_id
  ON contacts(account_id, ig_user_id)
  WHERE ig_user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_contacts_account_fb_user_id
  ON contacts(account_id, fb_user_id)
  WHERE fb_user_id IS NOT NULL;

-- Generalized channel connections (WhatsApp remains in whatsapp_config for compatibility;
-- new channels use channel_connections. WhatsApp can be mirrored later.)
CREATE TABLE IF NOT EXISTS channel_connections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  channel channel_type_enum NOT NULL,
  status TEXT NOT NULL DEFAULT 'disconnected' CHECK (status IN ('connected', 'disconnected', 'error')),
  display_name TEXT,
  -- External identifiers (WhatsApp phone_number_id, FB Page ID, IG professional account/page-scoped id, etc.)
  external_id TEXT,
  external_account_id TEXT,
  -- Encrypted secrets/tokens (AES-256-GCM via app encryption)
  access_token_encrypted TEXT,
  verify_token_encrypted TEXT,
  app_secret_encrypted TEXT,
  -- Non-secret config
  config JSONB NOT NULL DEFAULT '{}'::jsonb,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  last_error TEXT,
  connected_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(account_id, channel, external_id)
);

CREATE INDEX IF NOT EXISTS idx_channel_connections_account_channel
  ON channel_connections(account_id, channel);
CREATE INDEX IF NOT EXISTS idx_channel_connections_external_id
  ON channel_connections(channel, external_id)
  WHERE external_id IS NOT NULL;

ALTER TABLE channel_connections ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS channel_connections_select ON channel_connections;
DROP POLICY IF EXISTS channel_connections_insert ON channel_connections;
DROP POLICY IF EXISTS channel_connections_update ON channel_connections;
DROP POLICY IF EXISTS channel_connections_delete ON channel_connections;

CREATE POLICY channel_connections_select ON channel_connections
  FOR SELECT USING (is_account_member(account_id, 'viewer'));
CREATE POLICY channel_connections_insert ON channel_connections
  FOR INSERT WITH CHECK (is_account_member(account_id, 'admin'));
CREATE POLICY channel_connections_update ON channel_connections
  FOR UPDATE USING (is_account_member(account_id, 'admin'))
  WITH CHECK (is_account_member(account_id, 'admin'));
CREATE POLICY channel_connections_delete ON channel_connections
  FOR DELETE USING (is_account_member(account_id, 'admin'));

DROP TRIGGER IF EXISTS set_updated_at_channel_connections ON channel_connections;
CREATE TRIGGER set_updated_at_channel_connections
  BEFORE UPDATE ON channel_connections
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- Backfill: ensure existing rows are explicitly whatsapp (defaults already do this; keep explicit for clarity)
UPDATE conversations SET channel = 'whatsapp' WHERE channel IS NULL;
UPDATE messages SET channel = 'whatsapp' WHERE channel IS NULL;
UPDATE contacts SET primary_channel = 'whatsapp' WHERE primary_channel IS NULL;
