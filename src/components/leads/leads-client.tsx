"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { ArrowUpRight, Loader2, RefreshCw, Sparkles, Target } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AsyncErrorBanner } from "@/components/ui/async-state";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export interface LeadQualificationMeta {
  summary?: string;
  urgency?: string;
  budget?: string | null;
  timeline?: string | null;
  suggestedReply?: string;
  buyingSignals?: string[];
  model?: string;
}

export interface LeadSignalRow {
  id: string;
  intent: string;
  score: number;
  confidence?: number;
  status: string;
  recommended_action: string | null;
  conversation_id: string | null;
  qualification?: LeadQualificationMeta | null;
  created_at: string;
  contact?: {
    name?: string | null;
    phone?: string | null;
    primary_channel?: string | null;
  } | null;
  conversation?: {
    channel?: string | null;
    channel_external_id?: string | null;
    channel_metadata?: Record<string, unknown> | null;
  } | null;
}

type ChannelFilter = "all" | "whatsapp" | "instagram" | "facebook" | "widget";

function resolveRowChannel(row: LeadSignalRow): Exclude<ChannelFilter, "all"> {
  const source = row.conversation?.channel_metadata?.source;
  const extId = row.conversation?.channel_external_id || "";
  if (source === "website_widget" || extId.startsWith("website-widget-")) {
    return "widget";
  }
  const ch = row.conversation?.channel || row.contact?.primary_channel || "whatsapp";
  if (ch === "instagram" || ch === "facebook") return ch;
  return "whatsapp";
}

const CHANNEL_BADGE: Record<Exclude<ChannelFilter, "all">, string> = {
  whatsapp: "WhatsApp",
  instagram: "Instagram (Disabled)",
  facebook: "Facebook (Disabled)",
  widget: "Website Widget",
};

const FILTER_TABS: { value: ChannelFilter; label: string }[] = [
  { value: "all", label: "All Channels" },
  { value: "whatsapp", label: "WhatsApp" },
  { value: "instagram", label: "Instagram (Disabled)" },
  { value: "facebook", label: "Facebook (Disabled)" },
  { value: "widget", label: "Website Widget" },
];

