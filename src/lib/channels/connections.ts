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

export interface ManualConnectionUpdateInput {
  display_name?: unknown;
  external_id?: unknown;
  external_account_id?: unknown;
  status?: unknown;
  last_error?: unknown;
  webhook_subscribed?: unknown;
  reauthorize?: unknown;
  access_token?: unknown;
  verify_token?: unknown;
  app_secret?: unknown;
}

export function buildChannelConnectionPatch(
  input: ManualConnectionUpdateInput,
  nowIso = new Date().toISOString(),
  encryptFn: (value: string) => string = encrypt,
):
  | { ok: true; patch: Record<string, unknown>; nextExternalId?: string | null }
  | { ok: false; error: string } {
  const patch: Record<string, unknown> = { updated_at: nowIso };
  let hasChanges = false;
  let nextExternalId: string | null | undefined = undefined;

  if (input.display_name !== undefined) {
    if (input.display_name !== null && typeof input.display_name !== 'string') {
      return { ok: false, error: 'display_name must be a string' };
    }
    const clean = typeof input.display_name === 'string' ? input.display_name.trim() : '';
    if (clean.length > 255) {
      return { ok: false, error: 'display_name is too long (max 255 characters)' };
    }
    patch.display_name = clean || null;
    hasChanges = true;
  }

  if (input.external_id !== undefined) {
    if (input.external_id !== null && typeof input.external_id !== 'string') {
      return { ok: false, error: 'external_id must be a string' };
    }
    const clean = typeof input.external_id === 'string' ? input.external_id.trim() : '';
    if (clean.length > 191) {
      return { ok: false, error: 'external_id is too long (max 191 characters)' };
    }
    nextExternalId = clean || null;
    patch.external_id = nextExternalId;
    hasChanges = true;
  }

  if (input.external_account_id !== undefined) {
    if (input.external_account_id !== null && typeof input.external_account_id !== 'string') {
      return { ok: false, error: 'external_account_id must be a string' };
    }
    const clean =
      typeof input.external_account_id === 'string' ? input.external_account_id.trim() : '';
    if (clean.length > 191) {
      return { ok: false, error: 'external_account_id is too long (max 191 characters)' };
    }
    patch.external_account_id = clean || null;
    hasChanges = true;
  }

  if (input.status !== undefined) {
    if (input.status !== 'connected' && input.status !== 'disconnected' && input.status !== 'error') {
      return { ok: false, error: 'Invalid status' };
    }
    patch.status = input.status;
    if (input.status === 'connected') {
      patch.connected_at = nowIso;
      patch.last_error = null;
      if (input.reauthorize) {
        const expiresAt = new Date(Date.parse(nowIso) + 60 * 86_400_000).toISOString();
        patch.token_expires_at = expiresAt;
      }
    } else if (input.status === 'disconnected') {
      patch.last_error =
        typeof input.last_error === 'string' && input.last_error.trim()
          ? input.last_error.trim()
          : 'Disconnected by administrator';
    }
    hasChanges = true;
  }

  if (typeof input.webhook_subscribed === 'boolean') {
    patch.webhook_subscribed = input.webhook_subscribed;
    hasChanges = true;
  }

  if (typeof input.access_token === 'string' && input.access_token.trim()) {
    patch.access_token_encrypted = encryptFn(input.access_token.trim());
    hasChanges = true;
  }
  if (typeof input.verify_token === 'string' && input.verify_token.trim()) {
    patch.verify_token_encrypted = encryptFn(input.verify_token.trim());
    hasChanges = true;
  }
  if (typeof input.app_secret === 'string' && input.app_secret.trim()) {
    patch.app_secret_encrypted = encryptFn(input.app_secret.trim());
    hasChanges = true;
  }

  if (!hasChanges) {
    return { ok: false, error: 'No updatable fields provided' };
  }

  return { ok: true, patch, nextExternalId };
}

export async function updateChannelConnection(
  accountId: string,
  connectionId: string,
  input: ManualConnectionUpdateInput,
): Promise<ChannelConnection> {
  const db = supabaseAdmin();
  const { data: existing, error: findErr } = await db
    .from('channel_connections')
    .select(CONNECTION_COLUMNS)
    .eq('account_id', accountId)
    .eq('id', connectionId)
    .maybeSingle();

  if (findErr) throw new Error(findErr.message);
  if (!existing) {
    throw Object.assign(new Error('Channel connection not found'), { status: 404 });
  }

  const built = buildChannelConnectionPatch(input);
  if (!built.ok) {
    throw Object.assign(new Error(built.error), { status: 400 });
  }

  if (
    built.nextExternalId !== undefined &&
    built.nextExternalId !== null &&
    built.nextExternalId !== existing.external_id
  ) {
    const { data: conflictRows } = await db
      .from('channel_connections')
      .select('id')
      .eq('account_id', accountId)
      .eq('channel', existing.channel)
      .eq('external_id', built.nextExternalId)
      .neq('id', connectionId)
      .limit(1);

    if (conflictRows && conflictRows.length > 0) {
      throw Object.assign(
        new Error('Another connection for this channel already uses that External ID.'),
        { status: 409 },
      );
    }
  }

  const { data, error } = await db
    .from('channel_connections')
    .update(built.patch)
    .eq('account_id', accountId)
    .eq('id', connectionId)
    .select(CONNECTION_COLUMNS)
    .single();

  if (error) throw new Error(error.message);
  return data as ChannelConnection;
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
