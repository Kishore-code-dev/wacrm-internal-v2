"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  Workflow,
  Plus,
  Trash2,
  Pencil,
  Loader2,
  MessageSquare,
  PlayCircle,
  PauseCircle,
  Archive,
  HelpCircle,
  UserPlus,
  FileText,
  Play,
  Search,
  CheckCircle2,
  AlertTriangle,
} from "lucide-react";

import { useTranslations } from "next-intl";
import { useCan } from "@/hooks/use-can";
import { isLocalDataProvider } from "@/lib/data-provider";
import {
  deleteLocalTableRows,
  listLocalTableRows,
  upsertLocalTableRow,
} from "@/lib/supabase/client";
import {
  simulateFlowExecution,
  type SimulationExecutionResult,
} from "@/lib/data-provider/local-modules";
import { DUMMY_ACCOUNT_ID, DUMMY_USER_ID } from "@/lib/supabase/dummy-store";
import { Button } from "@/components/ui/button";
import { AsyncErrorBanner } from "@/components/ui/async-state";
import { GatedButton } from "@/components/ui/gated-button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export interface FlowRow {
  id: string;
  name: string;
  description: string | null;
  status: "draft" | "active" | "archived";
  trigger_type: "keyword" | "first_inbound_message" | "manual";
  trigger_config: { keywords?: string[] } | Record<string, unknown>;
  execution_count: number;
  last_executed_at: string | null;
  created_at: string;
  updated_at: string;
}

const STATUS_LABELS = (
  t: ReturnType<typeof useTranslations>
): Record<FlowRow["status"], string> => ({
  draft: t("statusDraft"),
  active: t("statusActive"),
  archived: t("statusArchived"),
});

const STATUS_COLORS: Record<FlowRow["status"], string> = {
  draft: "border-border bg-muted text-muted-foreground",
  active:
    "border-emerald-600/40 bg-emerald-500/10 text-emerald-300 in-data-[mode=light]:text-emerald-700",
  archived: "border-border bg-muted/50 text-muted-foreground",
};

export interface TemplateSummary {
  slug: string;
  name: string;
  description: string;
  icon: "MessageSquare" | "HelpCircle" | "UserPlus";
  trigger_type: string;
  node_count: number;
}

const TEMPLATE_ICONS = {
  MessageSquare,
  HelpCircle,
  UserPlus,
} as const;

interface FlowsClientProps {
  initialFlows?: FlowRow[];
  initialTemplates?: TemplateSummary[];
  initialLoaded?: boolean;
}

