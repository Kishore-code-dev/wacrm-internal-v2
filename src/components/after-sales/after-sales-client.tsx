"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import {
  AlertTriangle,
  CheckCircle2,
  HeartHandshake,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
  Star,
} from "lucide-react";
import { apiClient, normalizeApiError } from "@/lib/api/client";
import { useAuth } from "@/hooks/use-auth";
import { hasMinRole } from "@/lib/auth/roles";
import { formatCurrency } from "@/lib/currency";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AsyncEmptyState,
  AsyncErrorBanner,
  AsyncLoadingSkeleton,
  RoleRestrictedNotice,
} from "@/components/ui/async-state";
import type { AfterSalesRecord, AfterSalesType, Contact } from "@/types";

export function AfterSalesClient() {
  const { accountRole, defaultCurrency } = useAuth();
  const canEdit = hasMinRole(accountRole ?? "owner", "agent");

  const [records, setRecords] = useState<AfterSalesRecord[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [summary, setSummary] = useState({
    total: 0,
    openTickets: 0,
    complaints: 0,
    expiringWarranties: 0,
    avgCsat: null as number | null,
    totalPurchaseValueUsd: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [busyId, setBusyId] = useState<string | null>(null);

  const [showAdd, setShowAdd] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newContactId, setNewContactId] = useState("");
  const [newType, setNewType] = useState<AfterSalesType>("service_request");
  const [newPriority, setNewPriority] = useState("medium");
  const [creating, setCreating] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [asRes, contRes] = await Promise.all([
        apiClient.get<{ data: AfterSalesRecord[]; summary: typeof summary }>("/api/after-sales"),
        apiClient.get<{ data: Contact[] }>("/api/contacts").catch(() => ({ data: [] })),
      ]);
      setRecords(asRes.data ?? []);
      if (asRes.summary) setSummary(asRes.summary);
      setContacts(contRes.data ?? []);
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
    return records.filter((r) => {
      if (typeFilter !== "all" && r.record_type !== typeFilter) return false;
      if (statusFilter !== "all" && r.status !== statusFilter) return false;
      if (!q) return true;
      return `${r.title} ${r.description ?? ""} ${r.contact?.name ?? ""} ${r.company?.name ?? ""} ${r.product?.name ?? ""}`
        .toLowerCase()
        .includes(q);
    });
  }, [records, search, statusFilter, typeFilter]);

  async function handleAction(
    rec: AfterSalesRecord,
    action: "resolve" | "renew_warranty" | "create_replacement_requirement",
  ) {
    if (!canEdit) return;
    setBusyId(rec.id);
    try {
      await apiClient.patch(`/api/after-sales/${encodeURIComponent(rec.id)}`, {
        action,
        ...(action === "resolve" ? { csat_score: 5 } : {}),
      });
      await loadData();
      if (action === "resolve") toast.success(`Resolved "${rec.title}"`);
      else if (action === "renew_warranty") toast.success(`Extended warranty by 12 months`);
      else toast.success(`Created replacement requirement in Intent Memory`);
    } catch (err) {
      toast.error(normalizeApiError(err).message);
    } finally {
      setBusyId(null);
    }
  }

  async function handleCreateRecord(e: React.FormEvent) {
    e.preventDefault();
    if (!canEdit) return;
    if (!newContactId) {
      toast.error("Please select a customer");
      return;
    }
    if (!newTitle.trim()) return;
    setCreating(true);
    try {
      await apiClient.post("/api/after-sales", {
        title: newTitle.trim(),
        contact_id: newContactId,
        record_type: newType,
        priority: newPriority,
      });
      setShowAdd(false);
      setNewTitle("");
      await loadData();
      toast.success("Logged after-sales case");
    } catch (err) {
      toast.error(normalizeApiError(err).message);
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          {
            label: "Open Service & Complaints",
            value: String(summary.openTickets),
            hint: `${summary.complaints} active complaint(s)`,
            accent: "text-rose-300 in-data-[mode=light]:text-rose-700",
          },
          {
            label: "Warranties Expiring (30d)",
            value: String(summary.expiringWarranties),
            hint: "Eligible for renewal / upgrade",
            accent: "text-amber-300 in-data-[mode=light]:text-amber-700",
          },
          {
            label: "Customer CSAT",
            value: summary.avgCsat !== null ? `${summary.avgCsat} / 5` : "—",
            hint: "Average resolved satisfaction",
            accent: "text-emerald-300 in-data-[mode=light]:text-emerald-700",
          },
          {
            label: "Covered Asset Value",
            value: formatCurrency(Number(summary.totalPurchaseValueUsd), defaultCurrency),
            hint: "Active post-purchase accounts",
            accent: "text-sky-300 in-data-[mode=light]:text-sky-700",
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

      {/* Header Toolbar */}
      <Card className="rounded-3xl border border-border bg-card p-5 text-foreground backdrop-blur-xl shadow-none">
        <CardContent className="p-0 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-rose-400/35 bg-rose-500/20">
              <HeartHandshake className="h-5 w-5 text-rose-300 in-data-[mode=light]:text-rose-600" />
            </div>
            <div>
              <h1 className="text-lg font-bold">Customer Success &amp; After-Sales</h1>
              <p className="text-xs text-muted-foreground">
                Purchases, warranties, maintenance schedules, complaints, renewals, and replacement upgrades
              </p>
            </div>
          </div>

          <div className="flex w-full sm:w-auto flex-wrap items-center gap-2.5">
            {!canEdit && <RoleRestrictedNotice actionLabel="Updating after-sales cases" />}
            <div className="relative w-full sm:w-48">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search case, customer..."
                className="h-9 rounded-xl border-border bg-muted/50 pl-9 text-sm text-foreground placeholder:text-muted-foreground"
              />
            </div>
            <Select value={typeFilter} onValueChange={(v) => v && setTypeFilter(v)}>
              <SelectTrigger
                aria-label="Filter record type"
                className="h-9 w-40 rounded-xl border-border bg-card text-xs text-foreground"
              >
                <SelectValue>
                  {typeFilter === "all"
                    ? "All Case Types"
                    : typeFilter === "service_request"
                      ? "Service Request"
                      : typeFilter.charAt(0).toUpperCase() + typeFilter.slice(1)}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Case Types</SelectItem>
                <SelectItem value="complaint">Complaint</SelectItem>
                <SelectItem value="warranty">Warranty</SelectItem>
                <SelectItem value="installation">Installation</SelectItem>
                <SelectItem value="maintenance">Maintenance</SelectItem>
                <SelectItem value="service_request">Service Request</SelectItem>
                <SelectItem value="renewal">Renewal</SelectItem>
                <SelectItem value="replacement">Replacement</SelectItem>
              </SelectContent>
            </Select>
            <Select value={statusFilter} onValueChange={(v) => v && setStatusFilter(v)}>
              <SelectTrigger
                aria-label="Filter status"
                className="h-9 w-36 rounded-xl border-border bg-card text-xs text-foreground"
              >
                <SelectValue>
                  {statusFilter === "all"
                    ? "All Statuses"
                    : statusFilter === "in_progress"
                      ? "In Progress"
                      : statusFilter === "churn_risk"
                        ? "Churn Risk"
                        : statusFilter.charAt(0).toUpperCase() + statusFilter.slice(1)}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Statuses</SelectItem>
                <SelectItem value="open">Open</SelectItem>
                <SelectItem value="in_progress">In Progress</SelectItem>
                <SelectItem value="active">Active</SelectItem>
                <SelectItem value="churn_risk">Churn Risk</SelectItem>
                <SelectItem value="resolved">Resolved</SelectItem>
              </SelectContent>
            </Select>
            {canEdit && (
              <Button
                type="button"
                onClick={() => setShowAdd((p) => !p)}
                className="h-9 rounded-xl border border-emerald-400/40 bg-emerald-500/25 px-3.5 text-xs font-semibold text-foreground hover:bg-emerald-500/35 whitespace-nowrap shrink-0"
              >
                <Plus className="mr-1.5 h-4 w-4" />
                Log Case
              </Button>
            )}
          </div>
        </CardContent>

        {showAdd && canEdit && (
          <form
            onSubmit={handleCreateRecord}
            className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 border-t border-border pt-4"
          >
            <Select
              value={newContactId || "__none__"}
              onValueChange={(v) => setNewContactId(!v || v === "__none__" ? "" : v)}
            >
              <SelectTrigger className="h-9 w-full rounded-xl border-border bg-card text-xs text-foreground">
                <SelectValue>
                  {newContactId
                    ? (() => {
                        const c = contacts.find((x) => x.id === newContactId);
                        return c ? c.name || c.phone : "Select customer *";
                      })()
                    : "Select customer *"}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__">Select customer *</SelectItem>
                {contacts.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name || c.phone}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Input
              required
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Case title *"
              className="h-9 rounded-xl border-border bg-muted/50 text-sm text-foreground lg:col-span-2"
            />
            <Select value={newType} onValueChange={(v) => v && setNewType(v as AfterSalesType)}>
              <SelectTrigger className="h-9 w-full rounded-xl border-border bg-card text-xs text-foreground">
                <SelectValue>
                  {newType === "service_request"
                    ? "Service Request"
                    : newType.charAt(0).toUpperCase() + newType.slice(1)}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="service_request">Service Request</SelectItem>
                <SelectItem value="complaint">Complaint</SelectItem>
                <SelectItem value="warranty">Warranty</SelectItem>
                <SelectItem value="maintenance">Maintenance</SelectItem>
                <SelectItem value="installation">Installation</SelectItem>
                <SelectItem value="renewal">Renewal</SelectItem>
                <SelectItem value="replacement">Replacement</SelectItem>
              </SelectContent>
            </Select>
            <div className="flex gap-2">
              <Select value={newPriority} onValueChange={(v) => v && setNewPriority(v)}>
                <SelectTrigger className="h-9 w-28 rounded-xl border-border bg-card text-xs text-foreground capitalize">
                  <SelectValue>
                    {newPriority.charAt(0).toUpperCase() + newPriority.slice(1)}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="low">Low</SelectItem>
                  <SelectItem value="medium">Medium</SelectItem>
                  <SelectItem value="high">High</SelectItem>
                  <SelectItem value="urgent">Urgent</SelectItem>
                </SelectContent>
              </Select>
              <Button
                type="submit"
                disabled={creating}
                className="h-9 flex-1 rounded-xl bg-emerald-500 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
              >
                {creating ? "Saving..." : "Save"}
              </Button>
            </div>
          </form>
        )}
      </Card>

      {error && <AsyncErrorBanner message={error} onRetry={loadData} />}

      {loading ? (
        <AsyncLoadingSkeleton rows={3} />
      ) : filtered.length === 0 ? (
        <AsyncEmptyState
          icon={<HeartHandshake className="h-5 w-5" />}
          title="No after-sales records match"
          description="Purchases, warranties, complaints, and installations will appear here to safeguard customer retention."
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((rec) => {
            const isBusy = busyId === rec.id;
            const isResolved = rec.status === "resolved" || rec.status === "closed";
            return (
              <Card
                key={rec.id}
                className="rounded-3xl border border-border bg-card p-5 text-foreground backdrop-blur-xl shadow-none"
              >
                <CardContent className="p-0 flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted px-2.5 py-0.5 text-[11px] font-semibold capitalize">
                        {rec.record_type === "complaint" ? (
                          <AlertTriangle className="h-3 w-3 text-rose-400 in-data-[mode=light]:text-rose-600" />
                        ) : (
                          <ShieldAlert className="h-3 w-3 text-amber-400 in-data-[mode=light]:text-amber-600" />
                        )}
                        {rec.record_type.replace("_", " ")}
                      </span>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold capitalize ${
                          isResolved
                            ? "border-emerald-400/35 bg-emerald-500/15 text-emerald-200 in-data-[mode=light]:text-emerald-700"
                            : rec.priority === "urgent" || rec.priority === "high"
                              ? "border-rose-400/35 bg-rose-500/15 text-rose-200 in-data-[mode=light]:text-rose-700"
                              : "border-amber-400/35 bg-amber-500/15 text-amber-200 in-data-[mode=light]:text-amber-700"
                        }`}
                      >
                        {rec.status.replace("_", " ")} · {rec.priority}
                      </span>
                      {typeof rec.csat_score === "number" && (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-300 in-data-[mode=light]:text-amber-700 tabular-nums">
                          <Star className="h-3.5 w-3.5 fill-current" />
                          CSAT {rec.csat_score}/5
                        </span>
                      )}
                    </div>

                    <h2 className="text-base font-bold text-foreground">{rec.title}</h2>
                    {rec.description && <p className="text-xs text-muted-foreground">{rec.description}</p>}
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                      <span>
                        Customer:{" "}
                        <Link
                          href={`/contacts?contactId=${encodeURIComponent(rec.contact_id)}`}
                          className="text-emerald-300 in-data-[mode=light]:text-emerald-700 hover:underline font-semibold"
                        >
                          {rec.contact?.name || rec.contact_id}
                        </Link>
                      </span>
                      {rec.company?.name && <span>Company: {rec.company.name}</span>}
                      {rec.product?.name && <span>Product: {rec.product.name}</span>}
                      {rec.warranty_expires_at && (
                        <span className="tabular-nums">
                          Warranty ends {new Date(rec.warranty_expires_at).toLocaleDateString()}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {canEdit && !isResolved && (
                      <Button
                        type="button"
                        size="sm"
                        disabled={isBusy}
                        onClick={() => void handleAction(rec, "resolve")}
                        className="h-8 rounded-xl bg-emerald-500 px-3 text-xs font-semibold text-slate-950 hover:bg-emerald-400 whitespace-nowrap"
                      >
                        <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
                        Mark Resolved
                      </Button>
                    )}
                    {canEdit && (rec.record_type === "warranty" || rec.warranty_expires_at) && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={isBusy}
                        onClick={() => void handleAction(rec, "renew_warranty")}
                        className="h-8 rounded-xl border-border bg-muted/50 text-xs text-foreground hover:bg-muted whitespace-nowrap"
                      >
                        <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
                        Renew Warranty
                      </Button>
                    )}
                    {canEdit && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={isBusy}
                        onClick={() => void handleAction(rec, "create_replacement_requirement")}
                        className="h-8 rounded-xl border-amber-400/35 bg-amber-500/15 text-xs text-amber-200 in-data-[mode=light]:text-amber-700 hover:bg-amber-500/25 whitespace-nowrap"
                      >
                        <Sparkles className="mr-1.5 h-3.5 w-3.5" />
                        Create Upgrade Requirement
                      </Button>
                    )}
                    {rec.conversation_id && (
                      <Link
                        href={`/inbox?c=${encodeURIComponent(rec.conversation_id)}`}
                        className="inline-flex h-8 items-center rounded-xl border border-border bg-muted/50 px-2.5 text-xs text-foreground hover:bg-muted whitespace-nowrap"
                      >
                        Inbox
                      </Link>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
