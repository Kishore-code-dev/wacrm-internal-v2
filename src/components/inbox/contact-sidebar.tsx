"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { createClient } from "@/lib/supabase/client";
import { apiClient, createRequestTracker } from "@/lib/api/client";
import { useAuth } from "@/hooks/use-auth";
import { canSendMessages } from "@/lib/auth/roles";
import { formatCurrency } from "@/lib/currency";
import { cn } from "@/lib/utils";
import type {
  Contact,
  Deal,
  ContactNote,
  Tag,
  Company,
  CustomerRequirement,
  RecoveryOpportunity,
  AfterSalesRecord,
  MemorySourceType,
} from "@/types";
import Link from "next/link";
import {
  Phone,
  Mail,
  Copy,
  Check,
  Tag as TagIcon,
  DollarSign,
  StickyNote,
  Plus,
  X,
  Target,
  CheckSquare,
  ExternalLink,
  Briefcase,
  Building2,
  Brain,
  Sparkles,
  Wrench,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ScrollArea } from "@/components/ui/scroll-area";
import { format } from "date-fns";
import { useLocale, useTranslations } from "next-intl";
import { getDateLocale } from "@/i18n/date-locale";
import { contactHandle } from "@/lib/whatsapp/wa-identity";
import { addContactTag, deleteContactTag } from "@/lib/contacts/tag-api";

interface ContactSidebarProps {
  contact: Contact | null;
  conversationId?: string | null;
  initialTags?: Tag[];
  onUseRecoveryDraft?: (text: string) => void;
}

const SOURCE_SHORT_LABEL: Record<MemorySourceType, string> = {
  customer_stated: "Explicitly Stated",
  ai_extracted: "AI Extracted",
  employee_verified: "Verified",
  system_inferred: "System Inferred",
  uncertain: "Uncertain",
};

