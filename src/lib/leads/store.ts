import { supabaseAdmin } from '@/lib/flows/admin-client';
import { classifyLeadIntent } from './classify';
import { analyzeConversationForLead, type AiLeadAnalysis } from './ai-analyze';
import { processLeadSignal } from './process';

export async function analyzeConversationAndStoreLeadSignal(args: {
  accountId: string;
  contactId?: string | null;
  conversationId?: string | null;
  sourceMessageId?: string | null;
  fallbackText?: string;
  channel?: string | null;
  contactName?: string | null;
  createdBy?: string;
}): Promise<{ row: Record<string, unknown>; analysis: AiLeadAnalysis }> {
  const db = supabaseAdmin();
  let turns: Array<{ sender_type: string; content_text?: string | null; created_at?: string }> = [];
  let channel = args.channel ?? null;
  let contactName = args.contactName ?? null;

  if (args.conversationId) {
    const { data: conv } = await db
      .from('conversations')
      .select('channel, contact:contacts(name)')
      .eq('id', args.conversationId)
      .eq('account_id', args.accountId)
      .maybeSingle();
    if (conv) {
      if (!channel && typeof conv.channel === 'string') channel = conv.channel;
      const c = conv.contact as { name?: string | null } | null;
      if (!contactName && c?.name) contactName = c.name;
    }

    const { data: msgRows } = await db
      .from('messages')
      .select('sender_type, content_text, created_at')
      .eq('conversation_id', args.conversationId)
      .order('created_at', { ascending: true })
      .limit(20);
    if (Array.isArray(msgRows) && msgRows.length > 0) {
      turns = msgRows.map((m) => ({
        sender_type: String(m.sender_type ?? 'customer'),
        content_text: typeof m.content_text === 'string' ? m.content_text : '',
        created_at: typeof m.created_at === 'string' ? m.created_at : undefined,
      }));
    }
  }

  if (turns.length === 0 && args.fallbackText?.trim()) {
    turns = [{ sender_type: 'customer', content_text: args.fallbackText.trim() }];
  }

  const analysis = await analyzeConversationForLead({
    accountId: args.accountId,
    messages: turns,
    channel,
    contactName,
  });

  const { data, error } = await db
    .from('lead_signals')
    .insert({
      account_id: args.accountId,
      contact_id: args.contactId ?? null,
      conversation_id: args.conversationId ?? null,
      source_message_id: args.sourceMessageId ?? null,
      intent: analysis.intent,
      score: analysis.score,
      confidence: analysis.confidence,
      status: analysis.score >= 65 ? 'qualified' : 'new',
      signals: [channel ?? 'whatsapp', analysis.intent, `urgency:${analysis.urgency}`],
      qualification: {
        reasons: analysis.buyingSignals,
        summary: analysis.summary,
        urgency: analysis.urgency,
        budget: analysis.budget,
        timeline: analysis.timeline,
        suggestedReply: analysis.suggestedReply,
        provider: analysis.provider,
        model: analysis.model,
        source: channel ?? 'whatsapp',
      },
      recommended_action: analysis.recommendedAction,
      created_by: args.createdBy ?? 'system',
    })
    .select('*')
    .single();
  if (error) throw new Error(error.message);

  try {
    await processLeadSignal({
      accountId: args.accountId,
      contactId: args.contactId,
      conversationId: args.conversationId,
      intent: analysis.intent,
      score: analysis.score,
    });
  } catch (err) {
    console.error('[leads] processLeadSignal failed:', err);
  }

  return { row: data as Record<string, unknown>, analysis };
}

export async function classifyAndStoreLeadSignal(args: {
  accountId: string;
  contactId?: string | null;
  conversationId?: string | null;
  sourceMessageId?: string | null;
  text: string;
  createdBy?: string;
}) {
  if (args.conversationId) {
    const { row } = await analyzeConversationAndStoreLeadSignal({
      accountId: args.accountId,
      contactId: args.contactId,
      conversationId: args.conversationId,
      sourceMessageId: args.sourceMessageId,
      fallbackText: args.text,
      createdBy: args.createdBy,
    });
    return row;
  }

  const c = classifyLeadIntent(args.text);
  const { data, error } = await supabaseAdmin()
    .from('lead_signals')
    .insert({
      account_id: args.accountId,
      contact_id: args.contactId ?? null,
      conversation_id: args.conversationId ?? null,
      source_message_id: args.sourceMessageId ?? null,
      intent: c.intent,
      score: c.score,
      confidence: c.confidence,
      qualification: { reasons: c.reasons },
      recommended_action: c.recommendedAction,
      created_by: args.createdBy ?? 'system',
    })
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  try {
    await processLeadSignal({
      accountId: args.accountId,
      contactId: args.contactId,
      conversationId: args.conversationId,
      intent: c.intent,
      score: c.score,
    });
  } catch (err) {
    console.error('[leads] processLeadSignal failed:', err);
  }
  return data;
}
