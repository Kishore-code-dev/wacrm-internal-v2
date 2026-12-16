"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  ArrowUpRight,
  BarChart3,
  Bell,
  Bot,
  Briefcase,
  Building2,
  CheckCircle2,
  CheckSquare,
  Clock,
  DollarSign,
  Download,
  Filter,
  Flame,
  GitBranch,
  Globe,
  HeartHandshake,
  LayoutDashboard,
  Lightbulb,
  Loader2,
  LogOut,
  Megaphone,
  Menu,
  MessageSquare,
  Package,
  Plug,
  Plus,
  Radio,
  RotateCcw,
  Search,
  Send,
  ServerCog,
  Settings,
  Sparkles,
  Target,
  TrendingUp,
  Users,
  Workflow,
  X,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { apiClient } from "@/lib/api/client";
import { GlobalSearchTrigger } from "@/components/layout/global-search";
import { ModeToggle } from "@/components/layout/mode-toggle";
import { hasMinRole, type AccountRole } from "@/lib/auth/roles";
import type { PriorityItem } from "@/types";
import glassBackdrop from "@/assets/images/wacrm_glass_backdrop_1796023478404.jpg";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/use-auth";
import { createClient } from "@/lib/supabase/client";
import { isSqlBrowserMode } from "@/lib/supabase/dummy-fetch";
import { formatCurrencyShort } from "@/lib/currency";
import {
  OVERVIEW_RANGES,
  browserTimeZone,
  type DashboardOverview,
  type OverviewRange,
} from "@/lib/dashboard/overview";
import type { ActivityItem } from "@/lib/dashboard/types";
import {
  CHANNEL_LABELS,
  DEFAULT_SLA_SETTINGS,
  buildWorkspaceContactsCsv,
  computePipelineBarPercent,
  computeTargetPercent,
  filterWorkspaceContacts,
  formatRelativeTimeShort,
  type ChannelFilter,
  type WorkspaceAutomationInfo,
  type WorkspaceBroadcastInfo,
  type WorkspaceChannel,
  type WorkspaceChannelConnection,
  type WorkspaceContact,
  type WorkspaceLeadSignalItem,
  type WorkspaceNotificationItem,
  type WorkspaceSlaSettings,
  type WorkspaceStageSummary,
} from "@/lib/crm-dashboard/data";
import {
  loadWorkspaceDashboardData,
  type WorkspaceDashboardData,
} from "@/lib/crm-dashboard/load-workspace";
import {
  AddContactDialog,
  CreateDealDialog,
  SendMessageDialog,
  WorkspaceAiDialog,
  WorkspaceTargetsDialog,
  type NewContactInput,
} from "@/components/crm/crm-dialogs";

interface NavLinkItem {
  label: string;
  href: string;
  icon: LucideIcon;
  badge?: string;
  minRole?: AccountRole;
}

const COMMAND_NAV: NavLinkItem[] = [
  { label: "Business Overview", href: "/", icon: LayoutDashboard },
  { label: "Today's Priorities", href: "/priorities", icon: Flame },
  { label: "Inbox", href: "/inbox", icon: MessageSquare },
  { label: "Notifications", href: "/notifications", icon: Bell },
];

const CRM_NAV: NavLinkItem[] = [
  { label: "Contacts", href: "/contacts", icon: Users },
  { label: "Companies", href: "/companies", icon: Building2 },
  { label: "Leads", href: "/leads", icon: Target },
  { label: "Sales Pipeline", href: "/pipelines", icon: GitBranch },
  { label: "Intent Memory", href: "/requirements", icon: Lightbulb },
  { label: "Opportunity Recovery", href: "/recovery", icon: RotateCcw },
  { label: "Products & Stock", href: "/products", icon: Package },
  { label: "After-Sales", href: "/after-sales", icon: HeartHandshake },
  { label: "Follow-Ups & Tasks", href: "/tasks", icon: CheckSquare },
];

const MARKETING_NAV: NavLinkItem[] = [
  { label: "Marketing Hub", href: "/marketing", icon: Megaphone },
  { label: "Broadcasts", href: "/broadcasts", icon: Radio },
  { label: "Content Studio", href: "/content-studio", icon: Sparkles },
  { label: "Channels", href: "/channels", icon: Plug },
  { label: "Website Widget", href: "/widget", icon: Globe },
];

const AUTOMATION_NAV: NavLinkItem[] = [
  { label: "Automations", href: "/automations", icon: Zap },
  { label: "Flows", href: "/flows", icon: Workflow, badge: "Beta" },
  { label: "AI Workforce", href: "/agents", icon: Bot },
];

const INTELLIGENCE_NAV: NavLinkItem[] = [
  { label: "Reports & BI", href: "/reports", icon: BarChart3 },
  { label: "Platform Admin", href: "/platform", icon: ServerCog, minRole: "admin" },
];

const CHANNEL_ACCENT: Record<WorkspaceChannel, string> = {
  whatsapp: "text-emerald-300 in-data-[mode=light]:text-emerald-700",
  instagram: "text-white/50 in-data-[mode=light]:text-muted-foreground",
  facebook: "text-white/50 in-data-[mode=light]:text-muted-foreground",
  widget: "text-violet-300 in-data-[mode=light]:text-violet-700",
};

const FILTER_CYCLE: ChannelFilter[] = ["all", "whatsapp", "instagram", "facebook"];

const RANGE_LABELS: Record<OverviewRange, string> = {
  1: "24h",
  7: "7d",
  15: "15d",
  30: "30d",
};

interface CRMDashboardProps {
  initialData?: WorkspaceDashboardData;
}