export function ContactSidebar({
  contact,
  conversationId,
  initialTags,
  onUseRecoveryDraft,
}: ContactSidebarProps) {
  const tSidebar = useTranslations("Inbox.sidebar");
  const dateLocale = getDateLocale(useLocale());
  const tThread = useTranslations("Inbox.messageThread");

  const { accountId, accountRole, defaultCurrency } = useAuth();
  const canManageContactTags = accountRole ? canSendMessages(accountRole) : false;
  const [copied, setCopied] = useState(false);
  const [deals, setDeals] = useState<Deal[]>([]);
  const [notes, setNotes] = useState<ContactNote[]>([]);
  const [tags, setTags] = useState<(Tag & { contact_tag_id: string })[]>([]);
  const [allTags, setAllTags] = useState<Tag[]>(initialTags ?? []);
  const [savingTags, setSavingTags] = useState(false);
  const [newNote, setNewNote] = useState("");
  const [addingNote, setAddingNote] = useState(false);
  const [creatingLead, setCreatingLead] = useState(false);
  const [creatingTask, setCreatingTask] = useState(false);
  const [creatingDeal, setCreatingDeal] = useState(false);

  const [matchedCompany, setMatchedCompany] = useState<Company | null>(null);
  const [requirements, setRequirements] = useState<CustomerRequirement[]>([]);
  const [recoveries, setRecoveries] = useState<RecoveryOpportunity[]>([]);
  const [afterSales, setAfterSales] = useState<AfterSalesRecord[]>([]);
  const [captureOpen, setCaptureOpen] = useState(false);
  const [reqTitle, setReqTitle] = useState("");
  const [reqSummary, setReqSummary] = useState("");
  const [savingReq, setSavingReq] = useState(false);
  const [verifyingReqId, setVerifyingReqId] = useState<string | null>(null);
  const sidebarTrackerRef = useRef(createRequestTracker());

  const fetchContactData = useCallback(async () => {
    if (!contact) return;

    const tracker = sidebarTrackerRef.current;
    const { token } = tracker.next();
    const supabase = createClient();
    const hasInitialTags = Boolean(initialTags && initialTags.length > 0);

    const [dealsRes, notesRes, tagsRes, allTagsRes, reqRes, recRes, compRes, asRes] =
      await Promise.all([
        supabase
          .from("deals")
          .select("*, stage:pipeline_stages(*)")
          .eq("contact_id", contact.id)
          .order("created_at", { ascending: false }),
        supabase
          .from("contact_notes")
          .select("*")
          .eq("contact_id", contact.id)
          .order("created_at", { ascending: false }),
        supabase
          .from("contact_tags")
          .select("id, tag_id, tags(*)")
          .eq("contact_id", contact.id),
        hasInitialTags
          ? Promise.resolve({ data: null })
          : supabase.from("tags").select("*").order("name"),
        apiClient.get<{ data: CustomerRequirement[] }>(`/api/requirements?contact_id=${encodeURIComponent(contact.id)}`).catch(() => ({ data: [] })),
        apiClient.get<{ data: RecoveryOpportunity[] }>(`/api/recovery`).catch(() => ({ data: [] })),
        apiClient.get<{ data: Company[] }>(`/api/companies`).catch(() => ({ data: [] })),
        apiClient.get<{ data: AfterSalesRecord[] }>(`/api/after-sales?contact_id=${encodeURIComponent(contact.id)}`).catch(() => ({ data: [] })),
      ]);

    if (!tracker.isCurrent(token)) return;

    if (dealsRes.data) setDeals(dealsRes.data);
    if (notesRes.data) setNotes(notesRes.data);
    if (allTagsRes.data) setAllTags(allTagsRes.data as Tag[]);
    if (tagsRes.data) {
      const mapped = tagsRes.data
        .filter((ct: Record<string, unknown>) => ct.tags)
        .map((ct: Record<string, unknown>) => ({
          ...(ct.tags as Tag),
          contact_tag_id: ct.id as string,
        }));
      setTags(mapped);
    }

    setRequirements(reqRes.data ?? []);
    setRecoveries((recRes.data ?? []).filter((r) => r.contact_id === contact.id && r.status !== "rejected" && r.status !== "lost"));
    setAfterSales(asRes.data ?? []);
    const companyList = compRes.data ?? [];
    const compMatch =
      companyList.find((c) => c.contacts_links?.some((l) => l.contact_id === contact.id)) ||
      companyList.find((c) => contact.company && c.name.toLowerCase() === contact.company.toLowerCase()) ||
      null;
    setMatchedCompany(compMatch);
  }, [contact, initialTags]);

  useEffect(() => {
    queueMicrotask(() => {
      void fetchContactData();
    });
  }, [fetchContactData]);

  const handleCaptureRequirement = useCallback(async () => {
    if (!contact || !reqTitle.trim()) return;
    setSavingReq(true);
    try {
      await apiClient.post("/api/requirements", {
        contact_id: contact.id,
        company_id: matchedCompany?.id ?? null,
        conversation_id: conversationId ?? null,
        title: reqTitle.trim(),
        product_category: "General",
        source_quote: reqSummary.trim() || reqTitle.trim(),
        memory_source: "customer_stated",
        channel: contact.primary_channel || "whatsapp",
        status: "waiting_for_stock",
      });
      setReqTitle("");
      setReqSummary("");
      setCaptureOpen(false);
      toast.success("Saved to Customer Intent Memory");
      await fetchContactData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save requirement");
    } finally {
      setSavingReq(false);
    }
  }, [contact, reqTitle, reqSummary, matchedCompany, conversationId, fetchContactData]);

  const handleVerifyRequirement = useCallback(async (id: string) => {
    setVerifyingReqId(id);
    try {
      await apiClient.patch(`/api/requirements/${encodeURIComponent(id)}`, {
        action: "verify",
      });
      toast.success("Requirement verified");
      await fetchContactData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to verify requirement");
    } finally {
      setVerifyingReqId(null);
    }
  }, [fetchContactData]);

  const handleToggleTag = useCallback(async (tagId: string) => {
    if (!contact || savingTags) return;
    const assignedTag = tags.find((tag) => tag.id === tagId);
    setSavingTags(true);
    try {
      if (assignedTag) await deleteContactTag(contact.id, tagId);
      else await addContactTag(contact.id, tagId);
      await fetchContactData();
    } catch (error) {
      console.error("Failed to update contact tags from inbox:", error);
      toast.error(
        error instanceof Error ? error.message : tSidebar("tagUpdateFailed"),
      );
    } finally {
      setSavingTags(false);
    }
  }, [contact, fetchContactData, savingTags, tags, tSidebar]);

  const handleCopyPhone = useCallback(async () => {
    // Copies whatever the row displays — a BSUID-only contact has no
    // phone number to copy, but its @username still identifies them.
    const handle = contact ? contactHandle(contact) : '';
    if (!handle) return;
    await navigator.clipboard.writeText(handle);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
    // Dep is the whole `contact` object (not `contact?.phone`) so the
    // React Compiler's inference agrees with the manual dep list —
    // fixes the `preserve-manual-memoization` lint error.
  }, [contact]);

  const handleAddNote = useCallback(async () => {
    if (!contact || !newNote.trim()) return;
    if (!accountId) return;
    setAddingNote(true);

    const supabase = createClient();
    const {
      data: { session },
    } = await supabase.auth.getSession();
    const user = session?.user;

    const { data, error } = await supabase
      .from("contact_notes")
      .insert({
        contact_id: contact.id,
        account_id: accountId,
        user_id: user?.id,
        note_text: newNote.trim(),
      })
      .select()
      .single();

    if (!error && data) {
      setNotes((prev) => [data, ...prev]);
      setNewNote("");
    }
    setAddingNote(false);
  }, [contact, newNote, accountId]);

  const handleQuickCreateLead = useCallback(async () => {
    if (!contact) return;
    setCreatingLead(true);
    try {
      const res = await fetch("/api/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: contact.name || contact.phone,
          company: contact.company || undefined,
          email: contact.email || undefined,
          phone: contact.phone || undefined,
          contact_id: contact.id,
          source: contact.primary_channel || "whatsapp",
          stage: "new",
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Failed to create lead");
        return;
      }
      toast.success("Lead created from conversation contact");
    } finally {
      setCreatingLead(false);
    }
  }, [contact]);

  const handleQuickCreateTask = useCallback(async () => {
    if (!contact) return;
    setCreatingTask(true);
    try {
      const res = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: `Follow up with ${contact.name || contact.phone}`,
          contact_id: contact.id,
          priority: "medium",
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Failed to create follow-up task");
        return;
      }
      toast.success("Follow-up task added to Tasks & Priorities");
    } finally {
      setCreatingTask(false);
    }
  }, [contact]);

  const handleQuickCreateDeal = useCallback(async () => {
    if (!contact || !accountId) return;
    setCreatingDeal(true);
    try {
      const supabase = createClient();
      const { data: pipeline } = await supabase
        .from("pipelines")
        .select("id")
        .limit(1)
        .maybeSingle();
      if (!pipeline?.id) {
        toast.error("No sales pipeline configured");
        return;
      }
      const { data: stage } = await supabase
        .from("pipeline_stages")
        .select("id")
        .eq("pipeline_id", pipeline.id)
        .order("position", { ascending: true })
        .limit(1)
        .maybeSingle();
      if (!stage?.id) {
        toast.error("Pipeline has no stages");
        return;
      }
      const { error } = await supabase.from("deals").insert({
        account_id: accountId,
        pipeline_id: pipeline.id,
        stage_id: stage.id,
        contact_id: contact.id,
        title: `${contact.company || contact.name || "Contact"} — New Opportunity`,
        value: 1000,
        currency: defaultCurrency || "INR",
        status: "open",
      });
      if (error) {
        toast.error(error.message || "Failed to create deal");
        return;
      }
      await fetchContactData();
      toast.success("Deal added to pipeline");
    } finally {
      setCreatingDeal(false);
    }
  }, [contact, accountId, defaultCurrency, fetchContactData]);

  if (!contact) {
    return (
      <div className="flex h-full w-60 xl:w-64 2xl:w-72 items-center justify-center border-l border-border bg-card/40">
        <p className="text-sm text-muted-foreground">{tThread("selectConversation")}</p>
      </div>
    );
  }

  const displayName = contact.name || contactHandle(contact);
  const initials = displayName.charAt(0).toUpperCase();

  return (
    <div className="flex h-full w-60 xl:w-64 2xl:w-72 flex-col border-l border-border bg-card/40">
      <ScrollArea className="flex-1">
        <div className="p-4">
          {/* Contact Info */}
          <div className="flex flex-col items-center text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-muted text-lg font-semibold text-foreground">
              {contact.avatar_url ? (
                <img
                  src={contact.avatar_url}
                  alt={displayName}
                  className="h-16 w-16 rounded-full object-cover"
                />
              ) : (
                initials
              )}
            </div>
            <h3 className="mt-3 text-sm font-semibold text-foreground">
              {displayName}
            </h3>
            {matchedCompany ? (
              <Link
                href={`/companies?companyId=${encodeURIComponent(matchedCompany.id)}`}
                className="mt-0.5 inline-flex items-center gap-1 text-xs text-primary hover:underline"
              >
                <Building2 className="h-3 w-3" />
                {matchedCompany.name}
              </Link>
            ) : contact.company ? (
              <p className="text-xs text-muted-foreground">{contact.company}</p>
            ) : null}
          </div>

          {/* Phone */}
          <div className="mt-4 space-y-2">
            <button
              onClick={handleCopyPhone}
              style={{ cursor: "pointer" }}
              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-muted"
            >
              <Phone className="h-4 w-4 text-muted-foreground" />
              <span className="flex-1 text-left">
                {contactHandle(contact)}
              </span>
              {copied ? (
                <Check className="h-3 w-3 text-primary" />
              ) : (
                <Copy className="h-3 w-3 text-muted-foreground" />
              )}
            </button>

            {contact.email && (
              <div className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-muted-foreground">
                <Mail className="h-4 w-4 text-muted-foreground" />
                <span className="truncate">{contact.email}</span>
              </div>
            )}

            <div className="flex flex-wrap gap-1 px-2">
              {contact.phone && (
                <span className="rounded border border-emerald-500/25 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300 in-data-[mode=light]:text-emerald-700">
                  WA
                </span>
              )}
              {(contact.ig_user_id || contact.ig_username) && (
                <span className="rounded border border-pink-500/25 bg-pink-500/10 px-1.5 py-0.5 text-[10px] font-medium text-pink-300 in-data-[mode=light]:text-pink-700">
                  IG {contact.ig_username ? `@${contact.ig_username}` : ""}
                </span>
              )}
              {(contact.fb_user_id || contact.fb_profile_name) && (
                <span className="rounded border border-sky-500/25 bg-sky-500/10 px-1.5 py-0.5 text-[10px] font-medium text-sky-300 in-data-[mode=light]:text-sky-700">
                  FB
                </span>
              )}
            </div>
          </div>

          {canManageContactTags && (
            <div className="mt-3 grid grid-cols-2 gap-1.5">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={creatingLead}
                onClick={() => void handleQuickCreateLead()}
                className="h-7 text-[11px] border-border bg-muted/40 hover:bg-muted"
              >
                <Target className="mr-1 h-3 w-3 text-primary" />
                Create Lead
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={creatingTask}
                onClick={() => void handleQuickCreateTask()}
                className="h-7 text-[11px] border-border bg-muted/40 hover:bg-muted"
              >
                <CheckSquare className="mr-1 h-3 w-3 text-primary" />
                Follow-Up
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={creatingDeal}
                onClick={() => void handleQuickCreateDeal()}
                className="h-7 text-[11px] border-border bg-muted/40 hover:bg-muted"
              >
                <Briefcase className="mr-1 h-3 w-3 text-primary" />
                Create Deal
              </Button>
              <Link
                href={`/contacts?contactId=${encodeURIComponent(contact.id)}`}
                className="inline-flex h-7 items-center justify-center rounded-md border border-border bg-muted/40 px-2 text-[11px] font-medium text-foreground transition-colors hover:bg-muted"
              >
                <ExternalLink className="mr-1 h-3 w-3 text-primary" />
                Profile
              </Link>
            </div>
          )}

          {/* Divider */}
          <div className="my-4 border-t border-border" />

          {/* Tags */}
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 px-1 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                <TagIcon className="h-3 w-3" />
                {tSidebar("tags")}
              </div>
              {canManageContactTags && (
                <DropdownMenu>
                  <DropdownMenuTrigger
                    disabled={savingTags}
                    style={{ cursor: savingTags ? "not-allowed" : "pointer" }}
                    className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-primary transition-colors hover:bg-primary/10 disabled:opacity-50"
                  >
                    <Plus className="h-3 w-3" />
                    {tSidebar("addTags")}
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-56 border-border bg-popover">
                    <DropdownMenuGroup>
                      <DropdownMenuLabel className="text-xs text-muted-foreground">
                        {tSidebar("availableTags")}
                      </DropdownMenuLabel>
                      {allTags.length === 0 ? (
                        <DropdownMenuItem disabled className="text-xs text-muted-foreground">
                          {tSidebar("noAvailableTags")}
                        </DropdownMenuItem>
                      ) : (
                        allTags.map((tag) => (
                          <DropdownMenuCheckboxItem
                            key={tag.id}
                            checked={tags.some((assigned) => assigned.id === tag.id)}
                            onCheckedChange={() => void handleToggleTag(tag.id)}
                            disabled={savingTags}
                            style={{ cursor: savingTags ? "default" : "pointer" }}
                            className="text-sm text-popover-foreground"
                          >
                            <span
                              className="h-2 w-2 shrink-0 rounded-full"
                              style={{ backgroundColor: tag.color }}
                            />
                            <span className="truncate">{tag.name}</span>
                          </DropdownMenuCheckboxItem>
                        ))
                      )}
                    </DropdownMenuGroup>
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </div>
            <div className="mt-2 flex flex-wrap gap-1">
              {tags.length === 0 ? (
                <p className="px-1 text-xs text-muted-foreground">{tSidebar("noTags")}</p>
              ) : (
                tags.map((tag) => (
                  <span
                    key={tag.contact_tag_id}
                    className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium"
                    style={{
                      backgroundColor: `${tag.color}20`,
                      color: tag.color,
                    }}
                  >
                    <span>{tag.name}</span>
                    {canManageContactTags && (
                      <button
                        type="button"
                        aria-label={tSidebar("removeTag", { tag: tag.name })}
                        title={tSidebar("removeTag", { tag: tag.name })}
                        onClick={() => void handleToggleTag(tag.id)}
                        disabled={savingTags}
                        style={{ cursor: savingTags ? "default" : "pointer" }}
                        className="rounded-full opacity-70 transition-opacity hover:opacity-100 disabled:opacity-40"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    )}
                  </span>
                ))
              )}
            </div>
          </div>

          {/* Divider */}
          <div className="my-4 border-t border-border" />

          {/* Active Deals */}
          <div>
            <div className="flex items-center gap-2 px-1 text-xs font-medium uppercase tracking-wider text-muted-foreground">
              <DollarSign className="h-3 w-3" />
              {tSidebar("deals")}
            </div>
            <div className="mt-2 space-y-2">
              {deals.length === 0 ? (
                <p className="px-1 text-xs text-muted-foreground">{tSidebar("noDeals")}</p>
              ) : (
                deals.map((deal) => (
                  <div
                    key={deal.id}
                    className="rounded-xl border border-border bg-muted/40 px-3 py-2"
                  >
                    <p className="text-sm font-medium text-foreground">
                      {deal.title}
                    </p>
                    <div className="mt-1 flex items-center justify-between text-xs text-muted-foreground">
                      <span>
                        {formatCurrency(deal.value, deal.currency || defaultCurrency)}
                      </span>
                      {deal.stage && (
                        <span
                          className="rounded-full px-1.5 py-0.5 text-[10px]"
                          style={{
                            backgroundColor: `${deal.stage.color}20`,
                            color: deal.stage.color,
                          }}
                        >
                          {deal.stage.name}
                        </span>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Divider */}
          <div className="my-4 border-t border-border" />

          {/* Customer Intent Memory & Requirements */}
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 px-1 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                <Brain className="h-3 w-3 text-primary" />
                Intent Memory ({requirements.length})
              </div>
              {canManageContactTags && (
                <button
                  type="button"
                  onClick={() => setCaptureOpen((o) => !o)}
                  className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-primary hover:bg-primary/10"
                >
                  <Plus className="h-3 w-3" /> Capture
                </button>
              )}
            </div>

            {captureOpen && (
              <div className="mt-2 space-y-2 rounded-xl border border-border bg-muted/40 p-2.5">
                <input
                  value={reqTitle}
                  onChange={(e) => setReqTitle(e.target.value)}
                  placeholder="Product / requirement title..."
                  className="w-full rounded-md border border-border bg-card px-2.5 py-1.5 text-xs text-foreground placeholder:text-muted-foreground outline-none focus:border-primary/50"
                />
                <input
                  value={reqSummary}
                  onChange={(e) => setReqSummary(e.target.value)}
                  placeholder="Budget, size, specs or urgency..."
                  className="w-full rounded-md border border-border bg-card px-2.5 py-1.5 text-xs text-foreground placeholder:text-muted-foreground outline-none focus:border-primary/50"
                />
                <div className="flex justify-end gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-6 px-2 text-[11px]"
                    onClick={() => setCaptureOpen(false)}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={savingReq || !reqTitle.trim()}
                    className="h-6 px-2.5 text-[11px]"
                    onClick={() => void handleCaptureRequirement()}
                  >
                    Save
                  </Button>
                </div>
              </div>
            )}

            <div className="mt-2 space-y-2">
              {requirements.length === 0 ? (
                <p className="px-1 text-xs text-muted-foreground">No saved product intents yet.</p>
              ) : (
                requirements.slice(0, 3).map((req) => (
                  <div
                    key={req.id}
                    className="rounded-xl border border-border bg-muted/40 px-3 py-2 space-y-1"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs font-medium text-foreground leading-snug">{req.title}</p>
                      <span className="shrink-0 rounded-full border border-border bg-card px-1.5 py-0.5 text-[9px] capitalize text-muted-foreground">
                        {req.status.replace(/_/g, " ")}
                      </span>
                    </div>
                    <p className="text-[11px] text-muted-foreground line-clamp-2">
                      {req.source_quote || Object.entries(req.requested_specs ?? {}).map(([k, v]) => `${k}: ${v}`).join(" · ") || req.product_category}
                    </p>
                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <span className="text-[10px] text-amber-300/90 in-data-[mode=light]:text-amber-700">
                        {SOURCE_SHORT_LABEL[req.memory_source]}
                      </span>
                      {canManageContactTags && !req.verified_at && (
                        <button
                          type="button"
                          disabled={verifyingReqId === req.id}
                          onClick={() => void handleVerifyRequirement(req.id)}
                          className="inline-flex items-center gap-0.5 text-[10px] font-medium text-emerald-400 in-data-[mode=light]:text-emerald-700 hover:underline"
                        >
                          <ShieldCheck className="h-2.5 w-2.5" />
                          Verify
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
              {requirements.length > 0 && (
                <Link
                  href={`/requirements?contactId=${encodeURIComponent(contact.id)}`}
                  className="block px-1 text-[11px] font-medium text-primary hover:underline"
                >
                  Open Intent Memory →
                </Link>
              )}
            </div>
          </div>

          {/* Recovery Matches */}
          {recoveries.length > 0 && (
            <>
              <div className="my-4 border-t border-border" />
              <div>
                <div className="flex items-center gap-1.5 px-1 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  <Sparkles className="h-3 w-3 text-emerald-400 in-data-[mode=light]:text-emerald-600" />
                  Recovery Matches ({recoveries.length})
                </div>
                <div className="mt-2 space-y-2">
                  {recoveries.slice(0, 2).map((opp) => (
                    <div
                      key={opp.id}
                      className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-xs font-medium text-emerald-200 in-data-[mode=light]:text-emerald-800 truncate">
                          {opp.product?.name ?? "Matched Product"}
                        </span>
                        <span className="shrink-0 rounded-full border border-emerald-400/30 bg-emerald-500/20 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-emerald-300 in-data-[mode=light]:text-emerald-800">
                          {opp.match_type.replace(/_/g, " ")}
                        </span>
                      </div>
                      <p className="text-[11px] text-muted-foreground line-clamp-2">{opp.match_reason}</p>
                      <div className="flex items-center justify-between gap-2 pt-0.5">
                        {onUseRecoveryDraft && opp.prepared_message && (
                          <button
                            type="button"
                            onClick={() => onUseRecoveryDraft(opp.prepared_message!)}
                            className="text-[11px] font-medium text-emerald-300 in-data-[mode=light]:text-emerald-700 hover:underline"
                          >
                            Insert Draft
                          </button>
                        )}
                        <Link
                          href={`/recovery?oppId=${encodeURIComponent(opp.id)}`}
                          className="text-[11px] font-medium text-foreground hover:underline ml-auto"
                        >
                          Manage →
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          {/* After-Sales Summary */}
          {afterSales.length > 0 && (
            <>
              <div className="my-4 border-t border-border" />
              <div>
                <div className="flex items-center justify-between px-1">
                  <span className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    <Wrench className="h-3 w-3 text-sky-400 in-data-[mode=light]:text-sky-600" />
                    After-Sales ({afterSales.length})
                  </span>
                  <Link href="/after-sales" className="text-[11px] text-primary hover:underline">
                    View
                  </Link>
                </div>
                <div className="mt-2 space-y-1.5">
                  {afterSales.slice(0, 2).map((rec) => (
                    <div key={rec.id} className="rounded-xl border border-border bg-muted/40 px-3 py-1.5">
                      <p className="text-xs font-medium text-foreground truncate">{rec.title}</p>
                      <p className="text-[10px] capitalize text-muted-foreground">
                        {rec.record_type.replace(/_/g, " ")} · {rec.status.replace(/_/g, " ")}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          {/* Divider */}
          <div className="my-4 border-t border-border" />

          {/* Notes */}
          <div>
            <div className="flex items-center gap-2 px-1 text-xs font-medium uppercase tracking-wider text-muted-foreground">
              <StickyNote className="h-3 w-3" />
              {tSidebar("notes")}
            </div>
            <div className="mt-2">
              <div className="flex gap-2">
                <textarea
                  value={newNote}
                  onChange={(e) => setNewNote(e.target.value)}
                  placeholder={tSidebar("addNotePlaceholder")}
                  rows={2}
                  className="flex-1 resize-none rounded-lg border border-border bg-card px-3 py-2 text-xs text-foreground placeholder-muted-foreground outline-none focus:border-primary/50"
                />
                <Button
                  size="sm"
                  aria-label="Add note"
                  className="h-auto bg-primary px-2 hover:bg-primary/90"
                  onClick={handleAddNote}
                  disabled={!newNote.trim() || addingNote}
                >
                  <Plus className="h-3 w-3" />
                </Button>
              </div>

              <div className="mt-2 space-y-2">
                {notes.map((note) => (
                  <div
                    key={note.id}
                    className="rounded-xl border border-border bg-muted/40 px-3 py-2"
                  >
                    <p className="whitespace-pre-wrap text-xs text-muted-foreground">
                      {note.note_text}
                    </p>
                    <p className="mt-1 text-[10px] text-muted-foreground">
                      {format(new Date(note.created_at), "PP HH:mm", { locale: dateLocale })}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </ScrollArea>
    </div>
  );
}
