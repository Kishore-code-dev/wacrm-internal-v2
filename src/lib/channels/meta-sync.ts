import { supabaseAdmin } from '@/lib/flows/admin-client';
import { isDummySupabaseEnv } from '@/lib/supabase/dummy-fetch';
import { decrypt } from '@/lib/whatsapp/encryption';

export interface GraphParticipant {
  id?: string | null;
  username?: string | null;
  name?: string | null;
}

export interface GraphMessageAttachment {
  type?: string | null;
  mime_type?: string | null;
  image_data?: { url?: string | null } | null;
  video_data?: { url?: string | null } | null;
  file_url?: string | null;
  payload?: { url?: string | null } | null;
}

export interface GraphMessageItem {
  id?: string | null;
  message?: string | null;
  created_time?: string | null;
  from?: GraphParticipant | null;
  to?: { data?: GraphParticipant[] } | GraphParticipant[] | null;
  attachments?: { data?: GraphMessageAttachment[] } | GraphMessageAttachment[] | null;
}

export interface GraphConversationItem {
  id?: string | null;
  updated_time?: string | null;
  participants?: { data?: GraphParticipant[] } | GraphParticipant[] | null;
  messages?: { data?: GraphMessageItem[] } | GraphMessageItem[] | null;
}

export interface ParsedGraphMessage {
  externalMessageId: string;
  senderId: string;
  senderName: string | null;
  senderType: 'customer' | 'agent';
  text: string | null;
  contentType: 'text' | 'image' | 'video' | 'audio' | 'document';
  mediaUrl: string | null;
  createdAt: string;
}

function toArray<T>(input: { data?: T[] } | T[] | null | undefined): T[] {
  if (!input) return [];
  if (Array.isArray(input)) return input;
  return Array.isArray(input.data) ? input.data : [];
}

function normalizeHandle(raw: string | null | undefined): string {
  return (raw ?? '').trim().replace(/^@/, '').toLowerCase();
}

export function selectCustomerParticipant(
  participants: GraphParticipant[],
  ownIds: string[],
  ownUsernames: string[] = [],
): { id: string; name: string | null; username: string | null } | null {
  const ownIdSet = new Set(ownIds.map((v) => v.trim()).filter(Boolean));
  const ownNameSet = new Set(ownUsernames.map(normalizeHandle).filter(Boolean));

  for (const p of participants) {
    const id = (p.id ?? '').trim();
    if (!id || ownIdSet.has(id)) continue;
    const uname = normalizeHandle(p.username);
    if (uname && ownNameSet.has(uname)) continue;
    return {
      id,
      name: p.name?.trim() || (p.username ? `@${p.username.trim().replace(/^@/, '')}` : null),
      username: p.username?.trim().replace(/^@/, '') || null,
    };
  }
  return null;
}

function detectAttachmentMedia(att: GraphMessageAttachment | undefined): {
  contentType: 'image' | 'video' | 'audio' | 'document';
  mediaUrl: string | null;
} | null {
  if (!att) return null;
  const mediaUrl =
    att.image_data?.url ||
    att.video_data?.url ||
    att.file_url ||
    att.payload?.url ||
    null;
  const mime = (att.mime_type ?? att.type ?? '').toLowerCase();
  if (att.image_data?.url || mime.includes('image')) {
    return { contentType: 'image', mediaUrl };
  }
  if (att.video_data?.url || mime.includes('video')) {
    return { contentType: 'video', mediaUrl };
  }
  if (mime.includes('audio')) {
    return { contentType: 'audio', mediaUrl };
  }
  return { contentType: 'document', mediaUrl };
}

