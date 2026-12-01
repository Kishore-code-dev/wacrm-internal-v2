-- 066_omnichannel_engagement.sql
-- Adds omnichannel inbox priority/archival, internal notes, central contact identity
-- & merge history, lead enquiry attribution, webhook event deduplication, and social
-- media management tables (posts & comments) + channel connection health metadata.

ALTER TABLE conversations
  ADD COLUMN IF NOT EXISTS priority TEXT NOT NULL DEFAULT 'normal',
  ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ NULL;

ALTER TABLE messages
  ADD COLUMN IF NOT EXISTS is_internal BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE contacts
  ADD COLUMN IF NOT EXISTS ig_username TEXT NULL,
  ADD COLUMN IF NOT EXISTS fb_profile_name TEXT NULL,
  ADD COLUMN IF NOT EXISTS linked_contact_ids JSONB NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE leads
  ADD COLUMN IF NOT EXISTS source_platform TEXT NULL,
  ADD COLUMN IF NOT EXISTS connected_account_id TEXT NULL,
  ADD COLUMN IF NOT EXISTS enquiry_details JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS external_event_id TEXT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS leads_account_external_event_uidx
  ON leads (account_id, external_event_id)
  WHERE external_event_id IS NOT NULL;

ALTER TABLE channel_connections
  ADD COLUMN IF NOT EXISTS token_expires_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS permissions JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS webhook_subscribed BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS eligibility_status TEXT NOT NULL DEFAULT 'verified';

CREATE TABLE IF NOT EXISTS webhook_receipts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NULL,
  channel TEXT NOT NULL,
  event_key TEXT NOT NULL,
  payload_kind TEXT NOT NULL DEFAULT 'message',
  processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (channel, event_key)
);

CREATE TABLE IF NOT EXISTS contact_merge_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  primary_contact_id UUID NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  merged_contact_id TEXT NOT NULL,
  merged_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  confidence TEXT NOT NULL DEFAULT 'high_confidence',
  reason TEXT NOT NULL DEFAULT 'Exact identifier match',
  merged_by UUID NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS social_posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  channel TEXT NOT NULL CHECK (channel IN ('instagram', 'facebook')),
  connection_id UUID NULL REFERENCES channel_connections(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  caption TEXT NOT NULL,
  media_url TEXT NULL,
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('draft', 'scheduled', 'published', 'failed')),
  scheduled_at TIMESTAMPTZ NULL,
  published_at TIMESTAMPTZ NULL,
  external_post_id TEXT NULL,
  likes_count INT NOT NULL DEFAULT 0,
  comments_count INT NOT NULL DEFAULT 0,
  shares_count INT NOT NULL DEFAULT 0,
  reach_count INT NOT NULL DEFAULT 0,
  created_by UUID NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS social_comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  channel TEXT NOT NULL CHECK (channel IN ('instagram', 'facebook')),
  post_id UUID NULL REFERENCES social_posts(id) ON DELETE SET NULL,
  external_post_id TEXT NULL,
  external_comment_id TEXT NOT NULL,
  author_external_id TEXT NULL,
  author_name TEXT NOT NULL,
  comment_text TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'replied', 'hidden')),
  reply_text TEXT NULL,
  replied_at TIMESTAMPTZ NULL,
  replied_by UUID NULL,
  contact_id UUID NULL REFERENCES contacts(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE contact_merge_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE social_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE social_comments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS contact_merge_history_account_policy ON contact_merge_history;
CREATE POLICY contact_merge_history_account_policy ON contact_merge_history
  FOR ALL USING (account_id IN (SELECT account_id FROM profiles WHERE user_id = auth.uid()));

DROP POLICY IF EXISTS social_posts_account_policy ON social_posts;
CREATE POLICY social_posts_account_policy ON social_posts
  FOR ALL USING (account_id IN (SELECT account_id FROM profiles WHERE user_id = auth.uid()));

DROP POLICY IF EXISTS social_comments_account_policy ON social_comments;
CREATE POLICY social_comments_account_policy ON social_comments
  FOR ALL USING (account_id IN (SELECT account_id FROM profiles WHERE user_id = auth.uid()));
