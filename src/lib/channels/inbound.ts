import { supabaseAdmin } from '@/lib/flows/admin-client';
import { analyzeConversationAndStoreLeadSignal } from '@/lib/leads/store';
import { captureLeadFromSocialComment } from '@/lib/leads/comment-lead';
import { runAutomationsForTrigger } from '@/lib/automations/engine';
import { dispatchInboundToAiReply } from '@/lib/ai/auto-reply';
import { decrypt } from '@/lib/whatsapp/encryption';
import { isInstagramLoginAccessToken } from './meta-send';
import type { NormalizedMetaInbound } from './meta-webhook';

export interface ChannelConnRow {
  id: string;
  account_id: string;
  user_id: string;
  channel: string;
  external_id: string | null;
  external_account_id?: string | null;
  access_token_encrypted?: string | null;
  metadata?: Record<string, unknown> | null;
  status: string;
}

export function matchChannelConnection(
  rows: ChannelConnRow[],
  event: Pick<NormalizedMetaInbound, 'channel' | 'externalId' | 'recipientId'>,
): ChannelConnRow | null {
  const connected = rows.filter(
    (r) => r.channel === event.channel && r.status === 'connected',
  );
  if (connected.length === 0) return null;

  const candidates = [event.externalId, event.recipientId]
    .map((v) => (typeof v === 'string' ? v.trim() : ''))
    .filter(Boolean);

  for (const id of candidates) {
    const exact = connected.find(
      (r) => r.external_id === id || r.external_account_id === id,
    );
    if (exact) return exact;
  }

  // If only one workspace has this channel connected and the operator saved
  // a handle/username (like "zencyrus_tech") instead of the numeric Meta ID,
  // route to that unique connection rather than silently dropping real DMs.
  if (connected.length === 1) {
    const only = connected[0];
    const savedExt = (only.external_id ?? '').trim();
    if (!savedExt || !/^\d+$/.test(savedExt)) {
      return only;
    }
  }

  return null;
}

async function findConnection(event: NormalizedMetaInbound): Promise<ChannelConnRow | null> {
  const db = supabaseAdmin();
  const { data } = await db
    .from('channel_connections')
    .select('id, account_id, user_id, channel, external_id, external_account_id, access_token_encrypted, metadata, status')
    .eq('channel', event.channel)
    .eq('status', 'connected');
  return matchChannelConnection((data as ChannelConnRow[] | null) ?? [], event);
}

interface ResolvedMetaProfile {
  name?: string | null;
  username?: string | null;
  avatarUrl?: string | null;
}

async function resolveSenderProfileFromMeta(
  conn: ChannelConnRow,
  event: NormalizedMetaInbound,
): Promise<ResolvedMetaProfile | null> {
  if (
    process.env.VITEST === 'true' ||
    (event.kind !== 'message' && event.kind !== 'postback') ||
    !/^\d+$/.test(event.senderId) ||
    !conn.access_token_encrypted
  ) {
    return null;
  }

  let accessToken = '';
  try {
    accessToken = decrypt(conn.access_token_encrypted).trim();
  } catch {
    return null;
  }
  if (!accessToken || accessToken.startsWith('dummy')) return null;

  const version = process.env.META_GRAPH_API_VERSION || 'v21.0';
  const host =
    event.channel === 'instagram' && isInstagramLoginAccessToken(accessToken)
      ? 'https://graph.instagram.com'
      : 'https://graph.facebook.com';
  const fields =
    event.channel === 'instagram' ? 'name,username,profile_pic' : 'name,profile_pic';

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3000);
  try {
    const res = await fetch(
      `${host}/${version}/${encodeURIComponent(event.senderId)}?fields=${fields}`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: controller.signal,
      },
    );
    if (!res.ok) return null;
    const json = (await res.json().catch(() => ({}))) as {
      name?: unknown;
      username?: unknown;
      profile_pic?: unknown;
    };
    const username =
      typeof json.username === 'string' && json.username.trim()
        ? json.username.trim().replace(/^@/, '')
        : null;
    const name =
      typeof json.name === 'string' && json.name.trim()
        ? json.name.trim()
        : username
          ? `@${username}`
          : null;
    const avatarUrl =
      typeof json.profile_pic === 'string' && json.profile_pic.trim()
        ? json.profile_pic.trim()
        : null;
    if (!name && !username && !avatarUrl) return null;
    return { name, username, avatarUrl };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function checkAndRecordReceipt(
  db: ReturnType<typeof supabaseAdmin>,
  accountId: string,
  event: NormalizedMetaInbound,
): Promise<boolean> {
  if (!event.eventKey) return true;
  const { data: existing } = await db
    .from('webhook_receipts')
    .select('id')
    .eq('channel', event.channel)
    .eq('event_key', event.eventKey)
    .limit(1);
  if (existing && existing.length > 0) return false;
  await db.from('webhook_receipts').insert({
    account_id: accountId,
    channel: event.channel,
    event_key: event.eventKey,
    payload_kind: event.kind,
  });
  return true;
}

