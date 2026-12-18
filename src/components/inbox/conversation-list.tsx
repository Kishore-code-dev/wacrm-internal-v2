"use client";

import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { createClient } from "@/lib/supabase/client";
import {
  CONVERSATION_SELECT,
  matchesContactFilters,
  normalizeConversations,
} from "@/lib/inbox/conversations";
import { applyInboxFilter, type InboxFilter } from "@/lib/inbox/inbox-filters";
import { isWidgetConversation } from "@/lib/inbox/composer-policy";
import { ChannelBadge } from "@/components/inbox/channel-badge";
import { cn } from "@/lib/utils";
import type { ChannelType, Conversation, ConversationStatus, Tag } from "@/types";
import { Search, ChevronDown, X, AlertCircle, RefreshCw, UserCheck, Target } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { useLocale, useTranslations } from "next-intl";
import { getDateLocale } from "@/i18n/date-locale";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ScrollArea } from "@/components/ui/scroll-area";

interface ConversationListProps {
  activeConversationId: string | null;
  onSelect: (conversation: Conversation) => void;
  conversations: Conversation[];
  onConversationsLoaded: (conversations: Conversation[]) => void;
  leadContactIds?: ReadonlySet<string>;
  assigneeNames?: ReadonlyMap<string, string>;
  resyncToken?: number;
  onSyncMeta?: () => void;
  syncingMeta?: boolean;
  initialFilter?: InboxFilter;
  initialTags?: Tag[];
  initialLoaded?: boolean;
}

const STATUS_COLORS: Record<ConversationStatus, string> = {
  open: "bg-primary",
  pending: "bg-amber-500",
  closed: "bg-muted-foreground",
};

