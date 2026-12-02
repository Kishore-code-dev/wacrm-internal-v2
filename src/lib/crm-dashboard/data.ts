export type WorkspaceChannel = "whatsapp" | "instagram" | "facebook" | "widget";

export type ChannelFilter = "all" | "whatsapp" | "instagram" | "facebook";

export interface WorkspaceContact {
  id: string;
  name: string;
  initials: string;
  company: string;
  phone: string;
  email: string;
  channel: WorkspaceChannel;
  tags: string[];
  dealValueNumeric: number;
  conversationId: string | null;
  unreadCount: number;
  createdAt: string;
}

export interface WorkspaceChannelConnection {
  id: string;
  channel: WorkspaceChannel;
  status: "connected" | "disconnected" | "error";
  displayName: string;
  detail: string;
}

export interface WorkspaceStageSummary {
  id: string;
  name: string;
  color: string;
  dealCount: number;
  totalValue: number;
}

export interface WorkspaceLeadSignalItem {
  id: string;
  contactName: string;
  channel: WorkspaceChannel;
  score: number;
  intent: string;
  status: string;
  recommendedAction: string | null;
  conversationId: string | null;
}

export interface WorkspaceBroadcastInfo {
  id: string;
  name: string;
  status: string;
  recipients: number;
  delivered: number;
  read: number;
}

export interface WorkspaceAutomationInfo {
  id: string;
  name: string;
  isActive: boolean;
  runCount: number;
}

export interface WorkspaceNotificationItem {
  id: string;
  title: string;
  body: string;
  read: boolean;
  readAt: string | null;
  conversationId: string | null;
  contactId: string | null;
  type: string;
  createdAt: string;
}

export interface WorkspaceSlaSettings {
  replyTargetMinutes: number;
  monthlyRevenueGoal: number;
}

export interface WorkspaceAiContext {
  workspaceName: string;
  totalContacts: number;
  openConversations: number;
  unreadMessages: number;
  pipelineTotalValue: number;
  medianReplyMinutes: number | null;
  replyTargetMinutes: number;
  connectedChannels: WorkspaceChannelConnection[];
  contacts: WorkspaceContact[];
  latestBroadcast: WorkspaceBroadcastInfo | null;
}

export const DEFAULT_SLA_SETTINGS: WorkspaceSlaSettings = {
  replyTargetMinutes: 15,
  monthlyRevenueGoal: 25000,
};

export const CHANNEL_LABELS: Record<WorkspaceChannel, string> = {
  whatsapp: "WhatsApp",
  instagram: "Instagram",
  facebook: "Facebook",
  widget: "Web Widget",
};

export function normalizeChannel(raw: unknown): WorkspaceChannel {
  const val = typeof raw === "string" ? raw.toLowerCase().trim() : "";
  if (val === "instagram" || val === "facebook" || val === "widget") {
    return val;
  }
  return "whatsapp";
}

export function computeInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function filterWorkspaceContacts(
  contacts: WorkspaceContact[],
  query: string,
  channelFilter: ChannelFilter
): WorkspaceContact[] {
  const q = query.trim().toLowerCase();
  return contacts.filter((c) => {
    const matchesChannel =
      channelFilter === "all" || c.channel === channelFilter;
    if (!matchesChannel) return false;
    if (!q) return true;
    return (
      c.name.toLowerCase().includes(q) ||
      c.company.toLowerCase().includes(q) ||
      c.phone.toLowerCase().includes(q) ||
      c.email.toLowerCase().includes(q) ||
      c.channel.toLowerCase().includes(q) ||
      c.tags.some((tag) => tag.toLowerCase().includes(q))
    );
  });
}

export function computeTargetPercent(achieved: number, target: number): number {
  if (!Number.isFinite(target) || target <= 0) return 0;
  if (!Number.isFinite(achieved) || achieved <= 0) return 0;
  return Math.min(100, Math.round((achieved / target) * 100));
}

