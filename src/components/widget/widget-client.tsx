"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import {
  ArrowUpRight,
  Bot,
  Check,
  Code2,
  Copy,
  ExternalLink,
  Loader2,
  MessageCircle,
  Send,
  Sparkles,
  Target,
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
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import type { WidgetConfig } from "@/lib/widget/config";

interface ChatTurn {
  id: string;
  sender: "visitor" | "agent";
  text: string;
  handoffUrl?: string;
}

interface CapturedLeadState {
  conversationId: string;
  contactId: string;
  visitorName: string;
  intent: string;
  score: number;
  recommendedAction: string;
  dealCreated: boolean;
  provider: string;
  model: string;
}

const ACCENT_SWATCHES = [
  { label: "Crimson", value: "#dc2626" },
  { label: "WhatsApp Green", value: "#16a34a" },
  { label: "Slate Ink", value: "#0f172a" },
  { label: "Cobalt", value: "#2563eb" },
];

const FALLBACK_CONFIG: WidgetConfig = {
  widgetKey: "wk_default",
  brandName: "WACRM Growth Studio",
  whatsappNumber: "+15550192834",
  instagramHandle: "@wacrm.studio",
  facebookPageUrl: "https://facebook.com/wacrmstudio",
  welcomeMessage:
    "Hi! Ask about plans, request a live demo, or jump straight to WhatsApp with our team.",
  quickReplies: [
    "Get pricing & plans",
    "Book a live demo",
    "Connect WhatsApp + Instagram",
  ],
  accentColor: "#16a34a",
  agentGoal:
    "Qualify website visitors, recommend the best plan for their team size, capture high-intent leads into the CRM, and offer 1-click WhatsApp handoff.",
  autoCreateDeal: true,
};

export interface WidgetClientProps {
  initialConfig?: WidgetConfig;
  initialLoaded?: boolean;
}

const emptySubscribe = () => () => {};

