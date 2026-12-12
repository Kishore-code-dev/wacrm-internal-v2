"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import {
  ArrowUpRight,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  Edit2,
  Info,
  Loader2,
  MessageCircle,
  MessagesSquare,
  Plug,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { AsyncErrorBanner } from "@/components/ui/async-state";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { INBOX_UNREAD_REFRESH_EVENT } from "@/lib/notifications/browser-notify";
import type { ChannelConnection, ChannelType } from "@/types";

interface ConnectionFormState {
  channel: ChannelType;
  status: "connected" | "disconnected" | "error";
  display_name: string;
  external_id: string;
  access_token: string;
  verify_token: string;
  app_secret: string;
}

interface EditConnectionFormState {
  id: string;
  channel: ChannelType;
  display_name: string;
  external_id: string;
  external_account_id: string;
  status: "connected" | "disconnected" | "error";
  access_token: string;
  verify_token: string;
  app_secret: string;
}

const CHANNEL_META: Record<
  ChannelType,
  {
    label: string;
    subtitle: string;
    webhookPath: string;
    externalLabel: string;
    externalPlaceholder: string;
    icon: typeof MessageCircle;
    accentClass: string;
  }
> = {
  whatsapp: {
    label: "WhatsApp Cloud API",
    subtitle: "Official phone number, WABA ID & click-to-chat campaigns",
    webhookPath: "/api/whatsapp/webhook",
    externalLabel: "Phone Number ID",
    externalPlaceholder: "e.g. 1497483586778547",
    icon: MessageCircle,
    accentClass: "text-emerald-500",
  },
  instagram: {
    label: "Instagram Business DM",
    subtitle: "Direct messages, story replies, reel inquiries & post comments",
    webhookPath: "/api/channels/instagram/webhook",
    externalLabel: "Instagram Business Account ID",
    externalPlaceholder: "1784... (or leave blank to auto-discover from FB Page)",
    icon: Camera,
    accentClass: "text-pink-500",
  },
  facebook: {
    label: "Facebook Messenger",
    subtitle: "Facebook Page inbox threads, post comments & Lead Ad forms",
    webhookPath: "/api/channels/facebook/webhook",
    externalLabel: "Facebook Page ID",
    externalPlaceholder: "e.g. 1512381731956291 (ZenCyrus Tech)",
    icon: MessagesSquare,
    accentClass: "text-blue-500",
  },
};

export interface ChannelsClientProps {
  initialConnections?: ChannelConnection[];
  initialLoaded?: boolean;
}

