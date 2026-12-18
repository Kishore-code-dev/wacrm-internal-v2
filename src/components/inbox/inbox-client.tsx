"use client";

import { Suspense, useState, useCallback, useEffect, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import {
  CONVERSATION_SELECT,
  normalizeConversation,
} from "@/lib/inbox/conversations";
import type {
  Conversation,
  Message,
  Contact,
  ConversationStatus,
  ConversationPriority,
  ChannelConnection,
} from "@/types";
import { useRealtime } from "@/hooks/use-realtime";
import { useAuth } from "@/hooks/use-auth";
import { ConversationList } from "@/components/inbox/conversation-list";
import { parseInboxFilter } from "@/lib/inbox/inbox-filters";
import { MessageThread } from "@/components/inbox/message-thread";
import { ContactSidebar } from "@/components/inbox/contact-sidebar";
import type { InitialInboxData } from "@/lib/inbox/load-inbox";
import { WifiOff } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  applyMessageUpdate,
  applyRealtimeInsert,
  mergeFetchedPage,
  prependOlderMessages,
} from "@/lib/inbox/optimistic-messages";
import {
  buildInboxThreadUrl,
  resolveDeepLinkTarget,
} from "@/lib/inbox/inbox-selection";

const CONTACT_PANEL_STORAGE_KEY = "wacrm:inbox:contact-panel-open";
const CONTACT_PANEL_MEDIA_QUERY = "(min-width: 64rem)";

interface InboxClientProps {
  initialData?: InitialInboxData;
}

export function InboxClient({ initialData }: InboxClientProps) {
  return (
    <Suspense fallback={null}>
      <InboxClientInner initialData={initialData} />
    </Suspense>
  );
}

