import type { Conversation } from "@/types";

export interface DeepLinkLookupInput {
  conversations: Conversation[];
  convId?: string | null;
  contactId?: string | null;
}

function timestampOf(conv: Conversation): number {
  const raw = conv.last_message_at || conv.updated_at || conv.created_at;
  const ms = raw ? Date.parse(raw) : 0;
  return Number.isFinite(ms) ? ms : 0;
}

/**
 * Resolves an inbox deep-link target from URL parameters (`?c=` / `?conversationId=`
 * or `?contactId=`). Explicit conversation IDs win; otherwise we pick the most
 * recently active conversation belonging to `contactId`.
 */
export function resolveDeepLinkTarget({
  conversations,
  convId,
  contactId,
}: DeepLinkLookupInput): Conversation | null {
  const trimmedConvId = convId?.trim();
  if (trimmedConvId) {
    const byId = conversations.find((c) => c.id === trimmedConvId);
    if (byId) return byId;
  }

  const trimmedContactId = contactId?.trim();
  if (trimmedContactId) {
    const matches = conversations.filter(
      (c) => c.contact_id === trimmedContactId
    );
    if (matches.length > 0) {
      return matches
        .slice()
        .sort((a, b) => timestampOf(b) - timestampOf(a))[0];
    }
  }

  return null;
}

/**
 * Picks which conversation should be open on desktop mount when no deep-link
 * matched yet (falling back to the top thread only on lg+ viewports so mobile
 * keeps showing the full conversation list first).
 */
export function pickInitialDesktopConversation({
  conversations,
  target,
  isDesktop,
}: {
  conversations: Conversation[];
  target: Conversation | null;
  isDesktop: boolean;
}): Conversation | null {
  if (target) return target;
  if (isDesktop && conversations.length > 0) return conversations[0];
  return null;
}

export function buildInboxThreadUrl(convId: string): string {
  return `/inbox?c=${encodeURIComponent(convId)}`;
}
