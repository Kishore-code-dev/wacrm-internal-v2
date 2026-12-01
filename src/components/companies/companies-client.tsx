"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import {
  Building2,
  CheckCircle2,
  ExternalLink,
  FileText,
  Globe,
  Mail,
  MapPin,
  Phone,
  Plus,
  Search,
  ShieldCheck,
  UserPlus,
  Users,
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
import type {
  AfterSalesRecord,
  Company,
  CompanyContactLink,
  Contact,
  CustomerRequirement,
  Deal,
  RecoveryOpportunity,
  RelationshipHealth,
} from "@/types";

const HEALTH_STYLE: Record<RelationshipHealth, { label: string; cls: string }> = {
  healthy: {
    label: "Healthy",
    cls: "border-emerald-400/35 bg-emerald-500/15 text-emerald-200",
  },
  expansion_ready: {
    label: "Expansion Ready",
    cls: "border-sky-400/35 bg-sky-500/15 text-sky-200",
  },
  onboarding: {
    label: "Onboarding",
    cls: "border-amber-400/35 bg-amber-500/15 text-amber-200",
  },
  at_risk: {
    label: "At Risk",
    cls: "border-rose-400/35 bg-rose-500/15 text-rose-200",
  },
};

export function CompaniesClient() {
  const { accountRole } = useAuth();
  const canEdit = hasMinRole(accountRole ?? "owner", "agent");

  const [companies, setCompanies] = useState<Company[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detailData, setDetailData] = useState<{
    company: Company;
    requirements: CustomerRequirement[];
    opportunities: RecoveryOpportunity[];
    afterSales: AfterSalesRecord[];
    deals: Deal[];
  } | null>(null);

  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [healthFilter, setHealthFilter] = useState<string>("all");

  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState("");
  const [newIndustry, setNewIndustry] = useState("");
  const [newLocation, setNewLocation] = useState("");
  const [newWebsite, setNewWebsite] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newRevenue, setNewRevenue] = useState("");
  const [creating, setCreating] = useState(false);

  const [linkContactId, setLinkContactId] = useState("");
  const [linkRole, setLinkRole] = useState("Buyer");
  const [linkDepartment, setLinkDepartment] = useState("Procurement");
  const [linkDesignation, setLinkDesignation] = useState("Manager");
  const [linkDecisionMaker, setLinkDecisionMaker] = useState(false);
  const [savingLink, setSavingLink] = useState(false);

  const loadCompanies = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [compRes, contRes] = await Promise.all([
        apiClient.get<{ data: Company[] }>("/api/companies"),
        apiClient.get<{ data: Contact[] }>("/api/contacts").catch(() => ({ data: [] })),
      ]);
      const list = compRes.data ?? [];
      setCompanies(list);
      setContacts(contRes.data ?? []);
      setSelectedId((prev) => prev ?? list[0]?.id ?? null);
    } catch (err) {
      setError(normalizeApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadDetail = useCallback(async (id: string) => {
    setDetailLoading(true);
    try {
      const res = await apiClient.get<{
        data: Company;
        requirements: CustomerRequirement[];
        opportunities: RecoveryOpportunity[];
        afterSales: AfterSalesRecord[];
        deals: Deal[];
      }>(`/api/companies/${encodeURIComponent(id)}`);
      setDetailData({
        company: res.data,
        requirements: res.requirements ?? [],
        opportunities: res.opportunities ?? [],
        afterSales: res.afterSales ?? [],
        deals: res.deals ?? [],
      });
    } catch (err) {
      toast.error(normalizeApiError(err).message);
    } finally {
      setDetailLoading(false);
    }
  }, []);

  useEffect(() => {
    queueMicrotask(() => {
      void loadCompanies();
    });
  }, [loadCompanies]);

  useEffect(() => {
    if (selectedId) {
      queueMicrotask(() => {
        void loadDetail(selectedId);
      });
    }
  }, [selectedId, loadDetail]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return companies.filter((c) => {
      if (healthFilter !== "all" && c.relationship_health !== healthFilter) return false;
      if (!q) return true;
      return `${c.name} ${c.industry ?? ""} ${c.location ?? ""} ${c.email ?? ""}`
        .toLowerCase()
        .includes(q);
    });
  }, [companies, healthFilter, search]);

  async function handleCreateCompany(e: React.FormEvent) {
    e.preventDefault();
    if (!newName.trim() || !canEdit) return;
    setCreating(true);
    try {
      const res = await apiClient.post<{ data: Company }>("/api/companies", {
        name: newName.trim(),
        industry: newIndustry.trim() || null,
        location: newLocation.trim() || null,
        website: newWebsite.trim() || null,
        email: newEmail.trim() || null,
        annual_revenue_usd: Number(newRevenue) || 0,
      });
      setCompanies((prev) => [res.data, ...prev]);
      setSelectedId(res.data.id);
      setShowCreate(false);
      setNewName("");
      setNewIndustry("");
      setNewLocation("");
      setNewWebsite("");
      setNewEmail("");
      setNewRevenue("");
      toast.success(`Created company "${res.data.name}"`);
    } catch (err) {
      toast.error(normalizeApiError(err).message);
    } finally {
      setCreating(false);
    }
  }

  async function handleLinkContact(e: React.FormEvent) {
    e.preventDefault();
    if (!detailData || !linkContactId || !canEdit) return;
    const contact = contacts.find((c) => c.id === linkContactId);
    if (!contact) return;
    setSavingLink(true);
    try {
      const nextLink: CompanyContactLink = {
        contact_id: contact.id,
        name: contact.name || contact.phone || "Contact",
        email: contact.email ?? null,
        phone: contact.phone ?? null,
        role: linkRole.trim() || "Stakeholder",
        department: linkDepartment.trim() || null,
        designation: linkDesignation.trim() || null,
        is_decision_maker: linkDecisionMaker,
      };
      const existingLinks = detailData.company.contacts_links ?? [];
      const merged = [
        ...existingLinks.filter((l) => l.contact_id !== contact.id),
        nextLink,
      ];
      const res = await apiClient.patch<{ data: Company }>(
        `/api/companies/${encodeURIComponent(detailData.company.id)}`,
        { contacts_links: merged },
      );
      setCompanies((prev) => prev.map((c) => (c.id === res.data.id ? res.data : c)));
      setDetailData((prev) => (prev ? { ...prev, company: res.data } : prev));
      setLinkContactId("");
      toast.success(`Linked ${nextLink.name} to ${res.data.name}`);
    } catch (err) {
      toast.error(normalizeApiError(err).message);
    } finally {
      setSavingLink(false);
    }
  }

  async function handleUpdateHealth(health: RelationshipHealth) {
    if (!detailData || !canEdit) return;
    try {
      const res = await apiClient.patch<{ data: Company }>(
        `/api/companies/${encodeURIComponent(detailData.company.id)}`,
        { relationship_health: health },
      );
      setCompanies((prev) => prev.map((c) => (c.id === res.data.id ? res.data : c)));
      setDetailData((prev) => (prev ? { ...prev, company: res.data } : prev));
      toast.success(`Updated relationship health to ${HEALTH_STYLE[health].label}`);
    } catch (err) {
      toast.error(normalizeApiError(err).message);
    }
  }

  return (
    <div className="space-y-5">
      {/* Header Toolbar */}
      <Card className="rounded-3xl border border-white/20 bg-white/[0.07] p-5 text-white backdrop-blur-xl shadow-none">
        <CardContent className="p-0 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-emerald-400/35 bg-emerald-500/20">
              <Building2 className="h-5 w-5 text-emerald-300" />
            </div>
            <div>
              <h1 className="text-lg font-bold">Companies &amp; Multi-Contact Accounts</h1>
              <p className="text-xs text-white/65">
                Track business hierarchy, decision-makers, active contracts, and relationship health
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {!canEdit && <RoleRestrictedNotice actionLabel="Editing companies" />}
            <div className="relative w-56">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/50" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search company, industry..."
                className="h-9 rounded-xl border-white/20 bg-white/5 pl-9 text-sm text-white placeholder:text-white/50"
              />
            </div>
            <select
              aria-label="Filter by relationship health"
              value={healthFilter}
              onChange={(e) => setHealthFilter(e.target.value)}
              className="h-9 rounded-xl border border-white/20 bg-slate-900/80 px-3 text-xs font-medium text-white focus:outline-none"
            >
              <option value="all">All Health States</option>
              <option value="healthy">Healthy</option>
              <option value="expansion_ready">Expansion Ready</option>
              <option value="onboarding">Onboarding</option>
              <option value="at_risk">At Risk</option>
            </select>
            {canEdit && (
              <Button
                type="button"
                onClick={() => setShowCreate((p) => !p)}
                className="h-9 rounded-xl border border-emerald-400/40 bg-emerald-500/25 px-3.5 text-xs font-semibold text-white hover:bg-emerald-500/35 whitespace-nowrap shrink-0"
              >
                <Plus className="mr-1.5 h-4 w-4" />
                Add Company
              </Button>
            )}
          </div>
        </CardContent>

        {showCreate && canEdit && (
          <form
            onSubmit={handleCreateCompany}
            className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 border-t border-white/15 pt-4"
          >
            <Input
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Company name *"
              className="h-9 rounded-xl border-white/20 bg-white/5 text-sm text-white"
            />
            <Input
              value={newIndustry}
              onChange={(e) => setNewIndustry(e.target.value)}
              placeholder="Industry"
              className="h-9 rounded-xl border-white/20 bg-white/5 text-sm text-white"
            />
            <Input
              value={newLocation}
              onChange={(e) => setNewLocation(e.target.value)}
              placeholder="City, Country"
              className="h-9 rounded-xl border-white/20 bg-white/5 text-sm text-white"
            />
            <Input
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              placeholder="billing@company.io"
              className="h-9 rounded-xl border-white/20 bg-white/5 text-sm text-white"
            />
            <Input
              value={newRevenue}
              type="number"
              min="0"
              onChange={(e) => setNewRevenue(e.target.value)}
              placeholder="Annual revenue USD"
              className="h-9 rounded-xl border-white/20 bg-white/5 text-sm text-white tabular-nums"
            />
            <div className="flex gap-2">
              <Button
                type="submit"
                disabled={creating}
                className="h-9 flex-1 rounded-xl bg-emerald-500 text-xs font-semibold text-slate-950 hover:bg-emerald-400 whitespace-nowrap"
              >
                {creating ? "Saving..." : "Save Company"}
              </Button>
            </div>
          </form>
        )}
      </Card>

      {error && <AsyncErrorBanner message={error} onRetry={loadCompanies} />}

      {loading ? (
        <AsyncLoadingSkeleton rows={4} />
      ) : filtered.length === 0 ? (
        <AsyncEmptyState
          icon={<Building2 className="h-5 w-5" />}
          title="No companies match your filter"
          description="Create an account-level Company record to map multiple contacts, contracts, and customer requirements."
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left Company Directory */}
          <div className="lg:col-span-5 space-y-3">
            {filtered.map((co) => {
              const hs = HEALTH_STYLE[co.relationship_health] ?? HEALTH_STYLE.healthy;
              const isSelected = co.id === selectedId;
              const dmCount = (co.contacts_links ?? []).filter((l) => l.is_decision_maker).length;
              return (
                <button
                  key={co.id}
                  type="button"
                  onClick={() => setSelectedId(co.id)}
                  className={`w-full text-left rounded-2xl border p-4 transition-all ${
                    isSelected
                      ? "border-emerald-400/45 bg-white/15"
                      : "border-white/15 bg-white/[0.06] hover:border-white/30 hover:bg-white/10"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-white">{co.name}</p>
                      <p className="mt-0.5 text-xs text-white/65 truncate">
                        {[co.industry, co.location].filter(Boolean).join(" · ") || "Business Account"}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${hs.cls}`}
                    >
                      {hs.label}
                    </span>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-white/75 tabular-nums">
                    <span className="inline-flex items-center gap-1">
                      <Users className="h-3.5 w-3.5 text-sky-300" />
                      {(co.contacts_links ?? []).length} contacts ({dmCount} DM)
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <FileText className="h-3.5 w-3.5 text-amber-300" />
                      {(co.contracts ?? []).length} contracts
                    </span>
                    {Number(co.annual_revenue_usd ?? 0) > 0 && (
                      <span className="font-semibold text-emerald-300">
                        ${Number(co.annual_revenue_usd).toLocaleString()}/yr
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right Company Hierarchy & Activity Detail */}
          <div className="lg:col-span-7">
            {detailLoading || !detailData ? (
              <AsyncLoadingSkeleton rows={3} />
            ) : (
              <Card className="rounded-3xl border border-white/20 bg-white/[0.08] p-5 text-white backdrop-blur-xl shadow-none">
                <CardContent className="p-0 space-y-5">
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/15 pb-4">
                    <div>
                      <h2 className="text-xl font-bold">{detailData.company.name}</h2>
                      <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-white/70">
                        {detailData.company.location && (
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="h-3.5 w-3.5 text-white/50" />
                            {detailData.company.location}
                          </span>
                        )}
                        {detailData.company.website && (
                          <span className="inline-flex items-center gap-1">
                            <Globe className="h-3.5 w-3.5 text-white/50" />
                            {detailData.company.website}
                          </span>
                        )}
                        {detailData.company.email && (
                          <span className="inline-flex items-center gap-1">
                            <Mail className="h-3.5 w-3.5 text-white/50" />
                            {detailData.company.email}
                          </span>
                        )}
                        {detailData.company.phone && (
                          <span className="inline-flex items-center gap-1 tabular-nums">
                            <Phone className="h-3.5 w-3.5 text-white/50" />
                            {detailData.company.phone}
                          </span>
                        )}
                      </div>
                    </div>

                    {canEdit && (
                      <select
                        aria-label="Update company relationship health"
                        value={detailData.company.relationship_health}
                        onChange={(e) =>
                          void handleUpdateHealth(e.target.value as RelationshipHealth)
                        }
                        className="h-8 rounded-xl border border-white/20 bg-slate-900/90 px-2.5 text-xs font-medium text-white"
                      >
                        <option value="healthy">Healthy</option>
                        <option value="expansion_ready">Expansion Ready</option>
                        <option value="onboarding">Onboarding</option>
                        <option value="at_risk">At Risk</option>
                      </select>
                    )}
                  </div>

                  {/* Linked Stakeholders & Decision-Makers */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-semibold text-white">
                        Account Hierarchy &amp; Stakeholders
                      </h3>
                      <span className="text-xs text-white/60 tabular-nums">
                        {(detailData.company.contacts_links ?? []).length} linked
                      </span>
                    </div>

                    <div className="space-y-2">
                      {(detailData.company.contacts_links ?? []).map((link) => (
                        <div
                          key={link.contact_id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/15 bg-white/5 px-3.5 py-2.5"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-semibold text-white">
                                {link.name}
                              </span>
                              {link.is_decision_maker && (
                                <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/35 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-200">
                                  <ShieldCheck className="h-3 w-3" />
                                  Decision Maker
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-white/65">
                              {[link.designation, link.department, link.role]
                                .filter(Boolean)
                                .join(" · ")}
                            </p>
                          </div>
                          <Link
                            href={`/contacts?contactId=${encodeURIComponent(link.contact_id)}`}
                            className="inline-flex h-7 items-center gap-1 rounded-lg border border-white/20 bg-white/10 px-2.5 text-xs text-white hover:bg-white/20 whitespace-nowrap"
                          >
                            Profile
                            <ExternalLink className="h-3 w-3" />
                          </Link>
                        </div>
                      ))}
                    </div>

                    {canEdit && contacts.length > 0 && (
                      <form
                        onSubmit={handleLinkContact}
                        className="grid grid-cols-1 sm:grid-cols-5 gap-2 rounded-2xl border border-white/10 bg-white/[0.04] p-3"
                      >
                        <select
                          value={linkContactId}
                          onChange={(e) => setLinkContactId(e.target.value)}
                          className="h-8 rounded-lg border border-white/20 bg-slate-900/90 px-2 text-xs text-white sm:col-span-2"
                        >
                          <option value="">Link existing contact...</option>
                          {contacts.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name || c.phone} ({c.email || c.phone})
                            </option>
                          ))}
                        </select>
                        <Input
                          value={linkDesignation}
                          onChange={(e) => setLinkDesignation(e.target.value)}
                          placeholder="Designation"
                          className="h-8 rounded-lg border-white/20 bg-white/5 text-xs text-white"
                        />
                        <label className="flex items-center gap-1.5 text-xs text-white/80 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={linkDecisionMaker}
                            onChange={(e) => setLinkDecisionMaker(e.target.checked)}
                            className="rounded border-white/30"
                          />
                          Decision Maker
                        </label>
                        <Button
                          type="submit"
                          disabled={!linkContactId || savingLink}
                          size="sm"
                          className="h-8 rounded-lg bg-white/20 text-xs text-white hover:bg-white/30 whitespace-nowrap"
                        >
                          <UserPlus className="mr-1 h-3.5 w-3.5" />
                          Link
                        </Button>
                      </form>
                    )}
                  </div>

                  {/* Contracts */}
                  <div className="space-y-2 border-t border-white/15 pt-4">
                    <h3 className="text-sm font-semibold text-white">Contracts &amp; Terms</h3>
                    {(detailData.company.contracts ?? []).length === 0 ? (
                      <p className="text-xs text-white/60">No active contracts logged yet.</p>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {detailData.company.contracts.map((ctr) => (
                          <div
                            key={ctr.id}
                            className="rounded-xl border border-white/15 bg-white/5 p-3 text-xs"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-white truncate">
                                {ctr.title}
                              </span>
                              <span className="font-bold text-emerald-300 tabular-nums shrink-0">
                                ${Number(ctr.value_usd).toLocaleString()}
                              </span>
                            </div>
                            <p className="mt-1 text-white/60 capitalize">
                              Status: {ctr.status.replace("_", " ")}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Cross-Module Footprint */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 border-t border-white/15 pt-4">
                    <Link
                      href="/requirements"
                      className="rounded-2xl border border-white/15 bg-white/5 p-3 hover:bg-white/10"
                    >
                      <p className="text-[11px] text-white/65">Requirements</p>
                      <p className="mt-0.5 text-lg font-bold tabular-nums">
                        {detailData.requirements.length}
                      </p>
                    </Link>
                    <Link
                      href="/recovery"
                      className="rounded-2xl border border-white/15 bg-white/5 p-3 hover:bg-white/10"
                    >
                      <p className="text-[11px] text-white/65">Recovery Matches</p>
                      <p className="mt-0.5 text-lg font-bold tabular-nums text-emerald-300">
                        {detailData.opportunities.length}
                      </p>
                    </Link>
                    <Link
                      href="/pipelines"
                      className="rounded-2xl border border-white/15 bg-white/5 p-3 hover:bg-white/10"
                    >
                      <p className="text-[11px] text-white/65">Linked Deals</p>
                      <p className="mt-0.5 text-lg font-bold tabular-nums">
                        {detailData.deals.length}
                      </p>
                    </Link>
                    <Link
                      href="/after-sales"
                      className="rounded-2xl border border-white/15 bg-white/5 p-3 hover:bg-white/10"
                    >
                      <p className="text-[11px] text-white/65">After-Sales Cases</p>
                      <p className="mt-0.5 text-lg font-bold tabular-nums text-amber-300">
                        {detailData.afterSales.length}
                      </p>
                    </Link>
                  </div>
                </CardContent>
              </Card>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