export function ChannelsClient({
  initialConnections = [],
  initialLoaded = false,
}: ChannelsClientProps) {
  const [rows, setRows] = useState<ChannelConnection[]>(initialConnections);
  const [loading, setLoading] = useState(!initialLoaded);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [discovering, setDiscovering] = useState(false);
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [copiedWebhook, setCopiedWebhook] = useState<string | null>(null);

  // Edit state
  const [editingConn, setEditingConn] = useState<EditConnectionFormState | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const [form, setForm] = useState<ConnectionFormState>({
    channel: "whatsapp",
    status: "connected",
    display_name: "",
    external_id: "",
    access_token: "",
    verify_token: "",
    app_secret: "",
  });

  const [simChannel, setSimChannel] = useState<ChannelType>("instagram");
  const [simKind, setSimKind] = useState<"message" | "comment" | "leadgen">("message");
  const [simSender, setSimSender] = useState("Sofia Chen");
  const [simMessage, setSimMessage] = useState(
    "Hi! Saw your Instagram reel — can we get pricing and a quick demo?",
  );
  const [simulating, setSimulating] = useState(false);
  const [lastSimConvId, setLastSimConvId] = useState<string | null>(null);

  const loadConnections = useCallback(async () => {
    setError(null);
    try {
      const res = await fetch("/api/channels/connections", { cache: "no-store" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.error || "Failed to load Meta channel connections");
      }
      setRows((json.data as ChannelConnection[]) ?? []);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to load Meta channel connections";
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (initialLoaded) return;
    const timer = window.setTimeout(() => {
      void loadConnections();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [initialLoaded, loadConnections]);

  async function handleCopyWebhook(channel: ChannelType) {
    const liveOrigin =
      typeof window !== "undefined" ? window.location.origin : "http://localhost:3000";
    const fullUrl = `${liveOrigin}${CHANNEL_META[channel].webhookPath}`;
    try {
      await navigator.clipboard.writeText(fullUrl);
      setCopiedWebhook(channel);
      toast.success(`${CHANNEL_META[channel].label} webhook URL copied`);
      setTimeout(() => setCopiedWebhook(null), 1800);
    } catch {
      toast.error("Copy failed");
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/channels/connections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Failed to save channel connection");
        return;
      }
      toast.success(`${CHANNEL_META[form.channel].label} connection saved`);
      setForm((prev) => ({
        ...prev,
        display_name: "",
        external_id: "",
        access_token: "",
        verify_token: "",
        app_secret: "",
      }));
      await loadConnections();
    } catch {
      toast.error("Network error saving connection");
    } finally {
      setSaving(false);
    }
  }

  async function handleAutoDiscover() {
    setDiscovering(true);
    try {
      const res = await fetch("/api/channels/connections/discover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          access_token: form.access_token.trim() || undefined,
          verify_token: form.verify_token.trim() || undefined,
          app_secret: form.app_secret.trim() || undefined,
          page_id: /^\d+$/.test(form.external_id.trim()) ? form.external_id.trim() : undefined,
          auto_connect: true,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Meta auto-discovery failed");
        return;
      }
      const count = Array.isArray(json.connected) ? json.connected.length : 0;
      if (count > 0) {
        toast.success(`Discovered and connected ${count} Meta asset(s) successfully!`);
      } else {
        toast.info("No new Meta assets found with the provided credentials.");
      }
      await loadConnections();
    } catch {
      toast.error("Network error running Meta auto-discovery");
    } finally {
      setDiscovering(false);
    }
  }

  function handleStartEdit(conn: ChannelConnection) {
    setEditingConn({
      id: conn.id,
      channel: conn.channel,
      display_name: conn.display_name || "",
      external_id: conn.external_id || "",
      external_account_id: conn.external_account_id || "",
      status: conn.status,
      access_token: "",
      verify_token: "",
      app_secret: "",
    });
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingConn) return;
    setSavingEdit(true);
    try {
      const payload: Record<string, unknown> = {
        id: editingConn.id,
        display_name: editingConn.display_name.trim() || undefined,
        external_id: editingConn.external_id.trim() || undefined,
        external_account_id: editingConn.external_account_id.trim() || undefined,
        status: editingConn.status,
      };
      if (editingConn.access_token.trim()) payload.access_token = editingConn.access_token.trim();
      if (editingConn.verify_token.trim()) payload.verify_token = editingConn.verify_token.trim();
      if (editingConn.app_secret.trim()) payload.app_secret = editingConn.app_secret.trim();

      const res = await fetch("/api/channels/connections", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Failed to update connection");
        return;
      }
      toast.success("Connection updated successfully");
      setEditingConn(null);
      await loadConnections();
    } catch {
      toast.error("Network error updating connection");
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleVerify(conn: ChannelConnection) {
    setVerifyingId(conn.id);
    try {
      const res = await fetch("/api/channels/connections/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: conn.id }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Verification failed");
      } else {
        toast.success(`${CHANNEL_META[conn.channel].label} verified`);
      }
      await loadConnections();
    } catch {
      toast.error("Network error during verification");
    } finally {
      setVerifyingId(null);
    }
  }

  async function handleDelete(id: string) {
    try {
      const res = await fetch("/api/channels/connections", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        toast.error(json.error || "Failed to remove connection");
        return;
      }
      setConfirmDeleteId(null);
      toast.success("Channel connection removed");
      await loadConnections();
    } catch {
      toast.error("Network error deleting connection");
    }
  }

  async function handleSimulateInbound(e: React.FormEvent) {
    e.preventDefault();
    if (!simMessage.trim() || simulating) return;
    setSimulating(true);
    try {
      const res = await fetch("/api/channels/test-inbound", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          channel: simChannel,
          kind: simKind,
          senderName: simSender.trim() || undefined,
          text: simMessage.trim(),
          message: simMessage.trim(),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Simulation failed");
        return;
      }
      setLastSimConvId(json.conversationId ? String(json.conversationId) : null);
      if (simKind === "comment") {
        toast.success(
          json.leadCaptured
            ? `Captured new CRM Lead from ${simChannel} comment (score ${json.lead?.score ?? 0})`
            : `New ${simChannel} comment recorded in Marketing Social Moderation`,
        );
      } else if (simKind === "leadgen") {
        toast.success(`Captured Facebook Lead Ad lead: ${simSender}`);
      } else {
        toast.success(
          `Inbound ${CHANNEL_META[simChannel].label} message routed to Inbox & Leads (score ${json.lead?.score ?? 0})`,
        );
      }
      window.dispatchEvent(new Event(INBOX_UNREAD_REFRESH_EVENT));
    } catch {
      toast.error("Network error running inbound simulation");
    } finally {
      setSimulating(false);
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h2 className="text-xl font-semibold tracking-tight text-foreground">
          Meta Omnichannel Hub (WhatsApp · Instagram · Facebook)
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Connect all three Meta messaging channels into one shared CRM inbox with encrypted credentials, webhook routing, and automatic lead scoring.
        </p>
      </div>

      {/* Meta Portfolio Info Card */}
      <div className="flex items-start gap-3 rounded-xl border border-primary/25 bg-primary/5 p-4 text-xs text-foreground">
        <Info className="size-4 shrink-0 text-primary mt-0.5" />
        <div className="space-y-1">
          <p className="font-semibold text-foreground">Meta Business Manager ID Reference</p>
          <p className="text-muted-foreground">
            In your Meta Business Portfolio (<strong>ZenCyrus Tech</strong>), <strong>1512381731956291</strong> is the Primary <strong>Facebook Page ID</strong>.
            Your Instagram business account (<strong>ZenCyrus Technologies</strong>) is linked to this Page. You can enter or edit the Facebook Page ID below, or use <strong>Auto-Connect IG &amp; FB</strong> to discover both accounts automatically.
          </p>
        </div>
      </div>

      {error && (
        <AsyncErrorBanner
          message={error}
          onRetry={() => {
            setLoading(true);
            void loadConnections();
          }}
        />
      )}

      {/* 3-Channel Overview Strip */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {(["whatsapp", "instagram", "facebook"] as ChannelType[]).map((channelKey) => {
          const meta = CHANNEL_META[channelKey];
          const Icon = meta.icon;
          const channelRows = rows.filter((r) => r.channel === channelKey);
          const connectedRow = channelRows.find((r) => r.status === "connected");
          return (
            <Card key={channelKey}>
              <CardHeader className="pb-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Icon className={cn("size-4", meta.accentClass)} />
                    <CardTitle className="text-sm font-semibold">{meta.label}</CardTitle>
                  </div>
                  <span
                    className={cn(
                      "rounded-md border px-2 py-0.5 text-[11px] font-medium",
                      connectedRow
                        ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-500"
                        : "border-border bg-muted/40 text-muted-foreground",
                    )}
                  >
                    {connectedRow ? "Connected" : "Needs setup"}
                  </span>
                </div>
                <CardDescription className="text-xs">{meta.subtitle}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2.5 text-xs">
                <div className="rounded-md border border-border bg-muted/30 px-2.5 py-2">
                  <p className="text-[11px] text-muted-foreground">Active account</p>
                  <p className="truncate font-medium text-foreground">
                    {connectedRow?.display_name || connectedRow?.external_id || "Not connected"}
                  </p>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-mono text-[11px] text-muted-foreground">
                    {meta.webhookPath}
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 shrink-0 px-2 text-xs"
                    onClick={() => void handleCopyWebhook(channelKey)}
                  >
                    {copiedWebhook === channelKey ? (
                      <Check className="mr-1 size-3" />
                    ) : (
                      <Copy className="mr-1 size-3" />
                    )}
                    Copy URL
                  </Button>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Connect / Update Meta Channel Form */}
        <Card className="lg:col-span-7">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Plug className="size-4 text-primary" />
                <CardTitle className="text-base font-semibold">
                  Add or Update Meta Channel Connection
                </CardTitle>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={discovering}
                onClick={() => void handleAutoDiscover()}
                className="h-8 text-xs text-primary border-primary/40 hover:bg-primary/10"
              >
                {discovering ? (
                  <Loader2 className="mr-1.5 size-3.5 animate-spin" />
                ) : (
                  <Sparkles className="mr-1.5 size-3.5" />
                )}
                Auto-Connect IG &amp; FB
              </Button>
            </div>
            <CardDescription>
              Enter credentials manually or click Auto-Connect to resolve Facebook Pages &amp; Instagram Business Accounts automatically.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSave} className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="channel-select">Meta app channel</Label>
                  <Select
                    value={form.channel}
                    onValueChange={(val) => {
                      if (!val) return;
                      setForm((prev) => ({ ...prev, channel: val as ChannelType }));
                    }}
                  >
                    <SelectTrigger id="channel-select">
                      <SelectValue>{CHANNEL_META[form.channel].label}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="whatsapp">WhatsApp Cloud API</SelectItem>
                      <SelectItem value="instagram">Instagram Business DM</SelectItem>
                      <SelectItem value="facebook">Facebook Messenger Page</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="channel-status">Connection status</Label>
                  <Select
                    value={form.status}
                    onValueChange={(val) => {
                      if (!val) return;
                      setForm((prev) => ({
                        ...prev,
                        status: val as "connected" | "disconnected" | "error",
                      }));
                    }}
                  >
                    <SelectTrigger id="channel-status">
                      <SelectValue>
                        {form.status === "connected"
                          ? "Connected"
                          : form.status === "disconnected"
                            ? "Disconnected"
                            : "Error"}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="connected">Connected</SelectItem>
                      <SelectItem value="disconnected">Disconnected</SelectItem>
                      <SelectItem value="error">Error</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="channel-display">Display name</Label>
                  <Input
                    id="channel-display"
                    value={form.display_name}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, display_name: e.target.value }))
                    }
                    placeholder="e.g. ZenCyrus Tech"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="channel-external-id">
                    {CHANNEL_META[form.channel].externalLabel}
                  </Label>
                  <Input
                    id="channel-external-id"
                    value={form.external_id}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, external_id: e.target.value }))
                    }
                    placeholder={CHANNEL_META[form.channel].externalPlaceholder}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="channel-token">Permanent Graph Access Token</Label>
                  <Input
                    id="channel-token"
                    type="password"
                    value={form.access_token}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, access_token: e.target.value }))
                    }
                    placeholder="EAAG..."
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="channel-verify-token">Webhook Verify Token</Label>
                  <Input
                    id="channel-verify-token"
                    value={form.verify_token}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, verify_token: e.target.value }))
                    }
                    placeholder="wacrm-verify-token"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="channel-app-secret">Meta App Secret (optional HMAC verification)</Label>
                <Input
                  id="channel-app-secret"
                  type="password"
                  value={form.app_secret}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, app_secret: e.target.value }))
                  }
                  placeholder="Optional X-Hub-Signature-256 secret"
                />
              </div>

              <div className="flex justify-end">
                <Button type="submit" disabled={saving}>
                  {saving && <Loader2 className="mr-2 size-4 animate-spin" />}
                  Save connection
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        {/* Inbound Omnichannel Simulator */}
        <Card className="lg:col-span-5">
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-semibold">
              Sandbox Inbound Event Simulator
            </CardTitle>
            <CardDescription>
              Simulate DMs, Instagram/Facebook post comments, or Lead Ads to test real-time alerts &amp; lead capture.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSimulateInbound} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1.5">
                  <Label htmlFor="sim-kind">Event Type</Label>
                  <Select
                    value={simKind}
                    onValueChange={(val) => {
                      if (val) setSimKind(val as "message" | "comment" | "leadgen");
                    }}
                  >
                    <SelectTrigger id="sim-kind">
                      <SelectValue>
                        {simKind === "message"
                          ? "Direct Message"
                          : simKind === "comment"
                            ? "Post Comment"
                            : "Lead Ad Form"}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="message">Direct Message</SelectItem>
                      <SelectItem value="comment">Post Comment</SelectItem>
                      <SelectItem value="leadgen">Lead Ad Form</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="sim-channel">Channel</Label>
                  <Select
                    value={simChannel}
                    onValueChange={(val) => {
                      if (val) setSimChannel(val as ChannelType);
                    }}
                  >
                    <SelectTrigger id="sim-channel">
                      <SelectValue>
                        {simChannel === "whatsapp"
                          ? "WhatsApp"
                          : simChannel === "instagram"
                            ? "Instagram"
                            : "Facebook"}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="instagram">Instagram</SelectItem>
                      <SelectItem value="facebook">Facebook</SelectItem>
                      <SelectItem value="whatsapp">WhatsApp</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="sim-sender">Customer name</Label>
                <Input
                  id="sim-sender"
                  value={simSender}
                  onChange={(e) => setSimSender(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="sim-message">
                  {simKind === "comment" ? "Comment text" : "Customer message"}
                </Label>
                <Textarea
                  id="sim-message"
                  rows={3}
                  value={simMessage}
                  onChange={(e) => setSimMessage(e.target.value)}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                {lastSimConvId ? (
                  <Link
                    href={`/inbox?c=${encodeURIComponent(lastSimConvId)}`}
                    className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                  >
                    Open thread
                    <ArrowUpRight className="size-3.5" />
                  </Link>
                ) : (
                  <span className="text-xs text-muted-foreground">
                    Routes to Inbox, Marketing Comments &amp; Leads
                  </span>
                )}
                <Button type="submit" variant="outline" size="sm" disabled={simulating}>
                  {simulating ? (
                    <Loader2 className="mr-1.5 size-3.5 animate-spin" />
                  ) : (
                    <Send className="mr-1.5 size-3.5" />
                  )}
                  Send test event
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      </div>

      {/* Configured Connections List */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base font-semibold">Configured Connections</CardTitle>
          <CardDescription>
            Click Edit to change IDs or tokens manually, or Verify against Meta Graph API.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin text-primary" />
              Loading connections...
            </div>
          ) : rows.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
              No channel connections configured yet.
            </div>
          ) : (
            <div className="space-y-3">
              {rows.map((row) => {
                const meta = CHANNEL_META[row.channel] ?? CHANNEL_META.whatsapp;
                const Icon = meta.icon;
                const isConfirming = confirmDeleteId === row.id;
                const isEditing = editingConn?.id === row.id;

                return (
                  <div
                    key={row.id}
                    className="rounded-xl border border-border bg-card p-4 transition-colors"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex min-w-0 items-start gap-3">
                        <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg border border-border bg-muted/40">
                          <Icon className={cn("size-4", meta.accentClass)} />
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-semibold text-foreground">
                              {row.display_name || meta.label}
                            </span>
                            <span
                              className={cn(
                                "rounded px-1.5 py-0.5 text-[10px] font-medium uppercase",
                                row.status === "connected"
                                  ? "bg-emerald-500/10 text-emerald-500"
                                  : row.status === "error"
                                    ? "bg-destructive/10 text-destructive"
                                    : "bg-muted text-muted-foreground",
                              )}
                            >
                              {row.status}
                            </span>
                          </div>
                          <p className="truncate text-xs text-muted-foreground">
                            {meta.label} · External ID:{" "}
                            <span className="font-mono font-medium text-foreground">{row.external_id || "-"}</span>
                          </p>
                          {row.last_error && (
                            <p className="mt-1 text-xs text-destructive">{row.last_error}</p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-8 text-xs"
                          onClick={() => handleStartEdit(row)}
                        >
                          <Edit2 className="mr-1.5 size-3" />
                          Edit
                        </Button>

                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-8 text-xs"
                          disabled={verifyingId === row.id}
                          onClick={() => void handleVerify(row)}
                        >
                          {verifyingId === row.id ? (
                            <Loader2 className="mr-1.5 size-3.5 animate-spin" />
                          ) : row.status === "connected" ? (
                            <CheckCircle2 className="mr-1.5 size-3.5 text-emerald-500" />
                          ) : (
                            <ShieldCheck className="mr-1.5 size-3.5" />
                          )}
                          Verify
                        </Button>

                        {isConfirming ? (
                          <div className="flex items-center gap-1">
                            <Button
                              type="button"
                              variant="destructive"
                              size="sm"
                              className="h-8 text-xs"
                              onClick={() => void handleDelete(row.id)}
                            >
                              Confirm
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="h-8 text-xs"
                              onClick={() => setConfirmDeleteId(null)}
                            >
                              Cancel
                            </Button>
                          </div>
                        ) : (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-8 text-xs text-muted-foreground hover:text-destructive"
                            onClick={() => setConfirmDeleteId(row.id)}
                          >
                            <Trash2 className="mr-1 size-3.5" />
                            Delete
                          </Button>
                        )}
                      </div>
                    </div>

                    {/* Inline Manual Edit Form */}
                    {isEditing && (
                      <form
                        onSubmit={handleSaveEdit}
                        className="mt-4 pt-4 border-t border-border space-y-3 bg-muted/20 p-3 rounded-lg"
                      >
                        <div className="flex items-center justify-between pb-1">
                          <p className="text-xs font-semibold text-foreground">
                            Edit {meta.label} Connection Details
                          </p>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-6 w-6 p-0"
                            onClick={() => setEditingConn(null)}
                          >
                            <X className="size-3.5" />
                          </Button>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <div className="space-y-1">
                            <Label className="text-[11px]">Display Name</Label>
                            <Input
                              value={editingConn.display_name}
                              onChange={(e) =>
                                setEditingConn((p) => p && { ...p, display_name: e.target.value })
                              }
                              className="h-8 text-xs bg-background"
                            />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-[11px]">{meta.externalLabel} *</Label>
                            <Input
                              value={editingConn.external_id}
                              onChange={(e) =>
                                setEditingConn((p) => p && { ...p, external_id: e.target.value })
                              }
                              placeholder={meta.externalPlaceholder}
                              className="h-8 text-xs font-mono bg-background"
                            />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-[11px]">Status</Label>
                            <select
                              value={editingConn.status}
                              onChange={(e) =>
                                setEditingConn((p) =>
                                  p
                                    ? {
                                        ...p,
                                        status: e.target.value as "connected" | "disconnected" | "error",
                                      }
                                    : null,
                                )
                              }
                              className="h-8 w-full rounded-md border border-border bg-background px-2 text-xs"
                            >
                              <option value="connected">Connected</option>
                              <option value="disconnected">Disconnected</option>
                              <option value="error">Error</option>
                            </select>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div className="space-y-1">
                            <Label className="text-[11px]">New Access Token (optional)</Label>
                            <Input
                              type="password"
                              value={editingConn.access_token}
                              onChange={(e) =>
                                setEditingConn((p) => p && { ...p, access_token: e.target.value })
                              }
                              placeholder="Leave blank to keep existing"
                              className="h-8 text-xs bg-background"
                            />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-[11px]">Verify Token (optional)</Label>
                            <Input
                              value={editingConn.verify_token}
                              onChange={(e) =>
                                setEditingConn((p) => p && { ...p, verify_token: e.target.value })
                              }
                              placeholder="Leave blank to keep existing"
                              className="h-8 text-xs bg-background"
                            />
                          </div>
                        </div>

                        <div className="flex justify-end gap-2 pt-1">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-7 text-xs"
                            onClick={() => setEditingConn(null)}
                          >
                            Cancel
                          </Button>
                          <Button type="submit" size="sm" className="h-7 text-xs" disabled={savingEdit}>
                            {savingEdit && <Loader2 className="size-3 animate-spin mr-1" />}
                            Save Changes
                          </Button>
                        </div>
                      </form>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
