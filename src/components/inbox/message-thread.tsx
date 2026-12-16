"use client";

import { useState, useEffect, useLayoutEffect, useCallback, useRef, useMemo } from "react";
import { createClient } from "@/lib/supabase/client";
import { createRequestTracker } from "@/lib/api/client";
import { useAuth } from "@/hooks/use-auth";
import { usePresence } from "@/hooks/use-presence";
import { PresenceDot } from "@/components/presence/presence-dot";
import { presenceLabel } from "@/lib/presence";
import { cn } from "@/lib/utils";
import type {
  Conversation,
  Message,
  MessageReaction,
  Contact,
  ConversationStatus,
  ConversationPriority,
  MessageTemplate,
  Profile,
  InteractiveMessagePayload,
  ChannelConnection,
} from "@/types";
import {
  MessageSquare,
  ChevronDown,
  UserPlus,
  Check,
  Clock,
  ArrowLeft,
  RefreshCw,
  PanelRightOpen,
  PanelRightClose,
  MessageSquarePlus,
  Flag,
  MoreHorizontal,
  MailCheck,
  Archive,
  AlertCircle,
} from "lucide-react";
import { format, isToday, isYesterday } from "date-fns";
import { useLocale, useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ScrollArea } from "@/components/ui/scroll-area";
import { MessageBubble } from "./message-bubble";
import { MessageActions } from "./message-actions";
import { MediaLightbox } from "./media-lightbox";
import { collectMediaGallery } from "@/lib/media/gallery";
import {
  MessageComposer,
  CHAT_MEDIA_BUCKET,
  type SendMediaPayload,
} from "./message-composer";
import { deleteAccountMedia } from "@/lib/storage/upload-media";
import { TemplatePicker } from "./template-picker";
import { AiThreadBanner } from "./ai-thread-banner";
import { buildReplyPreview } from "./reply-quote";
import {
  renderTemplateBody,
  templateHeaderMediaUrl,
} from "@/lib/whatsapp/template-body";
import {
  matchMessageTemplate,
  templateNamesInMessages,
} from "@/lib/whatsapp/template-message-view";
import { contactHandle } from "@/lib/whatsapp/wa-identity";
import { resolveAssignmentResult } from "@/lib/inbox/assignment";
import {
  businessReactionOn,
  withBusinessReaction,
} from "@/lib/inbox/business-reaction";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  confirmedSendUpdate,
  isTempMessage,
  newTempMessageId,
} from "@/lib/inbox/optimistic-messages";
import {
  evaluateComposerSession,
  getChannelCapabilities,
  getChannelDisplayLabel,
  isWidgetConversation,
} from "@/lib/inbox/composer-policy";
import { ChannelBadge } from "./channel-badge";

const MESSAGE_PAGE_SIZE = 200;

interface ReplyDraft {
  id: string;
  authorLabel: string;
  preview: string;
}

interface MessageThreadProps {
  conversation: Conversation | null;
  contact: Contact | null;
  messages: Message[];
  onMessagesLoaded: (messages: Message[], conversationId: string) => void;
  onOlderMessagesLoaded?: (messages: Message[]) => void;
  onNewMessage: (message: Message) => void;
  onUpdateMessage: (id: string, updates: Partial<Message>) => void;
  onStatusChange: (conversationId: string, status: ConversationStatus) => void;
  onAssignChange: (
    conversationId: string,
    assignedAgentId: string | null,
  ) => void;
  onPriorityChange?: (conversationId: string, priority: ConversationPriority) => void;
  onMarkUnread?: (conversationId: string) => void;
  onArchiveConversation?: (conversationId: string) => void;
  channelConnections?: ChannelConnection[];
  /**
   * On mobile, the thread is shown full-screen with the conversation list
   * hidden. This callback lets the page deselect the active conversation
   * and reveal the list again. Rendered as a back-arrow in the header on
   * mobile only.
   */
  onBack?: () => void;
  /**
   * Increment to force the messages + reactions fetch effects to refire.
   * Parent bumps this on realtime reconnect / tab visibility → visible
   * so the open thread catches up on any events sent while the WS was
   * disconnected or the tab was throttled. Optional so existing callers
   * keep working.
   */
  resyncToken?: number;
  /**
   * Fired by the manual-refresh button in the thread header. The parent
   * typically bumps the same `resyncToken` it controls — this gives the
   * user a way to force a refetch when they suspect realtime missed an
   * event (or they're impatient). Optional so existing callers keep
   * working; the button is only rendered when this is provided.
   */
  onRefresh?: () => void;
  /**
   * Desktop-only contact-panel toggle. The page owns the open/closed
   * state (it's the one that renders the sidebar), so the thread just
   * reflects it and asks the page to flip it. Both optional so existing
   * callers keep working; the toggle button only renders when
   * `onToggleContactPanel` is wired up.
   */
  contactPanelOpen?: boolean;
  onToggleContactPanel?: () => void;
  externalDraft?: { text: string; key: number } | null;
  initialPreloadConvId?: string | null;
  initialReactions?: MessageReaction[];
}

function formatDateSeparator(dateStr: string, t: ReturnType<typeof useTranslations>, locale: string): string {
  const date = new Date(dateStr);
  if (isToday(date)) return t("today");
  if (isYesterday(date)) return t("yesterday");
  return date.toLocaleDateString(locale, { month: "long", day: "numeric", year: "numeric" });
}

function groupMessagesByDate(messages: Message[]) {
  const groups: { date: string; messages: Message[] }[] = [];
  let currentDate = "";

  for (const msg of messages) {
    const day = format(new Date(msg.created_at), "yyyy-MM-dd");
    if (day !== currentDate) {
      currentDate = day;
      groups.push({ date: msg.created_at, messages: [msg] });
    } else {
      groups[groups.length - 1].messages.push(msg);
    }
  }

  return groups;
}

const STATUS_OPTIONS: { label: string; value: ConversationStatus; color: string }[] = [
  { label: "Open", value: "open", color: "text-primary" },
  { label: "Pending", value: "pending", color: "text-amber-400" },
  { label: "Closed", value: "closed", color: "text-muted-foreground" },
];

/**
 * WhatsApp-style doodle background applied to the chat area (both the
 * active thread and the empty state). The SVG tile lives at
 * `/public/inbox-doodle.svg`; the slate-950 colour sits underneath so
 * the doodles read as a subtle pattern rather than a stark grid.
 *
 * Defined once at module scope so the two render paths can't drift —
 * if we ever switch the asset, both spots update together.
 */
const DOODLE_BG_CLASSES =
  "bg-slate-950/35 in-data-[mode=light]:bg-muted/40 bg-[url('/inbox-doodle.svg')] bg-repeat";

