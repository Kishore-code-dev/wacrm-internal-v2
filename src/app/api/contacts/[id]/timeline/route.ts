import { NextResponse } from 'next/server';
import { getCurrentAccount, toErrorResponse } from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import { formatCurrency } from '@/lib/currency';

export interface TimelineEvent {
  id: string;
  kind: 'message' | 'lead' | 'deal' | 'task' | 'note' | 'comment' | 'merge';
  channel: string;
  title: string;
  body: string;
  timestamp: string;
  href?: string;
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const ctx = await getCurrentAccount();
    const { id: contactId } = await context.params;
    const db = supabaseAdmin();

    const { data: contact } = await db
      .from('contacts')
      .select('*')
      .eq('id', contactId)
      .eq('account_id', ctx.account.id)
      .maybeSingle();

    if (!contact) {
      return NextResponse.json({ error: 'Contact not found' }, { status: 404 });
    }

    const [convsRes, leadsRes, dealsRes, tasksRes, notesRes, commentsRes, mergesRes] =
      await Promise.all([
        db.from('conversations').select('id, channel, channel_external_id, channel_metadata, status, last_message_at').eq('account_id', ctx.account.id).eq('contact_id', contactId),
        db.from('leads').select('id, name, source, source_platform, stage, score, created_at').eq('account_id', ctx.account.id).eq('contact_id', contactId),
        db.from('deals').select('id, title, value, currency, status, created_at').eq('account_id', ctx.account.id).eq('contact_id', contactId),
        db.from('tasks').select('id, title, status, priority, due_at, created_at').eq('account_id', ctx.account.id).eq('contact_id', contactId),
        db.from('contact_notes').select('id, note_text, content, created_at').eq('contact_id', contactId),
        db.from('social_comments').select('id, channel, comment_text, status, created_at').eq('account_id', ctx.account.id).eq('contact_id', contactId),
        db.from('contact_merge_history').select('*').eq('account_id', ctx.account.id).eq('primary_contact_id', contactId),
      ]);

    const convs = convsRes.data ?? [];
    const convMap = new Map(convs.map((c) => [String(c.id), c]));
    const convIds = convs.map((c) => String(c.id));

    let messages: Array<Record<string, unknown>> = [];
    if (convIds.length > 0) {
      const { data: msgRows } = await db
        .from('messages')
        .select('id, conversation_id, channel, sender_type, content_type, content_text, is_internal, created_at')
        .in('conversation_id', convIds)
        .order('created_at', { ascending: false })
        .limit(40);
      messages = (msgRows ?? []) as Array<Record<string, unknown>>;
    }

    const events: TimelineEvent[] = [];

    for (const m of messages) {
      const conv = convMap.get(String(m.conversation_id));
      const isWidget =
        typeof conv?.channel_external_id === 'string' &&
        conv.channel_external_id.startsWith('website-widget-');
      const ch = isWidget ? 'website' : String(m.channel || conv?.channel || 'whatsapp');
      const label = m.is_internal
        ? 'Internal Team Note'
        : m.sender_type === 'customer'
          ? `Inbound ${ch} message`
          : `Outbound ${ch} reply`;
      events.push({
        id: `msg-${m.id}`,
        kind: 'message',
        channel: ch,
        title: label,
        body: String(m.content_text || `[${m.content_type}]`),
        timestamp: String(m.created_at),
        href: `/inbox?conversation=${m.conversation_id}`,
      });
    }

    for (const l of leadsRes.data ?? []) {
      events.push({
        id: `lead-${l.id}`,
        kind: 'lead',
        channel: String(l.source_platform || l.source || 'crm'),
        title: `Lead captured (${l.stage} · Score ${l.score})`,
        body: `Source: ${l.source_platform || l.source}`,
        timestamp: String(l.created_at),
        href: '/leads',
      });
    }

    for (const d of dealsRes.data ?? []) {
      events.push({
        id: `deal-${d.id}`,
        kind: 'deal',
        channel: 'sales',
        title: `Deal: ${d.title}`,
        body: `${formatCurrency(Number(d.value ?? 0), String((d as { currency?: string | null }).currency || 'INR'))} · ${d.status ?? 'open'}`,
        timestamp: String(d.created_at),
        href: '/pipelines',
      });
    }

    for (const t of tasksRes.data ?? []) {
      events.push({
        id: `task-${t.id}`,
        kind: 'task',
        channel: 'tasks',
        title: `Follow-up task (${t.status})`,
        body: String(t.title),
        timestamp: String(t.created_at),
        href: '/tasks',
      });
    }

    for (const n of notesRes.data ?? []) {
      events.push({
        id: `note-${n.id}`,
        kind: 'note',
        channel: 'crm',
        title: 'Contact Note',
        body: String(n.note_text || n.content || ''),
        timestamp: String(n.created_at),
      });
    }

    for (const c of commentsRes.data ?? []) {
      events.push({
        id: `cmt-${c.id}`,
        kind: 'comment',
        channel: String(c.channel),
        title: `${c.channel === 'instagram' ? 'Instagram' : 'Facebook'} Post Comment`,
        body: String(c.comment_text),
        timestamp: String(c.created_at),
        href: '/marketing',
      });
    }

    for (const mh of mergesRes.data ?? []) {
      const snap = (mh.merged_snapshot ?? {}) as Record<string, unknown>;
      events.push({
        id: `merge-${mh.id}`,
        kind: 'merge',
        channel: 'identity',
        title: `Merged duplicate profile (${String(snap.name || mh.merged_contact_id)})`,
        body: String(mh.reason || 'Identifier match'),
        timestamp: String(mh.created_at),
      });
    }

    events.sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));

    return NextResponse.json({
      events,
      conversations: convs,
      mergeHistory: mergesRes.data ?? [],
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