async function ensureContact(
  db: ReturnType<typeof supabaseAdmin>,
  conn: ChannelConnRow,
  event: NormalizedMetaInbound,
) {
  const contactIdField = event.channel === 'instagram' ? 'ig_user_id' : 'fb_user_id';
  const { data: existingContacts } = await db
    .from('contacts')
    .select('id, name, phone, email, ig_username, avatar_url')
    .eq('account_id', conn.account_id)
    .eq(contactIdField, event.senderId)
    .limit(1);
  let contact = existingContacts?.[0] as
    | {
        id: string;
        name: string | null;
        phone: string;
        email?: string | null;
        ig_username?: string | null;
        avatar_url?: string | null;
      }
    | undefined;
  let wasCreated = false;

  const needsProfileLookup =
    !event.senderName?.trim() &&
    (!contact ||
      !contact.name ||
      contact.name.startsWith(`${event.channel} user `) ||
      (event.channel === 'instagram' && !contact.ig_username));
  const fetchedProfile = needsProfileLookup
    ? await resolveSenderProfileFromMeta(conn, event)
    : null;

  const resolvedUsername =
    fetchedProfile?.username ??
    (event.channel === 'instagram' && event.senderName?.startsWith('@')
      ? event.senderName.slice(1).trim()
      : null);

  if (!contact) {
    const cleanName =
      event.senderName?.trim() ||
      fetchedProfile?.name ||
      (resolvedUsername ? `@${resolvedUsername}` : null) ||
      `${event.channel} user ${event.senderId.slice(-6)}`;
    const insert: Record<string, unknown> = {
      account_id: conn.account_id,
      user_id: conn.user_id,
      phone: event.leadgenMeta?.phone ?? '',
      email: event.leadgenMeta?.email ?? null,
      company: event.leadgenMeta?.company ?? null,
      name: cleanName,
      avatar_url: fetchedProfile?.avatarUrl ?? null,
      primary_channel: event.channel,
      [contactIdField]: event.senderId,
      ...(event.channel === 'instagram' && resolvedUsername
        ? { ig_username: resolvedUsername }
        : {}),
      ...(event.channel === 'facebook' && (event.senderName || fetchedProfile?.name)
        ? { fb_profile_name: event.senderName || fetchedProfile?.name }
        : {}),
    };
    const { data: created } = await db
      .from('contacts')
      .insert(insert)
      .select('id, name, phone, email')
      .single();
    contact = created as
      | { id: string; name: string | null; phone: string; email?: string | null }
      | undefined;
    wasCreated = Boolean(contact);
  } else if (fetchedProfile) {
    const contactPatch: Record<string, unknown> = {};
    if (
      fetchedProfile.name &&
      (!contact.name || contact.name.startsWith(`${event.channel} user `))
    ) {
      contactPatch.name = fetchedProfile.name;
      contact.name = fetchedProfile.name;
    }
    if (event.channel === 'instagram' && fetchedProfile.username && !contact.ig_username) {
      contactPatch.ig_username = fetchedProfile.username;
    }
    if (fetchedProfile.avatarUrl && !contact.avatar_url) {
      contactPatch.avatar_url = fetchedProfile.avatarUrl;
    }
    if (Object.keys(contactPatch).length > 0) {
      await db.from('contacts').update(contactPatch).eq('id', contact.id);
    }
  }
  return { contact, contactIdField, wasCreated };
}

async function ensureConversation(
  db: ReturnType<typeof supabaseAdmin>,
  conn: ChannelConnRow,
  contactId: string,
  event: NormalizedMetaInbound,
) {
  const ts = event.timestamp
    ? new Date(event.timestamp).toISOString()
    : new Date().toISOString();
  const { data: existingConvs } = await db
    .from('conversations')
    .select('id, status, assigned_agent_id')
    .eq('account_id', conn.account_id)
    .eq('contact_id', contactId)
    .eq('channel', event.channel)
    .order('created_at', { ascending: true })
    .limit(1);
  let conversationId = existingConvs?.[0]?.id as string | undefined;
  const assignedAgentId = (existingConvs?.[0]?.assigned_agent_id as string | null) ?? null;
  let isFirstInbound = false;
  if (!conversationId) {
    const { data: conv } = await db
      .from('conversations')
      .insert({
        account_id: conn.account_id,
        user_id: conn.user_id,
        contact_id: contactId,
        channel: event.channel,
        channel_external_id: event.senderId,
        status: 'open',
        priority: 'normal',
        last_message_text: event.text ?? null,
        last_message_at: ts,
        last_inbound_at: ts,
        unread_count: 0,
      })
      .select('id')
      .single();
    conversationId = conv?.id as string | undefined;
    isFirstInbound = Boolean(conversationId);
  }
  return { conversationId, isFirstInbound, assignedAgentId };
}