export function FlowsClient({
  initialFlows = [],
  initialTemplates = [],
  initialLoaded = false,
}: FlowsClientProps) {
  const router = useRouter();
  const canCreate = useCan("send-messages");
  const t = useTranslations("Flows.list");
  const tGate = useTranslations("GatedButton");
  const [flows, setFlows] = useState<FlowRow[]>(initialFlows);
  const [loading, setLoading] = useState(!initialLoaded);
  const [error, setError] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [creating, setCreating] = useState(false);
  const [templates, setTemplates] = useState<TemplateSummary[]>(initialTemplates);
  const [pendingDelete, setPendingDelete] = useState<FlowRow | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "draft" | "archived">("all");
  const [simResult, setSimResult] = useState<SimulationExecutionResult | null>(null);
  const [simRunningId, setSimRunningId] = useState<string | null>(null);
  const skipInitialFetchRef = useRef(initialLoaded && !isLocalDataProvider());

  const loadFlows = useCallback(async () => {
    setError(null);
    setLoading(true);
    try {
      if (isLocalDataProvider()) {
        const [localFlows, tmplRes] = await Promise.all([
          listLocalTableRows<FlowRow>("flows"),
          fetch("/api/flows/templates").catch(() => null),
        ]);
        localFlows.sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
        setFlows(localFlows);
        if (tmplRes?.ok) {
          const tmplJson = (await tmplRes.json()) as { templates: TemplateSummary[] };
          setTemplates(tmplJson.templates ?? []);
        }
        return;
      }

      const [flowsRes, tmplRes] = await Promise.all([
        fetch("/api/flows"),
        fetch("/api/flows/templates"),
      ]);
      if (!flowsRes.ok) {
        throw new Error(`Failed to load flows: ${flowsRes.status}`);
      }
      const flowsJson = (await flowsRes.json()) as { flows: FlowRow[] };
      setFlows(flowsJson.flows ?? []);
      if (tmplRes.ok) {
        const tmplJson = (await tmplRes.json()) as {
          templates: TemplateSummary[];
        };
        setTemplates(tmplJson.templates ?? []);
      }
    } catch (err) {
      console.error(err);
      const msg = err instanceof Error ? err.message : t("loadError");
      setError(msg);
      toast.error(t("loadError"));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    if (skipInitialFetchRef.current) {
      skipInitialFetchRef.current = false;
      return;
    }
    const timer = window.setTimeout(() => {
      void loadFlows();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadFlows]);

  async function handleCreate() {
    if (!newName.trim()) return;
    setCreating(true);
    try {
      if (isLocalDataProvider()) {
        const now = new Date().toISOString();
        const flowId = `flow-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
        const createdFlow: FlowRow = {
          id: flowId,
          name: newName.trim(),
          description: null,
          status: "draft",
          trigger_type: "keyword",
          trigger_config: { keywords: [] },
          execution_count: 0,
          last_executed_at: null,
          created_at: now,
          updated_at: now,
        };
        await upsertLocalTableRow("flows", {
          ...createdFlow,
          account_id: DUMMY_ACCOUNT_ID,
          user_id: DUMMY_USER_ID,
          entry_node_id: "start",
          fallback_policy: null,
        });
        await upsertLocalTableRow("flow_nodes", {
          id: `fnode-${Date.now().toString(36)}`,
          flow_id: flowId,
          node_key: "start",
          node_type: "start",
          config: { next_node_key: "" },
          position_x: 120,
          position_y: 120,
          created_at: now,
          updated_at: now,
        });
        setCreateOpen(false);
        setNewName("");
        router.push(`/flows/${flowId}`);
        return;
      }

      const res = await fetch("/api/flows", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newName.trim(),
          trigger_type: "keyword",
          trigger_config: { keywords: [] },
        }),
      });
      if (!res.ok) throw new Error(`Create failed: ${res.status}`);
      const json = (await res.json()) as { flow: FlowRow };
      setCreateOpen(false);
      setNewName("");
      router.push(`/flows/${json.flow.id}`);
    } catch (err) {
      console.error(err);
      toast.error(t("createError"));
    } finally {
      setCreating(false);
    }
  }

  async function handleUseTemplate(slug: string) {
    setCreating(true);
    try {
      const res = await fetch("/api/flows", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ template_slug: slug }),
      });
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        throw new Error(json.error ?? t("cloneFailedStatus", { status: res.status }));
      }
      const json = (await res.json()) as { flow: FlowRow };
      if (isLocalDataProvider()) {
        const detailRes = await fetch(`/api/flows/${json.flow.id}`).catch(() => null);
        if (detailRes?.ok) {
          const detail = (await detailRes.json()) as {
            flow: Record<string, unknown>;
            nodes?: Array<Record<string, unknown>>;
          };
          await upsertLocalTableRow("flows", detail.flow);
          for (const n of detail.nodes ?? []) {
            await upsertLocalTableRow("flow_nodes", n);
          }
        } else {
          await upsertLocalTableRow("flows", json.flow as unknown as Record<string, unknown>);
        }
      }
      setCreateOpen(false);
      router.push(`/flows/${json.flow.id}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : t("cloneError");
      toast.error(msg);
    } finally {
      setCreating(false);
    }
  }

  async function confirmDelete() {
    if (!pendingDelete || deleting) return;
    setDeleting(true);
    try {
      if (isLocalDataProvider()) {
        await deleteLocalTableRows("flows", (r) => r.id === pendingDelete.id);
        await deleteLocalTableRows("flow_nodes", (r) => r.flow_id === pendingDelete.id);
        void fetch(`/api/flows/${pendingDelete.id}`, { method: "DELETE" }).catch(() => {});
        setFlows((prev) => prev.filter((f) => f.id !== pendingDelete.id));
        toast.success(t("deleteSuccess"));
        setPendingDelete(null);
        return;
      }
      const res = await fetch(`/api/flows/${pendingDelete.id}`, { method: "DELETE" });
      if (!res.ok) throw new Error(`Delete failed: ${res.status}`);
      setFlows((prev) => prev.filter((f) => f.id !== pendingDelete.id));
      toast.success(t("deleteSuccess"));
      setPendingDelete(null);
    } catch (err) {
      console.error(err);
      toast.error(t("deleteError"));
    } finally {
      setDeleting(false);
    }
  }

  async function handleTestRun(flow: FlowRow) {
    setSimRunningId(flow.id);
    try {
      const result = await simulateFlowExecution({ flowId: flow.id });
      setSimResult(result);
      if (isLocalDataProvider()) {
        const refreshed = await listLocalTableRows<FlowRow>("flows");
        refreshed.sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
        setFlows(refreshed);
      }
      if (result.ok) {
        toast.success(`Simulated flow "${flow.name}"`);
      } else {
        toast.error(result.warnings[0] ?? "Flow simulation completed with warnings");
      }
    } finally {
      setSimRunningId(null);
    }
  }

  const filteredFlows = flows.filter((flow) => {
    if (statusFilter !== "all" && flow.status !== statusFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      flow.name.toLowerCase().includes(q) ||
      (flow.description ?? "").toLowerCase().includes(q) ||
      flow.trigger_type.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6 p-1 sm:p-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold text-foreground">{t("title")}</h1>
            <span className="inline-flex items-center rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-300 in-data-[mode=light]:text-amber-700">
              {t("beta")}
            </span>
            {isLocalDataProvider() && (
              <Badge variant="outline" className="border-amber-500/40 bg-amber-500/10 text-[11px] text-amber-300 in-data-[mode=light]:text-amber-700">
                Simulated Local Mode
              </Badge>
            )}
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            {t("description")}
          </p>
        </div>
        <GatedButton
          canAct={canCreate}
          gateReason={tGate("reasons.createFlows")}
          onClick={() => setCreateOpen(true)}
        >
          <Plus className="h-4 w-4" />
          {t("newFlow")}
        </GatedButton>
      </header>

      {error && <AsyncErrorBanner message={error} onRetry={() => void loadFlows()} />}

      {!loading && flows.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative w-full sm:min-w-[220px] sm:flex-1 sm:max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search flows..."
              className="pl-9 bg-muted/60"
            />
          </div>
          <div className="flex flex-wrap items-center gap-1 rounded-lg border border-border bg-card p-1">
            {(["all", "active", "draft", "archived"] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setStatusFilter(tab)}
                className={cn(
                  "rounded-md px-3 py-1 text-xs font-medium capitalize transition-colors",
                  statusFilter === tab
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 3 }).map((_, idx) => (
            <div
              key={idx}
              className="rounded-2xl border border-border bg-card p-4 space-y-3"
            >
              <div className="h-4 w-36 animate-pulse rounded bg-muted" />
              <div className="h-3 w-full animate-pulse rounded bg-muted" />
              <div className="h-3 w-24 animate-pulse rounded bg-muted" />
            </div>
          ))}
        </div>
      ) : flows.length === 0 ? (
        <EmptyState
          onCreate={() => setCreateOpen(true)}
          canCreate={canCreate}
          t={t}
        />
      ) : filteredFlows.length === 0 ? (
        <div className="flex h-36 flex-col items-center justify-center rounded-xl border border-dashed border-border bg-card/40 text-center">
          <p className="text-sm font-medium text-foreground">No matching flows</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Clear your search or switch status filter to see all flows.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredFlows.map((flow) => (
            <FlowCard
              key={flow.id}
              flow={flow}
              onEdit={() => router.push(`/flows/${flow.id}`)}
              onTest={() => void handleTestRun(flow)}
              testing={simRunningId === flow.id}
              onDelete={() => setPendingDelete(flow)}
              t={t}
            />
          ))}
        </div>
      )}

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-4xl bg-popover text-popover-foreground">
          <DialogHeader>
            <DialogTitle>{t("createTitle")}</DialogTitle>
            <DialogDescription className="text-muted-foreground">
              {t("createDesc")}
            </DialogDescription>
          </DialogHeader>

          {templates.length > 0 && (
            <div className="space-y-3">
              <p className="text-xs uppercase tracking-wide text-muted-foreground">
                {t("startTemplate")}
              </p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {templates.map((template) => {
                  const Icon = TEMPLATE_ICONS[template.icon] ?? FileText;
                  return (
                    <button
                      key={template.slug}
                      type="button"
                      onClick={() => handleUseTemplate(template.slug)}
                      disabled={creating}
                      className="flex flex-col gap-2.5 rounded-lg border border-border bg-background p-4 text-left transition-colors hover:border-primary/40 hover:bg-muted disabled:opacity-50"
                    >
                      <Icon className="h-5 w-5 text-primary" />
                      <span className="text-sm font-semibold text-popover-foreground">
                        {template.name}
                      </span>
                      <span className="text-xs leading-relaxed text-muted-foreground">
                        {template.description}
                      </span>
                      <span className="mt-auto border-t border-border pt-2 text-[11px] text-muted-foreground">
                        {t("nodeCount", { count: template.node_count })}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="space-y-2 border-t border-border pt-4">
            <p className="text-xs uppercase tracking-wide text-muted-foreground">
              {t("startBlank")}
            </p>
            <Input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder={t("placeholderName")}
              className="bg-muted"
              onKeyDown={(e) => {
                if (e.key === "Enter") handleCreate();
              }}
            />
          </div>

          <DialogFooter>
            <Button
              variant="ghost"
              onClick={() => setCreateOpen(false)}
              disabled={creating}
            >
              {t("cancel")}
            </Button>
            <Button onClick={handleCreate} disabled={!newName.trim() || creating}>
              {creating && <Loader2 className="h-4 w-4 animate-spin" />}
              {t("createBlank")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={!!pendingDelete}
        onOpenChange={(open) => !open && setPendingDelete(null)}
      >
        <DialogContent className="sm:max-w-sm bg-popover text-popover-foreground">
          <DialogHeader>
            <DialogTitle>{t("delete")}</DialogTitle>
            <DialogDescription className="text-muted-foreground">
              {pendingDelete
                ? t("deleteConfirm", { name: pendingDelete.name })
                : ""}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="ghost"
              onClick={() => setPendingDelete(null)}
              disabled={deleting}
            >
              {t("cancel")}
            </Button>
            <Button
              variant="destructive"
              onClick={() => void confirmDelete()}
              disabled={deleting}
            >
              {deleting && <Loader2 className="h-4 w-4 animate-spin" />}
              {t("delete")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={!!simResult} onOpenChange={(v) => !v && setSimResult(null)}>
        <DialogContent className="sm:max-w-lg bg-popover text-popover-foreground">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {simResult?.ok ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-400" />
              ) : (
                <AlertTriangle className="h-4 w-4 text-amber-400" />
              )}
              Simulated Flow Run · {simResult?.targetName}
            </DialogTitle>
            <DialogDescription className="text-muted-foreground">
              Simulated path traversal across your saved flow nodes (no live messages dispatched).
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-72 space-y-2 overflow-y-auto py-1">
            {simResult?.steps.map((s) => (
              <div
                key={s.step}
                className="flex items-start gap-2.5 rounded-lg border border-border bg-muted/40 p-2.5 text-xs"
              >
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/15 font-mono text-[11px] font-semibold text-primary">
                  {s.step}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="font-medium text-foreground">
                    {s.nodeKey} <span className="text-muted-foreground">({s.nodeType})</span>
                  </div>
                  <div className="mt-0.5 text-muted-foreground">{s.summary}</div>
                </div>
              </div>
            ))}
            {simResult?.warnings.map((w, idx) => (
              <p key={idx} className="rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-300">
                {w}
              </p>
            ))}
          </div>
          <DialogFooter>
            <Button onClick={() => setSimResult(null)}>Done</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function EmptyState({
  onCreate,
  canCreate,
  t,
}: {
  onCreate: () => void;
  canCreate: boolean;
  t: ReturnType<typeof useTranslations>;
}) {
  const tGate = useTranslations("GatedButton");
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border bg-card/50 px-6 py-16 text-center">
      <div className="flex h-14 w-14 items-center justify-center rounded-full bg-muted">
        <Workflow className="h-6 w-6 text-muted-foreground" />
      </div>
      <h2 className="mt-4 text-base font-medium text-foreground">
        {t("emptyTitle")}
      </h2>
      <p className="mt-1 max-w-md text-sm text-muted-foreground">
        {t("emptyDesc")}
      </p>
      <GatedButton
        canAct={canCreate}
        gateReason={tGate("reasons.createFlows")}
        onClick={onCreate}
        className="mt-5"
      >
        <Plus className="h-4 w-4" />
        {t("createFirst")}
      </GatedButton>
    </div>
  );
}

function FlowCard({
  flow,
  onEdit,
  onTest,
  testing,
  onDelete,
  t,
}: {
  flow: FlowRow;
  onEdit: () => void;
  onTest: () => void;
  testing?: boolean;
  onDelete: () => void;
  t: ReturnType<typeof useTranslations>;
}) {
  const triggerSummary = describeTrigger(flow, t);
  const StatusIcon =
    flow.status === "active"
      ? PlayCircle
      : flow.status === "archived"
        ? Archive
        : PauseCircle;
  return (
    <div className="flex flex-col rounded-lg border border-border bg-card p-4 transition-colors hover:border-border">
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <Workflow className="h-4 w-4 shrink-0 text-primary" />
          <h3 className="truncate text-sm font-semibold text-foreground">
            {flow.name}
          </h3>
        </div>
        <Badge
          variant="outline"
          className={cn(
            "shrink-0 gap-1 text-[10px]",
            STATUS_COLORS[flow.status]
          )}
        >
          <StatusIcon className="h-3 w-3" />
          {STATUS_LABELS(t)[flow.status]}
        </Badge>
      </div>

      <p className="mt-2 line-clamp-2 text-xs text-muted-foreground">
        {flow.description || triggerSummary}
      </p>

      <div className="mt-4 flex items-center gap-3 text-[11px] text-muted-foreground">
        <span className="inline-flex items-center gap-1">
          <MessageSquare className="h-3 w-3" />
          {t("runCount", { count: flow.execution_count })}
        </span>
      </div>

      <div className="mt-4 flex items-center justify-end gap-2 border-t border-border pt-3">
        <Button variant="outline" size="sm" onClick={onTest} disabled={testing}>
          {testing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
          Test Run
        </Button>
        <Button variant="ghost" size="sm" onClick={onEdit}>
          <Pencil className="h-3.5 w-3.5" />
          {t("edit")}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={onDelete}
          className="text-red-400 in-data-[mode=light]:text-red-600 hover:bg-red-500/10 hover:text-red-300 in-data-[mode=light]:hover:text-red-700"
        >
          <Trash2 className="h-3.5 w-3.5" />
          {t("delete")}
        </Button>
      </div>
    </div>
  );
}

function describeTrigger(
  flow: FlowRow,
  t: ReturnType<typeof useTranslations>
): string {
  if (flow.trigger_type === "keyword") {
    const keywords = Array.isArray(flow.trigger_config.keywords)
      ? (flow.trigger_config.keywords as string[])
      : [];
    if (keywords.length === 0) return t("triggerKeywordNone");
    return t("triggerKeyword", { keywords: keywords.join(", ") });
  }
  if (flow.trigger_type === "first_inbound_message") {
    return t("triggerFirstInbound");
  }
  return t("triggerManual");
}