function InboxClientInner({ initialData }: InboxClientProps) {
  const t = useTranslations("Inbox.page");
  const router = useRouter();
  const searchParams = useSearchParams();
  const { accountId } = useAuth();
  const deepLinkConvId =
    searchParams.get("c") || searchParams.get("conversationId");
  const deepLinkContactId = searchParams.get("contactId");
  const deepLinkDraft = searchParams.get("draft");

  const initialMatchedConv = initialData
    ? resolveDeepLinkTarget({
        conversations: initialData.conversations,
        convId: initialData.initialConvId,
        contactId: initialData.initialContactId,
      })
    : null;

  const hasExplicitDeepLink = Boolean(
    initialData?.initialConvId ||
      initialData?.initialContactId ||
      deepLinkConvId ||
      deepLinkContactId
  );
  const initialDefaultConv =
    initialMatchedConv ??
    (!hasExplicitDeepLink && initialData?.conversations?.[0]
      ? initialData.conversations[0]
      : null);

  const [conversations, setConversations] = useState<Conversation[]>(
    initialData?.conversations ?? []
  );
  const [activeConversation, setActiveConversation] =
    useState<Conversation | null>(initialDefaultConv);
  const [activeContact, setActiveContact] = useState<Contact | null>(
    initialDefaultConv?.contact ?? null
  );
  const [messages, setMessages] = useState<Message[]>(
    initialDefaultConv &&
      initialData?.initialPreloadConvId === initialDefaultConv.id
      ? initialData.initialMessages
      : []
  );
  const [mobileShowThread, setMobileShowThread] = useState<boolean>(
    Boolean(initialMatchedConv || hasExplicitDeepLink)
  );
  const [whatsappConnected, setWhatsappConnected] = useState<boolean | null>(
    initialData ? initialData.whatsappConnected : null
  );
  const [channelConnections, setChannelConnections] = useState<ChannelConnection[]>([]);
  const [leadContactIds, setLeadContactIds] = useState<Set<string>>(() => new Set());
  const [assigneeNames, setAssigneeNames] = useState<Map<string, string>>(() => new Map());
  const [resyncToken, setResyncToken] = useState(0);
  const [syncingMeta, setSyncingMeta] = useState(false);
  const [externalDraft, setExternalDraft] = useState<{ text: string; key: number } | null>(() =>
    deepLinkDraft ? { text: deepLinkDraft, key: 1 } : null
  );
  const lastAppliedUrlDraftRef = useRef<string | null>(deepLinkDraft);
  useEffect(() => {
    if (deepLinkDraft && deepLinkDraft !== lastAppliedUrlDraftRef.current) {
      lastAppliedUrlDraftRef.current = deepLinkDraft;
      queueMicrotask(() => {
        setExternalDraft({ text: deepLinkDraft, key: Date.now() });
      });
    }
  }, [deepLinkDraft]);

  const [contactPanelOpen, setContactPanelOpen] = useState(true);
  useEffect(() => {
    queueMicrotask(() => {
      try {
        const stored = localStorage.getItem(CONTACT_PANEL_STORAGE_KEY);
        if (stored !== null) setContactPanelOpen(stored === "true");
      } catch {
        // Ignore storage errors
      }
    });
  }, []);

  const [panelFits, setPanelFits] = useState(true);
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia(CONTACT_PANEL_MEDIA_QUERY);
    const apply = () => setPanelFits(mq.matches);
    apply();
    mq.addEventListener?.("change", apply);
    return () => mq.removeEventListener?.("change", apply);
  }, []);

  const handleToggleContactPanel = useCallback(() => {
    setContactPanelOpen((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(CONTACT_PANEL_STORAGE_KEY, String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  const autoSelectedForDeepLinkRef = useRef<string | null>(
    initialMatchedConv ? initialMatchedConv.id : null
  );
  const autoSelectedDesktopRef = useRef<boolean>(Boolean(initialDefaultConv));
  const hydratingConvIdsRef = useRef<Set<string>>(new Set());
  const openingContactIdRef = useRef<string | null>(null);
  const skipInitialWaCheckRef = useRef(Boolean(initialData));

  const knownConvIdsRef = useRef<Set<string>>(
    new Set((initialData?.conversations ?? []).map((c) => c.id))
  );
  useEffect(() => {
    const next = new Set<string>();
    for (const c of conversations) next.add(c.id);
    knownConvIdsRef.current = next;
  }, [conversations]);

  const hydrateConversation = useCallback(async (convId: string) => {
    if (hydratingConvIdsRef.current.has(convId)) return;
    hydratingConvIdsRef.current.add(convId);
    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from("conversations")
        .select(CONVERSATION_SELECT)
        .eq("id", convId)
        .maybeSingle();
      if (error) {
        console.error("Failed to hydrate conversation:", {
          message: error.message,
          details: error.details,
          hint: error.hint,
          code: error.code,
        });
        return;
      }
      if (!data) return;
      const fetched = normalizeConversation(data);
      setConversations((prev) => {
        const existing = prev.find((c) => c.id === fetched.id);
        if (existing) {
          return prev.map((c) =>
            c.id === fetched.id
              ? { ...c, contact: c.contact ?? fetched.contact }
              : c
          );
        }
        return [fetched, ...prev];
      });
    } finally {
      hydratingConvIdsRef.current.delete(convId);
    }
  }, []);

  useEffect(() => {
    if (!accountId) return;
    if (skipInitialWaCheckRef.current) {
      skipInitialWaCheckRef.current = false;
      return;
    }
    let cancelled = false;
    const checkConnection = async () => {
      try {
        const supabase = createClient();
        const { data } = await supabase
          .from("whatsapp_config")
          .select("status")
          .eq("account_id", accountId)
          .maybeSingle();

        if (!cancelled) {
          setWhatsappConnected(data?.status === "connected");
        }
      } catch (err) {
        console.error("Failed to check WhatsApp connection:", err);
      }
    };

    void checkConnection();
    return () => {
      cancelled = true;
    };
  }, [accountId]);

  // Load omnichannel connection health, lead contact linkage, and teammate names for inbox badges
  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      try {
        const supabase = createClient();
        const [connRes, leadsRes, profilesRes] = await Promise.all([
          fetch("/api/channels/connections", { signal: controller.signal }).then((r) => (r.ok ? r.json() : null)),
          fetch("/api/leads", { signal: controller.signal }).then((r) => (r.ok ? r.json() : null)),
          supabase.from("profiles").select("user_id, full_name"),
        ]);
        if (controller.signal.aborted) return;
        if (connRes?.data && Array.isArray(connRes.data)) {
          setChannelConnections(connRes.data as ChannelConnection[]);
        }
        if (leadsRes?.data && Array.isArray(leadsRes.data)) {
          const ids = new Set<string>();
          for (const l of leadsRes.data as Array<{ contact_id?: string | null }>) {
            if (l.contact_id) ids.add(l.contact_id);
          }
          setLeadContactIds(ids);
        }
        if (profilesRes.data) {
          const map = new Map<string, string>();
          for (const p of profilesRes.data as Array<{ user_id: string; full_name: string }>) {
            if (p.user_id) map.set(p.user_id, p.full_name);
          }
          setAssigneeNames(map);
        }
      } catch {
        // Non-blocking enrichment
      }
    })();
    return () => {
      controller.abort();
    };
  }, [resyncToken]);

  const handleMessageEvent = useCallback(
    (event: { eventType: string; new: Message; old: Partial<Message> }) => {
      const newMsg = event.new;

      if (event.eventType === "INSERT") {
        if (
          activeConversation &&
          newMsg.conversation_id === activeConversation.id
        ) {
          setMessages((prev) => applyRealtimeInsert(prev, newMsg));
        }

        if (knownConvIdsRef.current.has(newMsg.conversation_id)) {
          setConversations((prev) =>
            prev.map((c) =>
              c.id === newMsg.conversation_id
                ? {
                    ...c,
                    last_message_text: newMsg.content_text ?? "",
                    last_message_at: newMsg.created_at,
                    unread_count:
                      activeConversation?.id === newMsg.conversation_id
                        ? 0
                        : c.unread_count + 1,
                  }
                : c
            )
          );
        } else {
          void hydrateConversation(newMsg.conversation_id);
        }
      }

      if (event.eventType === "UPDATE") {
        setMessages((prev) =>
          prev.map((m) => (m.id === newMsg.id ? { ...m, ...newMsg } : m))
        );
      }
    },
    [activeConversation, hydrateConversation]
  );

  const handleConversationEvent = useCallback(
    (event: {
      eventType: string;
      new: Conversation;
      old: Partial<Conversation>;
    }) => {
      const conv = event.new;

      if (event.eventType === "INSERT") {
        if (!knownConvIdsRef.current.has(conv.id)) {
          setConversations((prev) => {
            if (prev.some((c) => c.id === conv.id)) return prev;
            return [conv, ...prev];
          });
          void hydrateConversation(conv.id);
        }
      }

      if (event.eventType === "UPDATE") {
        if (knownConvIdsRef.current.has(conv.id)) {
          const isActive = activeConversation?.id === conv.id;
          setConversations((prev) =>
            prev.map((c) =>
              c.id === conv.id
                ? {
                    ...c,
                    ...conv,
                    unread_count: isActive ? 0 : conv.unread_count,
                  }
                : c
            )
          );
        } else {
          void hydrateConversation(conv.id);
        }

        if (activeConversation && conv.id === activeConversation.id) {
          setActiveConversation((prev) =>
            prev ? { ...prev, ...conv } : prev
          );
        }
      }
    },
    [activeConversation, hydrateConversation]
  );

  const { isConnected } = useRealtime({
    channelName: "inbox-realtime",
    onMessageEvent: handleMessageEvent,
    onConversationEvent: handleConversationEvent,
    enabled: true,
  });

  const wasConnectedRef = useRef(false);
  const initialConnectDoneRef = useRef(false);
  useEffect(() => {
    if (isConnected && !wasConnectedRef.current) {
      if (initialConnectDoneRef.current) {
        setResyncToken((n) => n + 1);
      } else {
        initialConnectDoneRef.current = true;
      }
    }
    wasConnectedRef.current = isConnected;
  }, [isConnected]);

  useEffect(() => {
    if (isConnected) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        setResyncToken((n) => n + 1);
      }
    }, 4000);
    return () => window.clearInterval(id);
  }, [isConnected]);

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        setResyncToken((n) => n + 1);
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  const handleManualRefresh = useCallback(() => {
    setResyncToken((n) => n + 1);
  }, []);

  const handleSyncMeta = useCallback(async () => {
    if (syncingMeta) return;
    setSyncingMeta(true);
    try {
      const res = await fetch("/api/channels/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channels: ["instagram", "facebook"] }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json?.error || "Failed to sync Meta DMs");
        return;
      }
      const msgCount = Number(json.syncedMessages ?? 0);
      const errList: string[] = Array.isArray(json.errors) ? json.errors : [];
      if (msgCount > 0) {
        toast.success(`Synced ${msgCount} live Meta message(s) into Inbox`);
      } else if (errList.length > 0) {
        toast.warning(errList[0]);
      } else {
        toast.info("Meta Inbox is up to date (no new live DMs found)");
      }
      setResyncToken((n) => n + 1);
    } catch {
      toast.error("Network error syncing Meta DMs");
    } finally {
      setSyncingMeta(false);
    }
  }, [syncingMeta]);

  const activateConversation = useCallback(
    (conv: Conversation, options?: { syncUrl?: boolean; mobileOpen?: boolean }) => {
      setActiveConversation(conv);
      setActiveContact(conv.contact ?? null);
      if (options?.mobileOpen !== false) {
        setMobileShowThread(true);
      }
      const preloaded =
        initialData?.initialPreloadConvId === conv.id
          ? initialData.initialMessages
          : [];
      setMessages(preloaded);
      if (conv.unread_count > 0) {
        setConversations((prev) =>
          prev.map((c) =>
            c.id === conv.id ? { ...c, unread_count: 0 } : c
          )
        );
      }
      autoSelectedForDeepLinkRef.current = conv.id;
      autoSelectedDesktopRef.current = true;
      if (options?.syncUrl && deepLinkConvId !== conv.id) {
        router.replace(buildInboxThreadUrl(conv.id), { scroll: false });
      }
    },
    [deepLinkConvId, initialData, router]
  );

  // Immediately open the top conversation on desktop when SSR loaded the list
  // without an explicit ?c= / ?contactId= target (no 4-second wait for poll).
  useEffect(() => {
    if (
      activeConversation ||
      deepLinkConvId ||
      deepLinkContactId ||
      autoSelectedDesktopRef.current ||
      conversations.length === 0 ||
      typeof window === "undefined" ||
      window.innerWidth < 1024
    ) {
      return;
    }
    const first = conversations[0];
    queueMicrotask(() => {
      activateConversation(first, { syncUrl: false });
    });
  }, [
    activeConversation,
    activateConversation,
    conversations,
    deepLinkContactId,
    deepLinkConvId,
  ]);

  // React to URL deep-link changes (?c=..., ?conversationId=..., or ?contactId=...)
  // even when InboxClient stays mounted across client navigations.
  useEffect(() => {
    if (deepLinkConvId) {
      if (activeConversation?.id === deepLinkConvId) return;
      const match = resolveDeepLinkTarget({
        conversations,
        convId: deepLinkConvId,
      });
      if (match) {
        queueMicrotask(() => {
          activateConversation(match, { syncUrl: false });
        });
      } else {
        void hydrateConversation(deepLinkConvId);
      }
      return;
    }

    if (deepLinkContactId) {
      if (activeConversation?.contact_id === deepLinkContactId) {
        router.replace(buildInboxThreadUrl(activeConversation.id), {
          scroll: false,
        });
        return;
      }
      const match = resolveDeepLinkTarget({
        conversations,
        contactId: deepLinkContactId,
      });
      if (match) {
        queueMicrotask(() => {
          activateConversation(match, { syncUrl: true });
        });
        return;
      }

      if (openingContactIdRef.current === deepLinkContactId) return;
      openingContactIdRef.current = deepLinkContactId;
      let cancelled = false;

      (async () => {
        try {
          const supabase = createClient();
          const { data: existingConv } = await supabase
            .from("conversations")
            .select(CONVERSATION_SELECT)
            .eq("contact_id", deepLinkContactId)
            .order("last_message_at", { ascending: false })
            .limit(1)
            .maybeSingle();

          if (cancelled) return;
          if (existingConv) {
            const normalized = normalizeConversation(existingConv);
            setConversations((prev) =>
              prev.some((c) => c.id === normalized.id)
                ? prev
                : [normalized, ...prev]
            );
            activateConversation(normalized, { syncUrl: true });
            return;
          }

          const { data: contactRow } = await supabase
            .from("contacts")
            .select("*")
            .eq("id", deepLinkContactId)
            .maybeSingle();
          if (cancelled || !contactRow) return;

          const extId =
            contactRow.phone_normalized ||
            contactRow.phone ||
            contactRow.id;
          const now = new Date().toISOString();
          const { data: createdConv } = await supabase
            .from("conversations")
            .insert({
              account_id: contactRow.account_id || accountId || undefined,
              user_id: contactRow.user_id || undefined,
              contact_id: contactRow.id,
              channel: contactRow.primary_channel || "whatsapp",
              channel_external_id: extId,
              status: "open",
              unread_count: 0,
              last_message_at: now,
            })
            .select(CONVERSATION_SELECT)
            .single();

          if (cancelled || !createdConv) return;
          const normalized = normalizeConversation(createdConv);
          setConversations((prev) =>
            prev.some((c) => c.id === normalized.id)
              ? prev
              : [normalized, ...prev]
          );
          activateConversation(normalized, { syncUrl: true });
        } catch (err) {
          console.error("Failed to open contact conversation:", err);
        } finally {
          if (openingContactIdRef.current === deepLinkContactId) {
            openingContactIdRef.current = null;
          }
        }
      })();

      return () => {
        cancelled = true;
      };
    }
  }, [
    accountId,
    activateConversation,
    activeConversation?.contact_id,
    activeConversation?.id,
    conversations,
    deepLinkContactId,
    deepLinkConvId,
    hydrateConversation,
    router,
  ]);

  const handleConversationsLoaded = useCallback(
    (loaded: Conversation[]) => {
      setConversations(loaded);
      if (
        deepLinkConvId &&
        autoSelectedForDeepLinkRef.current !== deepLinkConvId &&
        loaded.length > 0
      ) {
        autoSelectedForDeepLinkRef.current = deepLinkConvId;
        autoSelectedDesktopRef.current = true;
        if (activeConversation?.id === deepLinkConvId) return;
        const match = resolveDeepLinkTarget({
          conversations: loaded,
          convId: deepLinkConvId,
        });
        if (match) {
          activateConversation(match, { syncUrl: false });
        }
        return;
      }

      if (
        !deepLinkConvId &&
        !deepLinkContactId &&
        !autoSelectedDesktopRef.current &&
        !activeConversation &&
        loaded.length > 0 &&
        typeof window !== "undefined" &&
        window.innerWidth >= 1024
      ) {
        activateConversation(loaded[0], { syncUrl: false });
      }
    },
    [
      deepLinkConvId,
      deepLinkContactId,
      activeConversation,
      activateConversation,
    ]
  );

  const handleSelectConversation = useCallback(
    (conv: Conversation) => {
      setMobileShowThread(true);
      if (activeConversation?.id === conv.id) {
        if (deepLinkConvId !== conv.id) {
          router.replace(buildInboxThreadUrl(conv.id), { scroll: false });
        }
        return;
      }
      activateConversation(conv, { syncUrl: true, mobileOpen: true });
    },
    [activeConversation?.id, activateConversation, deepLinkConvId, router]
  );

  const handleCloseConversation = useCallback(() => {
    setMobileShowThread(false);
    setActiveConversation(null);
    setActiveContact(null);
    setMessages([]);
    autoSelectedForDeepLinkRef.current = null;
    autoSelectedDesktopRef.current = true;
    router.replace("/inbox", { scroll: false });
  }, [router]);

  const handleMessagesLoaded = useCallback(
    (loaded: Message[], conversationId: string) => {
      setMessages((prev) => mergeFetchedPage(prev, loaded, conversationId));
    },
    []
  );

  const handleOlderMessagesLoaded = useCallback((older: Message[]) => {
    setMessages((prev) => prependOlderMessages(prev, older));
  }, []);

  const handleNewMessage = useCallback((msg: Message) => {
    setMessages((prev) => {
      if (prev.some((m) => m.id === msg.id)) return prev;
      return [...prev, msg];
    });
    const preview = msg.content_text ?? `[${msg.content_type}]`;
    setConversations((prev) => {
      const updated = prev.map((c) =>
        c.id === msg.conversation_id
          ? {
              ...c,
              last_message_text: preview,
              last_message_at: msg.created_at,
              unread_count: 0,
            }
          : c
      );
      return updated.slice().sort(
        (a, b) =>
          new Date(b.last_message_at || 0).getTime() -
          new Date(a.last_message_at || 0).getTime()
      );
    });
    setActiveConversation((prev) =>
      prev && prev.id === msg.conversation_id
        ? { ...prev, last_message_text: preview, last_message_at: msg.created_at, unread_count: 0 }
        : prev
    );
  }, []);

  const handleUpdateMessage = useCallback(
    (id: string, updates: Partial<Message>) => {
      setMessages((prev) => applyMessageUpdate(prev, id, updates));
    },
    []
  );

  const handleStatusChange = useCallback(
    (conversationId: string, status: ConversationStatus) => {
      setConversations((prev) =>
        prev.map((c) => (c.id === conversationId ? { ...c, status } : c))
      );
      if (activeConversation?.id === conversationId) {
        setActiveConversation((prev) => (prev ? { ...prev, status } : prev));
      }
    },
    [activeConversation]
  );

  const handleAssignChange = useCallback(
    (conversationId: string, assignedAgentId: string | null) => {
      setConversations((prev) =>
        prev.map((c) =>
          c.id === conversationId
            ? { ...c, assigned_agent_id: assignedAgentId ?? undefined }
            : c
        )
      );
      if (activeConversation?.id === conversationId) {
        setActiveConversation((prev) =>
          prev
            ? { ...prev, assigned_agent_id: assignedAgentId ?? undefined }
            : prev
        );
      }
    },
    [activeConversation]
  );

  const handlePriorityChange = useCallback(
    (conversationId: string, priority: ConversationPriority) => {
      setConversations((prev) =>
        prev.map((c) => (c.id === conversationId ? { ...c, priority } : c))
      );
      if (activeConversation?.id === conversationId) {
        setActiveConversation((prev) => (prev ? { ...prev, priority } : prev));
      }
    },
    [activeConversation]
  );

  const handleMarkUnread = useCallback(
    (conversationId: string) => {
      setConversations((prev) =>
        prev.map((c) =>
          c.id === conversationId ? { ...c, unread_count: Math.max(1, c.unread_count) } : c
        )
      );
      if (activeConversation?.id === conversationId) {
        setActiveConversation(null);
        setActiveContact(null);
        setMessages([]);
      }
    },
    [activeConversation]
  );

  const handleArchiveConversation = useCallback(
    (conversationId: string) => {
      const nowIso = new Date().toISOString();
      setConversations((prev) =>
        prev.map((c) =>
          c.id === conversationId ? { ...c, archived_at: nowIso, status: "closed" } : c
        )
      );
      if (activeConversation?.id === conversationId) {
        setActiveConversation(null);
        setActiveContact(null);
        setMessages([]);
      }
    },
    [activeConversation]
  );

  const hasActiveConv = !!activeConversation;

  return (
    <div className="-m-4 flex h-[calc(100%+2rem)] flex-col overflow-hidden sm:-m-6 sm:h-[calc(100%+3rem)]">
      {whatsappConnected === false && (
        <div className="flex shrink-0 items-center justify-center gap-2 border-b border-amber-500/20 bg-amber-500/10 px-4 py-2">
          <WifiOff className="h-4 w-4 text-amber-400" />
          <p className="text-xs text-amber-400">
            {t("whatsappNotConnected")}
          </p>
        </div>
      )}

      <div className="flex flex-1 overflow-hidden">
        <div
          className={cn(
            "flex h-full min-w-0 flex-1 lg:flex-none",
            hasActiveConv && mobileShowThread ? "hidden lg:flex" : "flex"
          )}
        >
          <ConversationList
            activeConversationId={activeConversation?.id ?? null}
            onSelect={handleSelectConversation}
            conversations={conversations}
            onConversationsLoaded={handleConversationsLoaded}
            leadContactIds={leadContactIds}
            assigneeNames={assigneeNames}
            resyncToken={resyncToken}
            onSyncMeta={() => void handleSyncMeta()}
            syncingMeta={syncingMeta}
            initialFilter={parseInboxFilter(searchParams.get("filter"))}
            initialTags={initialData?.tags}
            initialLoaded={Boolean(initialData)}
          />
        </div>

        <div
          className={cn(
            "flex h-full min-w-0 flex-1 lg:flex",
            hasActiveConv && mobileShowThread ? "flex" : "hidden lg:flex"
          )}
        >
          <MessageThread
            conversation={activeConversation}
            contact={activeContact}
            messages={messages}
            onMessagesLoaded={handleMessagesLoaded}
            onOlderMessagesLoaded={handleOlderMessagesLoaded}
            onNewMessage={handleNewMessage}
            onUpdateMessage={handleUpdateMessage}
            onStatusChange={handleStatusChange}
            onAssignChange={handleAssignChange}
            onPriorityChange={handlePriorityChange}
            onMarkUnread={handleMarkUnread}
            onArchiveConversation={handleArchiveConversation}
            channelConnections={channelConnections}
            onBack={handleCloseConversation}
            resyncToken={resyncToken}
            onRefresh={handleManualRefresh}
            contactPanelOpen={contactPanelOpen}
            onToggleContactPanel={handleToggleContactPanel}
            externalDraft={externalDraft}
            initialPreloadConvId={
              initialDefaultConv && initialData?.initialPreloadConvId === initialDefaultConv.id
                ? initialData.initialPreloadConvId
                : null
            }
            initialReactions={
              initialDefaultConv && initialData?.initialPreloadConvId === initialDefaultConv.id
                ? initialData.initialReactions
                : undefined
            }
          />
        </div>

        {contactPanelOpen && panelFits && (
          <div className="hidden lg:block">
            <ContactSidebar
              contact={activeContact}
              conversationId={activeConversation?.id ?? null}
              initialTags={initialData?.tags}
              onUseRecoveryDraft={(text) =>
                setExternalDraft({ text, key: Date.now() })
              }
            />
          </div>
        )}
      </div>
    </div>
  );
}
