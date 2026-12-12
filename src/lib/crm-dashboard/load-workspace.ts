import type { SupabaseClient } from "@supabase/supabase-js";
import { loadOverview, type DashboardOverview, type OverviewRange } from "@/lib/dashboard/overview";
import { loadActivity } from "@/lib/dashboard/queries";
import type { ActivityItem } from "@/lib/dashboard/types";
import { computeProductAvailability } from "@/lib/requirements/matcher";
import { buildPriorityItems } from "@/lib/workforce/scoring";
import type {
  AfterSalesRecord,
  CrmTask,
  CustomerRequirement,
  Lead,
  PriorityItem,
  Product,
  RecoveryOpportunity,
} from "@/types";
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

export interface WorkspaceOpsSummary {
  waitingReqs: number;
  readyRecovery: number;
  recoverableUsd: number;
  outOfStock: number;
  openComplaints: number;
}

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
  priorities: PriorityItem[];
  opsSummary: WorkspaceOpsSummary;
}

export async function loadWorkspaceDashboardData(
  supabase: SupabaseClient,
  selectedRange: OverviewRange = 7,
  timeZone = "UTC",
): Promise<WorkspaceDashboardData> {
  const cutoffMs = Date.now() - selectedRange * 86_400_000;
  const cutoffIso = new Date(cutoffMs).toISOString();

  const isInRange = (iso: string | null | undefined): boolean => {
    if (!iso) return false;
    const ms = Date.parse(iso);
    return Number.isFinite(ms) && ms >= cutoffMs;
  };

  const [
    overviewData,
    activityItems,
    contactsRes,
    convsRes,
    dealsRes,
    stagesRes,
    channelsRes,
    automationsRes,
    automationLogsRes,
    signalsRes,
    notifRes,
    aiCfgRes,
    broadcastRes,
    leadsRes,
    tasksRes,
    campaignsRes,
    aiRecsRes,
    reqsRes,
    oppsRes,
    productsRes,
    afterSalesRes,
  ] = await Promise.all([
    loadOverview(supabase, selectedRange, timeZone).catch(() => null),
    loadActivity(supabase, 6, cutoffIso).catch(() => [] as ActivityItem[]),
    supabase
      .from("contacts")
      .select("id, name, phone, email, company, primary_channel, created_at, updated_at, contact_tags(tags(name))")
      .order("updated_at", { ascending: false })
      .limit(100),
    supabase
      .from("conversations")
      .select("id, contact_id, channel, status, unread_count, last_message_text, last_inbound_at, last_message_at, assigned_agent_id, updated_at, created_at, contact:contacts(name, phone)"),
    supabase
      .from("deals")
      .select("id, contact_id, stage_id, value, status, created_at, updated_at"),
    supabase
      .from("pipeline_stages")
      .select("id, pipeline_id, name, color, position")
      .order("position", { ascending: true }),
    supabase
      .from("channel_connections")
      .select("id, channel, status, display_name, external_id"),
    supabase.from("automations").select("id, name, is_active, run_count"),
    supabase
      .from("automation_logs")
      .select("id, automation_id, created_at")
      .gte("created_at", cutoffIso),
    supabase
      .from("lead_signals")
      .select("id, score, intent, status, recommended_action, conversation_id, created_at, contact:contacts(name, primary_channel)")
      .order("score", { ascending: false })
      .limit(30),
    supabase
      .from("notifications")
      .select("id, title, body, read, read_at, conversation_id, contact_id, type, created_at")
      .order("created_at", { ascending: false })
      .limit(8),
    supabase
      .from("ai_configs")
      .select("model, is_active, auto_reply_enabled, api_key")
      .limit(1),
    supabase
      .from("broadcasts")
      .select("id, name, status, total_recipients, delivered_count, read_count, sent_at, created_at")
      .order("created_at", { ascending: false })
      .limit(20),
    supabase
      .from("leads")
      .select("id, name, company, source, stage, score, assigned_to, created_at, updated_at"),
    supabase
      .from("tasks")
      .select("id, title, status, priority, escalated, due_at, snoozed_until, assigned_to, contact_id, lead_id, created_at, updated_at, contact:contacts(id, name), lead:leads(id, name)"),
    supabase
      .from("campaigns")
      .select("id, name, status, approval_status, audience_count, created_at, updated_at"),
    supabase
      .from("ai_recommendations")
      .select("id, title, summary, status, category, created_at, updated_at"),
    supabase
      .from("customer_requirements")
      .select("id, status, updated_at, created_at"),
    supabase
      .from("recovery_opportunities")
      .select("id, status, match_type, estimated_value_usd, match_reason, assigned_to, contact_id, product_id, created_at, updated_at, contact:contacts(id, name, phone), product:products(id, name, currency)"),
    supabase
      .from("products")
      .select("id, stock_qty, reserved_qty, availability_status"),
    supabase
      .from("after_sales_records")
      .select("id, title, record_type, status, priority, warranty_expires_at, next_service_at, assigned_to, contact_id, company_id, created_at, updated_at, contact:contacts(id, name), company:companies(id, name)"),
  ]);

  const allConvRows = (convsRes.data ?? []) as Array<{
    id: string;
    contact_id: string | null;
    channel: string | null;
    status: string | null;
    unread_count: number | null;
    last_message_text?: string | null;
    last_inbound_at?: string | null;
    last_message_at?: string | null;
    assigned_agent_id?: string | null;
    updated_at?: string | null;
    created_at?: string | null;
    contact?: { name?: string | null; phone?: string | null } | null;
  }>;
  const convRows = allConvRows.filter((conv) =>
    isInRange(conv.last_inbound_at || conv.last_message_at || conv.updated_at || conv.created_at),
  );
  const convByContact = new Map<string, (typeof convRows)[number]>();
  for (const conv of convRows) {
    if (conv.contact_id && !convByContact.has(conv.contact_id)) {
      convByContact.set(conv.contact_id, conv);
    }
  }

  const allDealRows = (dealsRes.data ?? []) as Array<{
    id: string;
    contact_id: string | null;
    stage_id: string | null;
    value: number | null;
    status: string | null;
    created_at?: string | null;
    updated_at?: string | null;
  }>;
  const dealRows = allDealRows.filter((d) =>
    isInRange(d.updated_at || d.created_at),
  );
  const dealSumByContact = new Map<string, number>();
  for (const d of dealRows) {
    if (d.contact_id) {
      dealSumByContact.set(
        d.contact_id,
        (dealSumByContact.get(d.contact_id) ?? 0) + Number(d.value ?? 0),
      );
    }
  }

  const allContacts = (contactsRes.data ?? []) as Array<{
    id: string;
    name: string | null;
    phone: string | null;
    email: string | null;
    company: string | null;
    primary_channel: string | null;
    created_at: string;
    updated_at?: string | null;
    contact_tags?: Array<{ tags?: { name?: string } | null }> | null;
  }>;

  const contactNameById = new Map<string, string>();
  for (const rc of allContacts) {
    if (rc.name?.trim()) contactNameById.set(rc.id, rc.name.trim());
  }
  const contactNameByConvId = new Map<string, string>();
  for (const cv of allConvRows) {
    if (cv.contact_id && contactNameById.has(cv.contact_id)) {
      contactNameByConvId.set(cv.id, contactNameById.get(cv.contact_id)!);
    }
  }

  const rawContacts = allContacts.filter(
    (c) => isInRange(c.updated_at || c.created_at) || convByContact.has(c.id),
  );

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

  const logsByAutomation = new Map<string, number>();
  for (const log of (automationLogsRes.data ?? []) as Array<{
    automation_id?: string | null;
    created_at?: string | null;
  }>) {
    if (!isInRange(log.created_at)) continue;
    const aid = log.automation_id ?? "";
    if (!aid) continue;
    logsByAutomation.set(aid, (logsByAutomation.get(aid) ?? 0) + 1);
  }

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
    runCount: logsByAutomation.get(a.id) ?? 0,
  }));

  const rawSignals = ((signalsRes.data ?? []) as unknown as Array<{
    id: string;
    score: number | null;
    intent: string | null;
    status: string | null;
    recommended_action: string | null;
    conversation_id: string | null;
    created_at?: string | null;
    contact:
      | { name: string | null; primary_channel: string | null }
      | Array<{ name: string | null; primary_channel: string | null }>
      | null;
  }>)
    .filter((sig) => isInRange(sig.created_at))
    .slice(0, 5);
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

  const slaSettings: WorkspaceSlaSettings = {
    ...DEFAULT_SLA_SETTINGS,
    ...(overviewData?.replyTargetMinutes
      ? { replyTargetMinutes: Number(overviewData.replyTargetMinutes) }
      : {}),
  };

  const bRows = (broadcastRes.data ?? []) as Array<{
    id: string;
    name: string;
    status: string;
    total_recipients: number | null;
    delivered_count: number | null;
    read_count: number | null;
    sent_at?: string | null;
    created_at?: string | null;
  }>;
  const bRow =
    bRows.find((b) => isInRange(b.sent_at || b.created_at)) ?? null;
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

  const filteredLeads = ((leadsRes.data ?? []) as unknown as Lead[]).filter((l) =>
    isInRange(l.updated_at || l.created_at),
  );
  const filteredTasks = ((tasksRes.data ?? []) as unknown as CrmTask[]).filter((t) =>
    isInRange(t.updated_at || t.created_at),
  );
  const filteredCampaigns = ((campaignsRes.data ?? []) as Array<{
    updated_at?: string | null;
    created_at?: string | null;
  }>).filter((c) => isInRange(c.updated_at || c.created_at));
  const filteredRecs = ((aiRecsRes.data ?? []) as Array<{
    updated_at?: string | null;
    created_at?: string | null;
  }>).filter((r) => isInRange(r.updated_at || r.created_at));
  const filteredOpps = ((oppsRes.data ?? []) as unknown as RecoveryOpportunity[]).filter((o) =>
    isInRange(o.updated_at || o.created_at),
  );
  const filteredAfterSales = ((afterSalesRes.data ?? []) as unknown as AfterSalesRecord[]).filter((a) =>
    isInRange(a.updated_at || a.created_at),
  );
  const filteredReqs = ((reqsRes.data ?? []) as Array<Pick<CustomerRequirement, "id" | "status" | "updated_at" | "created_at">>).filter((r) =>
    isInRange(r.updated_at || r.created_at),
  );
  const productRows = (productsRes.data ?? []) as unknown as Product[];

  const priorities = buildPriorityItems({
    conversations: convRows as never[],
    leads: filteredLeads,
    tasks: filteredTasks,
    campaigns: filteredCampaigns as never[],
    recommendations: filteredRecs as never[],
    recoveryOpportunities: filteredOpps,
    afterSalesRecords: filteredAfterSales,
  });

  const opsSummary: WorkspaceOpsSummary = {
    waitingReqs: filteredReqs.filter(
      (r) => !["converted", "lost", "cancelled", "expired"].includes(r.status),
    ).length,
    readyRecovery: filteredOpps.filter(
      (o) => o.status === "ready_to_contact" || o.status === "pending_verification",
    ).length,
    recoverableUsd: filteredOpps
      .filter((o) => !["converted", "rejected", "lost", "expired"].includes(o.status))
      .reduce((s, o) => s + Number(o.estimated_value_usd ?? 0), 0),
    outOfStock: productRows.filter((p) => {
      const avail = computeProductAvailability(p);
      return avail.availableQty <= 0 || avail.status === "out_of_stock";
    }).length,
    openComplaints: filteredAfterSales.filter((r) =>
      ["open", "in_progress", "churn_risk"].includes(r.status),
    ).length,
  };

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
    priorities,
    opsSummary,
  };
}
