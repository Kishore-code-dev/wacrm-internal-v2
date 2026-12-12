import type { SupabaseClient } from '@supabase/supabase-js';
import {
  buildSaasContextPrompt,
  classifyClientLifecycle,
  type LifecycleClassification,
} from '@/lib/contacts/lifecycle';
import { formatCurrency } from '@/lib/currency';

export interface SaasConversationContext {
  companyName: string;
  contactName: string | null;
  channel: string;
  lifecycle: LifecycleClassification;
  saasContext: string;
}

export async function loadSaasConversationContext(args: {
  db: SupabaseClient;
  accountId: string;
  conversationId?: string | null;
  contactId?: string | null;
  companyProfile?: string | null;
}): Promise<SaasConversationContext> {
  const { db, accountId, conversationId, companyProfile } = args;

  const [acctRes, convRes] = await Promise.all([
    db.from('accounts').select('name, default_currency').eq('id', accountId).maybeSingle(),
    conversationId
      ? db
          .from('conversations')
          .select('id, contact_id, channel')
          .eq('id', conversationId)
          .eq('account_id', accountId)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const companyName =
    typeof acctRes.data?.name === 'string' && acctRes.data.name.trim()
      ? acctRes.data.name.trim()
      : 'Our Company';
  const accountCurrency =
    typeof acctRes.data?.default_currency === 'string' && acctRes.data.default_currency.trim()
      ? acctRes.data.default_currency.trim()
      : 'INR';
  const channel =
    typeof convRes.data?.channel === 'string' && convRes.data.channel.trim()
      ? convRes.data.channel.trim()
      : 'whatsapp';
  const resolvedContactId =
    args.contactId ||
    (typeof convRes.data?.contact_id === 'string' ? convRes.data.contact_id : null);

  if (!resolvedContactId) {
    const lifecycle = classifyClientLifecycle({});
    return {
      companyName,
      contactName: null,
      channel,
      lifecycle,
      saasContext: buildSaasContextPrompt({
        companyName,
        companyProfile,
        channel,
        lifecycle,
      }),
    };
  }

  const [contactRes, contactTagsRes, dealsRes, convHistoryRes] = await Promise.all([
    db
      .from('contacts')
      .select('id, name, company, custom_fields, created_at')
      .eq('id', resolvedContactId)
      .eq('account_id', accountId)
      .maybeSingle(),
    db
      .from('contact_tags')
      .select('tags(name)')
      .eq('contact_id', resolvedContactId),
    db
      .from('deals')
      .select('status, title, value, currency, updated_at, created_at')
      .eq('account_id', accountId)
      .eq('contact_id', resolvedContactId)
      .order('updated_at', { ascending: false })
      .limit(5),
    db
      .from('conversations')
      .select('status, last_message_at')
      .eq('account_id', accountId)
      .eq('contact_id', resolvedContactId)
      .order('last_message_at', { ascending: false })
      .limit(5),
  ]);

  const contact = contactRes.data as {
    name?: string | null;
    company?: string | null;
    custom_fields?: Record<string, unknown> | null;
    created_at?: string | null;
  } | null;

  const tagNames = ((contactTagsRes.data ?? []) as Array<{ tags?: { name?: string } | Array<{ name?: string }> | null }>)
    .map((r) => (Array.isArray(r.tags) ? r.tags[0]?.name : r.tags?.name) ?? '')
    .filter(Boolean);

  const deals = (dealsRes.data ?? []) as Array<{
    status?: string | null;
    title?: string | null;
    value?: number | null;
    currency?: string | null;
    updated_at?: string | null;
    created_at?: string | null;
  }>;

  const convHistory = (convHistoryRes.data ?? []) as Array<{
    status?: string | null;
    last_message_at?: string | null;
  }>;

  const lifecycle = classifyClientLifecycle({
    customFields: contact?.custom_fields ?? null,
    tags: tagNames,
    deals,
    conversations: convHistory,
    createdAt: contact?.created_at ?? null,
  });

  const openOrRecentDeal = deals[0];
  const activeDealSummary = openOrRecentDeal?.title
    ? `${openOrRecentDeal.title} (${openOrRecentDeal.status ?? 'open'}${openOrRecentDeal.value ? `, ${formatCurrency(openOrRecentDeal.value, openOrRecentDeal.currency || accountCurrency)}` : ''})`
    : null;

  return {
    companyName,
    contactName: contact?.name ?? null,
    channel,
    lifecycle,
    saasContext: buildSaasContextPrompt({
      companyName,
      companyProfile,
      contactName: contact?.name ?? null,
      contactCompany: contact?.company ?? null,
      channel,
      lifecycle,
      tags: tagNames,
      activeDealSummary,
    }),
  };
}