export function WidgetClient({
  initialConfig,
  initialLoaded = false,
}: WidgetClientProps) {
  const startConfig = initialConfig ?? FALLBACK_CONFIG;
  const [loading, setLoading] = useState(!initialLoaded);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [widgetOpen, setWidgetOpen] = useState(true);
  const [sending, setSending] = useState(false);
  const [copiedEmbed, setCopiedEmbed] = useState(false);
  const origin = useSyncExternalStore(
    emptySubscribe,
    () => window.location.origin,
    () => "http://localhost:3000",
  );

  const [config, setConfig] = useState<WidgetConfig>(startConfig);
  const [quickRepliesDraft, setQuickRepliesDraft] = useState(
    (startConfig.quickReplies ?? []).join(", "),
  );

  const [visitorName, setVisitorName] = useState("Alex Morgan");
  const [visitorPhone, setVisitorPhone] = useState("+15553334455");
  const [draftMessage, setDraftMessage] = useState("");
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [capturedLead, setCapturedLead] = useState<CapturedLeadState | null>(null);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const turnSeqRef = useRef(0);

  // origin synced via useSyncExternalStore

  useEffect(() => {
    const el = chatScrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [turns.length, sending]);

  const isClient = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );

  const displayOrigin = isClient ? origin : "https://your-domain.com";

  const embedSnippet = useMemo(
    () =>
      `<script src="${displayOrigin}/api/widget/embed.js?widgetKey=${encodeURIComponent(config.widgetKey || "wk_default")}" async></script>`,
    [displayOrigin, config.widgetKey],
  );

  const loadConfig = useCallback(async () => {
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/widget/config", { cache: "no-store" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.error || "Could not load website widget settings");
      }
      if (json.data) {
        setConfig(json.data as WidgetConfig);
        setQuickRepliesDraft((json.data.quickReplies ?? []).join(", "));
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not load website widget settings";
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (initialLoaded) return;
    const timer = window.setTimeout(() => {
      void loadConfig();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [initialLoaded, loadConfig]);

  async function handleSaveConfig() {
    setSaving(true);
    const parsedQuickReplies = quickRepliesDraft
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean)
      .slice(0, 5);

    try {
      const res = await fetch("/api/widget/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...config,
          quickReplies:
            parsedQuickReplies.length > 0 ? parsedQuickReplies : config.quickReplies,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Failed to save widget settings");
        return;
      }
      setConfig(json.data as WidgetConfig);
      toast.success("Website widget settings updated");
    } catch {
      toast.error("Network error saving widget settings");
    } finally {
      setSaving(false);
    }
  }

  async function handleCopyEmbed() {
    try {
      const liveSnippet = `<script src="${origin}/api/widget/embed.js?widgetKey=${encodeURIComponent(config.widgetKey || "wk_default")}" async></script>`;
      await navigator.clipboard.writeText(liveSnippet);
      setCopiedEmbed(true);
      toast.success("Embed script copied to clipboard");
      setTimeout(() => setCopiedEmbed(false), 2000);
    } catch {
      toast.error("Clipboard copy failed");
    }
  }

  useEffect(() => {
    if (!conversationId) return;
    let cancelled = false;
    const pollMessages = async () => {
      try {
        const res = await fetch(
          `/api/widget/message?conversationId=${encodeURIComponent(conversationId)}&widgetKey=${encodeURIComponent(config.widgetKey || "wk_default")}`,
          { cache: "no-store" },
        );
        if (!res.ok) return;
        const json = await res.json().catch(() => ({}));
        const rows = (json.messages ?? []) as Array<{
          id: string;
          sender_type: string;
          content_text?: string | null;
        }>;
        if (cancelled || rows.length === 0) return;
        setTurns((prev) => {
          const seenIds = new Set(prev.map((t) => t.id));
          const serverTurns: ChatTurn[] = rows
            .filter((m) => m.content_text)
            .map((m) => ({
              id: m.id,
              sender: m.sender_type === "customer" ? "visitor" : "agent",
              text: String(m.content_text),
            }));
          const hasNew = serverTurns.some((t) => !seenIds.has(t.id));
          if (!hasNew && prev.length >= serverTurns.length) return prev;
          return serverTurns;
        });
      } catch {
        // Silent retry on next interval
      }
    };
    const interval = setInterval(() => {
      void pollMessages();
    }, 4000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [conversationId, config.widgetKey]);

  async function sendVisitorQuery(text: string) {
    const clean = text.trim();
    if (!clean || sending) return;
    setSending(true);
    setDraftMessage("");
    turnSeqRef.current += 1;
    const tempVisitorId = `v-temp-${turnSeqRef.current}`;
    setTurns((prev: ChatTurn[]) => [
      ...prev,
      { id: tempVisitorId, sender: "visitor", text: clean },
    ]);

    try {
      const res = await fetch("/api/widget/message", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: clean,
          widgetKey: config.widgetKey,
          visitorName: visitorName.trim() || undefined,
          visitorPhone: visitorPhone.trim() || undefined,
          conversationId,
          pageUrl: typeof window !== "undefined" ? window.location.href : undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Agent could not reply");
        return;
      }

      if (json.conversationId) {
        setConversationId(String(json.conversationId));
      }

      const inboundId = json.inboundMessageId ? String(json.inboundMessageId) : tempVisitorId;
      turnSeqRef.current += 1;
      const replyId = json.replyMessageId ? String(json.replyMessageId) : `a-${turnSeqRef.current}`;

      setTurns((prev: ChatTurn[]) => [
        ...prev.map((t) => (t.id === tempVisitorId ? { ...t, id: inboundId } : t)),
        {
          id: replyId,
          sender: "agent",
          text: String(json.reply || ""),
          handoffUrl: json.whatsappHandoffUrl,
        },
      ]);

      setCapturedLead({
        conversationId: String(json.conversationId || ""),
        contactId: String(json.contactId || ""),
        visitorName: String(json.visitorName || visitorName || "Website Visitor"),
        intent: String(json.lead?.intent || "unknown"),
        score: Number(json.lead?.score ?? 0),
        recommendedAction: String(json.lead?.recommendedAction || ""),
        dealCreated: Boolean(json.lead?.dealCreated),
        provider: String(json.provider || "gemini"),
        model: String(json.model || "gemini-4-hydrogen"),
      });
    } catch {
      toast.error("Network error sending visitor inquiry");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h2 className="text-xl font-semibold tracking-tight text-foreground">
          Website WhatsApp & AI Marketing Agent
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Embed a floating WhatsApp icon on your website that answers visitor queries automatically with free-tier Gemini AI, scores intent, and pushes qualified leads straight into Inbox and Pipelines.
        </p>
      </div>

      {error && <AsyncErrorBanner message={error} onRetry={() => void loadConfig()} />}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left: Widget Config & 1-Line Embed Snippet */}
        <div className="space-y-4 lg:col-span-6">
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center gap-2">
                <Sparkles className="size-4 text-primary" />
                <CardTitle className="text-base font-semibold">
                  Widget & Marketing Agent Settings
                </CardTitle>
              </div>
              <CardDescription>
                Customize your floating website WhatsApp bubble, lead qualification prompt, and handoff number.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {loading ? (
                <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
                  <Loader2 className="size-4 animate-spin text-primary" />
                  Loading widget configuration...
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="widget-brand">Brand display name</Label>
                      <Input
                        id="widget-brand"
                        value={config.brandName}
                        onChange={(e) =>
                          setConfig((prev: WidgetConfig) => ({ ...prev, brandName: e.target.value }))
                        }
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="widget-wa">WhatsApp handoff number</Label>
                      <Input
                        id="widget-wa"
                        value={config.whatsappNumber}
                        onChange={(e) =>
                          setConfig((prev: WidgetConfig) => ({ ...prev, whatsappNumber: e.target.value }))
                        }
                        placeholder="+15550192834"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="widget-welcome">Welcome greeting</Label>
                    <Textarea
                      id="widget-welcome"
                      rows={2}
                      value={config.welcomeMessage}
                      onChange={(e) =>
                        setConfig((prev: WidgetConfig) => ({ ...prev, welcomeMessage: e.target.value }))
                      }
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="widget-quick">Quick reply prompts (comma separated)</Label>
                    <Input
                      id="widget-quick"
                      value={quickRepliesDraft}
                      onChange={(e) => setQuickRepliesDraft(e.target.value)}
                      placeholder="Get pricing, Book a demo, Talk to sales"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="widget-goal">AI marketing agent instructions</Label>
                    <Textarea
                      id="widget-goal"
                      rows={3}
                      value={config.agentGoal}
                      onChange={(e) =>
                        setConfig((prev: WidgetConfig) => ({ ...prev, agentGoal: e.target.value }))
                      }
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border/80 bg-muted/30 px-3 py-2.5">
                    <div>
                      <p className="text-sm font-medium text-foreground">
                        Auto-create CRM deal on high intent
                      </p>
                      <p className="text-xs text-muted-foreground">
                        When lead score reaches 60+ (pricing, demo, purchase)
                      </p>
                    </div>
                    <Switch
                      checked={config.autoCreateDeal}
                      onCheckedChange={(checked: boolean) =>
                        setConfig((prev: WidgetConfig) => ({ ...prev, autoCreateDeal: checked }))
                      }
                    />
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-1">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-medium text-muted-foreground">
                        Accent color
                      </span>
                      <div className="flex items-center gap-1.5">
                        {ACCENT_SWATCHES.map((swatch) => (
                          <button
                            key={swatch.value}
                            type="button"
                            aria-label={`Select ${swatch.label}`}
                            onClick={() =>
                              setConfig((prev: WidgetConfig) => ({ ...prev, accentColor: swatch.value }))
                            }
                            style={{ backgroundColor: swatch.value }}
                            className={cn(
                              "size-6 rounded-full border transition-transform",
                              config.accentColor === swatch.value
                                ? "scale-110 border-foreground ring-2 ring-foreground/20"
                                : "border-border/70 hover:scale-105",
                            )}
                          />
                        ))}
                      </div>
                    </div>

                    <Button
                      size="sm"
                      disabled={saving}
                      onClick={() => void handleSaveConfig()}
                    >
                      {saving && <Loader2 className="size-4 animate-spin" />}
                      Save widget
                    </Button>
                  </div>
                </>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2.5">
              <div className="flex items-center gap-2">
                <Code2 className="size-4 text-muted-foreground" />
                <CardTitle className="text-base font-semibold">
                  1-Line Website Embed Code
                </CardTitle>
              </div>
              <CardDescription>
                Paste this before the closing &lt;/body&gt; tag on any landing page or store.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <pre
                suppressHydrationWarning
                className="overflow-x-auto rounded-lg border border-border bg-muted/40 p-3 font-mono text-xs text-foreground"
              >
                {embedSnippet}
              </pre>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-muted-foreground">
                  Powered by <span className="font-mono">gemini-4-hydrogen</span> (server env) + WhatsApp handoff
                </span>
                <Button variant="outline" size="sm" onClick={() => void handleCopyEmbed()}>
                  {copiedEmbed ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                  {copiedEmbed ? "Copied" : "Copy snippet"}
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Right: Interactive Floating WhatsApp Preview + Live Lead Capture */}
        <div className="space-y-4 lg:col-span-6">
          <Card className="overflow-hidden">
            <CardHeader className="border-b border-border/70 pb-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-base font-semibold">
                    Live Floating WhatsApp Preview
                  </CardTitle>
                  <CardDescription>
                    Test a visitor reply below to generate an AI answer and capture a real CRM lead.
                  </CardDescription>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setWidgetOpen((o) => !o)}
                  className="shrink-0"
                >
                  {widgetOpen ? "Minimize bubble" : "Open bubble"}
                </Button>
              </div>
            </CardHeader>

            <CardContent className="relative min-h-[470px] bg-muted/35 p-4 sm:p-5">
              {/* Simulated client website backdrop */}
              <div className="space-y-3 rounded-xl border border-border/70 bg-background/80 p-4">
                <div className="flex items-center justify-between border-b border-border/60 pb-2.5">
                  <span className="text-xs font-semibold text-foreground">
                    yourcompany.com
                  </span>
                  <div className="flex items-center gap-3 text-[11px] text-muted-foreground">
                    <span>Pricing</span>
                    <span>Solutions</span>
                    <span>Contact</span>
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label htmlFor="sim-visitor-name" className="text-[11px] text-muted-foreground">
                      Simulated visitor name
                    </Label>
                    <Input
                      id="sim-visitor-name"
                      value={visitorName}
                      onChange={(e) => setVisitorName(e.target.value)}
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="sim-visitor-phone" className="text-[11px] text-muted-foreground">
                      Visitor WhatsApp / phone
                    </Label>
                    <Input
                      id="sim-visitor-phone"
                      value={visitorPhone}
                      onChange={(e) => setVisitorPhone(e.target.value)}
                      className="h-8 text-xs"
                    />
                  </div>
                </div>
              </div>

              {/* Floating Chat Widget Overlay */}
              <div className="mt-4 flex flex-col items-end">
                {widgetOpen && (
                  <div className="mb-3 w-full max-w-sm overflow-hidden rounded-2xl border border-border bg-card shadow-lg">
                    <div
                      style={{ backgroundColor: config.accentColor }}
                      className="flex items-center justify-between px-4 py-3 text-white"
                    >
                      <div className="flex items-center gap-2.5">
                        <span className="flex size-8 items-center justify-center rounded-full bg-white/20">
                          <Bot className="size-4" />
                        </span>
                        <div>
                          <p className="text-sm font-semibold leading-tight">
                            {config.brandName}
                          </p>
                          <p className="text-[11px] text-white/85">
                            AI Marketing Agent · WhatsApp Live
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        aria-label="Minimize chat preview"
                        onClick={() => setWidgetOpen(false)}
                        className="rounded-md p-1 text-white/80 hover:bg-white/15 hover:text-white"
                      >
                        <X className="size-4" />
                      </button>
                    </div>

                    <div
                      ref={chatScrollRef}
                      className="max-h-60 space-y-2.5 overflow-y-auto bg-muted/25 p-3.5 text-xs"
                    >
                      <div className="max-w-[88%] rounded-xl border border-border bg-card p-2.5 leading-relaxed text-foreground">
                        {config.welcomeMessage}
                      </div>

                      {turns.map((turn) => (
                        <div
                          key={turn.id}
                          className={cn(
                            "flex flex-col",
                            turn.sender === "visitor" ? "items-end" : "items-start",
                          )}
                        >
                          <div
                            style={
                              turn.sender === "visitor"
                                ? { backgroundColor: config.accentColor }
                                : undefined
                            }
                            className={cn(
                              "max-w-[88%] rounded-xl p-2.5 leading-relaxed",
                              turn.sender === "visitor"
                                ? "text-white"
                                : "border border-border bg-card text-foreground",
                            )}
                          >
                            <p>{turn.text}</p>
                            {turn.handoffUrl && (
                              <a
                                href={turn.handoffUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="mt-2 inline-flex items-center gap-1 font-semibold text-status-good hover:underline"
                              >
                                <MessageCircle className="size-3.5" />
                                Continue on WhatsApp
                                <ExternalLink className="size-3" />
                              </a>
                            )}
                          </div>
                        </div>
                      ))}

                      {sending && (
                        <div className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-2 text-muted-foreground">
                          <Loader2 className="size-3.5 animate-spin text-primary" />
                          Drafting reply & scoring lead...
                        </div>
                      )}
                    </div>

                    {/* Quick Reply Prompts */}
                    <div className="flex flex-wrap gap-1.5 border-t border-border/60 bg-card px-3 py-2">
                      {config.quickReplies.map((qr: string) => (
                        <button
                          key={qr}
                          type="button"
                          disabled={sending}
                          onClick={() => void sendVisitorQuery(qr)}
                          className="rounded-md border border-border bg-muted/50 px-2 py-1 text-[11px] font-medium text-foreground transition-colors hover:bg-muted disabled:opacity-50"
                        >
                          {qr}
                        </button>
                      ))}
                    </div>

                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void sendVisitorQuery(draftMessage);
                      }}
                      className="flex items-center gap-2 border-t border-border bg-card p-2.5"
                    >
                      <Input
                        value={draftMessage}
                        onChange={(e) => setDraftMessage(e.target.value)}
                        placeholder="Ask about pricing, demo, or setup..."
                        className="h-8 text-xs"
                        disabled={sending}
                      />
                      <Button
                        type="submit"
                        size="sm"
                        disabled={sending || !draftMessage.trim()}
                        className="h-8 shrink-0 px-2.5"
                      >
                        <Send className="size-3.5" />
                      </Button>
                    </form>
                  </div>
                )}

                {/* Floating WhatsApp Bubble Button */}
                <button
                  type="button"
                  data-testid="floating-whatsapp-trigger"
                  aria-label="Toggle floating WhatsApp widget"
                  onClick={() => setWidgetOpen((o) => !o)}
                  className="flex size-12 items-center justify-center rounded-full bg-[#16a34a] text-white shadow-md transition-transform hover:scale-105"
                >
                  <MessageCircle className="size-6" />
                </button>
              </div>
            </CardContent>
          </Card>

          {/* Live CRM Lead Capture Telemetry */}
          <Card>
            <CardHeader className="pb-2.5">
              <div className="flex items-center gap-2">
                <Target className="size-4 text-primary" />
                <CardTitle className="text-base font-semibold">
                  Captured Lead & CRM Sync
                </CardTitle>
              </div>
              <CardDescription>
                Every website inquiry creates or updates the Contact, Inbox thread, Lead Score, and Pipeline Deal.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {capturedLead ? (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div className="rounded-lg border border-border bg-muted/30 p-2.5">
                      <p className="text-[11px] text-muted-foreground">Visitor</p>
                      <p className="truncate text-sm font-semibold text-foreground">
                        {capturedLead.visitorName}
                      </p>
                    </div>
                    <div className="rounded-lg border border-border bg-muted/30 p-2.5">
                      <p className="text-[11px] text-muted-foreground">Intent</p>
                      <p className="text-sm font-semibold capitalize text-foreground">
                        {capturedLead.intent}
                      </p>
                    </div>
                    <div className="rounded-lg border border-border bg-muted/30 p-2.5">
                      <p className="text-[11px] text-muted-foreground">Lead score</p>
                      <p className="text-sm font-semibold text-foreground tabular-nums">
                        {capturedLead.score} / 100
                      </p>
                    </div>
                    <div className="rounded-lg border border-border bg-muted/30 p-2.5">
                      <p className="text-[11px] text-muted-foreground">Pipeline</p>
                      <p className="text-sm font-semibold text-status-good">
                        {capturedLead.dealCreated ? "Deal created" : "Lead logged"}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span>
                      Engine: <span className="font-mono text-foreground">{capturedLead.model}</span> · Next step: {capturedLead.recommendedAction}
                    </span>
                    <div className="flex items-center gap-3">
                      <Link
                        href={`/inbox?conversationId=${encodeURIComponent(capturedLead.conversationId)}`}
                        className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                      >
                        Open in Inbox
                        <ArrowUpRight className="size-3.5" />
                      </Link>
                      <Link
                        href="/leads"
                        className="inline-flex items-center gap-1 font-medium text-foreground hover:underline"
                      >
                        Leads
                        <ArrowUpRight className="size-3.5" />
                      </Link>
                      <Link
                        href="/pipelines"
                        className="inline-flex items-center gap-1 font-medium text-foreground hover:underline"
                      >
                        Pipelines
                        <ArrowUpRight className="size-3.5" />
                      </Link>
                    </div>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Send a test inquiry inside the preview widget (for example, click &ldquo;Get pricing &amp; plans&rdquo;) to watch lead qualification and Inbox routing happen live.
                </p>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
