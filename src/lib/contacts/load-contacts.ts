import type { SupabaseClient } from "@supabase/supabase-js";
import type { Contact, Tag } from "@/types";

export interface ContactWithTags extends Contact {
  tags?: Tag[];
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
  const { data: contactTagsData } = await supabase
    .from("contact_tags")
    .select("contact_id, tag_id, tags(*)")
    .in("contact_id", contactIds);

  const tagsByContact: Record<string, Tag[]> = {};
  for (const ct of (contactTagsData ?? []) as unknown as Array<{
    contact_id: string;
    tag_id: string;
    tags?: Tag | Tag[] | null;
  }>) {
    if (!tagsByContact[ct.contact_id]) tagsByContact[ct.contact_id] = [];
    const joined = Array.isArray(ct.tags) ? ct.tags[0] : ct.tags;
    const resolved = joined ?? tagMap[ct.tag_id];
    if (resolved) tagsByContact[ct.contact_id].push(resolved);
  }

  const contacts: ContactWithTags[] = contactRows.map((c) => ({
    ...c,
    tags: tagsByContact[c.id] ?? [],
  }));

  return { contacts, totalCount, tags };
}
