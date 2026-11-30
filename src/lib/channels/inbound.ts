import { supabaseAdmin } from '@/lib/flows/admin-client';
import type { NormalizedMetaInbound } from './meta-webhook';

interface ChannelConnRow {
  id: string;
  account_id: string;
  user_id: string;
  channel: string;
  external_id: string | null;
  status: string;
}

async function findConnection(event: NormalizedMetaInbound): Promise<ChannelConnRow | null> {
  const db = supabaseAdmin();
  const { data } = await db
    .from('channel_connections')
    .select('id, account_id, user_id, channel, external_id, status')
    .eq('channel', event.channel)
    .eq('status', 'connected')
    .eq('external_id', event.externalId ?? '')
    .maybeSingle();
  return (data as ChannelConnRow | null) ?? null;
}

async function ensureContact(
  db: ReturnType<typeof supabaseAdmin>,
  conn: ChannelConnRow,
  event: NormalizedMetaInbound,
) {
  const contactIdField = event.channel === 'instagram' ? 'ig_user_id' : 'fb_user_id';
  const { data: existingContacts } = await db
    .from('contacts')
    .select('id, name, phone')
    .eq('account_id', conn.account_id)
    .eq(contactIdField, event.senderId)
    .limit(1);
  let contact = existingContacts?.[0] as { id: string; name: string | null; phone: string } | undefined;
  if (!contact) {
    const insert: Record<string, unknown> = {
      account_id: conn.account_id,
      user_id: conn.user_id,
      phone: '',
      name: `${event.channel} user ${event.senderId.slice(-6)}`,
      primary_channel: event.channel,
      [contactIdField]: event.senderId,
    };
    const { data: created } = await db
      .from('contacts')
      .insert(insert)
      .select('id, name, phone')
      .single();
    contact = created as { id: string; name: string | null; phone: string } | undefined;
  }
  return { contact, contactIdField };
}

async function ensureConversation(
  db: ReturnType<typeof supabaseAdmin>,
  conn: ChannelConnRow,
  contactId: string,
  event: NormalizedMetaInbound,
) {
  const { data: existingConvs } = await db
    .from('conversations')
    .select('id')
    .eq('account_id', conn.account_id)
    .eq('contact_id', contactId)
    .eq('channel', event.channel)
    .order('created_at', { ascending: true })
    .limit(1);
  let conversationId = existingConvs?.[0]?.id as string | undefined;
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
        last_message_text: event.text ?? null,
        last_message_at: event.timestamp
          ? new Date(event.timestamp).toISOString()
          : new Date().toISOString(),
        unread_count: 0,
      })
      .select('id')
      .single();
    conversationId = conv?.id as string | undefined;
  }
  return conversationId;
}

export async function processNormalizedMetaInbound(event: NormalizedMetaInbound) {
  const db = supabaseAdmin();
  const conn = await findConnection(event);
  if (!conn) return { ok: false as const, reason: 'connection_not_found' };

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

  if (event.kind === 'unknown') return { ok: true as const, ignored: true };

  const { contact } = await ensureContact(db, conn, event);
  if (!contact) return { ok: false as const, reason: 'contact_create_failed' };
  const conversationId = await ensureConversation(db, conn, contact.id, event);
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

  await db.from('messages').insert({
    conversation_id: conversationId,
    channel: event.channel,
    channel_external_id: event.mid ?? null,
    sender_type: senderType,
    content_type: contentType,
    content_text: event.text ?? null,
    media_url: event.mediaUrl ?? null,
    message_id: event.mid ?? null,
    status: isEcho ? 'sent' : 'delivered',
    created_at: ts,
  });

  const convPatch: Record<string, unknown> = {
    last_message_text: preview,
    last_message_at: ts,
    updated_at: new Date().toISOString(),
  };
  if (!isEcho) {
    const { data: conv } = await db
      .from('conversations')
      .select('unread_count')
      .eq('id', conversationId)
      .maybeSingle();
    convPatch.unread_count = (Number(conv?.unread_count ?? 0)) + 1;
  }
  await db.from('conversations').update(convPatch).eq('id', conversationId);

  return { ok: true as const, conversationId, kind: event.kind };
}