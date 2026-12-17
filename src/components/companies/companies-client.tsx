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
import { formatCurrency } from "@/lib/currency";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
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
    cls: "border-emerald-400/35 bg-emerald-500/15 text-emerald-200 in-data-[mode=light]:text-emerald-700",
  },
  expansion_ready: {
    label: "Expansion Ready",
    cls: "border-sky-400/35 bg-sky-500/15 text-sky-200 in-data-[mode=light]:text-sky-700",
  },
  onboarding: {
    label: "Onboarding",
    cls: "border-amber-400/35 bg-amber-500/15 text-amber-200 in-data-[mode=light]:text-amber-700",
  },
  at_risk: {
    label: "At Risk",
    cls: "border-rose-400/35 bg-rose-500/15 text-rose-200 in-data-[mode=light]:text-rose-700",
  },
};

export function CompaniesClient() {
  const { accountRole, defaultCurrency } = useAuth();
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
      <Card className="rounded-3xl border border-border bg-card p-5 text-foreground backdrop-blur-xl shadow-none">
        <CardContent className="p-0 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-emerald-400/35 bg-emerald-500/20">
              <Building2 className="h-5 w-5 text-emerald-300 in-data-[mode=light]:text-emerald-600" />
            </div>
            <div>
              <h1 className="text-lg font-bold">Companies &amp; Multi-Contact Accounts</h1>
              <p className="text-xs text-muted-foreground">
                Track business hierarchy, decision-makers, active contracts, and relationship health
              </p>
            </div>
          </div>

          <div className="flex w-full sm:w-auto flex-wrap items-center gap-2.5">
            {!canEdit && <RoleRestrictedNotice actionLabel="Editing companies" />}
            <div className="relative w-full sm:w-56">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search company, industry..."
                className="h-9 rounded-xl border-border bg-muted/50 pl-9 text-sm text-foreground placeholder:text-muted-foreground"
              />
            </div>
            <Select value={healthFilter} onValueChange={(v) => v && setHealthFilter(v)}>
              <SelectTrigger
                aria-label="Filter by relationship health"
                className="h-9 w-44 rounded-xl border-border bg-card text-xs font-medium text-foreground"
              >
                <SelectValue>
                  {healthFilter === "all"
                    ? "All Health States"
                    : HEALTH_STYLE[healthFilter as RelationshipHealth]?.label ?? healthFilter}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Health States</SelectItem>
                <SelectItem value="healthy">Healthy</SelectItem>
                <SelectItem value="expansion_ready">Expansion Ready</SelectItem>
                <SelectItem value="onboarding">Onboarding</SelectItem>
                <SelectItem value="at_risk">At Risk</SelectItem>
              </SelectContent>
            </Select>
            {canEdit && (
              <Button
                type="button"
                onClick={() => setShowCreate((p) => !p)}
                className="h-9 rounded-xl border border-emerald-400/40 bg-emerald-500/25 px-3.5 text-xs font-semibold text-foreground hover:bg-emerald-500/35 whitespace-nowrap shrink-0"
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
            className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 border-t border-border pt-4"
          >
            <Input
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Company name *"
              className="h-9 rounded-xl border-border bg-muted/50 text-sm text-foreground"
            />
            <Input
              value={newIndustry}
              onChange={(e) => setNewIndustry(e.target.value)}
              placeholder="Industry"
              className="h-9 rounded-xl border-border bg-muted/50 text-sm text-foreground"
            />
            <Input
              value={newLocation}
              onChange={(e) => setNewLocation(e.target.value)}
              placeholder="City, Country"
              className="h-9 rounded-xl border-border bg-muted/50 text-sm text-foreground"
            />
            <Input
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              placeholder="billing@company.io"
              className="h-9 rounded-xl border-border bg-muted/50 text-sm text-foreground"
            />
            <Input
              value={newRevenue}
              type="number"
              min="0"
              onChange={(e) => setNewRevenue(e.target.value)}
              placeholder={`Annual revenue (${defaultCurrency})`}
              className="h-9 rounded-xl border-border bg-muted/50 text-sm text-foreground tabular-nums"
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
          <div className="lg:col-span-5 space-y-3 min-w-0">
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
                      ? "border-emerald-400/50 bg-primary/10"
                      : "border-border bg-card hover:bg-muted/50"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-foreground">{co.name}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground truncate">
                        {[co.industry, co.location].filter(Boolean).join(" · ") || "Business Account"}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${hs.cls}`}
                    >
                      {hs.label}
                    </span>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-muted-foreground tabular-nums">
                    <span className="inline-flex items-center gap-1">
                      <Users className="h-3.5 w-3.5 text-sky-400 in-data-[mode=light]:text-sky-600" />
                      {(co.contacts_links ?? []).length} contacts ({dmCount} DM)
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <FileText className="h-3.5 w-3.5 text-amber-400 in-data-[mode=light]:text-amber-600" />
                      {(co.contracts ?? []).length} contracts
                    </span>
                    {Number(co.annual_revenue_usd ?? 0) > 0 && (
                      <span className="font-semibold text-emerald-300 in-data-[mode=light]:text-emerald-700">
                        {formatCurrency(Number(co.annual_revenue_usd), defaultCurrency)}/yr
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right Company Hierarchy & Activity Detail */}
          <div className="lg:col-span-7 min-w-0">
            {detailLoading || !detailData ? (
              <AsyncLoadingSkeleton rows={3} />
            ) : (
              <Card className="rounded-3xl border border-border bg-card p-5 text-foreground backdrop-blur-xl shadow-none">
                <CardContent className="p-0 space-y-5">
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
                    <div>
                      <h2 className="text-xl font-bold">{detailData.company.name}</h2>
                      <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                        {detailData.company.location && (
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="h-3.5 w-3.5 text-muted-foreground" />
                            {detailData.company.location}
                          </span>
                        )}
                        {detailData.company.website && (
                          <span className="inline-flex items-center gap-1">
                            <Globe className="h-3.5 w-3.5 text-muted-foreground" />
                            {detailData.company.website}
                          </span>
                        )}
                        {detailData.company.email && (
                          <span className="inline-flex items-center gap-1">
                            <Mail className="h-3.5 w-3.5 text-muted-foreground" />
                            {detailData.company.email}
                          </span>
                        )}
                        {detailData.company.phone && (
                          <span className="inline-flex items-center gap-1 tabular-nums">
                            <Phone className="h-3.5 w-3.5 text-muted-foreground" />
                            {detailData.company.phone}
                          </span>
                        )}
                      </div>
                    </div>

                    {canEdit && (
                      <Select
                        value={detailData.company.relationship_health}
                        onValueChange={(v) => v && void handleUpdateHealth(v as RelationshipHealth)}
                      >
                        <SelectTrigger
                          aria-label="Update company relationship health"
                          className="h-8 w-40 rounded-xl border-border bg-card text-xs font-medium text-foreground"
                        >
                          <SelectValue>
                            {HEALTH_STYLE[detailData.company.relationship_health]?.label ??
                              detailData.company.relationship_health}
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="healthy">Healthy</SelectItem>
                          <SelectItem value="expansion_ready">Expansion Ready</SelectItem>
                          <SelectItem value="onboarding">Onboarding</SelectItem>
                          <SelectItem value="at_risk">At Risk</SelectItem>
                        </SelectContent>
                      </Select>
                    )}
                  </div>

                  {/* Linked Stakeholders & Decision-Makers */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-semibold text-foreground">
                        Account Hierarchy &amp; Stakeholders
                      </h3>
                      <span className="text-xs text-muted-foreground tabular-nums">
                        {(detailData.company.contacts_links ?? []).length} linked
                      </span>
                    </div>

                    <div className="space-y-2">
                      {(detailData.company.contacts_links ?? []).map((link) => (
                        <div
                          key={link.contact_id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border bg-muted/40 px-3.5 py-2.5"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-semibold text-foreground">
                                {link.name}
                              </span>
                              {link.is_decision_maker && (
                                <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/35 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-200 in-data-[mode=light]:text-amber-700">
                                  <ShieldCheck className="h-3 w-3" />
                                  Decision Maker
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-muted-foreground">
                              {[link.designation, link.department, link.role]
                                .filter(Boolean)
                                .join(" · ")}
                            </p>
                          </div>
                          <Link
                            href={`/contacts?contactId=${encodeURIComponent(link.contact_id)}`}
                            className="inline-flex h-7 items-center gap-1 rounded-lg border border-border bg-card px-2.5 text-xs text-foreground hover:bg-muted whitespace-nowrap"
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
                        className="grid grid-cols-1 sm:grid-cols-5 gap-2 rounded-2xl border border-border bg-muted/30 p-3"
                      >
                        <div className="sm:col-span-2">
                          <Select
                            value={linkContactId || "__none__"}
                            onValueChange={(v) =>
                              setLinkContactId(!v || v === "__none__" ? "" : v)
                            }
                          >
                            <SelectTrigger className="h-8 w-full rounded-lg border-border bg-card text-xs text-foreground">
                              <SelectValue>
                                {linkContactId
                                  ? (() => {
                                      const c = contacts.find((x) => x.id === linkContactId);
                                      return c
                                        ? `${c.name || c.phone} (${c.email || c.phone})`
                                        : "Link existing contact...";
                                    })()
                                  : "Link existing contact..."}
                              </SelectValue>
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="__none__">Link existing contact...</SelectItem>
                              {contacts.map((c) => (
                                <SelectItem key={c.id} value={c.id}>
                                  {c.name || c.phone} ({c.email || c.phone})
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        <Input
                          value={linkDesignation}
                          onChange={(e) => setLinkDesignation(e.target.value)}
                          placeholder="Designation"
                          className="h-8 rounded-lg border-border bg-card text-xs text-foreground"
                        />
                        <Label className="flex items-center gap-2 text-xs font-normal text-foreground cursor-pointer">
                          <Checkbox
                            checked={linkDecisionMaker}
                            onCheckedChange={(c) => setLinkDecisionMaker(c === true)}
                          />
                          Decision Maker
                        </Label>
                        <Button
                          type="submit"
                          disabled={!linkContactId || savingLink}
                          size="sm"
                          className="h-8 rounded-lg bg-primary text-xs text-primary-foreground hover:bg-primary/90 whitespace-nowrap"
                        >
                          <UserPlus className="mr-1 h-3.5 w-3.5" />
                          Link
                        </Button>
                      </form>
                    )}
                  </div>

                  {/* Contracts */}
                  <div className="space-y-2 border-t border-border pt-4">
                    <h3 className="text-sm font-semibold text-foreground">Contracts &amp; Terms</h3>
                    {(detailData.company.contracts ?? []).length === 0 ? (
                      <p className="text-xs text-muted-foreground">No active contracts logged yet.</p>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {detailData.company.contracts.map((ctr) => (
                          <div
                            key={ctr.id}
                            className="rounded-xl border border-border bg-muted/40 p-3 text-xs"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-foreground truncate">
                                {ctr.title}
                              </span>
                              <span className="font-bold text-emerald-300 in-data-[mode=light]:text-emerald-700 tabular-nums shrink-0">
                                {formatCurrency(Number(ctr.value_usd), defaultCurrency)}
                              </span>
                            </div>
                            <p className="mt-1 text-muted-foreground capitalize">
                              Status: {ctr.status.replace("_", " ")}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Cross-Module Footprint */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 border-t border-border pt-4">
                    <Link
                      href="/requirements"
                      className="rounded-2xl border border-border bg-muted/40 p-3 hover:bg-muted/70"
                    >
                      <p className="text-[11px] text-muted-foreground">Requirements</p>
                      <p className="mt-0.5 text-lg font-bold tabular-nums">
                        {detailData.requirements.length}
                      </p>
                    </Link>
                    <Link
                      href="/recovery"
                      className="rounded-2xl border border-border bg-muted/40 p-3 hover:bg-muted/70"
                    >
                      <p className="text-[11px] text-muted-foreground">Recovery Matches</p>
                      <p className="mt-0.5 text-lg font-bold tabular-nums text-emerald-300 in-data-[mode=light]:text-emerald-700">
                        {detailData.opportunities.length}
                      </p>
                    </Link>
                    <Link
                      href="/pipelines"
                      className="rounded-2xl border border-border bg-muted/40 p-3 hover:bg-muted/70"
                    >
                      <p className="text-[11px] text-muted-foreground">Linked Deals</p>
                      <p className="mt-0.5 text-lg font-bold tabular-nums">
                        {detailData.deals.length}
                      </p>
                    </Link>
                    <Link
                      href="/after-sales"
                      className="rounded-2xl border border-border bg-muted/40 p-3 hover:bg-muted/70"
                    >
                      <p className="text-[11px] text-muted-foreground">After-Sales Cases</p>
                      <p className="mt-0.5 text-lg font-bold tabular-nums text-amber-300 in-data-[mode=light]:text-amber-700">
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