export function MessageThread({
  conversation,
  contact,
  messages,
  onMessagesLoaded,
  onOlderMessagesLoaded,
  onNewMessage,
  onUpdateMessage,
  onStatusChange,
  onAssignChange,
  onPriorityChange,
  onMarkUnread,
  onArchiveConversation,
  channelConnections = [],
  onBack,
  resyncToken = 0,
  onRefresh,
  contactPanelOpen,
  onToggleContactPanel,
  externalDraft,
  initialPreloadConvId,
  initialReactions,
}: MessageThreadProps) {
  const t = useTranslations("Inbox.messageThread");
  const locale = useLocale();
  const tTimer = useTranslations("Inbox.sessionTimer");
  const tQuote = useTranslations("Inbox.replyQuote");

  const { user } = useAuth();
  const { getPresence, getRow, now } = usePresence();
  const [loading, setLoading] = useState(false);
  const [messagesError, setMessagesError] = useState<string | null>(null);
  const [archiveConfirmOpen, setArchiveConfirmOpen] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const scrollAnchorRef = useRef<{ scrollHeight: number; scrollTop: number } | null>(null);
  const scrollPosMapRef = useRef<Map<string, number>>(new Map());
  const prevConvIdRef = useRef<string | undefined>(undefined);
  const messageTrackerRef = useRef(createRequestTracker());
  const [olderPages, setOlderPages] = useState<{
    conversationId: string;
    hasOlder: boolean;
  } | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [templateModalOpen, setTemplateModalOpen] = useState(false);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [profilesVersion, setProfilesVersion] = useState(0);
  const [reactions, setReactions] = useState<MessageReaction[]>([]);
  const [sentTemplates, setSentTemplates] = useState<MessageTemplate[]>([]);
  const sentTemplateNames = useMemo(
    () => templateNamesInMessages(messages).join("\n"),
    [messages],
  );
  useEffect(() => {
    if (!sentTemplateNames) return;

    const supabase = createClient();
    let cancelled = false;

    (async () => {
      const { data, error } = await supabase
        .from("message_templates")
        .select("*")
        .in("name", sentTemplateNames.split("\n"));

      if (cancelled) return;
      if (error) {
        console.error("Failed to fetch sent templates:", error);
        return;
      }
      setSentTemplates((data as MessageTemplate[]) ?? []);
    })();

    return () => {
      cancelled = true;
    };
  }, [sentTemplateNames]);
  // Purely visual spin state for the manual-refresh button. The actual
  // refetch is fire-and-forget through `onRefresh` (which bumps the
  // parent's resyncToken); the 700ms spin is just feedback so the click
  // doesn't feel like a no-op. Cleared via the timer ref on unmount.
  const [isRefreshing, setIsRefreshing] = useState(false);
  const refreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    return () => {
      if (refreshTimerRef.current !== null) {
        clearTimeout(refreshTimerRef.current);
      }
    };
  }, []);
  const handleRefreshClick = useCallback(() => {
    if (isRefreshing || !onRefresh) return;
    setIsRefreshing(true);
    onRefresh();
    refreshTimerRef.current = setTimeout(() => {
      setIsRefreshing(false);
      refreshTimerRef.current = null;
    }, 700);
  }, [isRefreshing, onRefresh]);
  const [replyTo, setReplyTo] = useState<ReplyDraft | null>(null);
  // Which attachment the media viewer is showing. Lives here rather than in
  // the bubble so the viewer can page through every image/video in the
  // thread (issue #373). Paired with the conversation it belongs to and read
  // back through that check below, so switching threads closes the viewer
  // without an effect racing the messages refetch.
  const [openMedia, setOpenMedia] = useState<{
    conversationId: string;
    messageId: string;
  } | null>(null);

  // Profiles are bounded by RLS to rows the current user is allowed to
  // see — today that's just the current user, but the dropdown keeps the
  // shape ready for shared-team workspaces without a refactor.
  useEffect(() => {
    let cancelled = false;
    const supabase = createClient();
    supabase
      .from("profiles")
      .select("*")
      .order("full_name")
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) {
          console.error("Failed to fetch profiles:", error);
          return;
        }
        setProfiles((data as Profile[]) ?? []);
      });
    return () => {
      cancelled = true;
    };
  }, [profilesVersion]);

  const [simDialogOpen, setSimDialogOpen] = useState(false);
  const [simReplyText, setSimReplyText] = useState("");
  const [simSending, setSimSending] = useState(false);
  const [suggestedDraft, setSuggestedDraft] = useState<{ text: string; key: number } | null>(null);

  useEffect(() => {
    if (!externalDraft?.text) return;
    queueMicrotask(() => {
      setSuggestedDraft({ text: externalDraft.text, key: externalDraft.key });
    });
  }, [externalDraft?.key, externalDraft?.text]);

  const isWidget = isWidgetConversation(conversation);
  const channelLabel = useMemo(
    () =>
      conversation
        ? getChannelDisplayLabel(conversation.channel, isWidget)
        : "WhatsApp",
    [conversation, isWidget],
  );

  const channelCapabilities = useMemo(() => {
    const ch = conversation?.channel ?? "whatsapp";
    const matchingConn = channelConnections.find((c) => c.channel === ch);
    return getChannelCapabilities(ch, isWidget, matchingConn?.status ?? null);
  }, [conversation?.channel, isWidget, channelConnections]);

  const sessionInfo = useMemo(() => {
    const res = evaluateComposerSession({
      channel: conversation?.channel,
      channelExternalId: conversation?.channel_external_id,
      channelMetadata: conversation?.channel_metadata,
      messages,
      labels: {
        expired: tTimer("expired"),
        ready: "Ready",
        hoursRemaining: (hours) => tTimer("xhRemaining", { hours }),
        minutesRemaining: (minutes) => tTimer("xmRemaining", { minutes }),
      },
    });
    return {
      expired: res.expired,
      remaining: res.remainingLabel,
      isDisabled: Boolean(res.isDisabled),
    };
  }, [conversation, messages, tTimer]);

  // Store latest callback in a ref so fetchMessages doesn't need to
  // depend on `onMessagesLoaded` — otherwise parent re-renders cause
  // fetchMessages to change → useEffect re-fires → refetch → realtime
  // UPDATE on conversations.unread_count → parent re-renders → LOOP.
  // The ref is written inside an effect so the mutation doesn't happen
  // during render (React 19 refs rule); consumers only read `.current`
  // inside the async fetch completion, which runs after the render.
  const onMessagesLoadedRef = useRef(onMessagesLoaded);
  useEffect(() => {
    onMessagesLoadedRef.current = onMessagesLoaded;
  });

  const conversationId = conversation?.id;
  const hasUnread = (conversation?.unread_count ?? 0) > 0;
  const hasOlderMessages =
    !!olderPages && olderPages.conversationId === conversationId && olderPages.hasOlder;

  const mediaMessageId =
    openMedia && openMedia.conversationId === conversationId
      ? openMedia.messageId
      : null;
  const handleMediaChange = useCallback(
    (messageId: string | null) => {
      setOpenMedia(
        messageId && conversationId ? { conversationId, messageId } : null,
      );
    },
    [conversationId],
  );

  const ssrHydratedConvRef = useRef<string | null>(initialPreloadConvId ?? null);
  const ssrHydratedReactionsRef = useRef<string | null>(
    initialPreloadConvId && initialReactions !== undefined ? initialPreloadConvId : null,
  );
  const initialReactionsRef = useRef<MessageReaction[]>(initialReactions ?? []);

  // Fetch messages whenever the selected conversation changes. Kept
  // separate from the unread-reset effect so that incoming messages
  // arriving while the thread is open don't trigger a full refetch —
  // they only flip hasUnread, which only the reset effect listens to.
  useEffect(() => {
    if (!conversationId) return;

    // Save previous thread scroll offset before switching
    if (prevConvIdRef.current && prevConvIdRef.current !== conversationId && scrollRef.current) {
      scrollPosMapRef.current.set(prevConvIdRef.current, scrollRef.current.scrollTop);
    }
    prevConvIdRef.current = conversationId;

    if (resyncToken === 0 && ssrHydratedConvRef.current === conversationId) {
      ssrHydratedConvRef.current = null;
      queueMicrotask(() => {
        setLoading(false);
        setMessagesError(null);
      });
      return;
    }

    const tracker = messageTrackerRef.current;
    const { token } = tracker.next();
    const supabase = createClient();

    (async () => {
      setLoading(true);
      setMessagesError(null);

      const { data, error } = await supabase
        .from("messages")
        .select("*")
        .eq("conversation_id", conversationId)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(MESSAGE_PAGE_SIZE);

      if (!tracker.isCurrent(token)) return;

      if (error) {
        console.error("Failed to fetch messages:", error);
        setMessagesError(error.message || "Failed to load conversation messages");
      } else {
        const newestPage = ((data ?? []) as Message[]).slice().reverse();
        setOlderPages({
          conversationId,
          hasOlder: newestPage.length === MESSAGE_PAGE_SIZE,
        });
        onMessagesLoadedRef.current(newestPage, conversationId);
      }

      if (tracker.isCurrent(token)) setLoading(false);
    })();

    return () => {
      tracker.cancel();
    };
  }, [conversationId, resyncToken]);

  const loadOlderMessages = useCallback(async () => {
    const oldest = messages.find((m) => !isTempMessage(m));
    if (!conversationId || !oldest || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const { data, error } = await createClient()
        .from("messages")
        .select("*")
        .eq("conversation_id", conversationId)
        .lte("created_at", oldest.created_at)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(MESSAGE_PAGE_SIZE);
      if (error) {
        console.error("Failed to fetch older messages:", error);
        toast.error(t("loadOlderFailed"));
        return;
      }
      const olderPage = ((data ?? []) as Message[]).slice().reverse();
      setOlderPages({
        conversationId,
        hasOlder: olderPage.length === MESSAGE_PAGE_SIZE,
      });
      const knownIds = new Set(messages.map((m) => m.id));
      const el = scrollRef.current;
      if (el && olderPage.some((m) => !knownIds.has(m.id))) {
        scrollAnchorRef.current = {
          scrollHeight: el.scrollHeight,
          scrollTop: el.scrollTop,
        };
      }
      onOlderMessagesLoaded?.(olderPage);
    } finally {
      setLoadingOlder(false);
    }
  }, [conversationId, loadingOlder, messages, onOlderMessagesLoaded, t]);

  // Reactions fetch — pulls the current state from the DB. Kept separate
  // from the channel subscription below so a `resyncToken` bump just
  // refetches the rows without also tearing down and rebuilding the
  // realtime channel.
  useEffect(() => {
    if (!conversationId) {
      queueMicrotask(() => setReactions([]));
      return;
    }
    if (resyncToken === 0 && ssrHydratedReactionsRef.current === conversationId) {
      ssrHydratedReactionsRef.current = null;
      queueMicrotask(() => setReactions(initialReactionsRef.current));
      return;
    }
    const supabase = createClient();
    let cancelled = false;

    (async () => {
      const { data, error } = await supabase
        .from("message_reactions")
        .select("*")
        .eq("conversation_id", conversationId);
      if (cancelled) return;
      if (error) {
        console.error("Failed to fetch reactions:", error);
        return;
      }
      setReactions((data as MessageReaction[]) ?? []);
    })();

    return () => {
      cancelled = true;
    };
  }, [conversationId, resyncToken]);

  // Reactions realtime subscription per conversation. Subscribing here
  // (not at the page level) keeps the channel scoped to the visible
  // conversation and avoids cross-conversation chatter on a busy inbox.
  useEffect(() => {
    if (!conversationId) return;
    const supabase = createClient();

    const channel = supabase
      .channel(`reactions:${conversationId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "message_reactions",
          filter: `conversation_id=eq.${conversationId}`,
        },
        (payload) => {
          const row = payload.new as MessageReaction;
          setReactions((prev) => {
            if (prev.some((r) => r.id === row.id)) return prev;
            // Swap any matching optimistic temp row for the real one so
            // the pill doesn't double up after a successful POST.
            const tempIdx = prev.findIndex(
              (r) =>
                r.id.startsWith("temp-") &&
                r.message_id === row.message_id &&
                r.actor_type === row.actor_type &&
                r.actor_id === row.actor_id,
            );
            if (tempIdx >= 0) {
              const copy = prev.slice();
              copy[tempIdx] = row;
              return copy;
            }
            return [...prev, row];
          });
        },
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "message_reactions",
          filter: `conversation_id=eq.${conversationId}`,
        },
        (payload) => {
          const row = payload.new as MessageReaction;
          setReactions((prev) => prev.map((r) => (r.id === row.id ? row : r)));
        },
      )
      .on(
        "postgres_changes",
        {
          event: "DELETE",
          schema: "public",
          table: "message_reactions",
          filter: `conversation_id=eq.${conversationId}`,
        },
        (payload) => {
          const old = payload.old as Partial<MessageReaction>;
          if (!old?.id) return;
          setReactions((prev) => prev.filter((r) => r.id !== old.id));
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [conversationId]);

  // Clear any in-progress reply draft when the active conversation changes —
  // a quote pulled from conversation A shouldn't bleed into conversation B.
  useEffect(() => {
    queueMicrotask(() => setReplyTo(null));
  }, [conversationId]);

  // Reset the server-side unread_count to 0 whenever an unread count
  // surfaces on the active conversation — covers both (a) opening a
  // conversation that had unread messages and (b) new messages arriving
  // while the user is already viewing the thread (webhook server-bumps
  // unread_count to N+1; the realtime UPDATE propagates it into the
  // client, which re-runs this effect and flips it back to 0).
  //
  // Guarding on hasUnread prevents the eq-update loop: once unread_count
  // is 0 the condition is false, so no further UPDATE is issued.
  useEffect(() => {
    if (!conversationId || !hasUnread) return;
    const supabase = createClient();
    supabase
      .from("conversations")
      .update({ unread_count: 0 })
      .eq("id", conversationId)
      .then(({ error }) => {
        if (error) console.error("Failed to reset unread_count:", error);
      });
  }, [conversationId, hasUnread]);

  // Restore saved scroll offset when switching threads, or auto-scroll to bottom
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const anchor = scrollAnchorRef.current;
    scrollAnchorRef.current = null;
    if (anchor) {
      el.scrollTop = el.scrollHeight - anchor.scrollHeight + anchor.scrollTop;
      return;
    }
    if (conversationId && scrollPosMapRef.current.has(conversationId)) {
      const savedTop = scrollPosMapRef.current.get(conversationId)!;
      scrollPosMapRef.current.delete(conversationId);
      el.scrollTop = savedTop;
      return;
    }
    el.scrollTop = el.scrollHeight;
  }, [messages, conversationId]);

  const handleSend = useCallback(
    async (text: string, replyToId?: string, isInternal = false) => {
      if (!conversation) return;

      const tempId = newTempMessageId();

      const optimisticMsg: Message = {
        id: tempId,
        conversation_id: conversation.id,
        channel: conversation.channel,
        sender_type: "agent",
        content_type: "text",
        content_text: text,
        status: "sending",
        is_internal: isInternal,
        created_at: new Date().toISOString(),
        reply_to_message_id: replyToId,
      };
      onNewMessage(optimisticMsg);
      setReplyTo(null);

      try {
        const res = await fetch("/api/whatsapp/send", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            conversation_id: conversation.id,
            message_type: "text",
            content_text: text,
            reply_to_message_id: replyToId,
            is_internal: isInternal,
          }),
        });

        const payload = await res.json().catch(() => ({}));

        if (!res.ok) {
          const reason = payload?.error || `HTTP ${res.status}`;
          console.error("Failed to send message:", reason);
          toast.error(t("sendFailed", { reason }));
          onUpdateMessage(tempId, { status: "failed" });
          return;
        }

        onUpdateMessage(tempId, confirmedSendUpdate(payload));
        if (isInternal) {
          toast.success("Internal team note saved");
        } else if (
          payload?.delivery_mode === "simulated" &&
          (conversation.channel === "instagram" || conversation.channel === "facebook") &&
          !isWidget
        ) {
          toast.info(
            `Saved in local sandbox only — not delivered to real ${channelLabel}.`,
          );
        }
      } catch (err) {
        console.error("Failed to send message:", err);
        const reason = err instanceof Error ? err.message : t("networkError");
        toast.error(t("sendFailed", { reason }));
        onUpdateMessage(tempId, { status: "failed" });
      }
    },
    [conversation, onNewMessage, onUpdateMessage, t, channelLabel, isWidget]
  );

  const handleSendInternalNote = useCallback(
    (text: string, replyToId?: string) => {
      void handleSend(text, replyToId, true);
    },
    [handleSend],
  );

  const handleSimulateInbound = useCallback(async () => {
    if (!conversation || !simReplyText.trim() || simSending) return;
    setSimSending(true);
    try {
      const res = await fetch("/api/channels/test-inbound", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          conversation_id: conversation.id,
          channel: conversation.channel ?? "whatsapp",
          message: simReplyText.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data?.error || "Failed to simulate client reply");
        return;
      }
      if (data.message) {
        onNewMessage(data.message as Message);
      }
      if (data.autoReply) {
        onNewMessage(data.autoReply as Message);
      }
      setSimReplyText("");
      setSimDialogOpen(false);
      toast.success(
        data.autoReply
          ? "Client reply received · Automated reply sent"
          : data.lead
            ? `Client reply received · Lead scored ${data.lead.score}/100 (${data.lead.intent})`
            : "Client reply received"
      );
      onRefresh?.();
    } catch {
      toast.error(t("networkError"));
    } finally {
      setSimSending(false);
    }
  }, [conversation, simReplyText, simSending, onNewMessage, onRefresh, t]);

  const handleSendMedia = useCallback(
    async (payload: SendMediaPayload) => {
      if (!conversation) return;

      // Documents show their filename in our own bubble (and to the
      // recipient as the Meta caption when no caption was typed); other
      // kinds use the caption as-is. Audio carries no caption.
      const contentText =
        payload.kind === "document"
          ? payload.caption || payload.filename || t("documentFallback")
          : payload.caption;

      const tempId = newTempMessageId();
      const optimisticMsg: Message = {
        id: tempId,
        conversation_id: conversation.id,
        sender_type: "agent",
        content_type: payload.kind,
        content_text: contentText,
        media_url: payload.mediaUrl,
        status: "sending",
        created_at: new Date().toISOString(),
        reply_to_message_id: payload.replyToId,
      };
      onNewMessage(optimisticMsg);
      setReplyTo(null);

      try {
        const res = await fetch("/api/whatsapp/send", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            conversation_id: conversation.id,
            message_type: payload.kind,
            media_url: payload.mediaUrl,
            content_text: contentText,
            filename: payload.filename,
            reply_to_message_id: payload.replyToId,
          }),
        });

        const data = await res.json().catch(() => ({}));

        if (!res.ok) {
          const reason = data?.error || `HTTP ${res.status}`;
          console.error("Failed to send media:", reason);
          toast.error(t("sendFailed", { reason }));
          onUpdateMessage(tempId, { status: "failed" });
          // The upload never reached the recipient — GC the orphaned
          // object rather than leaving it in the public bucket forever.
          void deleteAccountMedia(CHAT_MEDIA_BUCKET, payload.path).catch(() => {});
          return;
        }

        onUpdateMessage(tempId, confirmedSendUpdate(data));
        if (
          data?.delivery_mode === "simulated" &&
          (conversation.channel === "instagram" || conversation.channel === "facebook") &&
          !isWidget
        ) {
          toast.info(
            `Saved in local sandbox only — not delivered to real ${channelLabel}.`,
          );
        }
      } catch (err) {
        console.error("Failed to send media:", err);
        const reason = err instanceof Error ? err.message : t("networkError");
        toast.error(t("sendFailed", { reason }));
        onUpdateMessage(tempId, { status: "failed" });
        void deleteAccountMedia(CHAT_MEDIA_BUCKET, payload.path).catch(() => {});
      }
    },
    [conversation, onNewMessage, onUpdateMessage, t, channelLabel, isWidget],
  );

  const handleSendInteractive = useCallback(
    async (payload: InteractiveMessagePayload, replyToId?: string) => {
      if (!conversation) return;

      const tempId = newTempMessageId();
      // Optimistic bubble — renders the buttons/list immediately via the
      // interactive_payload, same as the persisted row will.
      const optimisticMsg: Message = {
        id: tempId,
        conversation_id: conversation.id,
        sender_type: "agent",
        content_type: "interactive",
        content_text: payload.body,
        interactive_payload: payload,
        status: "sending",
        created_at: new Date().toISOString(),
        reply_to_message_id: replyToId,
      };
      onNewMessage(optimisticMsg);

      try {
        const res = await fetch("/api/whatsapp/send", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            conversation_id: conversation.id,
            message_type: "interactive",
            interactive_payload: payload,
            reply_to_message_id: replyToId,
          }),
        });

        const data = await res.json().catch(() => ({}));

        if (!res.ok) {
          const reason = data?.error || `HTTP ${res.status}`;
          console.error("Failed to send interactive message:", reason);
          toast.error(t("sendFailed", { reason }));
          onUpdateMessage(tempId, { status: "failed" });
          return;
        }

        onUpdateMessage(tempId, confirmedSendUpdate(data));
      } catch (err) {
        console.error("Failed to send interactive message:", err);
        const reason = err instanceof Error ? err.message : t("networkError");
        toast.error(t("sendFailed", { reason }));
        onUpdateMessage(tempId, { status: "failed" });
      }
    },
    [conversation, onNewMessage, onUpdateMessage, t],
  );

  const handleStatusChange = useCallback(
    async (status: ConversationStatus) => {
      if (!conversation) return;

      const supabase = createClient();
      await supabase
        .from("conversations")
        .update({ status })
        .eq("id", conversation.id);

      onStatusChange(conversation.id, status);
    },
    [conversation, onStatusChange]
  );

  const handleOpenTemplates = useCallback(() => {
    setTemplateModalOpen(true);
  }, []);

  const handleSendTemplate = useCallback(
    async (
      template: MessageTemplate,
      values: {
        body: string[];
        headerText?: string;
        buttonParams?: Record<number, string>;
      },
    ) => {
      if (!conversation) return;

      const renderedBody = renderTemplateBody(template.body_text, values.body);
      const tempId = newTempMessageId();

      const optimisticMsg: Message = {
        id: tempId,
        conversation_id: conversation.id,
        sender_type: "agent",
        content_type: "template",
        content_text: renderedBody,
        media_url: templateHeaderMediaUrl(template) ?? undefined,
        template_name: template.name,
        status: "sending",
        created_at: new Date().toISOString(),
      };
      onNewMessage(optimisticMsg);

      try {
        const res = await fetch("/api/whatsapp/send", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            conversation_id: conversation.id,
            message_type: "template",
            template_name: template.name,
            template_language: template.language,
            // Structured params drive the new send-builder path
            // (header media + URL button substitution). Body values
            // are mirrored under both shapes so the route can fall
            // back if the template row isn't found locally.
            template_message_params: {
              body: values.body,
              headerText: values.headerText,
              buttonParams: values.buttonParams,
            },
            template_params: values.body,
            content_text: renderedBody,
          }),
        });

        const payload = await res.json().catch(() => ({}));

        if (!res.ok) {
          const reason = payload?.error || `HTTP ${res.status}`;
          console.error("Failed to send template:", reason);
          toast.error(t("sendTemplateFailed", { reason }));
          onUpdateMessage(tempId, { status: "failed" });
          return;
        }

        onUpdateMessage(tempId, confirmedSendUpdate(payload));
        if (
          payload?.delivery_mode === "simulated" &&
          (conversation.channel === "instagram" || conversation.channel === "facebook") &&
          !isWidget
        ) {
          toast.info(
            `Saved in local sandbox only — not delivered to real ${channelLabel}.`,
          );
        }
      } catch (err) {
        console.error("Failed to send template:", err);
        const reason = err instanceof Error ? err.message : t("networkError");
        toast.error(t("sendTemplateFailed", { reason }));
        onUpdateMessage(tempId, { status: "failed" });
      }
    },
    [conversation, onNewMessage, onUpdateMessage, t, channelLabel, isWidget],
  );

  // Build a quick id → Message map so reply quotes can be rendered without
  // an extra fetch — the thread already holds the full conversation.
  const messagesById = useMemo(() => {
    const map = new Map<string, Message>();
    for (const m of messages) map.set(m.id, m);
    return map;
  }, [messages]);

  // Images + videos in the thread, in order — the set the media viewer
  // pages through with ← / →.
  const mediaGallery = useMemo(() => collectMediaGallery(messages), [messages]);

  // Bucket reactions by their target message_id for O(1) per-bubble lookup.
  const reactionsByMessageId = useMemo(() => {
    const map = new Map<string, MessageReaction[]>();
    for (const r of reactions) {
      const bucket = map.get(r.message_id);
      if (bucket) bucket.push(r);
      else map.set(r.message_id, [r]);
    }
    return map;
  }, [reactions]);

  const contactDisplayName =
    contact?.name || (contact ? contactHandle(contact) : "") || t("customer");

  // Author label for a quoted message: "You" when we sent the parent,
  // contact name when the customer sent it.
  const authorLabelFor = useCallback(
    (m: Message): string => {
      const isAgentMsg =
        m.sender_type === "agent" || m.sender_type === "bot";
      return isAgentMsg ? t("you") : contactDisplayName;
    },
    [contactDisplayName, t],
  );

  const handleStartReply = useCallback(
    (msg: Message) => {
      setReplyTo({
        id: msg.id,
        authorLabel: authorLabelFor(msg),
        preview: buildReplyPreview(msg, tQuote),
      });
    },
    [authorLabelFor],
  );

  // Single reaction-set primitive. emoji === "" removes; otherwise adds/swaps.
  // The "toggle" semantic (pill click) is computed at the call site where the
  // current reactions for the bubble are already in scope — keeps this
  // function dependency-free w.r.t. the reaction list.
  const postReaction = useCallback(
    async (messageId: string, emoji: string) => {
      if (!user?.id || !conversation) {
        console.warn("[reactions] missing user or conversation");
        return;
      }
      if (messageId.startsWith("temp-")) {
        toast.error(t("waitForSending"));
        return;
      }

      const convId = conversation.id;
      const userId = user.id;
      let snapshot: MessageReaction[] = [];

      // Functional updater — captures the freshest reactions list, never a
      // stale closure. Snapshot stored for rollback on POST failure.
      setReactions((prev) => {
        snapshot = prev;
        return withBusinessReaction(prev, {
          messageId,
          conversationId: convId,
          userId,
          emoji,
          now: new Date(),
        });
      });

      try {
        const res = await fetch("/api/whatsapp/react", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ message_id: messageId, emoji }),
        });
        if (!res.ok) {
          const payload = await res.json().catch(() => ({}));
          throw new Error(payload?.error || `HTTP ${res.status}`);
        }
      } catch (err) {
        const reason = err instanceof Error ? err.message : t("networkError");
        toast.error(t("reactionFailed", { reason }));
        setReactions(snapshot);
      }
    },
    [conversation, user, t],
  );

  const handleAssignChange = useCallback(
    async (agentId: string | null) => {
      if (!conversation) return;

      const supabase = createClient();
      const { data, error } = await supabase
        .from("conversations")
        .update({ assigned_agent_id: agentId })
        .eq("id", conversation.id)
        .select("assigned_agent_id")
        .single();

      if (error) {
        console.error("Failed to update assignment:", error);
        toast.error(t("assignmentUpdateFailed"));
        return;
      }

      const { assignedAgentId, rejected } = resolveAssignmentResult(
        agentId,
        data?.assigned_agent_id,
      );
      if (rejected) {
        toast.error(t("assigneeNoLongerMember"));
        setProfilesVersion((v) => v + 1);
      }

      onAssignChange(conversation.id, assignedAgentId);
    },
    [conversation, onAssignChange, t],
  );

  const handlePrioritySelect = useCallback(
    async (priority: ConversationPriority) => {
      if (!conversation) return;
      const supabase = createClient();
      const { error } = await supabase
        .from("conversations")
        .update({ priority })
        .eq("id", conversation.id);
      if (error) {
        toast.error("Failed to update priority");
        return;
      }
      onPriorityChange?.(conversation.id, priority);
      toast.success(`Priority set to ${priority}`);
    },
    [conversation, onPriorityChange],
  );

  const handleMarkUnreadClick = useCallback(async () => {
    if (!conversation) return;
    const supabase = createClient();
    const { error } = await supabase
      .from("conversations")
      .update({ unread_count: Math.max(1, conversation.unread_count) })
      .eq("id", conversation.id);
    if (error) {
      toast.error("Failed to mark as unread");
      return;
    }
    onMarkUnread?.(conversation.id);
    toast.success("Conversation marked unread");
  }, [conversation, onMarkUnread]);

  const handleConfirmArchive = useCallback(async () => {
    if (!conversation) return;
    const nowIso = new Date().toISOString();
    const supabase = createClient();
    const { error } = await supabase
      .from("conversations")
      .update({ archived_at: nowIso, status: "closed", closed_at: nowIso })
      .eq("id", conversation.id);
    if (error) {
      toast.error("Failed to archive conversation");
      return;
    }
    setArchiveConfirmOpen(false);
    onArchiveConversation?.(conversation.id);
    toast.success("Conversation archived");
  }, [conversation, onArchiveConversation]);

  // Empty state — same WhatsApp-style doodle background as the active
  // thread below, so swapping between empty/selected doesn't change the
  // pattern under the user's eye.
  if (!conversation || !contact) {
    return (
      <div className={cn("flex flex-1 flex-col items-center justify-center", DOODLE_BG_CLASSES)}>
        <div className="flex h-16 w-16 items-center justify-center rounded-full bg-muted">
          <MessageSquare className="h-8 w-8 text-muted-foreground" />
        </div>
        <h3 className="mt-4 text-sm font-medium text-muted-foreground">
          {t("selectConversation")}
        </h3>
        <p className="mt-1 text-xs text-muted-foreground">
          {t("selectConversationHint")}
        </p>
      </div>
    );
  }

  const displayName = contact.name || contactHandle(contact);
  const messageGroups = groupMessagesByDate(messages);
  const currentStatus = STATUS_OPTIONS.find(
    (s) => s.value === conversation.status
  );
  const assignedAgentId = conversation.assigned_agent_id ?? null;
  const currentAssignee = profiles.find((p) => p.user_id === assignedAgentId);
  const assignLabel = assignedAgentId
    ? (currentAssignee?.full_name ?? t("assigned"))
    : t("assign");
  const isSimulatedThread =
    conversation.channel_metadata?.simulated === true ||
    (typeof conversation.channel_external_id === "string" &&
      /^(whatsapp|instagram|facebook)-sim-|^ig_sender_|^ig_elena_|^fb_psid_/i.test(
        conversation.channel_external_id.trim(),
      ));

  const isInstagram = conversation.channel === "instagram" && !isWidget;
  const isDisabledChannel =
    (conversation.channel === "instagram" || conversation.channel === "facebook") && !isWidget;
  const isWhatsAppActiveThread =
    !isWidget && (conversation.channel ?? "whatsapp") === "whatsapp";
  const igHandleLabel = contact.ig_username
    ? `@${contact.ig_username.replace(/^@/, "")}`
    : contactHandle(contact);

  const lastOutboundId = (() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i];
      if (!m.is_internal && (m.sender_type === "agent" || m.sender_type === "bot")) {
        return m.id;
      }
    }
    return null;
  })();

  return (
    <div className={cn("flex min-w-0 flex-1 flex-col", DOODLE_BG_CLASSES)}>
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-border bg-card/80 px-3 py-3 backdrop-blur-md sm:px-4">
        <div className="flex min-w-[140px] flex-1 items-center gap-2 overflow-hidden sm:gap-2.5">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              aria-label={t("backToConversations")}
              className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground lg:hidden"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
          )}
          <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-muted text-sm font-medium text-foreground">
            {displayName.charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1" title={`${displayName} · ${sessionInfo.remaining}`}>
            <div className="flex min-w-0 items-center gap-1.5">
              <h2 className="truncate text-sm font-semibold text-foreground">{displayName}</h2>
              {isDisabledChannel ? (
                <span className="shrink-0 whitespace-nowrap text-[10px] font-medium text-muted-foreground">
                  · Read-only (Disabled)
                </span>
              ) : isSimulatedThread ? (
                <span
                  title="Local simulated WhatsApp thread — connect live Meta credentials in Settings to deliver to real WhatsApp numbers."
                  className="shrink-0 whitespace-nowrap text-[10px] font-medium text-amber-400 in-data-[mode=light]:text-amber-700"
                >
                  · Sandbox
                </span>
              ) : null}
            </div>
            <div className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
              <ChannelBadge channel={conversation.channel} isWidget={isWidget} />
              <span className="truncate">{isInstagram ? igHandleLabel : contactHandle(contact)}</span>
            </div>
          </div>
          {/* Session timer / status badge */}
          <Badge
            variant="outline"
            title={sessionInfo.remaining}
            className={cn(
              "ml-1 hidden shrink-0 whitespace-nowrap gap-1 border-border text-[10px]",
              contactPanelOpen ? "2xl:inline-flex" : "xl:inline-flex",
              sessionInfo.isDisabled
                ? "text-muted-foreground"
                : sessionInfo.expired
                  ? "text-red-400"
                  : "text-primary",
            )}
          >
            <Clock className="h-3 w-3" />
            {sessionInfo.remaining}
          </Badge>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {isWhatsAppActiveThread && (
            <button
              type="button"
              onClick={() => setSimDialogOpen(true)}
              aria-label="Simulate client reply"
              title="Simulate incoming WhatsApp client reply"
              className="inline-flex h-7 items-center gap-1 rounded-md border border-border bg-card px-2 text-[11px] font-medium text-foreground whitespace-nowrap transition-colors hover:bg-muted"
            >
              <MessageSquarePlus className="h-3.5 w-3.5 text-emerald-400 in-data-[mode=light]:text-emerald-600" />
              <span className={cn("hidden", contactPanelOpen ? "2xl:inline" : "xl:inline")}>Simulate Client</span>
            </button>
          )}
          {/* Contact-panel toggle — desktop only. The contact sidebar
              eats a chunk of horizontal width that crowds the thread on
              smaller laptops; this lets agents reclaim it when they just
              want to read and reply. Hidden on mobile, where the sidebar
              never renders as a permanent panel anyway. Issue #258. */}
          {onToggleContactPanel && (
            <button
              type="button"
              onClick={onToggleContactPanel}
              aria-label={
                contactPanelOpen ? t("hideContactPanel") : t("showContactPanel")
              }
              title={contactPanelOpen ? t("hideContact") : t("showContact")}
              aria-pressed={contactPanelOpen}
              className={cn(
                "hidden h-7 w-7 items-center justify-center rounded-md transition-colors hover:bg-muted hover:text-foreground lg:inline-flex",
                contactPanelOpen ? "text-primary" : "text-muted-foreground",
              )}
            >
              {contactPanelOpen ? (
                <PanelRightClose className="h-4 w-4" />
              ) : (
                <PanelRightOpen className="h-4 w-4" />
              )}
            </button>
          )}

          {/* Manual refresh — forces a refetch of the messages + the
              conversation list (the parent bumps its resyncToken). Useful
              when realtime missed an event or the agent just wants to be
              sure nothing's stale. Only rendered when the parent wires
              up `onRefresh`. */}
          {onRefresh && (
            <button
              type="button"
              onClick={handleRefreshClick}
              disabled={isRefreshing}
              aria-label={t("refreshConversation")}
              title={t("refresh")}
              className={cn(
                "inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-60",
              )}
            >
              <RefreshCw
                className={cn("h-3.5 w-3.5", isRefreshing && "animate-spin")}
              />
            </button>
          )}

          {/* Status dropdown */}
          <DropdownMenu>
            <DropdownMenuTrigger className={cn(
                  "inline-flex items-center justify-center h-7 gap-1 px-2 text-xs rounded-md whitespace-nowrap hover:bg-muted",
                  currentStatus?.color ?? "text-muted-foreground"
                )}>
                {currentStatus ? t(`status${currentStatus.label}`) : t("status")}
                <ChevronDown className="h-3 w-3" />
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              className="border-border bg-popover"
            >
              {STATUS_OPTIONS.map((opt) => (
                <DropdownMenuItem
                  key={opt.value}
                  onClick={() => handleStatusChange(opt.value)}
                  className={cn("text-sm", opt.color)}
                >
                  {t(`status${opt.label}`)}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          {/* Assign dropdown */}
          <DropdownMenu>
            <DropdownMenuTrigger
              aria-label={assignLabel}
              title={assignLabel}
              className={cn(
                "inline-flex items-center justify-center h-7 gap-1 px-2 text-xs rounded-md whitespace-nowrap hover:bg-muted",
                assignedAgentId ? "text-primary" : "text-muted-foreground"
              )}
            >
              <UserPlus className="h-3 w-3" />
              <span className={cn("hidden max-w-[84px] truncate", contactPanelOpen ? "2xl:inline" : "sm:inline")}>{assignLabel}</span>
              <ChevronDown className="h-3 w-3" />
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              className="border-border bg-popover"
            >
              {profiles.length === 0 ? (
                <DropdownMenuItem disabled className="text-sm text-muted-foreground">
                  {t("noTeammates")}
                </DropdownMenuItem>
              ) : (
                profiles.map((p) => {
                  const isSelected = p.user_id === assignedAgentId;
                  const presence = getPresence(p.user_id);
                  return (
                    <DropdownMenuItem
                      key={p.id}
                      onClick={() => handleAssignChange(p.user_id)}
                      className={cn(
                        "text-sm",
                        isSelected ? "text-primary" : "text-popover-foreground"
                      )}
                    >
                      <PresenceDot
                        status={presence}
                        label={presenceLabel(
                          presence,
                          getRow(p.user_id)?.last_seen_at ?? null,
                          now
                        )}
                        className="mr-2"
                      />
                      <span className="flex-1">
                        {p.full_name}
                        {p.user_id === user?.id ? t("me") : ""}
                      </span>
                      {isSelected && <Check className="ml-2 h-3 w-3" />}
                    </DropdownMenuItem>
                  );
                })
              )}
              {assignedAgentId && (
                <>
                  <DropdownMenuSeparator className="bg-border" />
                  <DropdownMenuItem
                    onClick={() => handleAssignChange(null)}
                    className="text-sm text-muted-foreground"
                  >
                    {t("unassign")}
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>

          {/* Priority dropdown */}
          <DropdownMenu>
            <DropdownMenuTrigger
              aria-label="Conversation priority"
              title="Priority"
              className="inline-flex h-7 items-center justify-center gap-1 whitespace-nowrap rounded-md px-2 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <Flag
                className={cn(
                  "h-3 w-3",
                  conversation.priority === "urgent"
                    ? "text-red-400"
                    : conversation.priority === "high"
                      ? "text-amber-400"
                      : "text-muted-foreground",
                )}
              />
              <span className="hidden xl:inline capitalize">{conversation.priority ?? "normal"}</span>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="border-border bg-popover">
              {(["urgent", "high", "normal", "low"] as const).map((p) => (
                <DropdownMenuItem
                  key={p}
                  onClick={() => void handlePrioritySelect(p)}
                  className={cn("text-sm capitalize", conversation.priority === p ? "text-primary" : "text-popover-foreground")}
                >
                  {p}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          {/* More actions: Mark Unread, Archive */}
          <DropdownMenu>
            <DropdownMenuTrigger
              aria-label="More conversation actions"
              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <MoreHorizontal className="h-4 w-4" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="border-border bg-popover">
              <DropdownMenuItem onClick={() => void handleMarkUnreadClick()} className="text-sm">
                <MailCheck className="mr-2 h-3.5 w-3.5" />
                Mark unread
              </DropdownMenuItem>
              <DropdownMenuSeparator className="bg-border" />
              <DropdownMenuItem
                onClick={() => setArchiveConfirmOpen(true)}
                className="text-sm text-red-400 focus:text-red-300"
              >
                <Archive className="mr-2 h-3.5 w-3.5" />
                Archive thread
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* Messages Area */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-4">
        {messagesError ? (
          <div className="flex flex-col items-center justify-center gap-3 py-12 text-center">
            <AlertCircle className="h-8 w-8 text-red-400" />
            <p className="text-sm text-red-300">{messagesError}</p>
            {onRefresh && (
              <Button type="button" size="sm" variant="outline" onClick={onRefresh}>
                <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
                Retry
              </Button>
            )}
          </div>
        ) : loading ? (
          <div className="flex items-center justify-center py-12">
            <div className="h-5 w-5 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          </div>
        ) : messages.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12">
            <p className="text-sm text-muted-foreground">{t("noMessagesYet")}</p>
            <p className="text-xs text-muted-foreground">
              {t("sendTemplateHint")}
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {hasOlderMessages && onOlderMessagesLoaded && (
              <div className="flex justify-center">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void loadOlderMessages()}
                  disabled={loadingOlder}
                >
                  {loadingOlder ? t("loadingOlder") : t("loadOlder")}
                </Button>
              </div>
            )}
            {messageGroups.map((group) => (
              <div key={group.date}>
                {/* Date separator */}
                <div className="mb-4 flex items-center justify-center">
                  <span className="rounded-full bg-muted px-3 py-1 text-[10px] font-medium text-muted-foreground">
                    {formatDateSeparator(group.date, t, locale)}
                  </span>
                </div>
                {/* Messages */}
                <div className="space-y-2">
                  {group.messages.map((msg) => {
                    const prevIdx = group.messages.indexOf(msg);
                    const prevMsg = group.messages[prevIdx - 1];
                    const nextMsg = group.messages[prevIdx + 1];
                    const isGroupStart =
                      !prevMsg ||
                      prevMsg.sender_type !== msg.sender_type ||
                      Boolean(prevMsg.is_internal) !== Boolean(msg.is_internal);
                    const isGroupEnd =
                      !nextMsg ||
                      nextMsg.sender_type !== msg.sender_type ||
                      Boolean(nextMsg.is_internal) !== Boolean(msg.is_internal);
                    const parent = msg.reply_to_message_id
                      ? messagesById.get(msg.reply_to_message_id)
                      : null;
                    const reply = parent
                      ? {
                          authorLabel:
                            parent.sender_type === "agent" || parent.sender_type === "bot"
                              ? t("me")
                              : contact?.name || contact?.phone || t("unknown"),
                          preview: buildReplyPreview(parent, tQuote),
                        }
                      : null;
                    const msgReactions = reactionsByMessageId.get(msg.id);
                    const handlePillToggle = (emoji: string) => {
                      const current = businessReactionOn(msgReactions, msg.id);
                      const next = current?.emoji === emoji ? "" : emoji;
                      void postReaction(msg.id, next);
                    };
                    return (
                      <div key={msg.id}>
                        <MessageActions
                          message={msg}
                          onReply={() => handleStartReply(msg)}
                          onReact={(emoji) => {
                            if (emoji) void postReaction(msg.id, emoji);
                          }}
                        >
                          <MessageBubble
                            message={msg}
                            channel={conversation.channel}
                            isGroupStart={isGroupStart}
                            isGroupEnd={isGroupEnd}
                            isLastOutbound={msg.id === lastOutboundId}
                            template={
                              msg.content_type === "template"
                                ? matchMessageTemplate(msg, sentTemplates)
                                : null
                            }
                            reply={reply}
                            reactions={msgReactions}
                            onToggleReaction={handlePillToggle}
                            onOpenMedia={handleMediaChange}
                          />
                        </MessageActions>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* AI auto-reply banner — take over an active bot, or resume it
          after a handoff. Renders nothing unless the account has
          auto-reply configured. */}
      <AiThreadBanner
        conversationId={conversation.id}
        disabled={conversation.ai_autoreply_disabled ?? false}
        handoffSummary={conversation.ai_handoff_summary}
        assignedAgentId={assignedAgentId}
        currentUserId={user?.id}
        onChange={(patch) => {
          if ("assigned_agent_id" in patch) {
            onAssignChange(conversation.id, patch.assigned_agent_id ?? null);
          }
        }}
        onApplySuggestedReply={(replyText) =>
          setSuggestedDraft({ text: replyText, key: Date.now() })
        }
      />

      {/* Composer */}
      <MessageComposer
        conversationId={conversation.id}
        sessionExpired={sessionInfo.expired}
        channel={conversation.channel}
        channelLabel={channelLabel}
        capabilities={channelCapabilities}
        suggestedDraft={suggestedDraft}
        onSend={(txt, rId) => void handleSend(txt, rId, false)}
        onSendInternalNote={handleSendInternalNote}
        onSendMedia={handleSendMedia}
        onSendInteractive={handleSendInteractive}
        onOpenTemplates={handleOpenTemplates}
        replyTo={replyTo}
        onClearReply={() => setReplyTo(null)}
      />

      <Dialog open={archiveConfirmOpen} onOpenChange={setArchiveConfirmOpen}>
        <DialogContent className="sm:max-w-sm border-border bg-popover text-popover-foreground">
          <DialogHeader>
            <DialogTitle>Archive Conversation?</DialogTitle>
          </DialogHeader>
          <p className="text-xs text-muted-foreground">
            This will archive the {channelLabel} thread with {displayName} and remove it from active inbox views. Contact history and CRM records remain preserved.
          </p>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setArchiveConfirmOpen(false)}>
              Cancel
            </Button>
            <Button type="button" variant="destructive" onClick={() => void handleConfirmArchive()}>
              Archive Thread
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <TemplatePicker
        open={templateModalOpen}
        onOpenChange={setTemplateModalOpen}
        onSelect={handleSendTemplate}
        contactName={contactDisplayName}
      />

      <Dialog open={simDialogOpen} onOpenChange={setSimDialogOpen}>
        <DialogContent className="sm:max-w-md border-border bg-popover text-popover-foreground">
          <DialogHeader>
            <DialogTitle>Simulate Incoming Client Reply ({channelLabel})</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <p className="text-xs text-muted-foreground">
              Send a realistic client message into this thread to verify two-way messaging and live AI lead scoring.
            </p>
            <Input
              value={simReplyText}
              onChange={(e) => setSimReplyText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void handleSimulateInbound();
                }
              }}
              placeholder="e.g. Interested in the Growth plan for 8 agents, budget ₹25,000/mo, can we launch this week?"
              autoFocus
              className="border-border bg-muted/50 text-foreground placeholder:text-muted-foreground"
            />
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setSimDialogOpen(false)}
              disabled={simSending}
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={() => void handleSimulateInbound()}
              disabled={!simReplyText.trim() || simSending}
            >
              {simSending ? "Delivering..." : "Receive Client Message"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Full-size viewer for the thread's images/videos. Renders nothing
          until a bubble opens it. */}
      <MediaLightbox
        items={mediaGallery}
        activeId={mediaMessageId}
        onActiveIdChange={handleMediaChange}
        contactLabel={contactDisplayName}
      />
    </div>
  );
}
