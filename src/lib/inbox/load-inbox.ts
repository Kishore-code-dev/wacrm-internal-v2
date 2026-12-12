import type { SupabaseClient } from "@supabase/supabase-js";
import {
  CONVERSATION_SELECT,
  normalizeConversations,
} from "@/lib/inbox/conversations";
import { resolveDeepLinkTarget } from "@/lib/inbox/inbox-selection";
import type { Conversation, Message, MessageReaction, Tag } from "@/types";

export interface InitialInboxData {
  conversations: Conversation[];
  tags: Tag[];
  whatsappConnected: boolean | null;
  initialConvId: string | null;
  initialContactId: string | null;
  initialPreloadConvId: string | null;
  initialMessages: Message[];
  initialReactions?: MessageReaction[];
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
  let initialReactions: MessageReaction[] = [];
  if (preloadConvId) {
    const [msgsRes, reactsRes] = await Promise.all([
      supabase
        .from("messages")
        .select("*")
        .eq("conversation_id", preloadConvId)
        .order("created_at", { ascending: true })
        .limit(50),
      supabase
        .from("message_reactions")
        .select("*")
        .eq("conversation_id", preloadConvId),
    ]);
    initialMessages = (msgsRes.data ?? []) as Message[];
    initialReactions = (reactsRes.data ?? []) as MessageReaction[];
  }

  let defaultConvId: string | null = null;
  let defaultMessages: Message[] = [];
  if (!initialConvId && conversations.length > 0) {
    defaultConvId = conversations[0].id;
    if (defaultConvId === preloadConvId) {
      defaultMessages = initialMessages;
    } else {
      const { data: defMsgs } = await supabase
        .from("messages")
        .select("*")
        .eq("conversation_id", defaultConvId)
        .order("created_at", { ascending: true })
        .limit(50);
      defaultMessages = (defMsgs ?? []) as Message[];
    }
  }

  return {
    conversations,
    tags,
    whatsappConnected,
    initialConvId: resolvedConvId,
    initialContactId,
    initialPreloadConvId: preloadConvId,
    initialMessages,
    initialReactions,
    defaultConvId,
    defaultMessages,
  };
}
