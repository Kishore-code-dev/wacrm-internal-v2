"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import {
  CheckCircle2,
  DollarSign,
  ExternalLink,
  MessageSquare,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Sparkles,
  Trophy,
  XCircle,
} from "lucide-react";
import { apiClient, normalizeApiError } from "@/lib/api/client";
import { useAuth } from "@/hooks/use-auth";
import { hasMinRole } from "@/lib/auth/roles";
import { formatCurrency } from "@/lib/currency";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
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
import {
  AsyncEmptyState,
  AsyncErrorBanner,
  AsyncLoadingSkeleton,
  RoleRestrictedNotice,
} from "@/components/ui/async-state";
import type { RecoveryMatchType, RecoveryOpportunity } from "@/types";

const MATCH_STYLE: Record<RecoveryMatchType, { label: string; cls: string }> = {
  exact_match: {
    label: "Exact Match",
    cls: "border-emerald-400/40 bg-emerald-500/20 text-emerald-200 in-data-[mode=light]:text-emerald-700",
  },
  partial_match: {
    label: "Partial Match",
    cls: "border-sky-400/35 bg-sky-500/15 text-sky-200 in-data-[mode=light]:text-sky-700",
  },
  alternative_match: {
    label: "Alternative Match",
    cls: "border-amber-400/35 bg-amber-500/15 text-amber-200 in-data-[mode=light]:text-amber-700",
  },
};

