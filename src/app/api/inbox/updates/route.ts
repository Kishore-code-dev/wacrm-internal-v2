import { NextResponse } from 'next/server';
import { getCurrentAccount, toErrorResponse } from '@/lib/auth/account';
import { pickContactDisplayName } from '@/lib/notifications/browser-notify';
import { maybeSyncMetaConversationsForAccount } from '@/lib/channels/meta-sync';

const MAX_LOOKBACK_MS = 5 * 60 * 1000;
const DEFAULT_LOOKBACK_MS = 30 * 1000;

export async function GET(request: Request) {
  try {
    const { supabase, accountId } = await getCurrentAccount();
    await maybeSyncMetaConversationsForAccount(accountId, 20_000);
    const url = new URL(request.url);
    const rawSince = url.searchParams.get('since');

    const nowMs = Date.now();
    const minMs = nowMs - MAX_LOOKBACK_MS;
    let sinceMs = rawSince ? Date.parse(rawSince) : NaN;
    if (!Number.isFinite(sinceMs) || sinceMs > nowMs) {
      sinceMs = nowMs - DEFAULT_LOOKBACK_MS;
    }
    if (sinceMs < minMs) {
      sinceMs = minMs;
    }

    const sinceIso = new Date(sinceMs).toISOString();
    const serverNow = new Date(nowMs).toISOString();

    const [msgRes, notifRes, recentNotifRes, convUnreadRes] = await Promise.all([
      supabase
        .from('messages')
        .select(
          'id, conversation_id, channel, sender_type, content_type, content_text, created_at',
        )
        .eq('sender_type', 'customer')
        .gt('created_at', sinceIso)
        .order('created_at', { ascending: true })
        .limit(20),
      supabase
        .from('notifications')
        .select('*', { count: 'exact', head: true })
        .eq('account_id', accountId)
        .is('read_at', null),
      supabase
        .from('notifications')
        .select('id, title, body, type, read_at, conversation_id, contact_id, actor_user_id, created_at')
        .eq('account_id', accountId)
        .order('created_at', { ascending: false })
        .limit(6),
      supabase
        .from('conversations')
        .select('id, unread_count')
        .eq('account_id', accountId)
        .gt('unread_count', 0)
        .limit(100),
    ]);

    if (msgRes.error) {
      throw new Error(msgRes.error.message);
    }

    const rawMessages = (msgRes.data ?? []) as Array<{
      id: string;
      conversation_id: string;
      channel?: string | null;
      sender_type: string;
      content_type: string;
      content_text?: string | null;
      created_at: string;
    }>;

    const convIds = Array.from(
      new Set(rawMessages.map((m) => m.conversation_id).filter(Boolean)),
    );

    const contactByConv = new Map<string, string | null>();
    if (convIds.length > 0) {
      const { data: convRows } = await supabase
        .from('conversations')
        .select(
          'id, channel, contact:contacts(name, wa_username, ig_username, fb_profile_name, phone)',
        )
        .eq('account_id', accountId)
        .in('id', convIds);

      for (const row of (convRows ?? []) as Array<{
        id: string;
        channel?: string | null;
        contact?: {
          name?: string | null;
          wa_username?: string | null;
          ig_username?: string | null;
          fb_profile_name?: string | null;
          phone?: string | null;
        } | null;
      }>) {
        contactByConv.set(row.id, pickContactDisplayName(row.contact));
      }
    }

    const messages = rawMessages
      .filter((m) => contactByConv.has(m.conversation_id))
      .map((m) => ({
        ...m,
        channel: m.channel ?? 'whatsapp',
        contact_name: contactByConv.get(m.conversation_id) ?? null,
      }));

    const unreadConversations = (convUnreadRes.data ?? []).reduce(
      (sum: number, row: { unread_count?: number | null }) =>
        sum + Math.max(0, Number(row.unread_count ?? 0)),
      0,
    );

    return NextResponse.json({
      serverNow,
      unreadNotifications: notifRes.count ?? 0,
      unreadConversations,
      recentNotifications: recentNotifRes.data ?? [],
      messages,
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