export async function processNormalizedMetaInbound(event: NormalizedMetaInbound) {
  const db = supabaseAdmin();
  const conn = await findConnection(event);
  if (!conn) return { ok: false as const, reason: 'connection_not_found' };

  const shouldProcess = await checkAndRecordReceipt(db, conn.account_id, event);
  if (!shouldProcess) {
    return { ok: true as const, deduped: true };
  }

  if (event.kind === 'delivery' || event.kind === 'read') {
    const mids = event.deliveryMids ?? (event.mid ? [event.mid] : []);
    if (mids.length > 0) {
      await db
        .from('messages')
        .update({ status: event.kind === 'read' ? 'read' : 'delivered' })
        .eq('channel', event.channel)
        .in('message_id', mids);
    }
    return { ok: true as const, kind: event.kind };
  }

  if (event.kind === 'reaction') {
    if (event.mid) {
      const { data: msg } = await db
        .from('messages')
        .select('id, metadata')
        .eq('channel', event.channel)
        .eq('message_id', event.mid)
        .maybeSingle();
      if (msg) {
        const existingMeta =
          msg.metadata && typeof msg.metadata === 'object'
            ? (msg.metadata as Record<string, unknown>)
            : {};
        const metadata = {
          ...existingMeta,
          reaction: event.reaction,
          reaction_raw: event.raw,
        };
        await db.from('messages').update({ metadata }).eq('id', msg.id);
      }
    }
    return { ok: true as const, kind: 'reaction' };
  }

  if (event.kind === 'comment' && event.commentMeta) {
    const { contact } = await ensureContact(db, conn, event);
    const authorName = event.senderName || contact?.name || `${event.channel} user`;
    const commentText = event.text ?? '';
    const { data: commentRow } = await db
      .from('social_comments')
      .insert({
        account_id: conn.account_id,
        channel: event.channel,
        external_post_id: event.commentMeta.postId ?? null,
        external_comment_id: event.commentMeta.commentId,
        author_external_id: event.senderId,
        author_name: authorName,
        comment_text: commentText,
        status: 'open',
        contact_id: contact?.id ?? null,
      })
      .select('id')
      .single();

    let leadId: string | undefined;
    try {
      const leadRes = await captureLeadFromSocialComment({
        accountId: conn.account_id,
        userId: conn.user_id,
        channel: event.channel === 'facebook' ? 'facebook' : 'instagram',
        socialCommentId: commentRow?.id ? String(commentRow.id) : null,
        externalCommentId: event.commentMeta.commentId,
        externalPostId: event.commentMeta.postId ?? null,
        authorExternalId: event.senderId,
        authorName,
        commentText,
        contactId: contact?.id ?? null,
      });
      if (leadRes.lead?.id) leadId = String(leadRes.lead.id);
    } catch (err) {
      console.error(`[${event.channel}] comment lead capture failed:`, err);
    }

    return { ok: true as const, kind: 'comment', commentId: commentRow?.id, leadId };
  }

  if (event.kind === 'leadgen' && event.leadgenMeta) {
    const meta = event.leadgenMeta;
    const { contact } = await ensureContact(db, conn, event);
    const { data: existingLead } = await db
      .from('leads')
      .select('id')
      .eq('account_id', conn.account_id)
      .eq('external_event_id', meta.leadgenId)
      .limit(1);

    if (existingLead && existingLead.length > 0) {
      return { ok: true as const, deduped: true, kind: 'leadgen', leadId: existingLead[0].id };
    }

    const { data: createdLead } = await db
      .from('leads')
      .insert({
        account_id: conn.account_id,
        user_id: conn.user_id,
        contact_id: contact?.id ?? null,
        name: meta.fullName || contact?.name || 'Facebook Lead Ad',
        company: meta.company ?? null,
        email: meta.email ?? null,
        phone: meta.phone ?? null,
        source: 'facebook_lead_ad',
        source_platform: 'facebook',
        connected_account_id: conn.external_id,
        external_event_id: meta.leadgenId,
        enquiry_details: {
          form_id: meta.formId ?? null,
          ad_id: meta.adId ?? null,
          fields: meta.rawFields ?? {},
        },
        stage: 'new',
        score: meta.email && meta.phone ? 78 : 60,
        score_reasons: ['Captured from Facebook Lead Ads webhook'],
        qualification_summary: `Captured from Facebook Lead Ads form${meta.formId ? ` (${meta.formId})` : ''}.`,
        tags: ['Facebook Lead Ad'],
      })
      .select('id')
      .single();

    await db.from('notifications').insert({
      account_id: conn.account_id,
      user_id: conn.user_id,
      contact_id: contact?.id ?? null,
      type: 'conversation_assigned',
      title: 'New Facebook Lead Ad captured',
      body: `${meta.fullName || 'New prospect'} submitted a Facebook Lead Ad form`,
      read: false,
    });

    return { ok: true as const, kind: 'leadgen', leadId: createdLead?.id };
  }

  if (event.kind === 'unknown') return { ok: true as const, ignored: true };

  const { contact, wasCreated } = await ensureContact(db, conn, event);
  if (!contact) return { ok: false as const, reason: 'contact_create_failed' };
  const { conversationId, isFirstInbound, assignedAgentId } = await ensureConversation(
    db,
    conn,
    contact.id,
    event,
  );
  if (!conversationId) return { ok: false as const, reason: 'conversation_create_failed' };

  if (event.mid) {
    const { data: dup } = await db
      .from('messages')
      .select('id')
      .eq('conversation_id', conversationId)
      .eq('message_id', event.mid)
      .limit(1);
    if (dup && dup.length > 0) return { ok: true as const, deduped: true };
  }

  const isEcho = event.kind === 'echo';
  const senderType = isEcho ? 'agent' : 'customer';
  const contentType = event.contentType ?? 'text';
  const preview = event.text ?? (event.mediaUrl ? `[${contentType}]` : '[message]');
  const ts = event.timestamp ? new Date(event.timestamp).toISOString() : new Date().toISOString();

  const { data: insertedMsg } = await db
    .from('messages')
    .insert({
      account_id: conn.account_id,
      conversation_id: conversationId,
      contact_id: contact.id,
      channel: event.channel,
      channel_external_id: event.mid ?? null,
      sender_type: senderType,
      content_type: contentType,
      content_text: event.text ?? null,
      media_url: event.mediaUrl ?? null,
      message_id: event.mid ?? null,
      status: isEcho ? 'sent' : 'delivered',
      is_internal: false,
      created_at: ts,
    })
    .select('id')
    .maybeSingle();

  const convPatch: Record<string, unknown> = {
    last_message_text: preview,
    last_message_at: ts,
    updated_at: new Date().toISOString(),
  };

  if (!isEcho) {
    const { data: conv } = await db
      .from('conversations')
      .select('unread_count, status')
      .eq('id', conversationId)
      .maybeSingle();
    convPatch.unread_count = Number(conv?.unread_count ?? 0) + 1;
    convPatch.last_inbound_at = ts;
    if (conv?.status === 'closed') {
      convPatch.status = 'open';
      convPatch.closed_at = null;
    }
  } else {
    convPatch.last_reply_at = ts;
  }

  await db.from('conversations').update(convPatch).eq('id', conversationId);

  if (!isEcho) {
    const inboundText = (event.text ?? '').trim();

    if (assignedAgentId || conn.user_id) {
      await db.from('notifications').insert({
        account_id: conn.account_id,
        user_id: assignedAgentId || conn.user_id,
        contact_id: contact.id,
        conversation_id: conversationId,
        type: 'conversation_assigned',
        title: `New ${event.channel === 'instagram' ? 'Instagram DM' : 'Facebook Messenger'} message`,
        body: `${contact.name || 'Customer'}: ${preview.slice(0, 90)}`,
        read: false,
      });
    }

    if (inboundText) {
      await analyzeConversationAndStoreLeadSignal({
        accountId: conn.account_id,
        contactId: contact.id,
        conversationId,
        sourceMessageId: insertedMsg?.id ? String(insertedMsg.id) : null,
        fallbackText: inboundText,
        channel: event.channel,
        contactName: contact.name,
        createdBy: `system:${event.channel}-webhook`,
      }).catch((err) => console.error(`[${event.channel}] lead analyze failed:`, err));
    }

    const triggers: Array<
      'new_contact_created' | 'first_inbound_message' | 'new_message_received' | 'keyword_match'
    > = ['new_message_received', 'keyword_match'];
    if (isFirstInbound) triggers.unshift('first_inbound_message');
    if (wasCreated) triggers.unshift('new_contact_created');

    for (const triggerType of triggers) {
      await runAutomationsForTrigger({
        accountId: conn.account_id,
        triggerType,
        contactId: contact.id,
        context: {
          message_text: inboundText,
          conversation_id: conversationId,
          vars: { channel: event.channel },
        },
      }).catch((err) => console.error(`[${event.channel}] automation failed:`, err));
    }

    if (inboundText) {
      await dispatchInboundToAiReply({
        accountId: conn.account_id,
        conversationId,
        contactId: contact.id,
        configOwnerUserId: conn.user_id,
        inboundMessageId: event.mid ?? undefined,
      }).catch((err) => console.error(`[${event.channel}] ai auto-reply failed:`, err));
    }
  }

  return { ok: true as const, conversationId, kind: event.kind };
}