export function RecoveryClient() {
  const { accountRole, defaultCurrency } = useAuth();
  const canEdit = hasMinRole(accountRole ?? "owner", "agent");

  const [opportunities, setOpportunities] = useState<RecoveryOpportunity[]>([]);
  const [summary, setSummary] = useState({
    total: 0,
    ready: 0,
    approved: 0,
    contacted: 0,
    converted: 0,
    recoverableValueUsd: 0,
    recoveredValueUsd: 0,
  });
  const [loading, setLoading] = useState(true);
  const [revalidating, setRevalidating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [matchFilter, setMatchFilter] = useState("all");
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.get<{
        data: RecoveryOpportunity[];
        summary: typeof summary;
      }>("/api/recovery");
      const rows = res.data ?? [];
      setOpportunities(rows);
      if (res.summary) setSummary(res.summary);
      setDrafts((prev) => {
        const next = { ...prev };
        for (const row of rows) {
          if (!(row.id in next)) {
            next[row.id] = row.prepared_message ?? "";
          }
        }
        return next;
      });
    } catch (err) {
      setError(normalizeApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    queueMicrotask(() => {
      void loadData();
    });
  }, [loadData]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return opportunities.filter((o) => {
      if (statusFilter !== "all" && o.status !== statusFilter) return false;
      if (matchFilter !== "all" && o.match_type !== matchFilter) return false;
      if (!q) return true;
      return `${o.match_reason} ${o.contact?.name ?? ""} ${o.product?.name ?? ""} ${o.requirement?.title ?? ""}`
        .toLowerCase()
        .includes(q);
    });
  }, [matchFilter, opportunities, search, statusFilter]);

  async function handleRevalidateAll() {
    if (!canEdit) return;
    setRevalidating(true);
    try {
      const res = await apiClient.post<{ createdCount: number }>("/api/recovery", {});
      toast.success(
        res.createdCount > 0
          ? `Revalidated stock and surfaced ${res.createdCount} new recovery match(es).`
          : "All live stock matches are already up to date.",
      );
      await loadData();
    } catch (err) {
      toast.error(normalizeApiError(err).message);
    } finally {
      setRevalidating(false);
    }
  }

  async function handleAction(
    opp: RecoveryOpportunity,
    action: "approve" | "send_reply" | "convert" | "reject" | "mark_lost" | "reopen",
  ) {
    if (!canEdit) return;
    setBusyId(opp.id);
    try {
      const res = await apiClient.patch<{
        data: RecoveryOpportunity;
        dealId?: string | null;
      }>(`/api/recovery/${encodeURIComponent(opp.id)}`, {
        action,
        prepared_message: drafts[opp.id] ?? opp.prepared_message,
        ...(action === "mark_lost" ? { reason: "Customer declined recovery offer" } : {}),
      });
      await loadData();
      if (action === "approve") {
        toast.success(`Approved recovery outreach for ${opp.contact?.name || "customer"}`);
      } else if (action === "send_reply") {
        toast.success(`Sent recovery message into ${opp.channel} Inbox thread`);
      } else if (action === "convert") {
        toast.success(
          `Converted to Won Deal${res.dealId ? ` (${res.dealId})` : ""} & updated inventory!`,
        );
      } else {
        toast.success(`Updated opportunity status`);
      }
    } catch (err) {
      toast.error(normalizeApiError(err).message);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-5">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          {
            label: "Ready for Outreach",
            value: String(summary.ready + summary.approved),
            hint: "Verified stock matches waiting",
            accent: "text-emerald-300 in-data-[mode=light]:text-emerald-700",
          },
          {
            label: "Customers Contacted",
            value: String(summary.contacted),
            hint: "Re-engagement sent to Inbox",
            accent: "text-sky-300 in-data-[mode=light]:text-sky-700",
          },
          {
            label: "Recoverable Pipeline",
            value: formatCurrency(Number(summary.recoverableValueUsd), defaultCurrency),
            hint: "Open recovery opportunity value",
            accent: "text-amber-300 in-data-[mode=light]:text-amber-700",
          },
          {
            label: "Recovered Revenue",
            value: formatCurrency(Number(summary.recoveredValueUsd), defaultCurrency),
            hint: `${summary.converted} converted order(s)`,
            accent: "text-emerald-300 in-data-[mode=light]:text-emerald-700",
          },
        ].map((kpi) => (
          <Card
            key={kpi.label}
            className="rounded-2xl border border-border bg-card p-4 text-foreground backdrop-blur-xl shadow-none"
          >
            <CardContent className="p-0">
              <p className="text-xs text-muted-foreground">{kpi.label}</p>
              <p className={`mt-1 text-2xl font-bold tabular-nums ${kpi.accent}`}>{kpi.value}</p>
              <p className="mt-0.5 text-[11px] text-muted-foreground">{kpi.hint}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Filter Toolbar */}
      <Card className="rounded-3xl border border-border bg-card p-5 text-foreground backdrop-blur-xl shadow-none">
        <CardContent className="p-0 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-emerald-400/35 bg-emerald-500/20">
              <RotateCcw className="h-5 w-5 text-emerald-300 in-data-[mode=light]:text-emerald-600" />
            </div>
            <div>
              <h1 className="text-lg font-bold">Opportunity Recovery Queue</h1>
              <p className="text-xs text-muted-foreground">
                Live inventory-matched customer requirements ready for approval, Inbox reply, and deal conversion
              </p>
            </div>
          </div>

          <div className="flex w-full sm:w-auto flex-wrap items-center gap-2.5">
            {!canEdit && <RoleRestrictedNotice actionLabel="Approving or sending recovery replies" />}
            <div className="relative w-full sm:w-48">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search customer, SKU..."
                className="h-9 rounded-xl border-border bg-muted/50 pl-9 text-sm text-foreground placeholder:text-muted-foreground"
              />
            </div>
            <Select
              value={matchFilter}
              onValueChange={(val) => {
                if (val) setMatchFilter(val);
              }}
            >
              <SelectTrigger aria-label="Filter match type" className="h-9 rounded-xl border-border bg-card text-xs text-foreground">
                <SelectValue>
                  {matchFilter === "all"
                    ? "All Match Types"
                    : matchFilter === "exact_match"
                      ? "Exact Match"
                      : matchFilter === "partial_match"
                        ? "Partial Match"
                        : "Alternative Match"}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Match Types</SelectItem>
                <SelectItem value="exact_match">Exact Match</SelectItem>
                <SelectItem value="partial_match">Partial Match</SelectItem>
                <SelectItem value="alternative_match">Alternative Match</SelectItem>
              </SelectContent>
            </Select>
            <Select
              value={statusFilter}
              onValueChange={(val) => {
                if (val) setStatusFilter(val);
              }}
            >
              <SelectTrigger aria-label="Filter recovery status" className="h-9 rounded-xl border-border bg-card text-xs text-foreground">
                <SelectValue>
                  {statusFilter === "all"
                    ? "All Statuses"
                    : statusFilter
                        .replace(/_/g, " ")
                        .replace(/\b\w/g, (ch) => ch.toUpperCase())}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Statuses</SelectItem>
                <SelectItem value="ready_to_contact">Ready to Contact</SelectItem>
                <SelectItem value="pending_verification">Pending Verification</SelectItem>
                <SelectItem value="approved">Approved</SelectItem>
                <SelectItem value="contacted">Contacted</SelectItem>
                <SelectItem value="converted">Converted</SelectItem>
                <SelectItem value="lost">Lost</SelectItem>
                <SelectItem value="rejected">Rejected</SelectItem>
              </SelectContent>
            </Select>
            {canEdit && (
              <Button
                type="button"
                disabled={revalidating}
                onClick={() => void handleRevalidateAll()}
                className="h-9 rounded-xl border border-emerald-400/40 bg-emerald-500/25 px-3.5 text-xs font-semibold text-foreground hover:bg-emerald-500/35 whitespace-nowrap shrink-0"
              >
                <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${revalidating ? "animate-spin" : ""}`} />
                Revalidate Inventory
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {error && <AsyncErrorBanner message={error} onRetry={loadData} />}

      {loading ? (
        <AsyncLoadingSkeleton rows={4} />
      ) : filtered.length === 0 ? (
        <AsyncEmptyState
          icon={<Sparkles className="h-5 w-5" />}
          title="No recovery opportunities match"
          description="Restock an out-of-stock SKU in Products & Stock or capture a customer requirement in Intent Memory to trigger recovery matches."
          action={
            <Link
              href="/products"
              className="inline-flex h-9 items-center rounded-xl bg-emerald-500 px-4 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
            >
              Inspect Products &amp; Stock
            </Link>
          }
        />
      ) : (
        <div className="space-y-4">
          {filtered.map((opp) => {
            const mStyle = MATCH_STYLE[opp.match_type] ?? MATCH_STYLE.partial_match;
            const liveAvail = Number(opp.inventory_available_qty ?? opp.product?.available_qty ?? 0);
            const isBusy = busyId === opp.id;
            const isTerminal = ["converted", "rejected", "lost", "expired"].includes(opp.status);

            return (
              <Card
                key={opp.id}
                className="rounded-3xl border border-border bg-card p-5 text-foreground backdrop-blur-xl shadow-none"
              >
                <CardContent className="p-0 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${mStyle.cls}`}
                        >
                          {mStyle.label} ({opp.match_score}%)
                        </span>
                        <span className="rounded-full border border-border bg-muted px-2.5 py-0.5 text-[11px] font-medium capitalize text-foreground">
                          {opp.status.replace(/_/g, " ")}
                        </span>
                        <span
                          className={`text-xs font-semibold tabular-nums ${
                            liveAvail > 0
                              ? "text-emerald-300 in-data-[mode=light]:text-emerald-700"
                              : "text-rose-300 in-data-[mode=light]:text-rose-700"
                          }`}
                        >
                          {liveAvail} live units available
                        </span>
                      </div>

                      <h2 className="text-base font-bold text-foreground">
                        {opp.contact?.name || opp.contact_id} ·{" "}
                        <span className="text-emerald-300 in-data-[mode=light]:text-emerald-700">
                          {opp.product?.name || opp.product_id}
                        </span>
                      </h2>
                      <p className="text-xs text-muted-foreground">{opp.match_reason}</p>
                      <p className="text-xs text-muted-foreground">
                        Original Demand: &ldquo;{opp.requirement?.title || opp.requirement_id}&rdquo; ·
                        Estimated Value:{" "}
                        <span className="font-semibold text-foreground tabular-nums">
                          {formatCurrency(Number(opp.estimated_value_usd), opp.product?.currency || defaultCurrency)}
                        </span>
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {opp.conversation_id && (
                        <Link
                          href={`/inbox?c=${encodeURIComponent(opp.conversation_id)}&draft=${encodeURIComponent(drafts[opp.id] ?? opp.prepared_message ?? "")}`}
                          className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-border bg-muted/50 px-3 text-xs font-medium text-foreground hover:bg-muted whitespace-nowrap"
                        >
                          <MessageSquare className="h-3.5 w-3.5 text-sky-400 in-data-[mode=light]:text-sky-600" />
                          Open Conversation
                          <ExternalLink className="h-3 w-3 opacity-70" />
                        </Link>
                      )}
                      {opp.converted_deal_id && (
                        <Link
                          href={`/pipelines?dealId=${encodeURIComponent(opp.converted_deal_id)}`}
                          className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-emerald-400/35 bg-emerald-500/20 px-3 text-xs font-semibold text-emerald-200 in-data-[mode=light]:text-emerald-800 whitespace-nowrap"
                        >
                          <Trophy className="h-3.5 w-3.5" />
                          Converted Deal
                        </Link>
                      )}
                    </div>
                  </div>

                  {!isTerminal && (
                    <div className="space-y-2 rounded-2xl border border-border bg-muted/40 p-3.5">
                      <Label className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Prepared {opp.channel} Recovery Reply (Editable before approval/send)
                      </Label>
                      <Textarea
                        rows={2}
                        aria-label={`Prepared recovery message for ${opp.contact?.name || opp.id}`}
                        value={drafts[opp.id] ?? opp.prepared_message ?? ""}
                        onChange={(e) =>
                          setDrafts((prev) => ({ ...prev, [opp.id]: e.target.value }))
                        }
                        disabled={!canEdit || isBusy}
                        className="min-h-14 w-full rounded-xl border-border bg-card px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground"
                      />

                      {canEdit && (
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          {(opp.status === "ready_to_contact" ||
                            opp.status === "pending_verification") && (
                            <Button
                              type="button"
                              size="sm"
                              disabled={isBusy || liveAvail <= 0}
                              onClick={() => void handleAction(opp, "approve")}
                              className="h-8 rounded-xl border border-emerald-400/40 bg-emerald-500/20 px-3 text-xs font-semibold text-emerald-100 in-data-[mode=light]:text-emerald-800 hover:bg-emerald-500/30 whitespace-nowrap"
                            >
                              <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
                              Approve Match
                            </Button>
                          )}
                          <Button
                            type="button"
                            size="sm"
                            disabled={isBusy || liveAvail <= 0}
                            onClick={() => void handleAction(opp, "send_reply")}
                            className="h-8 rounded-xl bg-emerald-500 px-3 text-xs font-semibold text-slate-950 hover:bg-emerald-400 whitespace-nowrap"
                          >
                            <Send className="mr-1.5 h-3.5 w-3.5" />
                            Send Reply to {opp.channel}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            disabled={isBusy || liveAvail <= 0}
                            onClick={() => void handleAction(opp, "convert")}
                            className="h-8 rounded-xl border border-amber-400/40 bg-amber-500/20 px-3 text-xs font-semibold text-amber-100 in-data-[mode=light]:text-amber-800 hover:bg-amber-500/30 whitespace-nowrap"
                          >
                            <DollarSign className="mr-1 h-3.5 w-3.5" />
                            Convert to Won Deal
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            disabled={isBusy}
                            onClick={() => void handleAction(opp, "mark_lost")}
                            className="h-8 rounded-xl px-2.5 text-xs text-rose-200 in-data-[mode=light]:text-rose-700 hover:bg-rose-500/15 whitespace-nowrap"
                          >
                            <XCircle className="mr-1 h-3.5 w-3.5" />
                            Mark Lost
                          </Button>
                        </div>
                      )}
                    </div>
                  )}

                  {isTerminal && opp.status !== "converted" && canEdit && (
                    <div className="flex justify-end">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={isBusy}
                        onClick={() => void handleAction(opp, "reopen")}
                        className="h-8 rounded-xl border-border bg-muted/50 text-xs text-foreground hover:bg-muted"
                      >
                        <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                        Reopen Opportunity
                      </Button>
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
