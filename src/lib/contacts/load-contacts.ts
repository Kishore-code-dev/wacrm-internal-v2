import type { SupabaseClient } from "@supabase/supabase-js";
import type { Contact, Tag } from "@/types";
import {
  classifyClientLifecycle,
  type LifecycleClassification,
} from "./lifecycle";

export interface ContactWithTags extends Contact {
  tags?: Tag[];
  lifecycle?: LifecycleClassification;
}

export interface InitialContactsData {
  contacts: ContactWithTags[];
  totalCount: number;
  tags: Tag[];
}

export async function loadInitialContactsData(
  supabase: SupabaseClient,
  pageSize = 25,
): Promise<InitialContactsData> {
  const [contactsRes, tagsRes] = await Promise.all([
    supabase
      .from("contacts")
      .select("*", { count: "exact" })
      .order("created_at", { ascending: false })
      .range(0, pageSize - 1),
    supabase.from("tags").select("*"),
  ]);

  const contactRows = (contactsRes.data ?? []) as Contact[];
  const totalCount = contactsRes.count ?? contactRows.length;
  const tags = (tagsRes.data ?? []) as Tag[];

  if (contactRows.length === 0) {
    return { contacts: [], totalCount, tags };
  }

  const tagMap: Record<string, Tag> = {};
  for (const tg of tags) {
    tagMap[tg.id] = tg;
  }

  const contactIds = contactRows.map((c) => c.id);
  const [contactTagsRes, dealsRes, convsRes] = await Promise.all([
    supabase
      .from("contact_tags")
      .select("contact_id, tag_id, tags(*)")
      .in("contact_id", contactIds),
    supabase
      .from("deals")
      .select("contact_id, status, updated_at, created_at")
      .in("contact_id", contactIds),
    supabase
      .from("conversations")
      .select("contact_id, status, last_message_at")
      .in("contact_id", contactIds),
  ]);

  const tagsByContact: Record<string, Tag[]> = {};
  for (const ct of (contactTagsRes.data ?? []) as unknown as Array<{
    contact_id: string;
    tag_id: string;
    tags?: Tag | Tag[] | null;
  }>) {
    if (!tagsByContact[ct.contact_id]) tagsByContact[ct.contact_id] = [];
    const joined = Array.isArray(ct.tags) ? ct.tags[0] : ct.tags;
    const resolved = joined ?? tagMap[ct.tag_id];
    if (resolved) tagsByContact[ct.contact_id].push(resolved);
  }

  const dealsByContact: Record<string, Array<{ status?: string | null; updated_at?: string | null; created_at?: string | null }>> = {};
  for (const d of (dealsRes.data ?? []) as Array<{ contact_id: string; status?: string | null; updated_at?: string | null; created_at?: string | null }>) {
    if (!d.contact_id) continue;
    if (!dealsByContact[d.contact_id]) dealsByContact[d.contact_id] = [];
    dealsByContact[d.contact_id].push(d);
  }

  const convsByContact: Record<string, Array<{ status?: string | null; last_message_at?: string | null }>> = {};
  for (const cv of (convsRes.data ?? []) as Array<{ contact_id: string; status?: string | null; last_message_at?: string | null }>) {
    if (!cv.contact_id) continue;
    if (!convsByContact[cv.contact_id]) convsByContact[cv.contact_id] = [];
    convsByContact[cv.contact_id].push(cv);
  }

  const contacts: ContactWithTags[] = contactRows.map((c) => {
    const contactTags = tagsByContact[c.id] ?? [];
    return {
      ...c,
      tags: contactTags,
      lifecycle: classifyClientLifecycle({
        customFields:
          (c as Contact & { custom_fields?: Record<string, unknown> | null }).custom_fields ?? null,
        tags: contactTags,
        deals: dealsByContact[c.id] ?? [],
        conversations: convsByContact[c.id] ?? [],
        createdAt: c.created_at,
      }),
    };
  });

  return { contacts, totalCount, tags };
}
