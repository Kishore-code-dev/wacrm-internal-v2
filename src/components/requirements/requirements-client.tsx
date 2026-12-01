"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Edit3,
  History,
  Lightbulb,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
} from "lucide-react";
import { apiClient, normalizeApiError } from "@/lib/api/client";
import { MEMORY_SOURCE_LABELS, REQUIREMENT_STATUSES } from "@/lib/requirements/matcher";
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
import type {
  Contact,
  CustomerRequirement,
  MemorySourceType,
  Product,
  RequirementStatus,
} from "@/types";

const SOURCE_BADGE: Record<MemorySourceType, string> = {
  customer_stated: "border-emerald-400/35 bg-emerald-500/15 text-emerald-200",
  employee_verified: "border-sky-400/35 bg-sky-500/15 text-sky-200",
  ai_extracted: "border-violet-400/35 bg-violet-500/15 text-violet-200",
  system_inferred: "border-white/25 bg-white/10 text-white/80",
  uncertain: "border-amber-400/45 bg-amber-500/20 text-amber-200",
};

export function RequirementsClient() {
  const { accountRole } = useAuth();
  const canEdit = hasMinRole(accountRole ?? "owner", "agent");

  const [requirements, setRequirements] = useState<CustomerRequirement[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [sourceFilter, setSourceFilter] = useState("all");
  const [historyReqId, setHistoryReqId] = useState<string | null>(null);
  const [editingReqId, setEditingReqId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editBudget, setEditBudget] = useState("");

  const [showAdd, setShowAdd] = useState(false);
  const [newContactId, setNewContactId] = useState("");
  const [newProductId, setNewProductId] = useState("");
  const [newTitle, setNewTitle] = useState("");
  const [newCategory, setNewCategory] = useState("Smart TVs");
  const [newBudget, setNewBudget] = useState("");
  const [newQuote, setNewQuote] = useState("");
  const [creating, setCreating] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [reqRes, contRes, prodRes] = await Promise.all([
        apiClient.get<{ data: CustomerRequirement[] }>("/api/requirements"),
        apiClient.get<{ data: Contact[] }>("/api/contacts").catch(() => ({ data: [] })),
        apiClient.get<{ data: Product[] }>("/api/products").catch(() => ({ data: [] })),
      ]);
      setRequirements(reqRes.data ?? []);
      setContacts(contRes.data ?? []);
      setProducts(prodRes.data ?? []);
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
    return requirements.filter((r) => {
      if (statusFilter !== "all" && r.status !== statusFilter) return false;
      if (sourceFilter !== "all" && r.memory_source !== sourceFilter) return false;
      if (!q) return true;
      return `${r.title} ${r.product_category} ${r.contact?.name ?? ""} ${r.source_quote ?? ""} ${Object.values(r.requested_specs ?? {}).join(" ")}`
        .toLowerCase()
        .includes(q);
    });
  }, [requirements, search, statusFilter, sourceFilter]);

  async function handleAction(
    req: CustomerRequirement,
    action: "verify" | "reopen" | "mark_uncertain" | "edit" | "status",
    extra?: Record<string, unknown>,
  ) {
    if (!canEdit) return;
    try {
      const res = await apiClient.patch<{ data: CustomerRequirement }>(
        `/api/requirements/${encodeURIComponent(req.id)}`,
        {
          ...(action === "edit"
            ? {
                action: "correct",
                title: editTitle.trim() || req.title,
                max_budget_usd: editBudget ? Number(editBudget) : req.max_budget_usd,
              }
            : action === "status"
              ? extra
              : { action, ...extra }),
        },
      );
      setRequirements((prev) => prev.map((r) => (r.id === res.data.id ? res.data : r)));
      setEditingReqId(null);
      toast.success(`Updated "${res.data.title}"`);
    } catch (err) {
      toast.error(normalizeApiError(err).message);
    }
  }

  async function handleCreateRequirement(e: React.FormEvent) {
    e.preventDefault();
    if (!newContactId || !newTitle.trim() || !canEdit) return;
    setCreating(true);
    try {
      const res = await apiClient.post<{ data: CustomerRequirement }>("/api/requirements", {
        contact_id: newContactId,
        product_id: newProductId || null,
        title: newTitle.trim(),
        product_category: newCategory.trim() || "General",
        max_budget_usd: newBudget ? Number(newBudget) : null,
        source_quote: newQuote.trim() || null,
        memory_source: "employee_verified",
        status: "waiting_for_stock",
      });
      setRequirements((prev) => [res.data, ...prev]);
      setShowAdd(false);
      setNewTitle("");
      setNewQuote("");
      toast.success(`Recorded customer requirement "${res.data.title}"`);
    } catch (err) {
      toast.error(normalizeApiError(err).message);
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="space-y-5">
      <Card className="rounded-3xl border border-white/20 bg-white/[0.07] p-5 text-white backdrop-blur-xl shadow-none">
        <CardContent className="p-0 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-amber-400/35 bg-amber-500/20">
              <Lightbulb className="h-5 w-5 text-amber-300" />
            </div>
            <div>
              <h1 className="text-lg font-bold">Customer Intent Memory &amp; Requirements</h1>
              <p className="text-xs text-white/65">
                Every customer preference, stock request, and AI-extracted requirement with source transparency &amp; audit trail
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {!canEdit && <RoleRestrictedNotice actionLabel="Verifying or editing requirements" />}
            <div className="relative w-48">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/50" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search customer, product..."
                className="h-9 rounded-xl border-white/20 bg-white/5 pl-9 text-sm text-white placeholder:text-white/50"
              />
            </div>
            <select
              aria-label="Filter requirement status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-9 rounded-xl border border-white/20 bg-slate-900/80 px-2.5 text-xs text-white"
            >
              <option value="all">All 16 Statuses</option>
              {REQUIREMENT_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st.replace(/_/g, " ")}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter memory provenance"
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value)}
              className="h-9 rounded-xl border border-white/20 bg-slate-900/80 px-2.5 text-xs text-white"
            >
              <option value="all">All Memory Sources</option>
              <option value="customer_stated">Customer Stated</option>
              <option value="employee_verified">Employee Verified</option>
              <option value="ai_extracted">AI Extracted</option>
              <option value="uncertain">Uncertain</option>
            </select>
            {canEdit && (
              <Button
                type="button"
                onClick={() => setShowAdd((p) => !p)}
                className="h-9 rounded-xl border border-emerald-400/40 bg-emerald-500/25 px-3.5 text-xs font-semibold text-white hover:bg-emerald-500/35 whitespace-nowrap shrink-0"
              >
                <Plus className="mr-1.5 h-4 w-4" />
                Capture Requirement
              </Button>
            )}
          </div>
        </CardContent>

        {showAdd && canEdit && (
          <form
            onSubmit={handleCreateRequirement}
            className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 border-t border-white/15 pt-4"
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
              placeholder="Requirement title *"
              className="h-9 rounded-xl border-white/20 bg-white/5 text-sm text-white lg:col-span-2"
            />
            <select
              value={newProductId}
              onChange={(e) => setNewProductId(e.target.value)}
              className="h-9 rounded-xl border border-white/20 bg-slate-900/90 px-2.5 text-xs text-white"
            >
              <option value="">Optional catalog SKU...</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.available_qty} avail)
                </option>
              ))}
            </select>
            <Input
              type="number"
              value={newBudget}
              onChange={(e) => setNewBudget(e.target.value)}
              placeholder="Budget USD"
              className="h-9 rounded-xl border-white/20 bg-white/5 text-sm text-white tabular-nums"
            />
            <Button
              type="submit"
              disabled={creating}
              className="h-9 rounded-xl bg-emerald-500 text-xs font-semibold text-slate-950 hover:bg-emerald-400 whitespace-nowrap"
            >
              {creating ? "Saving..." : "Save Intent"}
            </Button>
          </form>
        )}
      </Card>

      {error && <AsyncErrorBanner message={error} onRetry={loadData} />}

      {loading ? (
        <AsyncLoadingSkeleton rows={4} />
      ) : filtered.length === 0 ? (
        <AsyncEmptyState
          icon={<Lightbulb className="h-5 w-5" />}
          title="No customer requirements match"
          description="Capture unavailable product requests or customer buying preferences so WACRM can watch stock and surface recovery opportunities."
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((req) => {
            const isUncertain =
              req.memory_source === "uncertain" ||
              req.memory_source === "ai_extracted" ||
              req.status === "pending_verification";
            const showHistory = historyReqId === req.id;
            const isEditing = editingReqId === req.id;

            return (
              <Card
                key={req.id}
                className="rounded-3xl border border-white/20 bg-white/[0.08] p-5 text-white backdrop-blur-xl shadow-none"
              >
                <CardContent className="p-0 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10.5px] font-semibold ${SOURCE_BADGE[req.memory_source]}`}
                        >
                          {isUncertain ? (
                            <AlertTriangle className="h-3 w-3" />
                          ) : (
                            <CheckCircle2 className="h-3 w-3" />
                          )}
                          {MEMORY_SOURCE_LABELS[req.memory_source]} ({Math.round(req.confidence * 100)}%)
                        </span>
                        <span className="rounded-full border border-white/20 bg-white/10 px-2.5 py-0.5 text-[10.5px] font-medium capitalize text-white/90">
                          {req.status.replace(/_/g, " ")}
                        </span>
                        <span className="text-xs text-white/60 capitalize">
                          via {req.channel} · qty {req.quantity}
                        </span>
                      </div>

                      {isEditing ? (
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <Input
                            value={editTitle}
                            onChange={(e) => setEditTitle(e.target.value)}
                            className="h-8 w-72 rounded-lg border-white/25 bg-white/10 text-sm text-white"
                          />
                          <Input
                            type="number"
                            value={editBudget}
                            onChange={(e) => setEditBudget(e.target.value)}
                            placeholder="Budget"
                            className="h-8 w-28 rounded-lg border-white/25 bg-white/10 text-xs text-white tabular-nums"
                          />
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => void handleAction(req, "edit")}
                            className="h-8 rounded-lg bg-emerald-500 text-xs font-semibold text-slate-950"
                          >
                            Save Correction
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => setEditingReqId(null)}
                            className="h-8 text-xs text-white/70"
                          >
                            Cancel
                          </Button>
                        </div>
                      ) : (
                        <h2 className="text-base font-bold text-white">{req.title}</h2>
                      )}

                      <p className="text-xs text-white/75">
                        Customer:{" "}
                        <Link
                          href={`/contacts?contactId=${encodeURIComponent(req.contact_id)}`}
                          className="font-semibold text-emerald-300 hover:underline"
                        >
                          {req.contact?.name || req.contact_id}
                        </Link>
                        {req.company?.name ? ` (${req.company.name})` : ""}
                        {req.max_budget_usd
                          ? ` · Target Budget $${Number(req.max_budget_usd).toLocaleString()}`
                          : ""}
                      </p>

                      {req.source_quote && (
                        <p className="rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs italic text-white/75">
                          &ldquo;{req.source_quote}&rdquo;
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {canEdit && (
                        <>
                          {isUncertain && (
                            <Button
                              type="button"
                              size="sm"
                              onClick={() => void handleAction(req, "verify")}
                              className="h-8 rounded-xl bg-emerald-500 px-3 text-xs font-semibold text-slate-950 hover:bg-emerald-400 whitespace-nowrap"
                            >
                              <CheckCircle2 className="mr-1 h-3.5 w-3.5" />
                              Verify Intent
                            </Button>
                          )}
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setEditingReqId(req.id);
                              setEditTitle(req.title);
                              setEditBudget(req.max_budget_usd ? String(req.max_budget_usd) : "");
                            }}
                            className="h-8 rounded-xl border-white/25 bg-white/10 text-xs text-white hover:bg-white/20 whitespace-nowrap"
                          >
                            <Edit3 className="mr-1 h-3.5 w-3.5" />
                            Edit
                          </Button>
                          {["lost", "cancelled", "expired", "on_hold"].includes(req.status) && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => void handleAction(req, "reopen")}
                              className="h-8 rounded-xl border-amber-400/35 bg-amber-500/15 text-xs text-amber-200 hover:bg-amber-500/25 whitespace-nowrap"
                            >
                              <RotateCcw className="mr-1 h-3.5 w-3.5" />
                              Reopen
                            </Button>
                          )}
                          <select
                            aria-label={`Change status for ${req.title}`}
                            value={req.status}
                            onChange={(e) =>
                              void handleAction(req, "status", {
                                status: e.target.value as RequirementStatus,
                              })
                            }
                            className="h-8 rounded-xl border border-white/20 bg-slate-900/90 px-2 text-xs text-white"
                          >
                            {REQUIREMENT_STATUSES.map((st) => (
                              <option key={st} value={st}>
                                {st.replace(/_/g, " ")}
                              </option>
                            ))}
                          </select>
                        </>
                      )}

                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => setHistoryReqId(showHistory ? null : req.id)}
                        className="h-8 rounded-xl px-2.5 text-xs text-white/75 hover:bg-white/10 hover:text-white whitespace-nowrap"
                      >
                        <History className="mr-1 h-3.5 w-3.5" />
                        Audit ({req.audit_history?.length ?? 0})
                      </Button>
                      {req.conversation_id && (
                        <Link
                          href={`/inbox?c=${encodeURIComponent(req.conversation_id)}`}
                          className="inline-flex h-8 items-center rounded-xl border border-white/20 bg-white/10 px-2.5 text-xs text-white hover:bg-white/20 whitespace-nowrap"
                        >
                          Inbox Thread
                        </Link>
                      )}
                    </div>
                  </div>

                  {req.status === "matching_opportunity_found" && (
                    <div className="flex items-center justify-between rounded-2xl border border-emerald-400/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
                      <span className="inline-flex items-center gap-1.5">
                        <Sparkles className="h-3.5 w-3.5" />
                        Matching stock is now available — review &amp; approve outreach in Opportunity Recovery.
                      </span>
                      <Link href="/recovery" className="font-semibold underline whitespace-nowrap">
                        Open Recovery →
                      </Link>
                    </div>
                  )}

                  {showHistory && (
                    <div className="rounded-2xl border border-white/15 bg-slate-950/50 p-3 space-y-2">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-white/60">
                        Memory Audit History
                      </p>
                      {(req.audit_history ?? []).map((entry) => (
                        <div
                          key={entry.id}
                          className="flex flex-wrap items-center justify-between gap-2 text-xs border-b border-white/10 pb-1.5 last:border-0 last:pb-0"
                        >
                          <div>
                            <span className="font-semibold text-white">
                              {entry.action.replace(/_/g, " ")}
                            </span>{" "}
                            <span className="text-white/65">by {entry.actor_name || "System"}</span>
                            {entry.note && <p className="text-white/60">{entry.note}</p>}
                          </div>
                          <span className="inline-flex items-center gap-1 text-[11px] text-white/50 tabular-nums">
                            <Clock className="h-3 w-3" />
                            {new Date(entry.created_at).toLocaleString()}
                          </span>
                        </div>
                      ))}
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