export function parseGraphConversationMessages(
  conv: GraphConversationItem,
  ownIds: string[],
  ownUsernames: string[] = [],
): ParsedGraphMessage[] {
  const ownIdSet = new Set(ownIds.map((v) => v.trim()).filter(Boolean));
  const ownNameSet = new Set(ownUsernames.map(normalizeHandle).filter(Boolean));
  const rawMessages = toArray(conv.messages);
  const parsed: ParsedGraphMessage[] = [];

  for (const msg of rawMessages) {
    const mid = (msg.id ?? '').trim();
    if (!mid) continue;
    const senderId = (msg.from?.id ?? '').trim();
    const senderUname = normalizeHandle(msg.from?.username);
    const isAgent =
      (senderId !== '' && ownIdSet.has(senderId)) ||
      (senderUname !== '' && ownNameSet.has(senderUname));

    const attachments = toArray(msg.attachments);
    const detected = detectAttachmentMedia(attachments[0]);
    const text = typeof msg.message === 'string' && msg.message.trim() ? msg.message : null;
    if (!text && !detected?.mediaUrl) continue;

    const createdMs = msg.created_time ? Date.parse(msg.created_time) : NaN;
    const createdAt = Number.isFinite(createdMs)
      ? new Date(createdMs).toISOString()
      : new Date().toISOString();

    const senderName =
      msg.from?.name?.trim() ||
      (msg.from?.username ? `@${msg.from.username.trim().replace(/^@/, '')}` : null);

    parsed.push({
      externalMessageId: mid,
      senderId,
      senderName,
      senderType: isAgent ? 'agent' : 'customer',
      text,
      contentType: detected ? detected.contentType : 'text',
      mediaUrl: detected?.mediaUrl ?? null,
      createdAt,
    });
  }

  parsed.sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
  return parsed;
}

export async function resolveMetaPageAccessToken(
  pageId: string,
  accessToken: string,
  version: string,
): Promise<string> {
  if (!/^\d+$/.test(pageId) || accessToken.startsWith('IGA')) {
    return accessToken;
  }
  try {
    const res = await fetch(
      `https://graph.facebook.com/${version}/${encodeURIComponent(pageId)}?fields=access_token`,
      { headers: { Authorization: `Bearer ${accessToken}` } },
    );
    if (!res.ok) return accessToken;
    const json = (await res.json().catch(() => ({}))) as { access_token?: string };
    return json.access_token?.trim() || accessToken;
  } catch {
    return accessToken;
  }
}

export async function subscribeMetaPageWebhooks(args: {
  channel: 'whatsapp' | 'instagram' | 'facebook';
  externalId: string;
  externalAccountId?: string | null;
  accessToken: string;
}): Promise<{ subscribed: boolean; warning?: string }> {
  const version = process.env.META_GRAPH_API_VERSION || 'v21.0';
  if (args.channel === 'whatsapp') {
    return { subscribed: true };
  }

  if (args.accessToken.startsWith('IGA')) {
    try {
      const url = new URL(`https://graph.instagram.com/${version}/me/subscribed_apps`);
      url.searchParams.set('subscribed_fields', 'messages,comments');
      const res = await fetch(url.toString(), {
        method: 'POST',
        headers: { Authorization: `Bearer ${args.accessToken}` },
      });
      const json = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        error?: { message?: string };
      };
      if (res.ok && json.success !== false) {
        return { subscribed: true };
      }
      return {
        subscribed: false,
        warning: json?.error?.message || `Instagram webhook subscription returned HTTP ${res.status}`,
      };
    } catch (err) {
      return {
        subscribed: false,
        warning: err instanceof Error ? err.message : 'Instagram webhook subscription failed',
      };
    }
  }

  const pageId =
    args.channel === 'facebook'
      ? args.externalId.trim()
      : (args.externalAccountId ?? '').trim();

  if (!/^\d+$/.test(pageId)) {
    return {
      subscribed: true,
      warning:
        'Instagram verified. Link the parent Facebook Page ID (or click Auto-Connect IG & FB) so WACRM can subscribe Page webhooks automatically.',
    };
  }

  try {
    const pageToken = await resolveMetaPageAccessToken(pageId, args.accessToken, version);
    const url = new URL(`https://graph.facebook.com/${version}/${encodeURIComponent(pageId)}/subscribed_apps`);
    url.searchParams.set(
      'subscribed_fields',
      'messages,messaging_postbacks,message_reactions,feed,leadgen',
    );
    const res = await fetch(url.toString(), {
      method: 'POST',
      headers: { Authorization: `Bearer ${pageToken}` },
    });
    const json = (await res.json().catch(() => ({}))) as {
      success?: boolean;
      error?: { message?: string };
    };
    if (res.ok && json.success !== false) {
      return { subscribed: true };
    }
    return {
      subscribed: false,
      warning: json?.error?.message || `Page subscribed_apps returned HTTP ${res.status}`,
    };
  } catch (err) {
    return {
      subscribed: false,
      warning: err instanceof Error ? err.message : 'Failed to subscribe Facebook Page webhooks',
    };
  }
}

