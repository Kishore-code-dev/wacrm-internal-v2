import type { SupabaseClient } from "@supabase/supabase-js";
import { loadOverview, type DashboardOverview, type OverviewRange } from "@/lib/dashboard/overview";
import { loadActivity } from "@/lib/dashboard/queries";
import type { ActivityItem } from "@/lib/dashboard/types";
import {
  CHANNEL_LABELS,
  DEFAULT_SLA_SETTINGS,
  computeInitials,
  normalizeChannel,
  type WorkspaceAutomationInfo,
  type WorkspaceBroadcastInfo,
  type WorkspaceChannelConnection,
  type WorkspaceContact,
  type WorkspaceLeadSignalItem,
  type WorkspaceNotificationItem,
  type WorkspaceSlaSettings,
  type WorkspaceStageSummary,
} from "./data";

export interface WorkspaceDashboardData {
  serverNowMs: number;
  range: OverviewRange;
  overview: DashboardOverview | null;
  activities: ActivityItem[];
  contacts: WorkspaceContact[];
  channels: WorkspaceChannelConnection[];
  stages: WorkspaceStageSummary[];
  pipelineId: string;
  automations: WorkspaceAutomationInfo[];
  leadSignals: WorkspaceLeadSignalItem[];
  notifications: WorkspaceNotificationItem[];
  latestBroadcastState: WorkspaceBroadcastInfo | null;
  aiModelLabel: string;
  aiActive: boolean;
  aiHasKey: boolean;
  slaSettings: WorkspaceSlaSettings;
}