export function CRMDashboard({ initialData }: CRMDashboardProps) {
  const { account, accountId, accountRole, defaultCurrency, profile, signOut } = useAuth();
  const effectiveRole: AccountRole = accountRole ?? "owner";
  const supabase = useMemo(() => createClient(), []);

  const [range, setRange] = useState<OverviewRange>(initialData?.range ?? 7);
  const [searchQuery, setSearchQuery] = useState("");
  const [channelFilter, setChannelFilter] = useState<ChannelFilter>("all");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [desktopNavOpen, setDesktopNavOpen] = useState(true);

  const handleToggleMenu = useCallback(() => {
    if (typeof window !== "undefined" && window.innerWidth >= 1024) {
      setDesktopNavOpen((prev) => !prev);
    } else {
      setMobileNavOpen((prev) => !prev);
    }
  }, []);

  const [loading, setLoading] = useState(!initialData);
  const [overview, setOverview] = useState<DashboardOverview | null>(
    initialData?.overview ?? null
  );
  const [contacts, setContacts] = useState<WorkspaceContact[]>(
    initialData?.contacts ?? []
  );
  const [channels, setChannels] = useState<WorkspaceChannelConnection[]>(
    initialData?.channels ?? []
  );
  const [stages, setStages] = useState<WorkspaceStageSummary[]>(
    initialData?.stages ?? []
  );
  const [pipelineId, setPipelineId] = useState<string>(
    initialData?.pipelineId ?? "pipeline-1"
  );
  const [automations, setAutomations] = useState<WorkspaceAutomationInfo[]>(
    initialData?.automations ?? []
  );
  const [leadSignals, setLeadSignals] = useState<WorkspaceLeadSignalItem[]>(
    initialData?.leadSignals ?? []
  );
  const [activities, setActivities] = useState<ActivityItem[]>(
    initialData?.activities ?? []
  );
  const [notifications, setNotifications] = useState<WorkspaceNotificationItem[]>(
    initialData?.notifications ?? []
  );
  const [latestBroadcastState, setLatestBroadcastState] =
    useState<WorkspaceBroadcastInfo | null>(
      initialData?.latestBroadcastState ?? null
    );
  const [aiModelLabel, setAiModelLabel] = useState(
    initialData?.aiModelLabel ?? "Auto-Reply Ready"
  );
  const [aiActive, setAiActive] = useState(initialData?.aiActive ?? true);
  const [aiHasKey, setAiHasKey] = useState(initialData?.aiHasKey ?? false);
  const [slaSettings, setSlaSettings] = useState<WorkspaceSlaSettings>(
    initialData?.slaSettings ?? DEFAULT_SLA_SETTINGS
  );

  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [addContactOpen, setAddContactOpen] = useState(false);
  const [sendMessageOpen, setSendMessageOpen] = useState(false);
  const [createDealOpen, setCreateDealOpen] = useState(false);
  const [aiDialogOpen, setAiDialogOpen] = useState(false);
  const [targetsOpen, setTargetsOpen] = useState(false);
  const [priorities, setPriorities] = useState<PriorityItem[]>(
    initialData?.priorities ?? []
  );
  const [opsSummary, setOpsSummary] = useState<{
    waitingReqs: number;
    readyRecovery: number;
    recoverableUsd: number;
    outOfStock: number;
    openComplaints: number;
  }>(
    initialData?.opsSummary ?? {
      waitingReqs: 0,
      readyRecovery: 0,
      recoverableUsd: 0,
      outOfStock: 0,
      openComplaints: 0,
    }
  );
  const [generatingInsights, setGeneratingInsights] = useState(false);
  const [seedingSample, setSeedingSample] = useState(false);
  const initialRangeRef = useRef<OverviewRange>(initialData?.range ?? 7);
  const hasInitialDataRef = useRef(Boolean(initialData));
  const prioritiesReqSeqRef = useRef(0);
  const workspaceReqSeqRef = useRef(0);

  const loadPriorities = useCallback(async (selectedRange: OverviewRange) => {
    const reqSeq = ++prioritiesReqSeqRef.current;
    try {
      const qs = `?days=${selectedRange}`;
      const [priJson, reqJson, recJson, prodJson, asJson] = await Promise.all([
        apiClient.get<{ items?: PriorityItem[] }>(`/api/priorities${qs}`).catch(() => ({ items: [] })),
        apiClient.get<{ data?: Array<{ status: string }> }>(`/api/requirements${qs}`).catch(() => ({ data: [] })),
        apiClient.get<{ summary?: { ready?: number; recoverableValueUsd?: number } }>(`/api/recovery${qs}`).catch(() => ({ summary: {} as { ready?: number; recoverableValueUsd?: number } })),
        apiClient.get<{ data?: Array<{ availability_status: string; available_qty: number }> }>("/api/products").catch(() => ({ data: [] })),
        apiClient.get<{ summary?: { openTickets?: number } }>(`/api/after-sales${qs}`).catch(() => ({ summary: {} as { openTickets?: number } })),
      ]);
      if (reqSeq !== prioritiesReqSeqRef.current) return;
      if (Array.isArray(priJson.items)) {
        setPriorities(priJson.items);
      }
      setOpsSummary({
        waitingReqs: (reqJson.data ?? []).filter((r) => !["converted", "lost", "cancelled", "expired"].includes(r.status)).length,
        readyRecovery: Number(recJson.summary?.ready ?? 0),
        recoverableUsd: Number(recJson.summary?.recoverableValueUsd ?? 0),
        outOfStock: (prodJson.data ?? []).filter((p) => p.available_qty <= 0 || p.availability_status === "out_of_stock").length,
        openComplaints: Number(asJson.summary?.openTickets ?? 0),
      });
    } catch {
      // ignore background error
    }
  }, []);

  const loadWorkspaceData = useCallback(
    async (selectedRange: OverviewRange) => {
      const reqSeq = ++workspaceReqSeqRef.current;
      try {
        const tz = browserTimeZone();
        const data: WorkspaceDashboardData = isSqlBrowserMode()
          ? await apiClient.get<WorkspaceDashboardData>(
              `/api/dashboard/workspace?days=${selectedRange}&tz=${encodeURIComponent(tz)}`
            )
          : await loadWorkspaceDashboardData(supabase, selectedRange, tz);
        if (reqSeq !== workspaceReqSeqRef.current) return;
        if (data.overview) setOverview(data.overview);
        setActivities(data.activities);
        setContacts(data.contacts);
        setChannels(data.channels);
        setPipelineId(data.pipelineId);
        setStages(data.stages);
        setAutomations(data.automations);
        setLeadSignals(data.leadSignals);
        setNotifications(data.notifications);
        setAiModelLabel(data.aiModelLabel);
        setAiActive(data.aiActive);
        setAiHasKey(data.aiHasKey);
        setSlaSettings(data.slaSettings);
        setLatestBroadcastState(data.latestBroadcastState);
        setPriorities(data.priorities);
        setOpsSummary(data.opsSummary);
      } catch {
        // ignore background error and keep current state
      } finally {
        if (reqSeq === workspaceReqSeqRef.current) {
          setLoading(false);
        }
      }
    },
    [supabase]
  );

  const handleSelectRange = useCallback(
    (nextRange: OverviewRange) => {
      setRange(nextRange);
      void loadWorkspaceData(nextRange);
    },
    [loadWorkspaceData]
  );

  useEffect(() => {
    if (!hasInitialDataRef.current) {
      void loadPriorities(initialRangeRef.current);
      void loadWorkspaceData(initialRangeRef.current);
    }
  }, [loadPriorities, loadWorkspaceData]);

  async function handleGenerateInsights() {
    setGeneratingInsights(true);
    try {
      const res = await fetch("/api/ai/workforce/insights", { method: "POST" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Could not generate insights");
        return;
      }
      toast.success("AI Business Insights generated and added to Priorities & AI Workforce.");
      await loadPriorities(range);
    } catch {
      toast.error("Network error generating insights");
    } finally {
      setGeneratingInsights(false);
    }
  }


  const filteredContacts = useMemo(
    () => filterWorkspaceContacts(contacts, searchQuery, channelFilter),
    [contacts, searchQuery, channelFilter]
  );

  const openConversationsCount = useMemo(() => {
    const teamOpen = (overview?.replies.team ?? []).reduce(
      (sum, member) => sum + member.open,
      0
    );
    return Math.max(teamOpen, overview?.attention.waiting ?? 0);
  }, [overview]);

  const unreadMessagesCount = useMemo(
    () =>
      contacts.reduce((sum, c) => sum + c.unreadCount, 0) ||
      (overview?.attention.waiting ?? 0),
    [contacts, overview]
  );

  const pipelineTotalValue = useMemo(
    () => stages.reduce((sum, s) => sum + s.totalValue, 0),
    [stages]
  );

  const totalDealsCount = useMemo(
    () => stages.reduce((sum, s) => sum + s.dealCount, 0),
    [stages]
  );

  const latestBroadcast: WorkspaceBroadcastInfo | null = useMemo(() => {
    if (latestBroadcastState) return latestBroadcastState;
    const b = overview?.campaigns?.latestBroadcast;
    if (!b) return null;
    return {
      id: b.id,
      name: b.name,
      status: b.status,
      recipients: b.recipients,
      delivered: b.delivered,
      read: b.read,
    };
  }, [latestBroadcastState, overview]);

  const connectedChannelsCount = channels.filter(
    (c) => c.status === "connected"
  ).length;
  const unreadNotifCount = notifications.filter((n) => !n.read).length;
  const workspaceTitle = account?.name || "WACRM Workspace";
  const pipelineGoalPercent = computeTargetPercent(
    pipelineTotalValue,
    slaSettings.monthlyRevenueGoal
  );
  const broadcastReadPercent = latestBroadcast
    ? computeTargetPercent(latestBroadcast.read, latestBroadcast.delivered)
    : 0;
  const totalAutomationRuns = automations.reduce((s, a) => s + a.runCount, 0);

  function handleCycleChannelFilter() {
    const idx = FILTER_CYCLE.indexOf(channelFilter);
    setChannelFilter(FILTER_CYCLE[(idx + 1) % FILTER_CYCLE.length]);
  }

  function handleExportCsv() {
    const csv = buildWorkspaceContactsCsv(filteredContacts);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "wacrm-contacts.csv";
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
    toast.success(`Exported ${filteredContacts.length} workspace contacts`);
  }

  async function handleAddContact(input: NewContactInput) {
    const { error } = await supabase.from("contacts").insert({
      account_id: accountId ?? undefined,
      name: input.name,
      phone: input.phone,
      phone_normalized: input.phone.replace(/\D/g, ""),
      company: input.company || null,
      email: input.email || null,
      primary_channel: input.channel,
    });
    if (error) throw new Error(error.message);
    toast.success(`${input.name} added to workspace contacts`);
    await loadWorkspaceData(range);
  }

  async function handleSeedSampleData() {
    setSeedingSample(true);
    try {
      const res = await fetch("/api/workspace/seed-sample", {
        method: "POST",
        credentials: "include",
      });
      const payload = (await res.json().catch(() => ({}))) as {
        seeded?: boolean;
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        toast.error(payload.error || "Could not load sample data.");
        return;
      }
      toast.success(
        payload.seeded
          ? "Loaded sample contacts, inbox chats, deals, and tasks."
          : payload.message || "Workspace already has CRM data.",
      );
      await loadWorkspaceData(range);
    } catch {
      toast.error("Could not load sample data.");
    } finally {
      setSeedingSample(false);
    }
  }

  async function handleSendMessage(input: {
    contactId: string;
    channel: WorkspaceChannel;
    text: string;
  }) {
    const contact = contacts.find((c) => c.id === input.contactId);
    const channelParam =
      input.channel === "widget" ? "whatsapp" : input.channel;
    const res = await fetch("/api/whatsapp/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        conversation_id: contact?.conversationId || undefined,
        contact_id: input.contactId,
        channel: channelParam,
        message_type: "text",
        content_text: input.text,
      }),
    });
    const payload = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(payload?.error || `Failed to send (${res.status})`);
    }

    toast.success(
      `Sent ${CHANNEL_LABELS[input.channel]} reply to ${contact?.name ?? "contact"}`
    );
    await loadWorkspaceData(range);
  }

  async function handleCreateDeal(input: {
    title: string;
    contactId: string;
    stageId: string;
    value: number;
  }) {
    const selectedStage = stages.find((s) => s.id === input.stageId);
    const isWonStage = selectedStage?.name.toLowerCase().includes("won");
    const { error } = await supabase.from("deals").insert({
      account_id: accountId ?? undefined,
      pipeline_id: pipelineId,
      stage_id: input.stageId,
      contact_id: input.contactId,
      title: input.title,
      value: input.value,
      currency: defaultCurrency,
      status: isWonStage ? "won" : "open",
      won_at: isWonStage ? new Date().toISOString() : null,
    });
    if (error) throw new Error(error.message);
    toast.success(`Deal "${input.title}" created`);
    await loadWorkspaceData(range);
  }

  async function handleSaveSlaSettings(next: WorkspaceSlaSettings) {
    if (accountId) {
      await supabase
        .from("accounts")
        .update({ reply_target_minutes: next.replyTargetMinutes })
        .eq("id", accountId);
    }
    setSlaSettings(next);
    toast.success("Workspace SLA & goal settings updated");
    await loadWorkspaceData(range);
  }

  async function handleMarkAllRead() {
    const unreadIds = notifications.filter((n) => !n.read).map((n) => n.id);
    if (unreadIds.length > 0) {
      await supabase
        .from("notifications")
        .update({ read: true })
        .in("id", unreadIds);
    }
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    setNotificationsOpen(false);
    toast.success("Notifications marked as read");
  }

  function renderNavGroup(title: string, items: NavLinkItem[]) {
    const visible = items.filter(
      (item) => !item.minRole || hasMinRole(effectiveRole, item.minRole),
    );
    if (visible.length === 0) return null;
    return (
      <div className="space-y-0.5">
        <p className="px-2 text-[11px] font-medium tracking-wide text-white/55 in-data-[mode=light]:text-muted-foreground">
          {title}
        </p>
        <div className="space-y-0.5">
          {visible.map((item) => {
            const Icon = item.icon;
            const isDashboard = item.href === "/";
            const showUnread =
              item.href === "/inbox" && unreadMessagesCount > 0;
            return (
              <Link
                key={item.href}
                href={item.href}
                prefetch={false}
                onClick={() => setMobileNavOpen(false)}
                className={`flex h-7 w-full items-center justify-between rounded-xl px-2.5 text-[13px] font-medium transition-all duration-150 ${
                  isDashboard
                    ? "border border-white/30 bg-white/20 text-white in-data-[mode=light]:border-primary/30 in-data-[mode=light]:bg-primary-soft in-data-[mode=light]:text-primary"
                    : "border border-transparent text-white/80 hover:bg-white/10 hover:text-white in-data-[mode=light]:text-foreground/80 in-data-[mode=light]:hover:bg-black/5 in-data-[mode=light]:hover:text-foreground"
                }`}
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate whitespace-nowrap">{item.label}</span>
                </span>
                <span className="ml-2 flex shrink-0 items-center gap-1">
                  {item.badge && (
                    <span className="rounded-full border border-amber-400/40 bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-amber-200 in-data-[mode=light]:border-amber-600/30 in-data-[mode=light]:text-amber-800">
                      {item.badge}
                    </span>
                  )}
                  {showUnread && (
                    <span className="rounded-full bg-emerald-500/25 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-200 tabular-nums in-data-[mode=light]:text-emerald-800">
                      {unreadMessagesCount}
                    </span>
                  )}
                </span>
              </Link>
            );
          })}
        </div>
      </div>
    );
  }

  const sidebarContent = (
    <>
      <div className="flex items-center justify-between lg:justify-center">
        <div className="lg:text-center">
          <h2 className="text-lg xl:text-xl font-bold tracking-tight text-white in-data-[mode=light]:text-foreground">
            WACRM
          </h2>
          <p className="mt-0.5 truncate text-[11px] text-white/70 in-data-[mode=light]:text-muted-foreground">
            {workspaceTitle}
          </p>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Close navigation menu"
          onClick={() => setMobileNavOpen(false)}
          className="h-9 w-9 rounded-xl text-white/80 hover:bg-white/10 in-data-[mode=light]:text-muted-foreground in-data-[mode=light]:hover:bg-black/5 in-data-[mode=light]:hover:text-foreground lg:hidden"
        >
          <X className="h-5 w-5" />
        </Button>
      </div>

      <nav aria-label="Workspace navigation" className="space-y-1.5">
        {renderNavGroup("Command Center", COMMAND_NAV)}
        {renderNavGroup("CRM & Revenue", CRM_NAV)}
        {renderNavGroup("Marketing & Channels", MARKETING_NAV)}
        {renderNavGroup("Automation & AI", AUTOMATION_NAV)}
        {renderNavGroup("Intelligence", INTELLIGENCE_NAV)}
      </nav>

      <div className="mt-auto border-t border-white/15 pt-2 space-y-1.5 in-data-[mode=light]:border-black/10">
        <div className="rounded-2xl border border-emerald-400/30 bg-gradient-to-br from-emerald-500/20 to-teal-500/15 p-2 in-data-[mode=light]:border-emerald-600/25 in-data-[mode=light]:from-emerald-500/15 in-data-[mode=light]:to-teal-500/10">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-white in-data-[mode=light]:text-foreground">
              <Plug className="h-3.5 w-3.5 text-emerald-300 shrink-0 in-data-[mode=light]:text-emerald-700" />
              WhatsApp Live
            </span>
            <span className="text-xs font-semibold text-emerald-200 tabular-nums in-data-[mode=light]:text-emerald-800">
              {connectedChannelsCount}/{Math.max(channels.length, 3)}
            </span>
          </div>
          <p className="mt-0.5 text-[10px] text-white/75 in-data-[mode=light]:text-muted-foreground">
            WhatsApp Active · IG &amp; FB Disabled
          </p>
          <Link
            href="/channels"
            prefetch={false}
            className="mt-1.5 flex h-7 w-full items-center justify-center rounded-xl bg-white/20 hover:bg-white/30 border border-white/25 text-xs font-semibold text-white transition-all duration-150 in-data-[mode=light]:border-emerald-700/20 in-data-[mode=light]:bg-white/80 in-data-[mode=light]:text-emerald-900 in-data-[mode=light]:hover:bg-white"
          >
            Manage Channels
          </Link>
        </div>

        <div className="space-y-0.5">
          <Link
            href="/settings"
            prefetch={false}
            className="flex h-7 w-full items-center rounded-xl px-2.5 text-[13px] font-medium text-white/80 hover:bg-white/10 hover:text-white transition-colors in-data-[mode=light]:text-foreground/80 in-data-[mode=light]:hover:bg-black/5 in-data-[mode=light]:hover:text-foreground"
          >
            <Settings className="mr-2.5 h-4 w-4 shrink-0" />
            <span className="truncate">Settings</span>
          </Link>
          <button
            type="button"
            onClick={() => void signOut()}
            className="flex h-7 w-full items-center rounded-xl px-2.5 text-[13px] font-medium text-white/80 hover:bg-white/10 hover:text-white transition-colors in-data-[mode=light]:text-foreground/80 in-data-[mode=light]:hover:bg-black/5 in-data-[mode=light]:hover:text-foreground"
          >
            <LogOut className="mr-2.5 h-4 w-4 shrink-0" />
            <span className="truncate">
              {profile?.full_name ? `Sign out (${profile.full_name})` : "Sign out"}
            </span>
          </button>
        </div>
      </div>
    </>
  );

  return (
    <div className="min-h-screen lg:h-screen relative lg:overflow-hidden font-sans text-white in-data-[mode=light]:text-foreground">
      {/* Fallback deep atmospheric mesh gradient */}
      <div
        aria-hidden="true"
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(circle at 20% 20%, rgba(16, 185, 129, 0.28), transparent 45%), radial-gradient(circle at 80% 25%, rgba(245, 158, 11, 0.25), transparent 45%), linear-gradient(135deg, #090d16 0%, #0f172a 55%, #111827 100%)",
        }}
      />
      {/* Generated fluted refractive glass backdrop */}
      <Image
        src={glassBackdrop}
        alt=""
        fill
        sizes="100vw"
        quality={60}
        placeholder="blur"
        priority
        referrerPolicy="no-referrer"
        className="object-cover object-center"
      />
      {/* Scrim for guaranteed AA contrast across all glass cards */}
      <div aria-hidden="true" className="absolute inset-0 bg-black/40 in-data-[mode=light]:bg-white/75" />

      {/* Mobile slide-over navigation drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <button
            type="button"
            aria-label="Close navigation backdrop"
            onClick={() => setMobileNavOpen(false)}
            className="fixed inset-0 bg-black/60 backdrop-blur-sm"
          />
          <aside className="relative z-10 flex h-full w-72 flex-col gap-3 overflow-y-auto backdrop-blur-2xl bg-slate-950/90 border-r border-white/20 p-5 in-data-[mode=light]:border-black/10 in-data-[mode=light]:bg-white/95">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* 3-column frosted dashboard layout */}
      <div
        className={`relative z-10 p-4 sm:p-5 grid grid-cols-1 gap-4 lg:gap-5 lg:h-screen ${
          desktopNavOpen
            ? "lg:grid-cols-[232px_minmax(0,1fr)_224px] xl:grid-cols-[240px_minmax(0,1fr)_248px]"
            : "lg:grid-cols-[minmax(0,1fr)_224px] xl:grid-cols-[minmax(0,1fr)_248px]"
        }`}
      >
        {/* 1. Left Navigation Sidebar (desktop) */}
        <aside
          className={`${
            desktopNavOpen ? "hidden lg:flex" : "hidden"
          } lg:max-h-[calc(100vh-2.5rem)] lg:overflow-y-auto backdrop-blur-xl bg-white/10 border border-white/20 rounded-3xl p-3 xl:p-3.5 flex-col gap-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden in-data-[mode=light]:border-black/10 in-data-[mode=light]:bg-white/75`}
        >
          {sidebarContent}
        </aside>

        {/* 2. Center Scrollable Workspace (renders first on mobile!) */}
        <main className="order-1 lg:order-2 lg:overflow-y-auto lg:pr-1 pb-4 space-y-5 lg:space-y-6 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {/* Header Card */}
          <Card className="relative z-30 backdrop-blur-xl bg-white/10 border border-white/20 rounded-3xl p-5 sm:p-6 text-white ring-0 shadow-none overflow-visible in-data-[mode=light]:border-black/10 in-data-[mode=light]:bg-white/75 in-data-[mode=light]:text-foreground">
            <CardContent className="p-0 flex flex-col gap-3.5 2xl:flex-row 2xl:items-center 2xl:justify-between">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="Toggle navigation menu"
                    aria-expanded={desktopNavOpen}
                    onClick={handleToggleMenu}
                    className="h-10 w-10 shrink-0 rounded-xl border border-white/20 bg-white/10 text-white hover:bg-white/20 in-data-[mode=light]:border-black/10 in-data-[mode=light]:bg-black/5 in-data-[mode=light]:text-foreground in-data-[mode=light]:hover:bg-black/10"
                  >
                    <Menu className="h-5 w-5" />
                  </Button>
                  <div>
                    <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white in-data-[mode=light]:text-foreground">
                      {workspaceTitle}
                    </h1>
                    <p className="mt-0.5 text-sm text-white/70 in-data-[mode=light]:text-muted-foreground">
                      WhatsApp active · Instagram &amp; Facebook disabled
                    </p>
                  </div>
                </div>
              </div>

              <div className="relative flex flex-wrap items-center gap-2.5">
                <GlobalSearchTrigger variant="dashboard" />

                {/* Range tabs */}
                <div
                  role="group"
                  aria-label="Date range"
                  className="flex items-center rounded-xl border border-white/15 bg-white/5 p-1 in-data-[mode=light]:border-black/10 in-data-[mode=light]:bg-black/5"
                >
                  {OVERVIEW_RANGES.map((r) => (
                    <button
                      key={r}
                      type="button"
                      aria-pressed={range === r}
                      onClick={() => handleSelectRange(r)}
                      className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                        range === r
                          ? "bg-white/25 text-white in-data-[mode=light]:bg-white in-data-[mode=light]:text-foreground in-data-[mode=light]:shadow-xs"
                          : "text-white/65 hover:text-white in-data-[mode=light]:text-muted-foreground in-data-[mode=light]:hover:text-foreground"
                      }`}
                    >
                      {RANGE_LABELS[r]}
                    </button>
                  ))}
                </div>

                <div className="relative w-full sm:w-48">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/50 in-data-[mode=light]:text-muted-foreground" />
                  <Input
                    type="search"
                    aria-label="Filter contacts"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter contacts..."
                    className="h-10 w-full rounded-xl border-white/20 bg-white/5 pl-9 pr-3 text-sm text-white placeholder:text-white/55 focus-visible:border-white/40 focus-visible:ring-white/20 dark:bg-white/5 in-data-[mode=light]:border-black/15 in-data-[mode=light]:bg-white/80 in-data-[mode=light]:text-foreground in-data-[mode=light]:placeholder:text-muted-foreground"
                  />
                </div>

                <ModeToggle className="h-10 w-10 rounded-xl border border-white/20 bg-white/10 text-white/90 hover:bg-white/20 hover:text-white in-data-[mode=light]:border-black/10 in-data-[mode=light]:bg-black/5 in-data-[mode=light]:text-foreground in-data-[mode=light]:hover:bg-black/10" />

                <div className="relative">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="Notifications"
                    onClick={() => setNotificationsOpen((prev) => !prev)}
                    className="h-10 w-10 rounded-xl text-white/85 hover:bg-white/10 hover:text-white in-data-[mode=light]:border in-data-[mode=light]:border-black/10 in-data-[mode=light]:bg-black/5 in-data-[mode=light]:text-foreground in-data-[mode=light]:hover:bg-black/10"
                  >
                    <Bell className="h-5 w-5" />
                    {unreadNotifCount > 0 && (
                      <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-amber-400" />
                    )}
                  </Button>

                  {notificationsOpen && (
                    <div className="absolute left-0 sm:left-auto sm:right-0 top-12 z-50 w-72 sm:w-80 max-w-[calc(100vw-3rem)] backdrop-blur-2xl bg-slate-950/90 border border-white/20 rounded-2xl p-4 shadow-2xl in-data-[mode=light]:border-border in-data-[mode=light]:bg-popover in-data-[mode=light]:text-popover-foreground">
                      <div className="flex items-center justify-between border-b border-white/10 pb-2 in-data-[mode=light]:border-border">
                        <span className="text-xs font-semibold tracking-wide text-white/80 in-data-[mode=light]:text-foreground">
                          Workspace Notifications
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleMarkAllRead()}
                          className="text-xs text-emerald-300 hover:text-emerald-200 in-data-[mode=light]:text-emerald-700 in-data-[mode=light]:hover:text-emerald-800"
                        >
                          Mark all read
                        </button>
                      </div>
                      {notifications.length === 0 ? (
                        <p className="py-4 text-center text-xs text-white/60 in-data-[mode=light]:text-muted-foreground">
                          You are all caught up.
                        </p>
                      ) : (
                        <ul className="mt-2.5 space-y-2">
                          {notifications.map((n) => (
                            <li
                              key={n.id}
                              className="rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs in-data-[mode=light]:border-border in-data-[mode=light]:bg-muted/50"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold text-white in-data-[mode=light]:text-foreground">
                                  {n.title}
                                </span>
                                <span className="text-white/55 tabular-nums in-data-[mode=light]:text-muted-foreground">
                                  {formatRelativeTimeShort(n.createdAt)}
                                </span>
                              </div>
                              {n.body && (
                                <p className="mt-0.5 text-white/70 line-clamp-2 in-data-[mode=light]:text-muted-foreground">
                                  {n.body}
                                </p>
                              )}
                            </li>
                          ))}
                        </ul>
                      )}
                      <Link
                        href="/notifications"
                        prefetch={false}
                        className="mt-3 block text-center text-xs font-medium text-white/80 hover:text-white in-data-[mode=light]:text-primary in-data-[mode=light]:hover:underline"
                      >
                        View all notifications →
                      </Link>
                    </div>
                  )}
                </div>

                {contacts.length === 0 && totalDealsCount === 0 && (
                  <Button
                    type="button"
                    disabled={seedingSample}
                    onClick={() => void handleSeedSampleData()}
                    className="h-10 rounded-xl border border-emerald-400/35 bg-emerald-500/20 px-3.5 text-sm font-medium text-emerald-100 hover:bg-emerald-500/30 whitespace-nowrap shrink-0 in-data-[mode=light]:border-emerald-600/30 in-data-[mode=light]:bg-emerald-50 in-data-[mode=light]:text-emerald-800 in-data-[mode=light]:hover:bg-emerald-100"
                  >
                    {seedingSample ? (
                      <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                    ) : (
                      <Sparkles className="mr-1.5 h-4 w-4" />
                    )}
                    Load Sample Data
                  </Button>
                )}

                <Button
                  type="button"
                  onClick={() => setAddContactOpen(true)}
                  className="h-10 rounded-xl bg-white/20 hover:bg-white/30 border border-white/30 hover:border-white/40 px-4 text-sm font-medium text-white transition-all duration-150 whitespace-nowrap shrink-0 in-data-[mode=light]:border-primary in-data-[mode=light]:bg-primary in-data-[mode=light]:text-primary-foreground in-data-[mode=light]:hover:bg-primary-hover"
                >
                  <Plus className="mr-1.5 h-4 w-4" />
                  Add Contact
                </Button>
              </div>
            </CardContent>
          </Card>

          {/* 4-Column Clickable KPI Row */}
          <section
            aria-label="Workspace key metrics"
            className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5"
          >
            {[
              {
                title: "Open Conversations",
                value: String(openConversationsCount),
                subtext: `${unreadMessagesCount} unread awaiting reply`,
                icon: MessageSquare,
                colorClass: "text-emerald-400 in-data-[mode=light]:text-emerald-700",
                href: "/inbox",
              },
              {
                title: "Workspace Contacts",
                value: contacts.length.toLocaleString("en-US"),
                subtext: `${connectedChannelsCount} active channels`,
                icon: Users,
                colorClass: "text-sky-400 in-data-[mode=light]:text-sky-700",
                href: "/contacts",
              },
              {
                title: "Pipeline Value",
                value: formatCurrencyShort(pipelineTotalValue, defaultCurrency),
                subtext: `${totalDealsCount} total deals`,
                icon: DollarSign,
                colorClass: "text-amber-400 in-data-[mode=light]:text-amber-700",
                href: "/pipelines",
              },
              {
                title: "Today's Priorities",
                value: String(priorities.length),
                subtext: `${priorities.filter((p) => p.urgency === "critical").length} critical · ${overview?.replies.medianHuman ?? 6}m SLA`,
                icon: Flame,
                colorClass: "text-violet-400 in-data-[mode=light]:text-violet-700",
                href: "/priorities",
              },
            ].map((stat) => {
              const Icon = stat.icon;
              return (
                <Link key={stat.title} href={stat.href} prefetch={false} className="block group">
                  <Card className="backdrop-blur-xl bg-white/10 group-hover:bg-white/15 border border-white/20 group-hover:border-white/35 rounded-3xl p-4 xl:p-5 text-white ring-0 shadow-none transition-all duration-150 in-data-[mode=light]:border-black/10 in-data-[mode=light]:bg-white/75 in-data-[mode=light]:text-foreground in-data-[mode=light]:group-hover:border-black/20 in-data-[mode=light]:group-hover:bg-white/90">
                    <CardContent className="p-0 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-medium text-white/75 truncate in-data-[mode=light]:text-muted-foreground">
                          {stat.title}
                        </p>
                        <Icon className={`h-4 w-4 shrink-0 ${stat.colorClass}`} />
                      </div>
                      <p className="text-2xl xl:text-3xl font-bold tracking-tight text-white tabular-nums in-data-[mode=light]:text-foreground">
                        {loading ? (
                          <span className="inline-block h-7 w-16 animate-pulse rounded-lg bg-white/15 align-middle in-data-[mode=light]:bg-muted" />
                        ) : (
                          stat.value
                        )}
                      </p>
                      <p
                        className={`text-xs font-medium truncate tabular-nums ${stat.colorClass}`}
                      >
                        {loading ? (
                          <span className="inline-block h-3.5 w-28 animate-pulse rounded bg-white/10 align-middle in-data-[mode=light]:bg-muted" />
                        ) : (
                          stat.subtext
                        )}
                      </p>
                    </CardContent>
                  </Card>
                </Link>
              );
            })}
          </section>

          {/* Today's Priorities & AI Insights Strip */}
          <section className="backdrop-blur-xl bg-white/10 border border-white/20 rounded-3xl p-5 text-white in-data-[mode=light]:border-black/10 in-data-[mode=light]:bg-white/75 in-data-[mode=light]:text-foreground">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-amber-400/35 bg-amber-500/20 in-data-[mode=light]:border-amber-600/30 in-data-[mode=light]:bg-amber-500/15">
                  <Flame className="h-4 w-4 text-amber-300 in-data-[mode=light]:text-amber-700" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-white in-data-[mode=light]:text-foreground">
                    Today&apos;s Priorities &amp; AI Insights
                  </h2>
                  <p className="text-xs text-white/65 in-data-[mode=light]:text-muted-foreground">
                    Ranked replies, overdue follow-ups, unassigned leads, and approvals
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  disabled={generatingInsights}
                  onClick={() => void handleGenerateInsights()}
                  className="h-8 rounded-xl border border-white/25 bg-white/15 hover:bg-white/25 text-xs font-medium text-white in-data-[mode=light]:border-black/15 in-data-[mode=light]:bg-black/5 in-data-[mode=light]:text-foreground in-data-[mode=light]:hover:bg-black/10"
                >
                  {generatingInsights ? (
                    <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="mr-1.5 h-3.5 w-3.5 text-emerald-300 in-data-[mode=light]:text-emerald-700" />
                  )}
                  Generate Business Insights
                </Button>
                <Link
                  href="/priorities"
                  prefetch={false}
                  className="inline-flex h-8 items-center rounded-xl border border-white/25 bg-white/10 hover:bg-white/20 px-3 text-xs font-medium text-white in-data-[mode=light]:border-black/15 in-data-[mode=light]:bg-black/5 in-data-[mode=light]:text-foreground in-data-[mode=light]:hover:bg-black/10"
                >
                  Open Queue →
                </Link>
              </div>
            </div>

            <div className="mt-3.5 grid grid-cols-1 md:grid-cols-3 gap-3">
              {priorities.length === 0 ? (
                <div className="col-span-full rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-xs text-white/70 in-data-[mode=light]:border-border in-data-[mode=light]:bg-muted/50 in-data-[mode=light]:text-muted-foreground">
                  No urgent operational priorities right now. Use &ldquo;Generate Business Insights&rdquo; or open Leads/Tasks to review pipeline items.
                </div>
              ) : (
                priorities.slice(0, 3).map((item) => (
                  <Link
                    key={item.id}
                    href={item.href}
                    prefetch={false}
                    className="flex flex-col justify-between gap-2 rounded-2xl border border-white/15 bg-white/[0.06] p-3.5 transition-colors hover:border-white/30 hover:bg-white/10 in-data-[mode=light]:border-border in-data-[mode=light]:bg-card in-data-[mode=light]:hover:border-black/20 in-data-[mode=light]:hover:bg-accent"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
                          item.urgency === "critical"
                            ? "bg-rose-500/25 text-rose-200 border border-rose-400/35 in-data-[mode=light]:bg-rose-500/15 in-data-[mode=light]:text-rose-700 in-data-[mode=light]:border-rose-600/30"
                            : item.urgency === "high"
                              ? "bg-amber-500/25 text-amber-200 border border-amber-400/35 in-data-[mode=light]:bg-amber-500/15 in-data-[mode=light]:text-amber-800 in-data-[mode=light]:border-amber-600/30"
                              : "bg-sky-500/20 text-sky-200 border border-sky-400/30 in-data-[mode=light]:bg-sky-500/15 in-data-[mode=light]:text-sky-800 in-data-[mode=light]:border-sky-600/30"
                        }`}
                      >
                        {item.urgency}
                      </span>
                      <ArrowUpRight className="h-3.5 w-3.5 text-white/60 in-data-[mode=light]:text-muted-foreground" />
                    </div>
                    <div>
                      <p className="truncate text-sm font-semibold text-white in-data-[mode=light]:text-foreground">
                        {item.title}
                      </p>
                      <p className="mt-0.5 line-clamp-1 text-xs text-white/65 in-data-[mode=light]:text-muted-foreground">
                        {item.subtitle}
                      </p>
                    </div>
                  </Link>
                ))
              )}
            </div>
          </section>

          {/* Customer Intent Memory, Recovery & Retention Pulse */}
          <section
            aria-label="Recovery and customer operations"
            className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4"
          >
            {[
              {
                label: "Active Intent Memory",
                value: String(opsSummary.waitingReqs),
                hint: "Tracked customer requirements",
                href: "/requirements",
                icon: Lightbulb,
                accent: "text-amber-300 in-data-[mode=light]:text-amber-700",
              },
              {
                label: "Recovery Ready",
                value: String(opsSummary.readyRecovery),
                hint: `${formatCurrencyShort(opsSummary.recoverableUsd, defaultCurrency)} recoverable`,
                href: "/recovery",
                icon: RotateCcw,
                accent: "text-emerald-300 in-data-[mode=light]:text-emerald-700",
              },
              {
                label: "Stock Alerts",
                value: String(opsSummary.outOfStock),
                hint: "Out-of-stock SKUs to restock",
                href: "/products",
                icon: Package,
                accent: "text-sky-300 in-data-[mode=light]:text-sky-700",
              },
              {
                label: "After-Sales Cases",
                value: String(opsSummary.openComplaints),
                hint: "Open tickets & warranties",
                href: "/after-sales",
                icon: HeartHandshake,
                accent: "text-rose-300 in-data-[mode=light]:text-rose-700",
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.label}
                  href={item.href}
                  prefetch={false}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-white/15 bg-white/[0.07] px-4 py-3 text-white transition-colors hover:border-white/30 hover:bg-white/[0.11] in-data-[mode=light]:border-black/10 in-data-[mode=light]:bg-white/75 in-data-[mode=light]:text-foreground in-data-[mode=light]:hover:border-black/20 in-data-[mode=light]:hover:bg-white/95"
                >
                  <div className="min-w-0">
                    <p className="text-[11px] font-medium text-white/65 truncate in-data-[mode=light]:text-muted-foreground">{item.label}</p>
                    <p className="mt-0.5 text-lg font-bold tabular-nums">{item.value}</p>
                    <p className={`text-[11px] truncate tabular-nums ${item.accent}`}>{item.hint}</p>
                  </div>
                  <Icon className={`h-5 w-5 shrink-0 ${item.accent}`} />
                </Link>
              );
            })}
          </section>

          {/* Two-Column Row: Recent Contacts + Pipeline & Campaign Progress */}
          <section className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            {/* Recent Contacts Card */}
            <Card className="backdrop-blur-xl bg-white/10 border border-white/20 rounded-3xl p-5 sm:p-6 text-white ring-0 shadow-none in-data-[mode=light]:border-black/10 in-data-[mode=light]:bg-white/75 in-data-[mode=light]:text-foreground">
              <CardContent className="p-0 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <h2 className="text-xl font-bold text-white in-data-[mode=light]:text-foreground">
                      Recent Contacts
                    </h2>
                    <Link
                      href="/contacts"
                      prefetch={false}
                      className="text-xs font-medium text-white/70 hover:text-white whitespace-nowrap in-data-[mode=light]:text-muted-foreground in-data-[mode=light]:hover:text-foreground"
                    >
                      View all →
                    </Link>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={handleCycleChannelFilter}
                      className="h-9 rounded-xl px-3 text-white/85 hover:bg-white/10 hover:text-white whitespace-nowrap in-data-[mode=light]:text-foreground/80 in-data-[mode=light]:hover:bg-black/5 in-data-[mode=light]:hover:text-foreground"
                    >
                      <Filter className="mr-1.5 h-4 w-4" />
                      {channelFilter === "all"
                        ? "Channel: All"
                        : `Channel: ${CHANNEL_LABELS[channelFilter]}`}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={handleExportCsv}
                      className="h-9 rounded-xl px-3 text-white/85 hover:bg-white/10 hover:text-white whitespace-nowrap in-data-[mode=light]:text-foreground/80 in-data-[mode=light]:hover:bg-black/5 in-data-[mode=light]:hover:text-foreground"
                    >
                      <Download className="mr-1.5 h-4 w-4" />
                      Export
                    </Button>
                  </div>
                </div>

                {loading ? (
                  <div className="space-y-2.5" aria-busy="true">
                    {[1, 2, 3].map((idx) => (
                      <div
                        key={idx}
                        className="h-16 animate-pulse rounded-2xl border border-white/10 bg-white/10 in-data-[mode=light]:border-border in-data-[mode=light]:bg-muted"
                      />
                    ))}
                  </div>
                ) : filteredContacts.length === 0 ? (
                  <div className="rounded-2xl border border-white/10 bg-white/5 p-8 text-center in-data-[mode=light]:border-border in-data-[mode=light]:bg-muted/40">
                    <p className="text-sm text-white/80 in-data-[mode=light]:text-muted-foreground">
                      No contacts match your current search or channel filter.
                    </p>
                    <Button
                      type="button"
                      onClick={() => {
                        setSearchQuery("");
                        setChannelFilter("all");
                      }}
                      className="mt-3 h-9 rounded-xl bg-white/20 hover:bg-white/30 border border-white/30 text-white in-data-[mode=light]:border-black/15 in-data-[mode=light]:bg-black/5 in-data-[mode=light]:text-foreground in-data-[mode=light]:hover:bg-black/10"
                    >
                      Clear Filters
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {filteredContacts.slice(0, 6).map((contact) => (
                      <div
                        key={contact.id}
                        className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/5 p-3 transition-colors hover:bg-white/10 in-data-[mode=light]:border-border in-data-[mode=light]:bg-card in-data-[mode=light]:hover:bg-accent"
                      >
                        <Link
                          href={
                            contact.conversationId
                              ? `/inbox?c=${encodeURIComponent(contact.conversationId)}`
                              : `/inbox?contactId=${encodeURIComponent(contact.id)}`
                          }
                          prefetch={false}
                          className="group flex min-w-0 flex-1 items-center gap-3"
                        >
                          <Avatar className="h-9 w-9 shrink-0 border border-white/20 after:hidden in-data-[mode=light]:border-black/10">
                            <AvatarFallback className="bg-white/20 text-xs font-semibold text-white in-data-[mode=light]:bg-muted in-data-[mode=light]:text-foreground">
                              {contact.initials}
                            </AvatarFallback>
                          </Avatar>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-white group-hover:underline in-data-[mode=light]:text-foreground">
                              {contact.name}
                            </p>
                            <div className="flex items-center gap-1.5 text-xs text-white/70 truncate in-data-[mode=light]:text-muted-foreground">
                              <span
                                className={`font-medium shrink-0 ${CHANNEL_ACCENT[contact.channel]}`}
                              >
                                {CHANNEL_LABELS[contact.channel]}
                              </span>
                              {contact.unreadCount > 0 && (
                                <span className="font-semibold text-emerald-300 tabular-nums shrink-0 in-data-[mode=light]:text-emerald-700">
                                  · {contact.unreadCount} unread
                                </span>
                              )}
                              <span className="truncate">
                                · {contact.company}
                              </span>
                            </div>
                          </div>
                        </Link>

                        <div className="flex shrink-0 items-center gap-2.5">
                          <span className="text-sm font-semibold text-white tabular-nums in-data-[mode=light]:text-foreground">
                            {contact.dealValueNumeric > 0
                              ? formatCurrencyShort(
                                  contact.dealValueNumeric,
                                  defaultCurrency
                                )
                              : contact.tags[0] || "Lead"}
                          </span>
                          <Link
                            href={
                              contact.conversationId
                                ? `/inbox?c=${encodeURIComponent(contact.conversationId)}`
                                : `/inbox?contactId=${encodeURIComponent(contact.id)}`
                            }
                            prefetch={false}
                            aria-label={`Open inbox for ${contact.name}`}
                            className="inline-flex h-8 items-center gap-1 rounded-xl border border-white/20 bg-white/10 px-2.5 text-xs font-medium text-white hover:bg-white/20 whitespace-nowrap in-data-[mode=light]:border-black/15 in-data-[mode=light]:bg-black/5 in-data-[mode=light]:text-foreground in-data-[mode=light]:hover:bg-black/10"
                          >
                            Chat
                            <ArrowUpRight className="h-3.5 w-3.5" />
                          </Link>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Pipeline & Campaign Target Card */}
            <Card className="backdrop-blur-xl bg-white/10 border border-white/20 rounded-3xl p-5 sm:p-6 text-white ring-0 shadow-none in-data-[mode=light]:border-black/10 in-data-[mode=light]:bg-white/75 in-data-[mode=light]:text-foreground">
              <CardContent className="p-0 space-y-5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-xl font-bold text-white in-data-[mode=light]:text-foreground">
                      Pipeline &amp; Campaigns
                    </h2>
                    <p className="text-xs text-white/65 in-data-[mode=light]:text-muted-foreground">
                      Omnichannel Sales Pipeline &amp; Broadcast delivery
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="Edit SLA and pipeline goal"
                    onClick={() => setTargetsOpen(true)}
                    className="h-9 w-9 rounded-xl text-white/80 hover:bg-white/10 hover:text-white in-data-[mode=light]:text-muted-foreground in-data-[mode=light]:hover:bg-black/5 in-data-[mode=light]:hover:text-foreground"
                  >
                    <Settings className="h-4 w-4" />
                  </Button>
                </div>

                {/* Monthly Pipeline Goal */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium text-white in-data-[mode=light]:text-foreground">
                      Monthly Pipeline Goal
                    </span>
                    <span className="font-semibold text-white tabular-nums in-data-[mode=light]:text-foreground">
                      {formatCurrencyShort(
                        slaSettings.monthlyRevenueGoal,
                        defaultCurrency
                      )}
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/10 in-data-[mode=light]:bg-black/10">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-sky-400 transition-all duration-300"
                      style={{ width: `${pipelineGoalPercent}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-xs tabular-nums">
                    <span className="font-medium text-emerald-300 in-data-[mode=light]:text-emerald-700">
                      {formatCurrencyShort(pipelineTotalValue, defaultCurrency)}{" "}
                      in pipeline
                    </span>
                    <span className="text-white/75 in-data-[mode=light]:text-muted-foreground">{pipelineGoalPercent}%</span>
                  </div>
                </div>

                {/* Latest Broadcast Read Rate */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium text-white truncate pr-2 in-data-[mode=light]:text-foreground">
                      {latestBroadcast
                        ? `Broadcast: ${latestBroadcast.name}`
                        : "Latest Broadcast"}
                    </span>
                    <span className="font-semibold text-white tabular-nums shrink-0 in-data-[mode=light]:text-foreground">
                      {latestBroadcast
                        ? `${latestBroadcast.delivered}/${latestBroadcast.recipients}`
                        : "0/0"}
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/10 in-data-[mode=light]:bg-black/10">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-amber-400 to-orange-500 transition-all duration-300"
                      style={{ width: `${broadcastReadPercent}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-xs tabular-nums">
                    <span className="font-medium text-amber-300 in-data-[mode=light]:text-amber-700">
                      {latestBroadcast ? `${latestBroadcast.read} read` : "No sends yet"}
                    </span>
                    <span className="text-white/75 in-data-[mode=light]:text-muted-foreground">
                      {broadcastReadPercent}% read rate
                    </span>
                  </div>
                </div>

                {/* Pipeline Stages Breakdown */}
                <div className="border-t border-white/15 pt-4 space-y-2.5 in-data-[mode=light]:border-border">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-semibold text-white in-data-[mode=light]:text-foreground">
                      Pipeline Stages
                    </p>
                    <Link
                      href="/pipelines"
                      prefetch={false}
                      className="text-xs font-medium text-white/70 hover:text-white in-data-[mode=light]:text-muted-foreground in-data-[mode=light]:hover:text-foreground"
                    >
                      Open board →
                    </Link>
                  </div>
                  <div className="space-y-2.5">
                    {stages.map((stage) => {
                      const pct = computePipelineBarPercent(
                        stage.totalValue,
                        pipelineTotalValue
                      );
                      return (
                        <div key={stage.id} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-white/85 in-data-[mode=light]:text-foreground/85">
                              {stage.name} ({stage.dealCount})
                            </span>
                            <span className="font-medium text-white tabular-nums in-data-[mode=light]:text-foreground">
                              {formatCurrencyShort(stage.totalValue, defaultCurrency)}
                            </span>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10 in-data-[mode=light]:bg-black/10">
                            <div
                              className="h-full rounded-full transition-all duration-300"
                              style={{
                                width: `${pct}%`,
                                backgroundColor: stage.color,
                              }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* SLA Summary Tile */}
                <div className="rounded-2xl border border-white/15 bg-white/5 p-3.5 text-center in-data-[mode=light]:border-border in-data-[mode=light]:bg-muted/40">
                  <p className="text-2xl font-bold text-white tabular-nums in-data-[mode=light]:text-foreground">
                    {slaSettings.replyTargetMinutes} min SLA
                  </p>
                  <p className="mt-0.5 text-xs text-white/70 in-data-[mode=light]:text-muted-foreground">
                    {loading && !overview ? (
                      <span className="inline-block h-3.5 w-40 animate-pulse rounded bg-white/10 in-data-[mode=light]:bg-muted" />
                    ) : (
                      <>
                        Human median {overview?.replies.medianHuman ?? 6}m · AI
                        median {overview?.replies.ai.medianMinutes ?? 1}m
                      </>
                    )}
                  </p>
                </div>
              </CardContent>
            </Card>
          </section>

          {/* Bottom Omnichannel & Automation Stack Banner */}
          <section className="transform-gpu backdrop-blur-xl bg-white/10 border border-white/20 rounded-3xl p-5 sm:p-6 text-white in-data-[mode=light]:border-black/10 in-data-[mode=light]:bg-white/75 in-data-[mode=light]:text-foreground">
            <div className="flex flex-col gap-5 xl:flex-row xl:items-center xl:justify-between">
              <div className="flex items-start gap-4">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-emerald-400/35 bg-gradient-to-br from-emerald-500/25 to-teal-500/20 in-data-[mode=light]:border-emerald-600/30">
                  <TrendingUp className="h-6 w-6 text-emerald-300 in-data-[mode=light]:text-emerald-700" />
                </div>
                <div className="space-y-2">
                  <div>
                    <h2 className="text-xl font-bold text-white in-data-[mode=light]:text-foreground">
                      Omnichannel Stack &amp; Active Automations
                    </h2>
                    <p className="mt-0.5 text-sm text-white/70 in-data-[mode=light]:text-muted-foreground">
                      Connected Meta channels, AI auto-replies, and keyword triggers running live
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-white/85 in-data-[mode=light]:text-foreground/85">
                    {channels.slice(0, 3).map((ch) => {
                      const isDisabledCh = ch.channel === "instagram" || ch.channel === "facebook";
                      return (
                        <span
                          key={ch.id}
                          className={`inline-flex items-center gap-1.5 ${isDisabledCh ? "opacity-60" : ""}`}
                        >
                          <CheckCircle2
                            className={`h-3.5 w-3.5 ${
                              isDisabledCh
                                ? "text-zinc-400"
                                : ch.status === "connected"
                                  ? "text-emerald-400 in-data-[mode=light]:text-emerald-600"
                                  : "text-amber-400 in-data-[mode=light]:text-amber-600"
                            }`}
                          />
                          {CHANNEL_LABELS[ch.channel]}:{" "}
                          {isDisabledCh ? "Disabled" : ch.displayName}
                        </span>
                      );
                    })}
                    <span className="inline-flex items-center gap-1.5 tabular-nums">
                      <Zap className="h-3.5 w-3.5 text-amber-400 in-data-[mode=light]:text-amber-600" />
                      {automations.filter((a) => a.isActive).length} active
                      automation ({totalAutomationRuns} runs)
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <Link
                  href="/inbox"
                  prefetch={false}
                  className="inline-flex h-10 items-center rounded-xl border border-white/25 bg-white/15 hover:bg-white/25 px-4 text-sm font-semibold text-white transition-colors whitespace-nowrap in-data-[mode=light]:border-black/15 in-data-[mode=light]:bg-black/5 in-data-[mode=light]:text-foreground in-data-[mode=light]:hover:bg-black/10"
                >
                  Open Inbox
                </Link>
                <Link
                  href="/broadcasts/new"
                  prefetch={false}
                  className="inline-flex h-10 items-center rounded-xl border-0 bg-gradient-to-r from-emerald-500 to-teal-500 hover:opacity-95 px-4 text-sm font-semibold text-white transition-opacity whitespace-nowrap"
                >
                  <Radio className="mr-1.5 h-4 w-4" />
                  New Broadcast
                </Link>
              </div>
            </div>
          </section>
        </main>

        {/* 3. Right Operations & AI Sidebar */}
        <aside className="order-2 lg:order-3 lg:max-h-[calc(100vh-2.5rem)] lg:overflow-y-auto backdrop-blur-xl bg-white/10 border border-white/20 rounded-3xl p-3.5 xl:p-4 flex flex-col gap-3.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden in-data-[mode=light]:border-black/10 in-data-[mode=light]:bg-white/75">
          {/* Quick Actions */}
          <div className="space-y-2">
            <h2 className="text-xs font-semibold tracking-wide text-white/65 in-data-[mode=light]:text-muted-foreground">
              Quick Actions
            </h2>
            <div className="space-y-1">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setSendMessageOpen(true)}
                className="h-8 xl:h-9 w-full justify-start rounded-xl px-2.5 text-sm font-medium text-white/85 hover:bg-white/10 hover:text-white in-data-[mode=light]:text-foreground/85 in-data-[mode=light]:hover:bg-black/5 in-data-[mode=light]:hover:text-foreground"
              >
                <Send className="mr-2.5 h-4 w-4 text-emerald-400 shrink-0 in-data-[mode=light]:text-emerald-600" />
                <span className="truncate">Send Message</span>
              </Button>
              <Button
                type="button"
                variant="ghost"
                onClick={() => setCreateDealOpen(true)}
                className="h-8 xl:h-9 w-full justify-start rounded-xl px-2.5 text-sm font-medium text-white/85 hover:bg-white/10 hover:text-white in-data-[mode=light]:text-foreground/85 in-data-[mode=light]:hover:bg-black/5 in-data-[mode=light]:hover:text-foreground"
              >
                <Briefcase className="mr-2.5 h-4 w-4 text-amber-400 shrink-0 in-data-[mode=light]:text-amber-600" />
                <span className="truncate">New Deal</span>
              </Button>
              <Link
                href="/broadcasts/new"
                prefetch={false}
                className="flex h-8 xl:h-9 w-full items-center rounded-xl px-2.5 text-sm font-medium text-white/85 hover:bg-white/10 hover:text-white transition-colors in-data-[mode=light]:text-foreground/85 in-data-[mode=light]:hover:bg-black/5 in-data-[mode=light]:hover:text-foreground"
              >
                <Radio className="mr-2.5 h-4 w-4 text-sky-400 shrink-0 in-data-[mode=light]:text-sky-600" />
                <span className="truncate">New Broadcast</span>
              </Link>
              <Link
                href="/leads"
                prefetch={false}
                className="flex h-8 xl:h-9 w-full items-center rounded-xl px-2.5 text-sm font-medium text-white/85 hover:bg-white/10 hover:text-white transition-colors in-data-[mode=light]:text-foreground/85 in-data-[mode=light]:hover:bg-black/5 in-data-[mode=light]:hover:text-foreground"
              >
                <Target className="mr-2.5 h-4 w-4 text-violet-400 shrink-0 in-data-[mode=light]:text-violet-600" />
                <span className="truncate">Lead Signals</span>
              </Link>
            </div>
          </div>

          {/* AI Agent Card */}
          <div className="rounded-2xl border border-white/20 bg-white/10 p-3.5 text-center space-y-2.5 in-data-[mode=light]:border-border in-data-[mode=light]:bg-card">
            <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-2xl border border-white/25 bg-white/15 in-data-[mode=light]:border-primary/20 in-data-[mode=light]:bg-primary-soft">
              <Bot className="h-5 w-5 text-white in-data-[mode=light]:text-primary" />
            </div>
            <div>
              <p className="text-xs font-medium text-white/75 in-data-[mode=light]:text-muted-foreground">
                {aiActive ? "AI Auto-Reply On" : "AI Agent Standby"}
              </p>
              <p className="truncate text-sm font-bold text-white in-data-[mode=light]:text-foreground">
                {aiModelLabel}
              </p>
            </div>
            <Button
              type="button"
              onClick={() => setAiDialogOpen(true)}
              className="h-8 w-full rounded-xl border border-white/25 bg-white/20 hover:bg-white/30 text-xs font-semibold text-white transition-all duration-150 in-data-[mode=light]:border-primary in-data-[mode=light]:bg-primary in-data-[mode=light]:text-primary-foreground in-data-[mode=light]:hover:bg-primary-hover"
            >
              Ask AI Agent
            </Button>
          </div>

          {/* Recent Activity */}
          <div className="space-y-2">
            <h2 className="text-xs font-semibold tracking-wide text-white/65 in-data-[mode=light]:text-muted-foreground">
              Recent Activity
            </h2>
            <div className="space-y-1.5">
              {loading && activities.length === 0
                ? [1, 2].map((idx) => (
                    <div
                      key={idx}
                      className="h-12 animate-pulse rounded-xl border border-white/10 bg-white/10 in-data-[mode=light]:border-border in-data-[mode=light]:bg-muted"
                    />
                  ))
                : activities.slice(0, 4).map((item) => {
                    const content = (
                      <div className="rounded-xl border border-white/10 bg-white/5 px-2.5 py-2 hover:bg-white/10 transition-colors in-data-[mode=light]:border-border in-data-[mode=light]:bg-card in-data-[mode=light]:hover:bg-accent">
                        <p className="truncate text-xs font-medium text-white in-data-[mode=light]:text-foreground">
                          {item.text}
                        </p>
                        <p className="mt-0.5 text-[11px] text-white/55 tabular-nums in-data-[mode=light]:text-muted-foreground">
                          {formatRelativeTimeShort(item.at)}
                        </p>
                      </div>
                    );
                    return item.href ? (
                      <Link key={item.id} href={item.href} prefetch={false} className="block">
                        {content}
                      </Link>
                    ) : (
                      <div key={item.id}>{content}</div>
                    );
                  })}
            </div>
          </div>

          {/* Top Lead Signals */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold tracking-wide text-white/65 in-data-[mode=light]:text-muted-foreground">
                Top Lead Signals
              </h2>
              <Link
                href="/leads"
                prefetch={false}
                className="text-[11px] font-medium text-white/65 hover:text-white in-data-[mode=light]:text-muted-foreground in-data-[mode=light]:hover:text-foreground"
              >
                All →
              </Link>
            </div>
            <div className="space-y-1.5">
              {loading && leadSignals.length === 0
                ? [1, 2].map((idx) => (
                    <div
                      key={idx}
                      className="h-12 animate-pulse rounded-xl border border-white/10 bg-white/10 in-data-[mode=light]:border-border in-data-[mode=light]:bg-muted"
                    />
                  ))
                : leadSignals.slice(0, 3).map((sig) => (
                    <Link
                      key={sig.id}
                      href={sig.conversationId ? `/inbox?c=${sig.conversationId}` : "/leads"}
                      prefetch={false}
                      className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/5 px-2.5 py-2 hover:bg-white/10 transition-colors in-data-[mode=light]:border-border in-data-[mode=light]:bg-card in-data-[mode=light]:hover:bg-accent"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-white in-data-[mode=light]:text-foreground">
                          {sig.contactName}
                        </p>
                        <p className="truncate text-[11px] text-white/65 capitalize in-data-[mode=light]:text-muted-foreground">
                          {CHANNEL_LABELS[sig.channel]} · {sig.intent}
                        </p>
                      </div>
                      <span className="shrink-0 rounded-full border border-emerald-400/30 bg-emerald-500/20 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-200 tabular-nums in-data-[mode=light]:border-emerald-600/30 in-data-[mode=light]:bg-emerald-500/15 in-data-[mode=light]:text-emerald-800">
                        {sig.score}
                      </span>
                    </Link>
                  ))}
            </div>
          </div>
        </aside>
      </div>

      {/* Modals wired to real Supabase & API routes */}
      <AddContactDialog
        open={addContactOpen}
        onOpenChange={setAddContactOpen}
        onAddContact={handleAddContact}
      />

      <SendMessageDialog
        open={sendMessageOpen}
        onOpenChange={setSendMessageOpen}
        contacts={contacts}
        onSendMessage={handleSendMessage}
      />

      <CreateDealDialog
        open={createDealOpen}
        onOpenChange={setCreateDealOpen}
        contacts={contacts}
        stages={stages}
        currency={defaultCurrency}
        onCreateDeal={handleCreateDeal}
      />

      <WorkspaceAiDialog
        open={aiDialogOpen}
        onOpenChange={setAiDialogOpen}
        aiModelLabel={aiModelLabel}
        aiHasKey={aiHasKey}
        context={{
          workspaceName: workspaceTitle,
          totalContacts: contacts.length,
          openConversations: openConversationsCount,
          unreadMessages: unreadMessagesCount,
          pipelineTotalValue,
          medianReplyMinutes: overview?.replies.medianHuman ?? 6,
          replyTargetMinutes: slaSettings.replyTargetMinutes,
          connectedChannels: channels,
          contacts,
          latestBroadcast,
        }}
      />

      <WorkspaceTargetsDialog
        open={targetsOpen}
        onOpenChange={setTargetsOpen}
        settings={slaSettings}
        currency={defaultCurrency}
        onSave={handleSaveSlaSettings}
      />
    </div>
  );
}

export default CRMDashboard;
