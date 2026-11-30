import { supabaseAdmin } from '@/lib/flows/admin-client';
import { isDummySupabaseEnv } from '@/lib/supabase/dummy-fetch';
import { decrypt } from '@/lib/whatsapp/encryption';

export async function sendMetaChannelMessage(args: {
  accountId: string;
  channel: 'instagram' | 'facebook';
  recipientId: string;
  type: 'text' | 'image';
  text?: string | null;
  mediaUrl?: string | null;
}) {
  if (isDummySupabaseEnv()) {
    return {
      externalMessageId: `local.${args.channel}.${Date.now()}`,
      raw: { local: true, channel: args.channel, recipientId: args.recipientId },
    };
  }

  const db = supabaseAdmin();
  const { data: conn, error } = await db
    .from('channel_connections')
    .select('id, access_token_encrypted, status')
    .eq('account_id', args.accountId)
    .eq('channel', args.channel)
    .eq('status', 'connected')
    .limit(1)
    .maybeSingle();
  if (error || !conn?.access_token_encrypted) throw new Error(`${args.channel} connection not configured`);
  const accessToken = decrypt(conn.access_token_encrypted);
  const version = process.env.META_GRAPH_API_VERSION || 'v21.0';
  const url = `https://graph.facebook.com/${version}/me/messages`;
  const message =
    args.type === 'image'
      ? { attachment: { type: 'image', payload: { url: args.mediaUrl, is_reusable: true } } }
      : { text: args.text ?? '' };
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
    body: JSON.stringify({ messaging_type: 'RESPONSE', recipient: { id: args.recipientId }, message }),
  });
  const json = (await res.json().catch(() => ({}))) as {
    message_id?: string;
    message?: { mid?: string };
    error?: { message?: string };
  };
  if (!res.ok) throw new Error(json?.error?.message || `Meta send failed (${res.status})`);
  return { externalMessageId: json?.message_id || json?.message?.mid || '', raw: json };
}

export async function sendMetaChannelText(args: {
  accountId: string;
  channel: 'instagram' | 'facebook';
  recipientId: string;
  text: string;
}) {
  return sendMetaChannelMessage({ ...args, type: 'text' });
}
