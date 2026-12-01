import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import { analyzeConversationAndStoreLeadSignal } from '@/lib/leads/store';

export async function POST(request: Request) {
  try {
    const ctx = await requireRole('agent');
    const body = await request.json().catch(() => null);
    const rawConvId = body?.conversation_id ?? body?.conversationId;
    const conversationId =
      typeof rawConvId === 'string' && rawConvId.trim()
        ? rawConvId.trim()
        : null;
    const rawContactId = body?.contact_id ?? body?.contactId;
    const contactIdParam =
      typeof rawContactId === 'string' && rawContactId.trim()
        ? rawContactId.trim()
        : null;
    const text = typeof body?.text === 'string' ? body.text.trim() : '';

    if (!conversationId && !text) {
      return NextResponse.json(
        { error: 'conversation_id or text is required' },
        { status: 400 },
      );
    }

    let contactId = contactIdParam;
    let channel: string | null = typeof body?.channel === 'string' ? body.channel : null;
    let contactName: string | null = null;

    if (conversationId) {
      const { data: conv, error: convErr } = await supabaseAdmin()
        .from('conversations')
        .select('id, contact_id, channel, channel_external_id, channel_metadata, contact:contacts(id, name)')
        .eq('id', conversationId)
        .eq('account_id', ctx.account.id)
        .maybeSingle();

      if (convErr || !conv) {
        return NextResponse.json({ error: 'Conversation not found' }, { status: 404 });
      }
      contactId = contactId || (conv.contact_id ? String(conv.contact_id) : null);
      const isWidget =
        (typeof conv.channel_external_id === 'string' &&
          conv.channel_external_id.startsWith('website-widget-')) ||
        Boolean((conv.channel_metadata as Record<string, unknown> | null)?.source === 'website_widget');
      channel = isWidget ? 'widget' : (typeof conv.channel === 'string' ? conv.channel : channel);
      const contactObj = conv.contact as { name?: string | null } | null;
      contactName = contactObj?.name ?? null;
    }

    const { row, analysis } = await analyzeConversationAndStoreLeadSignal({
      accountId: ctx.account.id,
      contactId,
      conversationId,
      fallbackText: text,
      channel,
      contactName,
      createdBy: ctx.userId,
    });

    return NextResponse.json({ data: row, analysis }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
