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
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  AsyncEmptyState,
  AsyncErrorBanner,
  AsyncLoadingSkeleton,
  RoleRestrictedNotice,
} from "@/components/ui/async-state";
import type { AfterSalesRecord, AfterSalesType, Contact } from "@/types";

export function AfterSalesClient() {
  const { accountRole } = useAuth();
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
    if (!newTitle.trim() || !newContactId || !canEdit) return;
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
            accent: "text-rose-300",
          },
          {
            label: "Warranties Expiring (30d)",
            value: String(summary.expiringWarranties),
            hint: "Eligible for renewal / upgrade",
            accent: "text-amber-300",
          },
          {
            label: "Customer CSAT",
            value: summary.avgCsat !== null ? `${summary.avgCsat} / 5` : "—",
            hint: "Average resolved satisfaction",
            accent: "text-emerald-300",
          },
          {
            label: "Covered Asset Value",
            value: `$${Number(summary.totalPurchaseValueUsd).toLocaleString()}`,
            hint: "Active post-purchase accounts",
            accent: "text-sky-300",
          },
        ].map((kpi) => (
          <Card
            key={kpi.label}
            className="rounded-2xl border border-white/20 bg-white/[0.07] p-4 text-white backdrop-blur-xl shadow-none"
          >
            <CardContent className="p-0">
              <p className="text-xs text-white/65">{kpi.label}</p>
              <p className={`mt-1 text-2xl font-bold tabular-nums ${kpi.accent}`}>{kpi.value}</p>
              <p className="mt-0.5 text-[11px] text-white/60">{kpi.hint}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Header Toolbar */}
      <Card className="rounded-3xl border border-white/20 bg-white/[0.07] p-5 text-white backdrop-blur-xl shadow-none">
        <CardContent className="p-0 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-rose-400/35 bg-rose-500/20">
              <HeartHandshake className="h-5 w-5 text-rose-300" />
            </div>
            <div>
              <h1 className="text-lg font-bold">Customer Success &amp; After-Sales</h1>
              <p className="text-xs text-white/65">
                Purchases, warranties, maintenance schedules, complaints, renewals, and replacement upgrades
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {!canEdit && <RoleRestrictedNotice actionLabel="Updating after-sales cases" />}
            <div className="relative w-48">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/50" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search case, customer..."
                className="h-9 rounded-xl border-white/20 bg-white/5 pl-9 text-sm text-white placeholder:text-white/50"
              />
            </div>
            <select
              aria-label="Filter record type"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="h-9 rounded-xl border border-white/20 bg-slate-900/80 px-2.5 text-xs text-white"
            >
              <option value="all">All Case Types</option>
              <option value="complaint">Complaint</option>
              <option value="warranty">Warranty</option>
              <option value="installation">Installation</option>
              <option value="maintenance">Maintenance</option>
              <option value="service_request">Service Request</option>
              <option value="renewal">Renewal</option>
              <option value="replacement">Replacement</option>
            </select>
            <select
              aria-label="Filter status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-9 rounded-xl border border-white/20 bg-slate-900/80 px-2.5 text-xs text-white"
            >
              <option value="all">All Statuses</option>
              <option value="open">Open</option>
              <option value="in_progress">In Progress</option>
              <option value="active">Active</option>
              <option value="churn_risk">Churn Risk</option>
              <option value="resolved">Resolved</option>
            </select>
            {canEdit && (
              <Button
                type="button"
                onClick={() => setShowAdd((p) => !p)}
                className="h-9 rounded-xl border border-emerald-400/40 bg-emerald-500/25 px-3.5 text-xs font-semibold text-white hover:bg-emerald-500/35 whitespace-nowrap shrink-0"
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
            className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 border-t border-white/15 pt-4"
          >
            <select
              required
              value={newContactId}
              onChange={(e) => setNewContactId(e.target.value)}
              className="h-9 rounded-xl border border-white/20 bg-slate-900/90 px-2.5 text-xs text-white"
            >
              <option value="">Select customer *</option>
              {contacts.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name || c.phone}
                </option>
              ))}
            </select>
            <Input
              required
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Case title *"
              className="h-9 rounded-xl border-white/20 bg-white/5 text-sm text-white lg:col-span-2"
            />
            <select
              value={newType}
              onChange={(e) => setNewType(e.target.value as AfterSalesType)}
              className="h-9 rounded-xl border border-white/20 bg-slate-900/90 px-2.5 text-xs text-white"
            >
              <option value="service_request">Service Request</option>
              <option value="complaint">Complaint</option>
              <option value="warranty">Warranty</option>
              <option value="maintenance">Maintenance</option>
              <option value="installation">Installation</option>
              <option value="renewal">Renewal</option>
              <option value="replacement">Replacement</option>
            </select>
            <div className="flex gap-2">
              <select
                value={newPriority}
                onChange={(e) => setNewPriority(e.target.value)}
                className="h-9 rounded-xl border border-white/20 bg-slate-900/90 px-2 text-xs text-white"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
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
                className="rounded-3xl border border-white/20 bg-white/[0.08] p-5 text-white backdrop-blur-xl shadow-none"
              >
                <CardContent className="p-0 flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 rounded-full border border-white/20 bg-white/10 px-2.5 py-0.5 text-[11px] font-semibold capitalize">
                        {rec.record_type === "complaint" ? (
                          <AlertTriangle className="h-3 w-3 text-rose-300" />
                        ) : (
                          <ShieldAlert className="h-3 w-3 text-amber-300" />
                        )}
                        {rec.record_type.replace("_", " ")}
                      </span>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold capitalize ${
                          isResolved
                            ? "border-emerald-400/35 bg-emerald-500/15 text-emerald-200"
                            : rec.priority === "urgent" || rec.priority === "high"
                              ? "border-rose-400/35 bg-rose-500/15 text-rose-200"
                              : "border-amber-400/35 bg-amber-500/15 text-amber-200"
                        }`}
                      >
                        {rec.status.replace("_", " ")} · {rec.priority}
                      </span>
                      {typeof rec.csat_score === "number" && (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-300 tabular-nums">
                          <Star className="h-3.5 w-3.5 fill-amber-300" />
                          CSAT {rec.csat_score}/5
                        </span>
                      )}
                    </div>

                    <h2 className="text-base font-bold text-white">{rec.title}</h2>
                    {rec.description && <p className="text-xs text-white/75">{rec.description}</p>}
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-white/65">
                      <span>
                        Customer:{" "}
                        <Link
                          href={`/contacts?contactId=${encodeURIComponent(rec.contact_id)}`}
                          className="text-emerald-300 hover:underline font-semibold"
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
                        className="h-8 rounded-xl border-white/25 bg-white/10 text-xs text-white hover:bg-white/20 whitespace-nowrap"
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
                        className="h-8 rounded-xl border-amber-400/35 bg-amber-500/15 text-xs text-amber-200 hover:bg-amber-500/25 whitespace-nowrap"
                      >
                        <Sparkles className="mr-1.5 h-3.5 w-3.5" />
                        Create Upgrade Requirement
                      </Button>
                    )}
                    {rec.conversation_id && (
                      <Link
                        href={`/inbox?c=${encodeURIComponent(rec.conversation_id)}`}
                        className="inline-flex h-8 items-center rounded-xl border border-white/20 bg-white/10 px-2.5 text-xs text-white hover:bg-white/20 whitespace-nowrap"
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
