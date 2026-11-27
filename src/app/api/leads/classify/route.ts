import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { classifyAndStoreLeadSignal } from '@/lib/leads/store';

export async function POST(request: Request) {
  try {
    const ctx = await requireRole('agent');
    const body = await request.json().catch(() => null);
    const text = typeof body?.text === 'string' ? body.text : '';
    if (!text.trim()) return NextResponse.json({ error: 'text is required' }, { status: 400 });

    const row = await classifyAndStoreLeadSignal({
      accountId: ctx.account.id,
      contactId: typeof body?.contact_id === 'string' ? body.contact_id : null,
      conversationId: typeof body?.conversation_id === 'string' ? body.conversation_id : null,
      sourceMessageId: typeof body?.source_message_id === 'string' ? body.source_message_id : null,
      text,
      createdBy: ctx.userId,
    });
    return NextResponse.json({ data: row }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