export function ConversationList({
  activeConversationId,
  onSelect,
  conversations,
  onConversationsLoaded,
  leadContactIds,
  assigneeNames,
  resyncToken = 0,
  onSyncMeta,
  syncingMeta = false,
  initialFilter = "all",
  initialTags,
  initialLoaded = false,
}: ConversationListProps) {
  const t = useTranslations("Inbox.conversationList");

  const FILTER_OPTIONS: { label: string; value: InboxFilter }[] = useMemo(
    () => [
      { label: t("filterAll"), value: "all" },
      { label: t("filterUnread"), value: "unread" },
      { label: t("filterWaiting"), value: "waiting" },
      { label: "Assigned", value: "assigned" },
      { label: t("filterUnassigned"), value: "unassigned" },
      { label: t("filterExpiring"), value: "expiring" },
      { label: t("filterOpen"), value: "open" },
      { label: t("filterPending"), value: "pending" },
      { label: t("filterClosed"), value: "closed" },
    ],
    [t],
  );

  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<InboxFilter>(initialFilter);
  const [selectedChannel, setSelectedChannel] = useState<ChannelType | "widget" | "all">("all");
  const [now, setNow] = useState(() => Date.now());
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);
  const [loading, setLoading] = useState(!initialLoaded);
  const [tags, setTags] = useState<Tag[]>(initialTags ?? []);
  const [selectedTagIds, setSelectedTagIds] = useState<string[]>([]);
  const [selectedCompany, setSelectedCompany] = useState<string | null>(null);

  const onConversationsLoadedRef = useRef(onConversationsLoaded);
  useEffect(() => {
    onConversationsLoadedRef.current = onConversationsLoaded;
  });

  const skipInitialFetchRef = useRef(initialLoaded);
  const skipInitialTagsRef = useRef(Boolean(initialTags));

  useEffect(() => {
    if (skipInitialFetchRef.current && resyncToken === 0 && retryCount === 0) {
      skipInitialFetchRef.current = false;
      return;
    }
    skipInitialFetchRef.current = false;

    const supabase = createClient();
    let cancelled = false;

    (async () => {
      try {
        setFetchError(null);
        const { data, error } = await supabase
          .from("conversations")
          .select(CONVERSATION_SELECT)
          .order("last_message_at", { ascending: false });

        if (cancelled) return;

        if (error) {
          setFetchError(error.message || "Failed to load conversations");
          return;
        }

        onConversationsLoadedRef.current(normalizeConversations(data ?? []));
      } catch (err) {
        if (!cancelled) {
          setFetchError(err instanceof Error ? err.message : "Network error loading inbox");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [resyncToken, retryCount]);

  useEffect(() => {
    if (skipInitialTagsRef.current) {
      skipInitialTagsRef.current = false;
      return;
    }
    const supabase = createClient();
    let cancelled = false;
    (async () => {
      try {
        const { data } = await supabase.from("tags").select("*").order("name");
        if (!cancelled && data) setTags(data as Tag[]);
      } catch (err) {
        console.error("Failed to fetch inbox tags:", err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const companies = useMemo(() => {
    const set = new Set<string>();
    for (const c of conversations) {
      const co = c.contact?.company?.trim();
      if (co) set.add(co);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [conversations]);

  const tagsById = useMemo(() => {
    const m = new Map<string, Tag>();
    for (const t of tags) m.set(t.id, t);
    return m;
  }, [tags]);

  const filtered = useMemo(() => {
    let result = applyInboxFilter(conversations, filter, now);

    if (selectedChannel !== "all") {
      if (selectedChannel === "widget") {
        result = result.filter((c) => isWidgetConversation(c));
      } else if (selectedChannel === "whatsapp") {
        result = result.filter(
          (c) => (c.channel ?? "whatsapp") === "whatsapp" && !isWidgetConversation(c),
        );
      } else {
        result = result.filter((c) => c.channel === selectedChannel);
      }
    }

    if (selectedTagIds.length > 0 || selectedCompany !== null) {
      result = result.filter((c) =>
        matchesContactFilters(c, {
          tagIds: selectedTagIds,
          company: selectedCompany,
        }),
      );
    }

    if (search.trim()) {
      const q = search.toLowerCase();
      result = result.filter((c) => {
        const name = c.contact?.name?.toLowerCase() ?? "";
        const phone = c.contact?.phone?.toLowerCase() ?? "";
        const email = c.contact?.email?.toLowerCase() ?? "";
        const lastMsg = c.last_message_text?.toLowerCase() ?? "";
        return name.includes(q) || phone.includes(q) || email.includes(q) || lastMsg.includes(q);
      });
    }

    return result;
  }, [conversations, filter, now, search, selectedTagIds, selectedCompany, selectedChannel]);

  const toggleTag = useCallback((id: string) => {
    setSelectedTagIds((prev) =>
      prev.includes(id) ? prev.filter((t) => t !== id) : [...prev, id],
    );
  }, []);

  const clearContactFilters = useCallback(() => {
    setSelectedTagIds([]);
    setSelectedCompany(null);
  }, []);

  const hasContactFilters = selectedTagIds.length > 0 || selectedCompany !== null;

  const handleSearchChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      setSearch(e.target.value);
    },
    [],
  );

  const handleSelect = useCallback(
    (conv: Conversation) => {
      onSelect(conv);
    },
    [onSelect],
  );

  const activeFilter = FILTER_OPTIONS.find((o) => o.value === filter);

  return (
    <div className="flex h-full w-full flex-col border-r border-border bg-card/40 lg:w-72 xl:w-80">
      {/* Search + Filters */}
      <div className="space-y-2 border-b border-border p-3">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={handleSearchChange}
            placeholder={t("searchPlaceholder")}
            className="border-border bg-muted/50 pl-9 text-sm text-foreground placeholder-muted-foreground focus:border-primary/50"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1">
          <DropdownMenu>
            <DropdownMenuTrigger className="inline-flex h-7 items-center justify-center gap-1 whitespace-nowrap rounded-md px-2 text-xs text-muted-foreground hover:bg-muted hover:text-foreground">
              {activeFilter?.label ?? t("filterAll")}
              <ChevronDown className="h-3 w-3" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="border-border bg-popover">
              {FILTER_OPTIONS.map((opt) => (
                <DropdownMenuItem
                  key={opt.value}
                  onClick={() => setFilter(opt.value)}
                  className={cn(
                    "text-sm",
                    filter === opt.value ? "text-primary" : "text-popover-foreground",
                  )}
                >
                  {opt.label}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          <DropdownMenu>
            <DropdownMenuTrigger className="inline-flex h-7 items-center justify-center gap-1 whitespace-nowrap rounded-md px-2 text-xs text-muted-foreground hover:bg-muted hover:text-foreground">
              {selectedChannel === "all"
                ? "All channels"
                : selectedChannel === "widget"
                  ? "Website Widget"
                  : selectedChannel === "whatsapp"
                    ? "WhatsApp"
                    : selectedChannel === "instagram"
                      ? "Instagram (Disabled)"
                      : "Facebook (Disabled)"}
              <ChevronDown className="h-3 w-3" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="border-border bg-popover">
              {(["all", "whatsapp", "instagram", "facebook", "widget"] as const).map((ch) => (
                <DropdownMenuItem
                  key={ch}
                  onClick={() => setSelectedChannel(ch)}
                  className={cn(
                    "text-sm",
                    selectedChannel === ch
                      ? "text-primary"
                      : ch === "instagram" || ch === "facebook"
                        ? "text-muted-foreground"
                        : "text-popover-foreground",
                  )}
                >
                  {ch === "all"
                    ? "All channels"
                    : ch === "widget"
                      ? "Website Widget"
                      : ch === "whatsapp"
                        ? "WhatsApp"
                        : ch === "instagram"
                          ? "Instagram DM (Disabled)"
                          : "Facebook Messenger (Disabled)"}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          {tags.length > 0 && (
            <DropdownMenu>
              <DropdownMenuTrigger
                className={cn(
                  "inline-flex h-7 items-center justify-center gap-1 whitespace-nowrap rounded-md px-2 text-xs hover:bg-muted",
                  selectedTagIds.length > 0
                    ? "text-primary"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {t("tags")}
                {selectedTagIds.length > 0 && (
                  <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground">
                    {selectedTagIds.length}
                  </span>
                )}
                <ChevronDown className="h-3 w-3" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="max-h-64 w-56 border-border bg-popover">
                {tags.map((tg) => (
                  <DropdownMenuCheckboxItem
                    key={tg.id}
                    checked={selectedTagIds.includes(tg.id)}
                    onCheckedChange={() => toggleTag(tg.id)}
                    className="text-sm text-popover-foreground"
                  >
                    <span className="flex items-center gap-2">
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: tg.color }}
                      />
                      <span className="truncate">{tg.name}</span>
                    </span>
                  </DropdownMenuCheckboxItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )}

          {companies.length > 0 && (
            <DropdownMenu>
              <DropdownMenuTrigger
                className={cn(
                  "inline-flex h-7 max-w-40 items-center justify-center gap-1 rounded-md px-2 text-xs hover:bg-muted",
                  selectedCompany
                    ? "text-primary"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <span className="truncate">{selectedCompany ?? t("company")}</span>
                <ChevronDown className="h-3 w-3 shrink-0" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="max-h-64 w-56 border-border bg-popover">
                <DropdownMenuItem
                  onClick={() => setSelectedCompany(null)}
                  className={cn(
                    "text-sm",
                    selectedCompany === null ? "text-primary" : "text-popover-foreground",
                  )}
                >
                  {t("allCompanies")}
                </DropdownMenuItem>
                {companies.map((co) => (
                  <DropdownMenuItem
                    key={co}
                    onClick={() => setSelectedCompany(co)}
                    className={cn(
                      "text-sm",
                      selectedCompany === co ? "text-primary" : "text-popover-foreground",
                    )}
                  >
                    <span className="truncate">{co}</span>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )}

          {onSyncMeta && (
            <button
              type="button"
              onClick={onSyncMeta}
              disabled={syncingMeta}
              title="Pull recent Instagram & Facebook Messenger DMs directly from Meta Graph API"
              className="ml-auto inline-flex h-7 items-center gap-1 rounded-md border border-border bg-background/70 px-2 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50"
            >
              <RefreshCw className={cn("h-3 w-3", syncingMeta && "animate-spin")} />
              <span className="whitespace-nowrap">{syncingMeta ? "Syncing..." : "Sync Meta DMs"}</span>
            </button>
          )}
        </div>

        {hasContactFilters && (
          <div className="flex flex-wrap items-center gap-1">
            {selectedTagIds.map((id) => {
              const tag = tagsById.get(id);
              return (
                <button
                  key={id}
                  onClick={() => toggleTag(id)}
                  className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] text-foreground hover:bg-muted/70"
                >
                  <span
                    className="h-1.5 w-1.5 shrink-0 rounded-full"
                    style={{ backgroundColor: tag?.color ?? "var(--muted-foreground)" }}
                  />
                  <span className="max-w-24 truncate">{tag?.name ?? t("tags")}</span>
                  <X className="h-3 w-3" />
                </button>
              );
            })}
            {selectedCompany && (
              <button
                onClick={() => setSelectedCompany(null)}
                className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] text-foreground hover:bg-muted/70"
              >
                <span className="max-w-24 truncate">{selectedCompany}</span>
                <X className="h-3 w-3" />
              </button>
            )}
            <button
              onClick={clearContactFilters}
              className="px-1 text-[11px] text-muted-foreground hover:text-foreground"
            >
              {t("clearAll")}
            </button>
          </div>
        )}
      </div>

      {fetchError && (
        <div className="flex items-center justify-between gap-2 border-b border-red-500/25 bg-red-500/10 px-3 py-2 text-xs text-red-300">
          <span className="flex items-center gap-1.5 truncate">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{fetchError}</span>
          </span>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              setRetryCount((c) => c + 1);
            }}
            className="inline-flex shrink-0 items-center gap-1 rounded border border-red-400/30 px-2 py-0.5 text-[11px] font-medium hover:bg-red-500/20"
          >
            <RefreshCw className="h-3 w-3" />
            Retry
          </button>
        </div>
      )}

      <ScrollArea className="min-h-0 flex-1">
        {loading ? (
          <div className="space-y-2 p-3">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="flex items-center gap-3 rounded-xl p-2">
                <div className="h-10 w-10 shrink-0 animate-pulse rounded-full bg-muted" />
                <div className="flex-1 space-y-2">
                  <div className="h-3.5 w-28 animate-pulse rounded bg-muted" />
                  <div className="h-3 w-44 animate-pulse rounded bg-muted" />
                </div>
              </div>
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="px-4 py-12 text-center">
            <p className="text-sm text-muted-foreground">{t("noConversations")}</p>
          </div>
        ) : (
          <div className="flex flex-col">
            {filtered.map((conv) => (
              <ConversationItem
                key={conv.id}
                conversation={conv}
                isActive={conv.id === activeConversationId}
                hasLead={Boolean(conv.contact_id && leadContactIds?.has(conv.contact_id))}
                assigneeName={
                  conv.assigned_agent_id ? assigneeNames?.get(conv.assigned_agent_id) ?? "Assigned" : null
                }
                onSelect={handleSelect}
                t={t}
              />
            ))}
          </div>
        )}
      </ScrollArea>
    </div>
  );
}

interface ConversationItemProps {
  conversation: Conversation;
  isActive: boolean;
  hasLead: boolean;
  assigneeName: string | null;
  onSelect: (conversation: Conversation) => void;
  t: ReturnType<typeof useTranslations>;
}

function ConversationItem({
  conversation,
  isActive,
  hasLead,
  assigneeName,
  onSelect,
  t,
}: ConversationItemProps) {
  const dateLocale = getDateLocale(useLocale());
  const contact = conversation.contact;
  const displayName = contact?.name || contact?.phone || t("unknown");
  const initials = displayName.charAt(0).toUpperCase();
  const isWidget = isWidgetConversation(conversation);

  const handleClick = useCallback(() => {
    onSelect(conversation);
  }, [onSelect, conversation]);

  const timeAgo = conversation.last_message_at
    ? formatDistanceToNow(new Date(conversation.last_message_at), {
        locale: dateLocale,
        addSuffix: false,
      })
    : "";

  const priority = conversation.priority ?? "normal";
  const isInstagram = conversation.channel === "instagram" && !isWidget;
  const isDisabledChannel =
    (conversation.channel === "instagram" || conversation.channel === "facebook") && !isWidget;
  const igSubtitle =
    isInstagram && contact?.ig_username
      ? `@${contact.ig_username.replace(/^@/, "")}`
      : null;

  return (
    <button
      onClick={handleClick}
      className={cn(
        "flex w-full items-start gap-3 border-b border-border/60 px-3 py-3 text-left transition-colors hover:bg-muted/50",
        isDisabledChannel && "opacity-65",
        isActive && "bg-muted/80 ring-1 ring-inset ring-border opacity-100",
      )}
    >
      {/* Avatar */}
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-medium text-foreground">
        {contact?.avatar_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={contact.avatar_url}
            alt={displayName}
            referrerPolicy="no-referrer"
            className="h-10 w-10 rounded-full object-cover"
          />
        ) : (
          initials
        )}
      </div>

      {/* Content */}
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="truncate text-sm font-medium text-foreground">{displayName}</span>
            <ChannelBadge channel={conversation.channel} isWidget={isWidget} compact />
          </div>
          <span className="shrink-0 tabular-nums text-[10px] text-muted-foreground">{timeAgo}</span>
        </div>

        <div className="mt-0.5 flex items-center justify-between gap-2">
          <p className="truncate text-xs text-muted-foreground">
            {conversation.last_message_text || t("noMessagesYet")}
          </p>
          <div className="flex shrink-0 items-center gap-1.5">
            {conversation.unread_count > 0 && (
              <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 tabular-nums text-[10px] font-bold text-primary-foreground">
                {conversation.unread_count}
              </span>
            )}
            <span
              className={cn("h-2 w-2 rounded-full", STATUS_COLORS[conversation.status])}
              title={conversation.status}
            />
          </div>
        </div>

        {/* Clean unboxed metadata row */}
        {(igSubtitle || priority === "urgent" || priority === "high" || assigneeName || hasLead) && (
          <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-muted-foreground">
            {igSubtitle && (
              <span className="truncate text-zinc-400 in-data-[mode=light]:text-zinc-600">
                {igSubtitle}
              </span>
            )}
            {(priority === "urgent" || priority === "high") && (
              <>
                {igSubtitle && <span aria-hidden="true">·</span>}
                <span
                  className={cn(
                    "font-semibold capitalize",
                    priority === "urgent"
                      ? "text-red-400 in-data-[mode=light]:text-red-600"
                      : "text-amber-400 in-data-[mode=light]:text-amber-700",
                  )}
                >
                  {priority}
                </span>
              </>
            )}
            {assigneeName && (
              <>
                {(igSubtitle || priority === "urgent" || priority === "high") && (
                  <span aria-hidden="true">·</span>
                )}
                <span className="inline-flex max-w-28 items-center gap-1 truncate">
                  <UserCheck className="h-2.5 w-2.5 shrink-0 text-primary" />
                  <span className="truncate">{assigneeName}</span>
                </span>
              </>
            )}
            {hasLead && (
              <>
                {(igSubtitle || priority === "urgent" || priority === "high" || assigneeName) && (
                  <span aria-hidden="true">·</span>
                )}
                <span className="inline-flex shrink-0 items-center gap-0.5 font-medium text-emerald-400 in-data-[mode=light]:text-emerald-700">
                  <Target className="h-2.5 w-2.5" />
                  Lead
                </span>
              </>
            )}
          </div>
        )}
      </div>
    </button>
  );
}
