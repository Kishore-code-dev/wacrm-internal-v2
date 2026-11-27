import { supabaseAdmin } from '@/lib/flows/admin-client';
import type { NormalizedMetaInbound } from './meta-webhook';

async function findConnection(event: NormalizedMetaInbound) {
  const db = supabaseAdmin();
  // Try exact external id first, then fallback to any connected connection for channel in same account-less lookup by external id is unreliable.
  const { data } = await db
    .from('channel_connections')
    .select('id, account_id, user_id, channel, external_id, status')
    .eq('channel', event.channel)
    .eq('status', 'connected')
    .eq('external_id', event.externalId ?? '')
    .maybeSingle();
  return data ?? null;
}

async function ensureContact(db: ReturnType<typeof supabaseAdmin>, conn: any, event: NormalizedMetaInbound) {
  const contactIdField = event.channel === 'instagram' ? 'ig_user_id' : 'fb_user_id';
  const { data: existingContacts } = await db
    .from('contacts')
    .select('id, name, phone')
    .eq('account_id', conn.account_id)
    .eq(contactIdField, event.senderId)
    .limit(1);
  let contact = existingContacts?.[0];
  if (!contact) {
    const insert: any = {
      account_id: conn.account_id,
      user_id: conn.user_id,
      phone: '',
      name: `${event.channel} user ${event.senderId.slice(-6)}`,
      primary_channel: event.channel,
    };
    insert[contactIdField] = event.senderId;
    const { data: created } = await db.from('contacts').insert(insert).select('id, name, phone').single();
    contact = created as any;
  }
  return { contact, contactIdField };
}

async function ensureConversation(db: ReturnType<typeof supabaseAdmin>, conn: any, contactId: string, event: NormalizedMetaInbound) {
  const { data: existingConvs } = await db
    .from('conversations')
    .select('id')
    .eq('account_id', conn.account_id)
    .eq('contact_id', contactId)
    .eq('channel', event.channel)
    .order('created_at', { ascending: true })
    .limit(1);
  let conversationId = existingConvs?.[0]?.id;
  if (!conversationId) {
    const { data: conv } = await db.from('conversations').insert({
      account_id: conn.account_id,
      user_id: conn.user_id,
      contact_id: contactId,
      channel: event.channel,
      channel_external_id: event.senderId,
      status: 'open',
      last_message_text: event.text ?? null,
      last_message_at: event.timestamp ? new Date(event.timestamp).toISOString() : new Date().toISOString(),
      unread_count: 0,
    }).select('id').single();
    conversationId = conv?.id;
  }
  return conversationId as string | undefined;
}

export async function processNormalizedMetaInbound(event: NormalizedMetaInbound) {
  const db = supabaseAdmin();
  const conn = await findConnection(event);
  if (!conn) return { ok: false as const, reason: 'connection_not_found' };

  // Status events: delivery/read
  if (event.kind === 'delivery' || event.kind === 'read') {
    const mids = event.deliveryMids ?? (event.mid ? [event.mid] : []);
    if (mids.length > 0) {
      await db.from('messages')
        .update({ status: event.kind === 'read' ? 'read' : 'delivered' })
        .eq('channel', event.channel)
        .in('message_id', mids);
    }
    return { ok: true as const, kind: event.kind };
  }

  // Reaction: best-effort store as message metadata update (no dedicated table in this foundation)
  if (event.kind === 'reaction') {
    if (event.mid) {
      const { data: msg } = await db.from('messages').select('id, metadata').eq('channel', event.channel).eq('message_id', event.mid).maybeSingle();
      if (msg) {
        const metadata = { ...(msg.metadata as any ?? {}), reaction: event.reaction, reaction_raw: event.raw };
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
    const { data: dup } = await db.from('messages').select('id').eq('conversation_id', conversationId).eq('message_id', event.mid).limit(1);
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

  const convPatch: any = {
    last_message_text: preview,
    last_message_at: ts,
    updated_at: new Date().toISOString(),
  };
  if (!isEcho) {
    // increment unread via raw SQL would be better; simple read-modify-write is acceptable for foundation
    const { data: conv } = await db.from('conversations').select('unread_count').eq('id', conversationId).maybeSingle();
    convPatch.unread_count = (conv?.unread_count ?? 0) + 1;
  }
  await db.from('conversations').update(convPatch).eq('id', conversationId);

  return { ok: true as const, conversationId, kind: event.kind };
}