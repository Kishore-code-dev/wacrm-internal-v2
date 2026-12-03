'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { apiClient } from '@/lib/api/client';
import { AsyncErrorBanner } from '@/components/ui/async-state';
import {
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Flame,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  UserPlus,
  Wrench,
  XCircle,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { useAuth } from '@/hooks/use-auth';
import type { PriorityItem } from '@/types';

export default function PrioritiesPage() {
  const { user, canApproveWorkflows, canSendMessages } = useAuth();
  const [items, setItems] = useState<PriorityItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [mineOnly, setMineOnly] = useState(false);
  const [actingId, setActingId] = useState<string | null>(null);

  const loadPriorities = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const json = await apiClient.get<{ items: PriorityItem[] }>(
        `/api/priorities?mine=${mineOnly ? 'true' : 'false'}`
      );
      setItems(json.items ?? []);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Failed to load priorities');
    } finally {
      setLoading(false);
    }
  }, [mineOnly]);

  useEffect(() => {
    const id = setTimeout(() => {
      void loadPriorities();
    }, 0);
    return () => clearTimeout(id);
  }, [loadPriorities]);

  async function handleAction(item: PriorityItem, action: string) {
    setActingId(item.id);
    try {
      if (item.entity_type === 'task') {
        const res = await fetch(`/api/tasks/${item.entity_id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          toast.error(json.error || 'Task action failed');
          return;
        }
        toast.success(`Task ${action}d`);
      } else if (item.entity_type === 'lead' && action === 'claim') {
        const res = await fetch(`/api/leads/${item.entity_id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ assigned_to: user?.id, stage: 'assigned' }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          toast.error(json.error || 'Lead assignment failed');
          return;
        }
        toast.success('Lead assigned to you');
      } else if (item.entity_type === 'campaign') {
        const res = await fetch(`/api/channels/campaigns/${item.entity_id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          toast.error(json.error || 'Campaign approval failed');
          return;
        }
        toast.success(`Campaign ${action}d`);
      } else if (item.entity_type === 'ai_recommendation') {
        const res = await fetch(`/api/ai/recommendations/${item.entity_id}/action`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          toast.error(json.error || 'Recommendation action failed');
          return;
        }
        toast.success(`Recommendation ${action}d`);
      } else if (item.entity_type === 'recovery_opportunity') {
        await apiClient.patch(`/api/recovery/${encodeURIComponent(item.entity_id)}`, { action });
        toast.success('Recovery opportunity approved');
      } else if (item.entity_type === 'after_sales') {
        await apiClient.patch(`/api/after-sales/${encodeURIComponent(item.entity_id)}`, { action });
        toast.success('After-sales case resolved');
      }
      await loadPriorities();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Action failed');
    } finally {
      setActingId(null);
    }
  }

  return (
    <div className="space-y-6 text-foreground">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-amber-400/35 bg-amber-500/20">
            <Flame className="h-5 w-5 text-amber-300 in-data-[mode=light]:text-amber-600" />
          </div>
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-foreground">
              Today&apos;s Priorities
            </h2>
            <p className="text-sm text-muted-foreground">
              Ranked daily execution queue across replies, leads, overdue tasks, and approvals.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-xl border border-border bg-muted/50 p-1">
            <button
              type="button"
              onClick={() => setMineOnly(false)}
              className={`rounded-lg px-3 py-1 text-xs font-medium transition-colors ${
                !mineOnly
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              All Priorities
            </button>
            <button
              type="button"
              onClick={() => setMineOnly(true)}
              className={`rounded-lg px-3 py-1 text-xs font-medium transition-colors ${
                mineOnly
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Assigned / Unclaimed
            </button>
          </div>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => void loadPriorities()}
            className="h-9 rounded-xl border border-border bg-card text-foreground hover:bg-muted"
          >
            <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </div>
      </div>

      {loadError && (
        <AsyncErrorBanner message={loadError} onRetry={() => void loadPriorities()} />
      )}

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="h-20 animate-pulse rounded-2xl border border-border bg-muted/60"
            />
          ))}
        </div>
      ) : items.length === 0 ? (
        <Card className="rounded-3xl border border-border bg-card p-10 text-center text-foreground backdrop-blur-xl">
          <CardContent className="p-0 space-y-2">
            <Sparkles className="mx-auto h-8 w-8 text-emerald-400 in-data-[mode=light]:text-emerald-600" />
            <p className="text-lg font-semibold">All caught up for today</p>
            <p className="text-sm text-muted-foreground">
              No unread replies, overdue follow-ups, unassigned leads, or pending approvals remain.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {items.map((item) => {
            const busy = actingId === item.id;
            return (
              <Card
                key={item.id}
                className="rounded-2xl border border-border bg-card p-4 text-foreground backdrop-blur-xl transition-colors hover:bg-muted/30"
              >
                <CardContent className="flex flex-col gap-3 p-0 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
                          item.urgency === 'critical'
                            ? 'border border-rose-400/40 bg-rose-500/20 text-rose-200 in-data-[mode=light]:text-rose-700'
                            : item.urgency === 'high'
                              ? 'border border-amber-400/40 bg-amber-500/20 text-amber-200 in-data-[mode=light]:text-amber-700'
                              : 'border border-sky-400/35 bg-sky-500/20 text-sky-200 in-data-[mode=light]:text-sky-700'
                        }`}
                      >
                        {item.urgency}
                      </span>
                      <span className="rounded-full border border-border bg-muted/60 px-2 py-0.5 text-[10px] uppercase tracking-wider text-muted-foreground">
                        {item.kind.replace(/_/g, ' ')}
                      </span>
                    </div>
                    <p className="truncate text-base font-semibold text-foreground">{item.title}</p>
                    <p className="truncate text-xs text-muted-foreground">{item.subtitle}</p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {item.entity_type === 'task' && canSendMessages && (
                      <>
                        <Button
                          type="button"
                          size="sm"
                          disabled={busy}
                          onClick={() => void handleAction(item, 'complete')}
                          className="h-8 rounded-xl border border-emerald-400/35 bg-emerald-500/20 text-xs text-emerald-100 in-data-[mode=light]:text-emerald-800 hover:bg-emerald-500/30"
                        >
                          {busy ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="mr-1 h-3.5 w-3.5" />}
                          Complete
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={busy}
                          onClick={() => void handleAction(item, 'snooze')}
                          className="h-8 rounded-xl border border-border bg-muted/50 text-xs text-foreground hover:bg-muted"
                        >
                          <Clock className="mr-1 h-3.5 w-3.5" />
                          Snooze 24h
                        </Button>
                      </>
                    )}

                    {item.entity_type === 'lead' && !item.assigned_to && canSendMessages && (
                      <Button
                        type="button"
                        size="sm"
                        disabled={busy}
                        onClick={() => void handleAction(item, 'claim')}
                        className="h-8 rounded-xl border border-sky-400/35 bg-sky-500/20 text-xs text-sky-100 in-data-[mode=light]:text-sky-800 hover:bg-sky-500/30"
                      >
                        <UserPlus className="mr-1 h-3.5 w-3.5" />
                        Assign to Me
                      </Button>
                    )}

                    {(item.entity_type === 'campaign' || item.entity_type === 'ai_recommendation') &&
                      canApproveWorkflows && (
                        <>
                          <Button
                            type="button"
                            size="sm"
                            disabled={busy}
                            onClick={() => void handleAction(item, 'approve')}
                            className="h-8 rounded-xl border border-emerald-400/35 bg-emerald-500/20 text-xs text-emerald-100 in-data-[mode=light]:text-emerald-800 hover:bg-emerald-500/30"
                          >
                            <ShieldCheck className="mr-1 h-3.5 w-3.5" />
                            Approve
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            disabled={busy}
                            onClick={() => void handleAction(item, 'reject')}
                            className="h-8 rounded-xl border border-rose-400/30 bg-rose-500/15 text-xs text-rose-200 in-data-[mode=light]:text-rose-700 hover:bg-rose-500/25"
                          >
                            <XCircle className="mr-1 h-3.5 w-3.5" />
                            Reject
                          </Button>
                        </>
                      )}

                    {item.entity_type === 'recovery_opportunity' && canSendMessages && (
                      <Button
                        type="button"
                        size="sm"
                        disabled={busy}
                        onClick={() => void handleAction(item, 'approve')}
                        className="h-8 rounded-xl border border-emerald-400/35 bg-emerald-500/20 text-xs text-emerald-100 in-data-[mode=light]:text-emerald-800 hover:bg-emerald-500/30 whitespace-nowrap"
                      >
                        <Sparkles className="mr-1 h-3.5 w-3.5" />
                        Approve Recovery
                      </Button>
                    )}

                    {item.entity_type === 'after_sales' && canSendMessages && (
                      <Button
                        type="button"
                        size="sm"
                        disabled={busy}
                        onClick={() => void handleAction(item, 'resolve')}
                        className="h-8 rounded-xl border border-sky-400/35 bg-sky-500/20 text-xs text-sky-100 in-data-[mode=light]:text-sky-800 hover:bg-sky-500/30 whitespace-nowrap"
                      >
                        <Wrench className="mr-1 h-3.5 w-3.5" />
                        Resolve Case
                      </Button>
                    )}

                    <Link
                      href={item.href}
                      className="inline-flex h-8 items-center gap-1 rounded-xl border border-border bg-muted/60 px-3 text-xs font-medium text-foreground hover:bg-muted whitespace-nowrap"
                    >
                      Open
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </Link>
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
