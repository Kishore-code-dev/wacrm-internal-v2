import { supabaseAdmin } from '@/lib/flows/admin-client';
import { classifyLeadIntent } from './classify';
import { processLeadSignal } from './process';

export async function classifyAndStoreLeadSignal(args: {
  accountId: string;
  contactId?: string | null;
  conversationId?: string | null;
  sourceMessageId?: string | null;
  text: string;
  createdBy?: string;
}) {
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
