import type { SupabaseClient } from "@supabase/supabase-js";
import {
  CONVERSATION_SELECT,
  normalizeConversations,
} from "@/lib/inbox/conversations";
import { resolveDeepLinkTarget } from "@/lib/inbox/inbox-selection";
import type { Conversation, Message, Tag } from "@/types";

export interface InitialInboxData {
  conversations: Conversation[];
  tags: Tag[];
  whatsappConnected: boolean | null;
  initialConvId: string | null;
  initialContactId: string | null;
  initialPreloadConvId: string | null;
  initialMessages: Message[];
  defaultConvId: string | null;
  defaultMessages: Message[];
}

export async function loadInitialInboxData(
  supabase: SupabaseClient,
  initialConvId: string | null = null,
  initialContactId: string | null = null,
): Promise<InitialInboxData> {
  const [convsRes, tagsRes, waRes] = await Promise.all([
    supabase
      .from("conversations")
      .select(CONVERSATION_SELECT)
      .order("last_message_at", { ascending: false }),
    supabase.from("tags").select("*").order("name"),
    supabase.from("whatsapp_config").select("status").limit(1).maybeSingle(),
  ]);

  const conversations = normalizeConversations(convsRes.data ?? []);
  const tags = (tagsRes.data ?? []) as Tag[];
  const whatsappConnected =
    waRes.data && typeof waRes.data.status === "string"
      ? waRes.data.status === "connected"
      : null;

  const matchedConv = resolveDeepLinkTarget({
    conversations,
    convId: initialConvId,
    contactId: initialContactId,
  });

  const resolvedConvId = matchedConv?.id ?? initialConvId ?? null;
  const preloadConvId = resolvedConvId ?? conversations[0]?.id ?? null;

  let initialMessages: Message[] = [];
  if (preloadConvId) {
    const msgsRes = await supabase
      .from("messages")
      .select("*, reactions:message_reactions(*)")
      .eq("conversation_id", preloadConvId)
      .order("created_at", { ascending: true })
      .limit(50);
    initialMessages = (msgsRes.data ?? []) as Message[];
  }

  let defaultConvId: string | null = null;
  let defaultMessages: Message[] = [];
  if (!initialConvId && conversations.length > 0) {
    defaultConvId = conversations[0].id;
    const { data: defMsgs } = await supabase
      .from("messages")
      .select("*, reactions:message_reactions(*)")
      .eq("conversation_id", defaultConvId)
      .order("created_at", { ascending: true })
      .limit(50);
    defaultMessages = (defMsgs ?? []) as Message[];
  }

  return {
    conversations,
    tags,
    whatsappConnected,
    initialConvId: resolvedConvId,
    initialContactId,
    initialPreloadConvId: preloadConvId,
    initialMessages,
    defaultConvId,
    defaultMessages,
  };
}
