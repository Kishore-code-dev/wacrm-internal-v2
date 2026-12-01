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
  Loader2,
  MessageCircle,
  MessagesSquare,
  Plug,
  Send,
  ShieldCheck,
  Trash2,
  AlertTriangle,
  Power,
  RefreshCw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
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

const CHANNEL_META: Record<
  ChannelType,
  {
    label: string;
    subtitle: string;
    webhookPath: string;
    externalLabel: string;
    icon: typeof MessageCircle;
    accentClass: string;
  }
> = {
  whatsapp: {
    label: "WhatsApp Cloud API",
    subtitle: "Official phone number, WABA ID & click-to-chat campaigns",
    webhookPath: "/api/whatsapp/webhook",
    externalLabel: "Phone Number ID",
    icon: MessageCircle,
    accentClass: "text-emerald-500",
  },
  instagram: {
    label: "Instagram Business DM",
    subtitle: "Direct messages, story replies & reel ad inquiries",
    webhookPath: "/api/channels/instagram/webhook",
    externalLabel: "Instagram Business Account ID",
    icon: Camera,
    accentClass: "text-pink-500",
  },
  facebook: {
    label: "Facebook Messenger",
    subtitle: "Facebook Page inbox threads & Lead Ad replies",
    webhookPath: "/api/channels/facebook/webhook",
    externalLabel: "Facebook Page ID",
    icon: MessagesSquare,
    accentClass: "text-blue-500",
  },
};