export function computePipelineBarPercent(
  stageValue: number,
  totalPipelineValue: number
): number {
  if (totalPipelineValue <= 0 || stageValue <= 0) return 0;
  return Math.max(8, Math.min(100, Math.round((stageValue / totalPipelineValue) * 100)));
}

export function buildWorkspaceContactsCsv(
  contacts: WorkspaceContact[]
): string {
  const header = ["Name", "Company", "Phone", "Email", "Channel", "Tags", "Deal Value"];
  const escape = (val: string) => `"${val.replace(/"/g, '""')}"`;
  const rows = contacts.map((c) =>
    [
      escape(c.name),
      escape(c.company),
      escape(c.phone),
      escape(c.email),
      escape(CHANNEL_LABELS[c.channel]),
      escape(c.tags.join("; ")),
      escape(String(c.dealValueNumeric)),
    ].join(",")
  );
  return [header.join(","), ...rows].join("\n");
}

export function formatRelativeTimeShort(
  iso: string,
  nowMs: number = Date.now()
): string {
  const ts = new Date(iso).getTime();
  if (!Number.isFinite(ts)) return "Just now";
  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (diffSec < 60) return "Just now";
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

export function buildWorkspaceAiFallbackReply(
  prompt: string,
  ctx: WorkspaceAiContext
): string {
  const q = prompt.toLowerCase();
  const connectedNames = ctx.connectedChannels
    .filter((c) => c.status === "connected")
    .map((c) => `${CHANNEL_LABELS[c.channel]} (${c.displayName})`)
    .join(", ");

  if (q.includes("channel") || q.includes("whatsapp") || q.includes("instagram") || q.includes("facebook")) {
    return connectedNames
      ? `Connected channels in ${ctx.workspaceName}: ${connectedNames}. You currently have ${ctx.openConversations} open conversation(s) with ${ctx.unreadMessages} unread message(s).`
      : `No active channels are connected yet in ${ctx.workspaceName}. Open Channels to link WhatsApp Cloud API, Instagram, or Facebook Messenger.`;
  }

  if (q.includes("broadcast") || q.includes("campaign") || q.includes("template")) {
    if (ctx.latestBroadcast) {
      const readRate = computeTargetPercent(
        ctx.latestBroadcast.read,
        ctx.latestBroadcast.delivered
      );
      return `Latest campaign "${ctx.latestBroadcast.name}" delivered to ${ctx.latestBroadcast.delivered}/${ctx.latestBroadcast.recipients} contacts with ${ctx.latestBroadcast.read} reads (${readRate}% read rate).`;
    }
    return "No broadcasts have been sent yet. Launch your first WhatsApp template campaign from Broadcasts.";
  }

  if (q.includes("pipeline") || q.includes("deal") || q.includes("revenue") || q.includes("target")) {
    return `${ctx.workspaceName} has $${ctx.pipelineTotalValue.toLocaleString("en-US")} in pipeline deals across ${ctx.totalContacts} contacts. Median human response time is ${ctx.medianReplyMinutes ?? 0}m against your ${ctx.replyTargetMinutes}m SLA target.`;
  }

  if (q.includes("contact") || q.includes("lead") || q.includes("inbox")) {
    const recent = ctx.contacts
      .slice(0, 3)
      .map((c) => `${c.name} (${CHANNEL_LABELS[c.channel]})`)
      .join(", ");
    return `Tracking ${ctx.totalContacts} contacts and ${ctx.openConversations} open conversation(s). Most recent: ${recent || "none yet"}.`;
  }

  return `${ctx.workspaceName} summary: ${ctx.openConversations} open conversation(s) (${ctx.unreadMessages} unread), ${ctx.totalContacts} contacts across ${ctx.connectedChannels.filter((c) => c.status === "connected").length} connected channels, and $${ctx.pipelineTotalValue.toLocaleString("en-US")} in pipeline value.`;
}