interface ConnSyncRow {
  id: string;
  account_id: string;
  user_id: string;
  channel: 'instagram' | 'facebook';
  display_name: string | null;
  external_id: string | null;
  external_account_id: string | null;
  access_token_encrypted: string | null;
  metadata: Record<string, unknown> | null;
  status: string;
}

export interface SyncMetaResult {
  ok: boolean;
  syncedConversations: number;
  syncedMessages: number;
  errors: string[];
}

export async function syncMetaChannelConversations(
  accountId: string,
  options?: { channels?: Array<'instagram' | 'facebook'> },
): Promise<SyncMetaResult> {
  if (isDummySupabaseEnv()) {
    return { ok: true, syncedConversations: 0, syncedMessages: 0, errors: [] };
  }

  const db = supabaseAdmin();
  const targetChannels = options?.channels ?? ['instagram', 'facebook'];
  const { data: connData, error: connErr } = await db
    .from('channel_connections')
    .select(
      'id, account_id, user_id, channel, display_name, external_id, external_account_id, access_token_encrypted, metadata, status',
    )
    .eq('account_id', accountId)
    .in('channel', targetChannels)
    .eq('status', 'connected');

  if (connErr) {
    return { ok: false, syncedConversations: 0, syncedMessages: 0, errors: [connErr.message] };
  }

  const conns = ((connData ?? []) as ConnSyncRow[]).filter((c) => Boolean(c.access_token_encrypted));
  if (conns.length === 0) {
    return { ok: true, syncedConversations: 0, syncedMessages: 0, errors: [] };
  }

  const fbPageIds = conns
    .filter((c) => c.channel === 'facebook' && /^\d+$/.test((c.external_id ?? '').trim()))
    .map((c) => (c.external_id ?? '').trim());
  const igAccountIds = conns
    .filter((c) => c.channel === 'instagram' && /^\d+$/.test((c.external_id ?? '').trim()))
    .map((c) => (c.external_id ?? '').trim());

  const version = process.env.META_GRAPH_API_VERSION || 'v21.0';
  let syncedConversations = 0;
  let syncedMessages = 0;
  const errors: string[] = [];

  for (const conn of conns) {
    let rawToken = '';
    try {
      rawToken = conn.access_token_encrypted ? decrypt(conn.access_token_encrypted) : '';
    } catch {
      errors.push(`${conn.channel}: stored access token could not be decrypted`);
      continue;
    }
    if (!rawToken || rawToken.startsWith('dummy')) continue;

    const extId = (conn.external_id ?? '').trim();
    const linkedPageId = (conn.external_account_id ?? '').trim() || fbPageIds[0] || '';
    const isIga = conn.channel === 'instagram' && rawToken.startsWith('IGA');

    const ownIds = [extId, linkedPageId, ...fbPageIds, ...igAccountIds].filter((v) => /^\d+$/.test(v));
    const metaUsername =
      conn.metadata && typeof conn.metadata.ig_username === 'string'
        ? conn.metadata.ig_username
        : undefined;
    const ownUsernames = [metaUsername, conn.display_name].filter(
      (v): v is string => typeof v === 'string' && v.trim().length > 0,
    );

    const fields =
      'id,updated_time,participants,messages.limit(20){id,message,from,to,created_time,attachments}';

    let graphConvs: GraphConversationItem[] = [];
    let fetchError: string | null = null;

    if (isIga) {
      const res = await fetch(
        `https://graph.instagram.com/${version}/me/conversations?fields=${encodeURIComponent(fields)}&limit=20`,
        { headers: { Authorization: `Bearer ${rawToken}` } },
      ).catch((e) => {
        fetchError = e instanceof Error ? e.message : 'Instagram Graph fetch failed';
        return null;
      });
      if (res) {
        const json = (await res.json().catch(() => ({}))) as {
          data?: GraphConversationItem[];
          error?: { message?: string };
        };
        if (res.ok && Array.isArray(json.data)) {
          graphConvs = json.data;
        } else {
          fetchError = json?.error?.message || `Instagram conversations HTTP ${res.status}`;
        }
      }
    } else {
      const candidateTargets =
        conn.channel === 'instagram'
          ? Array.from(new Set([linkedPageId, extId, 'me'].filter((v) => v)))
          : Array.from(new Set([extId, 'me'].filter((v) => v)));
      const platform = conn.channel === 'instagram' ? 'instagram' : 'messenger';

      for (const target of candidateTargets) {
        const pageIdForToken = /^\d+$/.test(linkedPageId)
          ? linkedPageId
          : /^\d+$/.test(target)
            ? target
            : '';
        const token = pageIdForToken
          ? await resolveMetaPageAccessToken(pageIdForToken, rawToken, version)
          : rawToken;
        const url = `https://graph.facebook.com/${version}/${encodeURIComponent(target)}/conversations?platform=${platform}&fields=${encodeURIComponent(fields)}&limit=20`;
        const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } }).catch((e) => {
          fetchError = e instanceof Error ? e.message : 'Meta Graph fetch failed';
          return null;
        });
        if (!res) continue;
        const json = (await res.json().catch(() => ({}))) as {
          data?: GraphConversationItem[];
          error?: { message?: string };
        };
        if (res.ok && Array.isArray(json.data)) {
          graphConvs = json.data;
          fetchError = null;
          break;
        }
        fetchError = json?.error?.message || `Meta conversations HTTP ${res.status}`;
      }
    }

    if (fetchError && graphConvs.length === 0) {
      errors.push(`${conn.channel}: ${fetchError}`);
      continue;
    }

    for (const conv of graphConvs) {
      const participants = toArray(conv.participants);
      const customer = selectCustomerParticipant(participants, ownIds, ownUsernames);
      if (!customer || !/^\d+$/.test(customer.id)) continue;

      const parsedMsgs = parseGraphConversationMessages(conv, ownIds, ownUsernames);
      if (parsedMsgs.length === 0) continue;

      const contactIdField = conn.channel === 'instagram' ? 'ig_user_id' : 'fb_user_id';
      const { data: existingContacts } = await db
        .from('contacts')
        .select('id, name, ig_user_id, fb_user_id, ig_username')
        .eq('account_id', accountId)
        .eq(contactIdField, customer.id)
        .limit(1);

      let contact = existingContacts?.[0] as
        | { id: string; name: string | null; ig_user_id?: string | null; fb_user_id?: string | null }
        | undefined;

      // Upgrade a non-simulated contact matched by ig_username if it didn't have numeric IGSID yet.
      if (!contact && conn.channel === 'instagram' && customer.username) {
        const { data: byUname } = await db
          .from('contacts')
          .select('id, name, ig_user_id, ig_username')
          .eq('account_id', accountId)
          .eq('ig_username', customer.username)
          .limit(5);
        const upgradeCandidate = (byUname ?? []).find(
          (row: { ig_user_id?: string | null }) =>
            !row.ig_user_id || !/sim/i.test(String(row.ig_user_id)),
        ) as { id: string; name: string | null } | undefined;
        if (upgradeCandidate) {
          await db
            .from('contacts')
            .update({ ig_user_id: customer.id })
            .eq('id', upgradeCandidate.id);
          contact = upgradeCandidate;
        }
      }

      if (!contact) {
        const cleanName =
          customer.name || (customer.username ? `@${customer.username}` : `${conn.channel} user ${customer.id.slice(-6)}`);
        const { data: createdContact } = await db
          .from('contacts')
          .insert({
            account_id: accountId,
            user_id: conn.user_id,
            name: cleanName,
            phone: '',
            phone_normalized: `${conn.channel}-${customer.id}`,
            primary_channel: conn.channel,
            [contactIdField]: customer.id,
            ...(conn.channel === 'instagram' && customer.username
              ? { ig_username: customer.username }
              : {}),
            ...(conn.channel === 'facebook' && customer.name
              ? { fb_profile_name: customer.name }
              : {}),
          })
          .select('id, name')
          .single();
        if (createdContact) {
          contact = createdContact as { id: string; name: string | null };
        }
      }

      if (!contact) continue;

      const { data: existingConvs } = await db
        .from('conversations')
        .select('id, unread_count, assigned_agent_id, status, channel_external_id, channel_metadata')
        .eq('account_id', accountId)
        .eq('contact_id', contact.id)
        .eq('channel', conn.channel)
        .order('created_at', { ascending: true })
        .limit(1);

      let convId = existingConvs?.[0]?.id as string | undefined;
      let existingUnread = Number(existingConvs?.[0]?.unread_count ?? 0);
      const assignedAgentId = (existingConvs?.[0]?.assigned_agent_id as string | null) ?? null;

      if (!convId) {
        const latest = parsedMsgs[parsedMsgs.length - 1];
        const { data: createdConv } = await db
          .from('conversations')
          .insert({
            account_id: accountId,
            user_id: conn.user_id,
            contact_id: contact.id,
            channel: conn.channel,
            channel_external_id: customer.id,
            channel_metadata: {
              source: 'meta_sync',
              meta_conversation_id: conv.id ?? null,
              simulated: false,
            },
            status: 'open',
            priority: 'normal',
            last_message_text: latest.text ?? `[${latest.contentType}]`,
            last_message_at: latest.createdAt,
            unread_count: 0,
          })
          .select('id')
          .single();
        convId = createdConv?.id as string | undefined;
        existingUnread = 0;
      } else {
        const existingExt = String(existingConvs?.[0]?.channel_external_id ?? '').trim();
        if (!/^\d+$/.test(existingExt)) {
          await db
            .from('conversations')
            .update({
              channel_external_id: customer.id,
              channel_metadata: {
                ...((existingConvs?.[0]?.channel_metadata as Record<string, unknown>) || {}),
                source: 'meta_sync',
                simulated: false,
              },
            })
            .eq('id', convId);
        }
      }

      if (!convId) continue;
      syncedConversations += 1;

      const { data: existingMsgRows } = await db
        .from('messages')
        .select('message_id')
        .eq('conversation_id', convId)
        .not('message_id', 'is', null)
        .limit(200);
      const existingMids = new Set(
        (existingMsgRows ?? []).map((r: { message_id?: string | null }) => r.message_id).filter(Boolean),
      );

      let newCustomerCount = 0;
      let latestInbound: ParsedGraphMessage | null = null;
      let latestAny: ParsedGraphMessage | null = null;

      for (const m of parsedMsgs) {
        if (existingMids.has(m.externalMessageId)) continue;
        const { error: insErr } = await db.from('messages').insert({
          account_id: accountId,
          conversation_id: convId,
          contact_id: contact.id,
          channel: conn.channel,
          channel_external_id: m.externalMessageId,
          sender_type: m.senderType,
          content_type: m.contentType,
          content_text: m.text,
          media_url: m.mediaUrl,
          message_id: m.externalMessageId,
          status: m.senderType === 'agent' ? 'sent' : 'delivered',
          is_internal: false,
          created_at: m.createdAt,
        });
        if (!insErr) {
          syncedMessages += 1;
          latestAny = m;
          if (m.senderType === 'customer') {
            newCustomerCount += 1;
            latestInbound = m;
          }
        }
      }

      if (latestAny) {
        const convPatch: Record<string, unknown> = {
          last_message_text: latestAny.text ?? `[${latestAny.contentType}]`,
          last_message_at: latestAny.createdAt,
          updated_at: new Date().toISOString(),
        };
        if (latestInbound) {
          convPatch.last_inbound_at = latestInbound.createdAt;
          convPatch.unread_count = existingUnread + newCustomerCount;
          convPatch.status = 'open';
          convPatch.closed_at = null;
        }
        await db.from('conversations').update(convPatch).eq('id', convId);

        if (latestInbound && (assignedAgentId || conn.user_id)) {
          const preview = (latestInbound.text ?? `[${latestInbound.contentType}]`).slice(0, 90);
          await db
            .from('notifications')
            .insert({
              account_id: accountId,
              user_id: assignedAgentId || conn.user_id,
              contact_id: contact.id,
              conversation_id: convId,
              type: 'conversation_assigned',
              title: `New ${conn.channel === 'instagram' ? 'Instagram DM' : 'Facebook Messenger'} message`,
              body: `${contact.name || 'Customer'}: ${preview}`,
              read: false,
            })
            .then(() => {}, () => {});
        }
      }
    }
  }

  return { ok: true, syncedConversations, syncedMessages, errors };
}

const lastAutoSyncByAccount = new Map<string, number>();

export async function maybeSyncMetaConversationsForAccount(
  accountId: string,
  minIntervalMs = 20_000,
): Promise<void> {
  if (isDummySupabaseEnv()) return;
  const now = Date.now();
  const prev = lastAutoSyncByAccount.get(accountId) ?? 0;
  if (now - prev < minIntervalMs) return;
  lastAutoSyncByAccount.set(accountId, now);
  try {
    await syncMetaChannelConversations(accountId);
  } catch {
    // Non-blocking background sync inside polling route.
  }
}
