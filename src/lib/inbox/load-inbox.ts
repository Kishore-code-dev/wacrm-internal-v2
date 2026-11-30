import type { SupabaseClient } from "@supabase/supabase-js";
import {
  CONVERSATION_SELECT,
  normalizeConversations,
} from "@/lib/inbox/conversations";
import type { Conversation, Message, Tag } from "@/types";

export interface InitialInboxData {
  conversations: Conversation[];
  tags: Tag[];
  whatsappConnected: boolean | null;
  initialConvId: string | null;
  initialMessages: Message[];
}

export async function loadInitialInboxData(
  supabase: SupabaseClient,
  initialConvId: string | null = null,
): Promise<InitialInboxData> {
  const [convsRes, tagsRes, waRes, msgsRes] = await Promise.all([
    supabase
      .from("conversations")
      .select(CONVERSATION_SELECT)
      .order("last_message_at", { ascending: false }),
    supabase.from("tags").select("*").order("name"),
    supabase.from("whatsapp_config").select("status").limit(1).maybeSingle(),
    initialConvId
      ? supabase
          .from("messages")
          .select("*, reactions:message_reactions(*)")
          .eq("conversation_id", initialConvId)
          .order("created_at", { ascending: true })
          .limit(50)
      : Promise.resolve({ data: null }),
  ]);

  const conversations = normalizeConversations(convsRes.data ?? []);
  const tags = (tagsRes.data ?? []) as Tag[];
  const whatsappConnected =
    waRes.data && typeof waRes.data.status === "string"
      ? waRes.data.status === "connected"
      : null;
  const initialMessages = (msgsRes.data ?? []) as Message[];

  return {
    conversations,
    tags,
    whatsappConnected,
    initialConvId,
    initialMessages,
  };
}