export function LeadsClient({
  initialRows,
  initialLoaded = false,
}: {
  initialRows?: LeadSignalRow[];
  initialLoaded?: boolean;
}) {
  const [rows, setRows] = useState<LeadSignalRow[]>(initialRows ?? []);
  const [loading, setLoading] = useState(!initialLoaded);
  const [error, setError] = useState<string | null>(null);
  const [channelFilter, setChannelFilter] = useState<ChannelFilter>("all");
  const [analyzingId, setAnalyzingId] = useState<string | null>(null);

  const loadSignals = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/leads/signals", { cache: "no-store" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.error || "Failed to load lead signals");
      }
      setRows((json.data as LeadSignalRow[]) ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load lead signals");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (initialLoaded) return;
    const timer = window.setTimeout(() => {
      void loadSignals();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [initialLoaded, loadSignals]);

  const filteredRows = useMemo(() => {
    if (channelFilter === "all") return rows;
    return rows.filter((row) => resolveRowChannel(row) === channelFilter);
  }, [rows, channelFilter]);

  async function handleReanalyze(row: LeadSignalRow) {
    if (!row.conversation_id) return;
    setAnalyzingId(row.id);
    try {
      const res = await fetch("/api/leads/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversationId: row.conversation_id }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Lead analysis failed");
        return;
      }
      toast.success(
        `Lead re-scored (${json.analysis?.score ?? 0}/100 · ${json.analysis?.intent ?? "updated"})`,
      );
      await loadSignals();
    } catch {
      toast.error("Network error re-analyzing lead");
    } finally {
      setAnalyzingId(null);
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-foreground">
            Lead Intelligence &amp; Intent Signals
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            AI-scored buyer intent extracted from client conversations across WhatsApp and your floating website widget (Instagram &amp; Facebook disabled).
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => void loadSignals()}
          disabled={loading}
        >
          <RefreshCw className={cn("mr-1.5 size-3.5", loading && "animate-spin")} />
          Refresh
        </Button>
      </div>

      {/* Channel Filter Bar */}
      <div className="flex flex-wrap gap-1.5">
        {FILTER_TABS.map((tab) => {
          const isMuted = tab.value === "instagram" || tab.value === "facebook";
          return (
            <Button
              key={tab.value}
              type="button"
              variant={channelFilter === tab.value ? "default" : "outline"}
              size="sm"
              onClick={() => setChannelFilter(tab.value)}
              className={cn("h-8 text-xs", isMuted && "text-muted-foreground")}
            >
              {tab.label}
            </Button>
          );
        })}
      </div>

      {error && <AsyncErrorBanner message={error} onRetry={() => void loadSignals()} />}

      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center gap-2">
            <Target className="size-4 text-primary" />
            <CardTitle className="text-base font-semibold">Recent Lead Signals</CardTitle>
          </div>
          <CardDescription>
            Full conversation context analyzed automatically with urgent buying signals, budget, timeline, and recommended next actions.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin text-primary" />
              Loading lead signals...
            </div>
          ) : filteredRows.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
              No lead signals match this channel filter yet.
            </p>
          ) : (
            <div className="space-y-3">
              {filteredRows.map((r) => {
                const rowChannel = resolveRowChannel(r);
                const qual = r.qualification;
                return (
                  <div
                    key={r.id}
                    className="flex flex-col gap-2.5 rounded-xl border border-border bg-card p-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold capitalize text-foreground">
                            {r.intent}
                          </span>
                          <span className="rounded border border-border bg-muted/50 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-foreground">
                            Score {r.score}/100
                          </span>
                          <span className="rounded border border-border px-1.5 py-0.5 text-[11px] text-muted-foreground">
                            {CHANNEL_BADGE[rowChannel]}
                          </span>
                          {qual?.urgency && (
                            <span
                              className={cn(
                                "rounded border px-1.5 py-0.5 text-[11px] font-medium capitalize",
                                qual.urgency === "high"
                                  ? "border-red-500/30 bg-red-500/10 text-red-400"
                                  : qual.urgency === "medium"
                                    ? "border-amber-500/30 bg-amber-500/10 text-amber-400"
                                    : "border-border bg-muted/40 text-muted-foreground",
                              )}
                            >
                              {qual.urgency} urgency
                            </span>
                          )}
                          {qual?.budget && (
                            <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-[11px] text-emerald-500">
                              Budget: {qual.budget}
                            </span>
                          )}
                          {qual?.timeline && (
                            <span className="rounded border border-blue-500/30 bg-blue-500/10 px-1.5 py-0.5 text-[11px] text-blue-400">
                              Timeline: {qual.timeline}
                            </span>
                          )}
                        </div>
                        <p className="text-xs font-medium text-foreground">
                          {r.conversation_id ? (
                            <Link
                              href={`/inbox?conversationId=${encodeURIComponent(r.conversation_id)}`}
                              className="hover:text-primary hover:underline"
                            >
                              {r.contact?.name || r.contact?.phone || "Unknown contact"}
                            </Link>
                          ) : (
                            r.contact?.name || r.contact?.phone || "Unknown contact"
                          )}
                          {r.recommended_action ? (
                            <span className="font-normal text-muted-foreground">
                              {" "}
                              · {r.recommended_action}
                            </span>
                          ) : null}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        {r.conversation_id && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-7 px-2.5 text-xs"
                            disabled={analyzingId === r.id}
                            onClick={() => void handleReanalyze(r)}
                          >
                            {analyzingId === r.id ? (
                              <Loader2 className="mr-1 size-3 animate-spin" />
                            ) : (
                              <Sparkles className="mr-1 size-3 text-primary" />
                            )}
                            Re-analyze
                          </Button>
                        )}
                        {r.conversation_id && (
                          <Link
                            href={`/inbox?conversationId=${encodeURIComponent(r.conversation_id)}`}
                            className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                          >
                            Open thread
                            <ArrowUpRight className="size-3.5" />
                          </Link>
                        )}
                      </div>
                    </div>

                    {qual?.summary && (
                      <p className="rounded-lg border border-border/60 bg-muted/25 px-3 py-2 text-xs text-muted-foreground">
                        {qual.summary}
                      </p>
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
