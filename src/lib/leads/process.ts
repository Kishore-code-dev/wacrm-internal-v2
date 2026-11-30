import { supabaseAdmin } from '@/lib/flows/admin-client';

const INTENT_TAG: Record<string, string> = {
  pricing: 'lead:pricing',
  demo: 'lead:demo',
  purchase: 'lead:purchase',
  partnership: 'lead:partnership',
  support: 'intent:support',
  unsubscribe: 'intent:unsubscribe',
};

export async function processLeadSignal(args: {
  accountId: string;
  contactId?: string | null;
  conversationId?: string | null;
  intent: string;
  score: number;
}) {
  if (!args.contactId) return;
  const db = supabaseAdmin();
  const tagName = INTENT_TAG[args.intent];
  if (tagName) {
    const { data: existingTag } = await db.from('tags').select('id').eq('account_id', args.accountId).eq('name', tagName).maybeSingle();
    let tagId = existingTag?.id;
    if (!tagId) {
      const { data: created } = await db.from('tags').insert({ account_id: args.accountId, name: tagName, color: '#22c55e' }).select('id').maybeSingle();
      tagId = created?.id;
    }
    if (tagId) {
      await db.from('contact_tags').upsert({ contact_id: args.contactId, tag_id: tagId }, { onConflict: 'contact_id,tag_id' });
    }
  }

  // Simple deal creation for high-intent leads
  if (['pricing', 'demo', 'purchase'].includes(args.intent) && args.score >= 60) {
    const { data: pipelines } = await db.from('pipelines').select('id, pipeline_stages(id, position)').eq('account_id', args.accountId).limit(1);
    const pipeline = pipelines?.[0] as
      | { id: string; pipeline_stages?: Array<{ id: string; position?: number | null }> }
      | undefined;
    const firstStage = pipeline?.pipeline_stages?.sort((a, b) => (a.position ?? 0) - (b.position ?? 0))[0];
    if (pipeline && firstStage) {
      const { data: existingDeal } = await db.from('deals').select('id').eq('account_id', args.accountId).eq('contact_id', args.contactId).neq('status', 'lost').limit(1).maybeSingle();
      if (!existingDeal) {
        await db.from('deals').insert({
          account_id: args.accountId,
          pipeline_id: pipeline.id,
          stage_id: firstStage.id,
          contact_id: args.contactId,
          conversation_id: args.conversationId ?? null,
          title: `Inbound ${args.intent} lead`,
          status: 'open',
          value: 0,
        });
      }
    }
  }
}