export async function loadWorkspaceDashboardData(
  supabase: SupabaseClient,
  selectedRange: OverviewRange = 7,
  timeZone = "UTC",
): Promise<WorkspaceDashboardData> {
  const [
    overviewData,
    activityItems,
    contactsRes,
    convsRes,
    dealsRes,
    stagesRes,
    channelsRes,
    automationsRes,
    signalsRes,
    notifRes,
    aiCfgRes,
    accountRes,
    broadcastRes,
  ] = await Promise.all([
    loadOverview(supabase, selectedRange, timeZone).catch(() => null),
    loadActivity(supabase, 6).catch(() => [] as ActivityItem[]),
    supabase
      .from("contacts")
      .select("id, name, phone, email, company, primary_channel, created_at, contact_tags(tags(name))")
      .order("updated_at", { ascending: false })
      .limit(20),
    supabase
      .from("conversations")
      .select("id, contact_id, channel, status, unread_count"),
    supabase.from("deals").select("id, contact_id, stage_id, value, status"),
    supabase
      .from("pipeline_stages")
      .select("id, pipeline_id, name, color, position")
      .order("position", { ascending: true }),
    supabase
      .from("channel_connections")
      .select("id, channel, status, display_name, external_id"),
    supabase.from("automations").select("id, name, is_active, run_count"),
    supabase
      .from("lead_signals")
      .select("id, score, intent, status, recommended_action, conversation_id, contact:contacts(name, primary_channel)")
      .order("score", { ascending: false })
      .limit(5),
    supabase
      .from("notifications")
      .select("id, title, body, read, read_at, conversation_id, contact_id, type, created_at")
      .order("created_at", { ascending: false })
      .limit(8),
    supabase
      .from("ai_configs")
      .select("model, is_active, auto_reply_enabled, api_key")
      .limit(1),
    supabase.from("accounts").select("id, reply_target_minutes").limit(1),
    supabase
      .from("broadcasts")
      .select("id, name, status, total_recipients, delivered_count, read_count")
      .order("created_at", { ascending: false })
      .limit(1),
  ]);

  const convRows = (convsRes.data ?? []) as Array<{
    id: string;
    contact_id: string | null;
    channel: string | null;
    status: string | null;
    unread_count: number | null;
  }>;
  const convByContact = new Map<string, (typeof convRows)[number]>();
  for (const conv of convRows) {
    if (conv.contact_id && !convByContact.has(conv.contact_id)) {
      convByContact.set(conv.contact_id, conv);
    }
  }

  const dealRows = (dealsRes.data ?? []) as Array<{
    id: string;
    contact_id: string | null;
    stage_id: string | null;
    value: number | null;
    status: string | null;
  }>;
  const dealSumByContact = new Map<string, number>();
  for (const d of dealRows) {
    if (d.contact_id) {
      dealSumByContact.set(
        d.contact_id,
        (dealSumByContact.get(d.contact_id) ?? 0) + Number(d.value ?? 0),
      );
    }
  }

  const rawContacts = (contactsRes.data ?? []) as Array<{
    id: string;
    name: string | null;
    phone: string | null;
    email: string | null;
    company: string | null;
    primary_channel: string | null;
    created_at: string;
    contact_tags?: Array<{ tags?: { name?: string } | null }> | null;
  }>;

  const contactNameById = new Map<string, string>();
  for (const rc of rawContacts) {
    if (rc.name?.trim()) contactNameById.set(rc.id, rc.name.trim());
  }
  const contactNameByConvId = new Map<string, string>();
  for (const cv of convRows) {
    if (cv.contact_id && contactNameById.has(cv.contact_id)) {
      contactNameByConvId.set(cv.id, contactNameById.get(cv.contact_id)!);
    }
  }

  const activities = activityItems.map((act) => {
    if (!act.text.includes("Unknown")) return act;
    const convId = act.href?.includes("c=") ? act.href.split("c=")[1] : undefined;
    const resolvedName =
      (convId && contactNameByConvId.get(convId)) || "Customer";
    return { ...act, text: act.text.replace("Unknown", resolvedName) };
  });

  const contacts: WorkspaceContact[] = rawContacts.map((c) => {
    const conv = convByContact.get(c.id);
    const displayName = c.name?.trim() || c.phone || "Unnamed Contact";
    const tags = (c.contact_tags ?? [])
      .map((ct) => ct.tags?.name)
      .filter((t): t is string => Boolean(t));
    return {
      id: c.id,
      name: displayName,
      initials: computeInitials(displayName),
      company: c.company?.trim() || "Direct Inquiry",
      phone: c.phone?.trim() || "No phone",
      email: c.email?.trim() || "",
      channel: normalizeChannel(c.primary_channel || conv?.channel),
      tags,
      dealValueNumeric: dealSumByContact.get(c.id) ?? 0,
      conversationId: conv?.id ?? null,
      unreadCount: Number(conv?.unread_count ?? 0),
      createdAt: c.created_at,
    };
  });

  const rawChannels = (channelsRes.data ?? []) as Array<{
    id: string;
    channel: string;
    status: string;
    display_name: string | null;
    external_id: string | null;
  }>;
  const channels: WorkspaceChannelConnection[] = rawChannels.map((ch) => ({
    id: ch.id,
    channel: normalizeChannel(ch.channel),
    status:
      ch.status === "connected" || ch.status === "error"
        ? ch.status
        : "disconnected",
    displayName: ch.display_name || CHANNEL_LABELS[normalizeChannel(ch.channel)],
    detail: ch.external_id || "",
  }));

  const rawStages = (stagesRes.data ?? []) as Array<{
    id: string;
    pipeline_id: string;
    name: string;
    color: string | null;
  }>;
  const pipelineId = rawStages[0]?.pipeline_id || "pipeline-1";
  const stages: WorkspaceStageSummary[] = rawStages.map((s) => {
    const stageDeals = dealRows.filter((d) => d.stage_id === s.id);
    return {
      id: s.id,
      name: s.name,
      color: s.color || "#3b82f6",
      dealCount: stageDeals.length,
      totalValue: stageDeals.reduce((sum, d) => sum + Number(d.value ?? 0), 0),
    };
  });

  const rawAutos = (automationsRes.data ?? []) as Array<{
    id: string;
    name: string;
    is_active: boolean | null;
    run_count: number | null;
  }>;
  const automations: WorkspaceAutomationInfo[] = rawAutos.map((a) => ({
    id: a.id,
    name: a.name,
    isActive: Boolean(a.is_active),
    runCount: Number(a.run_count ?? 0),
  }));

  const rawSignals = (signalsRes.data ?? []) as unknown as Array<{
    id: string;
    score: number | null;
    intent: string | null;
    status: string | null;
    recommended_action: string | null;
    conversation_id: string | null;
    contact:
      | { name: string | null; primary_channel: string | null }
      | Array<{ name: string | null; primary_channel: string | null }>
      | null;
  }>;
  const leadSignals: WorkspaceLeadSignalItem[] = rawSignals.map((sig) => {
    const contactObj = Array.isArray(sig.contact)
      ? sig.contact[0]
      : sig.contact;
    return {
      id: sig.id,
      contactName: contactObj?.name || "Inbound Lead",
      channel: normalizeChannel(contactObj?.primary_channel),
      score: Number(sig.score ?? 0),
      intent: sig.intent || "inquiry",
      status: sig.status || "new",
      recommendedAction: sig.recommended_action ?? null,
      conversationId: sig.conversation_id,
    };
  });

  const rawNotifs = (notifRes.data ?? []) as Array<{
    id: string;
    title: string | null;
    body: string | null;
    read: boolean | null;
    read_at: string | null;
    conversation_id: string | null;
    contact_id: string | null;
    type: string | null;
    created_at: string;
  }>;
  const notifications: WorkspaceNotificationItem[] = rawNotifs.map((n) => ({
    id: n.id,
    title: n.title || "Notification",
    body: n.body || "",
    read: Boolean(n.read || n.read_at),
    readAt: n.read_at ?? null,
    conversationId: n.conversation_id ?? null,
    contactId: n.contact_id ?? null,
    type: n.type || "conversation_assigned",
    createdAt: n.created_at,
  }));

  const aiRow = (aiCfgRes.data?.[0] ?? null) as {
    model?: string | null;
    is_active?: boolean | null;
    auto_reply_enabled?: boolean | null;
    api_key?: string | null;
  } | null;
  let aiModelLabel = "Auto-Reply Ready";
  let aiActive = true;
  let aiHasKey = false;
  if (aiRow) {
    aiModelLabel = (aiRow.model || "AI Agent").split("/").pop() || "AI Agent";
    aiActive = Boolean(aiRow.is_active && aiRow.auto_reply_enabled);
    aiHasKey = Boolean(aiRow.api_key && aiRow.api_key.trim().length > 0);
  }

  const acctRow = (accountRes.data?.[0] ?? null) as {
    reply_target_minutes?: number | null;
  } | null;
  const slaSettings: WorkspaceSlaSettings = {
    ...DEFAULT_SLA_SETTINGS,
    ...(acctRow?.reply_target_minutes
      ? { replyTargetMinutes: Number(acctRow.reply_target_minutes) }
      : {}),
  };

  const bRow = (broadcastRes.data?.[0] ?? null) as {
    id: string;
    name: string;
    status: string;
    total_recipients: number | null;
    delivered_count: number | null;
    read_count: number | null;
  } | null;
  const latestBroadcastState: WorkspaceBroadcastInfo | null = bRow
    ? {
        id: bRow.id,
        name: bRow.name,
        status: bRow.status,
        recipients: Number(bRow.total_recipients ?? 0),
        delivered: Number(bRow.delivered_count ?? 0),
        read: Number(bRow.read_count ?? 0),
      }
    : null;

  return {
    serverNowMs: Date.now(),
    range: selectedRange,
    overview: overviewData,
    activities,
    contacts,
    channels,
    stages,
    pipelineId,
    automations,
    leadSignals,
    notifications,
    latestBroadcastState,
    aiModelLabel,
    aiActive,
    aiHasKey,
    slaSettings,
  };
}
