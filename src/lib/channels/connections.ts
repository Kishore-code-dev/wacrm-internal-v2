import { supabaseAdmin } from '@/lib/flows/admin-client';
import { encrypt } from '@/lib/whatsapp/encryption';
import type { ChannelConnection, ChannelType } from '@/types';

const CONNECTION_COLUMNS =
  'id, account_id, user_id, channel, status, display_name, external_id, external_account_id, config, metadata, last_error, token_expires_at, permissions, webhook_subscribed, eligibility_status, connected_at, created_at, updated_at';

export interface UpsertChannelConnectionInput {
  accountId: string;
  userId: string;
  channel: ChannelType;
  status?: 'connected' | 'disconnected' | 'error';
  displayName?: string | null;
  externalId?: string | null;
  externalAccountId?: string | null;
  accessToken?: string | null;
  verifyToken?: string | null;
  appSecret?: string | null;
  accessTokenEncrypted?: string | null;
  verifyTokenEncrypted?: string | null;
  appSecretEncrypted?: string | null;
  config?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
  lastError?: string | null;
  permissions?: string[];
  webhookSubscribed?: boolean;
  eligibilityStatus?: string;
  tokenExpiresAt?: string | null;
  connectedAt?: string | null;
}

export async function listChannelConnections(accountId: string): Promise<ChannelConnection[]> {
  const { data, error } = await supabaseAdmin()
    .from('channel_connections')
    .select(CONNECTION_COLUMNS)
    .eq('account_id', accountId)
    .order('created_at', { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []) as ChannelConnection[];
}

export async function deleteChannelConnection(accountId: string, connectionId: string): Promise<void> {
  const { error } = await supabaseAdmin()
    .from('channel_connections')
    .delete()
    .eq('account_id', accountId)
    .eq('id', connectionId);
  if (error) throw new Error(error.message);
}

export async function updateChannelConnectionStatus(
  accountId: string,
  connectionId: string,
  patch: {
    status: 'connected' | 'disconnected' | 'error';
    last_error?: string | null;
    webhook_subscribed?: boolean;
    token_expires_at?: string | null;
  },
): Promise<ChannelConnection> {
  const nowIso = new Date().toISOString();
  const { data, error } = await supabaseAdmin()
    .from('channel_connections')
    .update({
      ...patch,
      ...(patch.status === 'connected' ? { connected_at: nowIso, last_error: null } : {}),
      updated_at: nowIso,
    })
    .eq('account_id', accountId)
    .eq('id', connectionId)
    .select(CONNECTION_COLUMNS)
    .single();
  if (error) throw new Error(error.message);
  return data as ChannelConnection;
}

export async function upsertChannelConnection(input: UpsertChannelConnectionInput): Promise<ChannelConnection> {
  const row: Record<string, unknown> = {
    account_id: input.accountId,
    user_id: input.userId,
    channel: input.channel,
    status: input.status ?? 'disconnected',
    display_name: input.displayName ?? null,
    external_id: input.externalId ?? null,
    external_account_id: input.externalAccountId ?? null,
    config: input.config ?? {},
    metadata: input.metadata ?? {},
    last_error: input.lastError ?? null,
    permissions: input.permissions ?? [],
    webhook_subscribed: input.webhookSubscribed ?? false,
    eligibility_status: input.eligibilityStatus ?? 'verified',
    token_expires_at: input.tokenExpiresAt ?? null,
    connected_at: input.connectedAt ?? null,
  };
  if (input.accessToken) row.access_token_encrypted = encrypt(input.accessToken);
  else if (input.accessTokenEncrypted !== undefined) row.access_token_encrypted = input.accessTokenEncrypted;
  if (input.verifyToken) row.verify_token_encrypted = encrypt(input.verifyToken);
  else if (input.verifyTokenEncrypted !== undefined) row.verify_token_encrypted = input.verifyTokenEncrypted;
  if (input.appSecret) row.app_secret_encrypted = encrypt(input.appSecret);
  else if (input.appSecretEncrypted !== undefined) row.app_secret_encrypted = input.appSecretEncrypted;

  const { data, error } = await supabaseAdmin()
    .from('channel_connections')
    .upsert(row, { onConflict: 'account_id,channel,external_id' })
    .select(CONNECTION_COLUMNS)
    .single();
  if (error) throw new Error(error.message);
  return data as ChannelConnection;
}