export default function ChannelsPage() {
  const [rows, setRows] = useState<ChannelConnection[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [copiedWebhook, setCopiedWebhook] = useState<string | null>(null);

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
  const [healthMap, setHealthMap] = useState<
    Record<
      string,
      {
        daysUntilExpiry: number | null;
        webhookSubscribed: boolean;
        missingPermissions: string[];
        grantedPermissions: string[];
      }
    >
  >({});
  const [updatingConnId, setUpdatingConnId] = useState<string | null>(null);

  const loadConnections = useCallback(async () => {
    try {
      const res = await fetch("/api/channels/connections");
      const json = await res.json().catch(() => ({}));
      if (res.ok) {
        setRows((json.data as ChannelConnection[]) ?? []);
        const map: Record<
          string,
          {
            daysUntilExpiry: number | null;
            webhookSubscribed: boolean;
            missingPermissions: string[];
            grantedPermissions: string[];
          }
        > = {};
        for (const h of json.health ?? []) {
          if (h?.id) map[String(h.id)] = h;
        }
        setHealthMap(map);
      }
    } catch {
      toast.error("Failed to load Meta channel connections");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const id = setTimeout(() => {
      void loadConnections();
    }, 0);
    return () => clearTimeout(id);
  }, [loadConnections]);

  const origin =
    typeof window !== "undefined" ? window.location.origin : "http://localhost:3000";

  async function handleCopyWebhook(channel: ChannelType) {
    const fullUrl = `${origin}${CHANNEL_META[channel].webhookPath}`;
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

  async function handleToggleConnectionStatus(
    conn: ChannelConnection,
    nextStatus: "connected" | "disconnected",
    reauthorize = false,
  ) {
    setUpdatingConnId(conn.id);
    try {
      const res = await fetch("/api/channels/connections", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: conn.id,
          status: nextStatus,
          reauthorize,
          webhook_subscribed: nextStatus === "connected",
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Failed to update connection");
        return;
      }
      toast.success(
        reauthorize
          ? `${CHANNEL_META[conn.channel].label} token refreshed`
          : nextStatus === "connected"
            ? `${CHANNEL_META[conn.channel].label} reconnected`
            : `${CHANNEL_META[conn.channel].label} disconnected`,
      );
      await loadConnections();
    } finally {
      setUpdatingConnId(null);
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
          channel: simKind === "leadgen" ? "facebook" : simChannel,
          kind: simKind,
          senderName: simSender.trim() || undefined,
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
        toast.success("Simulated social comment saved to Marketing → Social & Comments");
      } else if (simKind === "leadgen") {
        toast.success("Simulated Facebook Lead Ad captured in Leads & Contacts");
      } else {
        toast.success(
          `Inbound ${CHANNEL_META[simChannel].label} message routed to Inbox & Leads (score ${json.lead?.score ?? 0})`,
        );
      }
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
            <div className="flex items-center gap-2">
              <Plug className="size-4 text-primary" />
              <CardTitle className="text-base font-semibold">
                Add or Update Meta Channel Connection
              </CardTitle>
            </div>
            <CardDescription>
              Tokens and app secrets are encrypted before storage. Pair with ngrok on port 3000 for live Meta webhooks.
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
                    placeholder="Main Brand Account"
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
                    placeholder="Required for Meta webhook routing"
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
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="text-base font-semibold">
                Sandbox Inbound Event Simulator
              </CardTitle>
              <span className="rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-medium text-amber-300 whitespace-nowrap shrink-0">
                Sandbox Test
              </span>
            </div>
            <CardDescription>
              Simulate an incoming DM, Instagram/Facebook post comment, or Facebook Lead Ad event locally.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSimulateInbound} className="space-y-3.5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label htmlFor="sim-kind">Event Type</Label>
                  <select
                    id="sim-kind"
                    value={simKind}
                    onChange={(e) => setSimKind(e.target.value as "message" | "comment" | "leadgen")}
                    className="h-9 w-full rounded-md border border-border bg-muted px-2.5 text-xs text-foreground"
                  >
                    <option value="message">Direct Message</option>
                    <option value="comment">Post Comment</option>
                    <option value="leadgen">Facebook Lead Ad</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="sim-channel">Channel</Label>
                  <Select
                    value={simKind === "leadgen" ? "facebook" : simChannel}
                    disabled={simKind === "leadgen"}
                    onValueChange={(val) => {
                      if (val) setSimChannel(val as ChannelType);
                    }}
                  >
                    <SelectTrigger id="sim-channel">
                      <SelectValue>
                        {(simKind === "leadgen" ? "facebook" : simChannel) === "whatsapp"
                          ? "WhatsApp"
                          : simChannel === "instagram"
                            ? "Instagram"
                            : "Facebook"}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="whatsapp">WhatsApp</SelectItem>
                      <SelectItem value="instagram">Instagram</SelectItem>
                      <SelectItem value="facebook">Facebook</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="sim-sender">Customer name</Label>
                  <Input
                    id="sim-sender"
                    value={simSender}
                    onChange={(e) => setSimSender(e.target.value)}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="sim-message">
                  {simKind === "comment" ? "Comment text" : simKind === "leadgen" ? "Lead Ad form notes" : "Customer message"}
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
                    href={`/inbox?conversationId=${encodeURIComponent(lastSimConvId)}`}
                    className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                  >
                    Open simulated thread
                    <ArrowUpRight className="size-3.5" />
                  </Link>
                ) : (
                  <span className="text-xs text-muted-foreground">
                    Routes to Inbox, Marketing Comments, or Leads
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
            Verify credentials against Meta Graph API or remove stale accounts.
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
            <div className="space-y-2.5">
              {rows.map((row) => {
                const meta = CHANNEL_META[row.channel] ?? CHANNEL_META.whatsapp;
                const Icon = meta.icon;
                const isConfirming = confirmDeleteId === row.id;
                return (
                  <div
                    key={row.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-3.5"
                  >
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
                          <span className="font-mono">{row.external_id || "-"}</span>
                        </p>
                        {healthMap[row.id] && (
                          <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                            <span>
                              {healthMap[row.id].webhookSubscribed ? "Webhook active" : "Webhook inactive"}
                            </span>
                            {healthMap[row.id].daysUntilExpiry !== null && (
                              <span>· Token expires in {healthMap[row.id].daysUntilExpiry}d</span>
                            )}
                            {healthMap[row.id].missingPermissions.length > 0 && (
                              <span className="inline-flex items-center gap-1 text-amber-300">
                                <AlertTriangle className="size-3" />
                                Missing: {healthMap[row.id].missingPermissions.join(", ")}
                              </span>
                            )}
                          </div>
                        )}
                        {row.last_error && (
                          <p className="mt-1 text-xs text-destructive">{row.last_error}</p>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-8 text-xs whitespace-nowrap shrink-0"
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

                      {row.status === "connected" ? (
                        <>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-8 text-xs whitespace-nowrap shrink-0"
                            disabled={updatingConnId === row.id}
                            onClick={() => void handleToggleConnectionStatus(row, "connected", true)}
                          >
                            <RefreshCw className="mr-1 size-3" />
                            Reauthorize
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-8 text-xs text-amber-300 border-amber-500/30 whitespace-nowrap shrink-0"
                            disabled={updatingConnId === row.id}
                            onClick={() => void handleToggleConnectionStatus(row, "disconnected")}
                          >
                            <Power className="mr-1 size-3" />
                            Disconnect
                          </Button>
                        </>
                      ) : (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-8 text-xs text-emerald-400 border-emerald-500/30 whitespace-nowrap shrink-0"
                          disabled={updatingConnId === row.id}
                          onClick={() => void handleToggleConnectionStatus(row, "connected", true)}
                        >
                          <Power className="mr-1 size-3" />
                          Reconnect
                        </Button>
                      )}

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
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}