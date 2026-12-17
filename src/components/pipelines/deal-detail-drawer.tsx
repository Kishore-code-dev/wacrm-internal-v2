'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import { formatCurrency } from '@/lib/currency';
import { useAuth } from '@/hooks/use-auth';
import type { CrmTask, Deal, DealStatus, PipelineStage } from '@/types';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import {
  Calendar,
  Check,
  CheckCircle2,
  ExternalLink,
  Loader2,
  MessageSquare,
  Pencil,
  Plus,
  Sparkles,
  X,
} from 'lucide-react';

interface DealDetailDrawerProps {
  deal: Deal | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  stages: PipelineStage[];
  onEditFull: (deal: Deal) => void;
  onChanged: () => void;
}

export function DealDetailDrawer({
  deal,
  open,
  onOpenChange,
  stages,
  onEditFull,
  onChanged,
}: DealDetailDrawerProps) {
  const supabase = createClient();
  const { defaultCurrency, canSendMessages } = useAuth();

  const [tasks, setTasks] = useState<CrmTask[]>([]);
  const [loadingTasks, setLoadingTasks] = useState(false);
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [creatingTask, setCreatingTask] = useState(false);
  const [updatingStage, setUpdatingStage] = useState(false);

  const [copilotLoading, setCopilotLoading] = useState(false);
  const [copilotText, setCopilotText] = useState<string | null>(null);
  const [copilotError, setCopilotError] = useState<string | null>(null);

  const loadTasks = useCallback(async () => {
    if (!deal) return;
    setLoadingTasks(true);
    try {
      const res = await fetch(`/api/tasks?deal_id=${encodeURIComponent(deal.id)}`);
      if (res.ok) {
        const json = await res.json().catch(() => ({}));
        setTasks((json.data as CrmTask[]) ?? []);
      }
    } finally {
      setLoadingTasks(false);
    }
  }, [deal]);

  useEffect(() => {
    if (!open || !deal) return;
    const id = setTimeout(() => {
      setCopilotText(null);
      setCopilotError(null);
      void loadTasks();
    }, 0);
    return () => clearTimeout(id);
  }, [open, deal, loadTasks]);

  if (!deal) return null;

  const currentStage = stages.find((s) => s.id === deal.stage_id);

  async function handleStageChange(nextStageId: string) {
    if (!deal || !canSendMessages) return;
    setUpdatingStage(true);
    const { error } = await supabase
      .from('deals')
      .update({ stage_id: nextStageId })
      .eq('id', deal.id);
    setUpdatingStage(false);
    if (error) {
      toast.error('Failed to change stage');
      return;
    }
    toast.success('Deal stage updated');
    onChanged();
  }

  async function handleStatusChange(status: DealStatus) {
    if (!deal || !canSendMessages) return;
    setUpdatingStage(true);
    const { error } = await supabase
      .from('deals')
      .update({ status })
      .eq('id', deal.id);
    setUpdatingStage(false);
    if (error) {
      toast.error('Failed to update deal status');
      return;
    }
    toast.success(`Deal marked as ${status}`);
    onChanged();
  }

  async function handleCreateTask() {
    if (!deal || !newTaskTitle.trim()) return;
    setCreatingTask(true);
    try {
      const res = await fetch('/api/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: newTaskTitle.trim(),
          deal_id: deal.id,
          contact_id: deal.contact_id ?? undefined,
          priority: 'high',
        }),
      });
      if (res.ok) {
        setNewTaskTitle('');
        toast.success('Deal follow-up task added');
        void loadTasks();
      }
    } finally {
      setCreatingTask(false);
    }
  }

  async function handleCompleteTask(taskId: string) {
    const res = await fetch(`/api/tasks/${encodeURIComponent(taskId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'complete' }),
    });
    if (res.ok) {
      toast.success('Task completed');
      void loadTasks();
    }
  }

  async function handleRunCopilot(action: 'summarize' | 'next_action' | 'draft_followup') {
    if (!deal) return;
    setCopilotLoading(true);
    setCopilotError(null);
    try {
      const res = await fetch('/api/ai/workforce/copilot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind: 'deal', action, entityId: deal.id }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setCopilotError(json.error || 'AI Copilot unavailable');
        return;
      }
      setCopilotText(json.text || '');
    } finally {
      setCopilotLoading(false);
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="bg-popover border-border text-popover-foreground sm:max-w-lg w-full p-0"
      >
        <div className="flex h-full flex-col">
          <SheetHeader className="border-b border-border/60 p-4">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <SheetTitle className="truncate">{deal.title}</SheetTitle>
                <SheetDescription className="text-xs mt-0.5">
                  {formatCurrency(deal.value ?? 0, deal.currency || defaultCurrency)} ·{' '}
                  {currentStage?.name || 'Stage'}
                </SheetDescription>
              </div>
              <Badge variant="outline" className="capitalize shrink-0">
                {deal.status || 'open'}
              </Badge>
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              {deal.contact_id && (
                <Link
                  href={`/contacts?contactId=${encodeURIComponent(deal.contact_id)}`}
                  className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-xs text-primary hover:bg-muted"
                >
                  {deal.contact?.name || deal.contact?.phone || 'Open Contact'} <ExternalLink className="size-3" />
                </Link>
              )}
              {deal.contact_id && (
                <Link
                  href={`/inbox?contactId=${encodeURIComponent(deal.contact_id)}`}
                  className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-xs text-foreground hover:bg-muted"
                >
                  <MessageSquare className="size-3" /> Open Thread
                </Link>
              )}
              {canSendMessages && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    onOpenChange(false);
                    onEditFull(deal);
                  }}
                  className="h-7 text-xs ml-auto"
                >
                  <Pencil className="size-3 mr-1" /> Edit Deal
                </Button>
              )}
            </div>
          </SheetHeader>

          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {/* Stage & Outcome */}
            <div className="rounded-xl border border-border bg-muted/40 p-3 space-y-3">
              <div className="space-y-1">
                <Label className="text-xs font-medium text-muted-foreground">Pipeline Stage</Label>
                <Select
                  value={deal.stage_id}
                  disabled={!canSendMessages || updatingStage}
                  onValueChange={(val) => {
                    if (val) void handleStageChange(val);
                  }}
                >
                  <SelectTrigger className="h-9 w-full border-border bg-muted text-sm text-foreground">
                    <SelectValue>
                      {stages.find((s) => s.id === deal.stage_id)?.name || 'Stage'}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {stages.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {deal.expected_close_date && (
                <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Calendar className="size-3.5" /> Expected Close: {new Date(deal.expected_close_date).toLocaleDateString()}
                </p>
              )}
              {deal.notes && (
                <p className="rounded-md bg-background/60 border border-border p-2.5 text-xs text-foreground whitespace-pre-wrap">
                  {deal.notes}
                </p>
              )}
              {canSendMessages && (
                <div className="flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    disabled={updatingStage || deal.status === 'won'}
                    onClick={() => void handleStatusChange('won')}
                    className="flex-1 h-8 text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
                  >
                    <Check className="size-3.5 mr-1" /> Mark Won
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={updatingStage || deal.status === 'lost'}
                    onClick={() => void handleStatusChange('lost')}
                    className="flex-1 h-8 text-xs text-red-400 border-red-500/30"
                  >
                    <X className="size-3.5 mr-1" /> Mark Lost
                  </Button>
                </div>
              )}
            </div>

            {/* Linked Follow-Up Tasks */}
            <div className="rounded-xl border border-border bg-muted/40 p-3 space-y-2.5">
              <p className="text-xs font-semibold text-foreground">Deal Follow-Up Tasks ({tasks.length})</p>
              {canSendMessages && (
                <div className="flex gap-2">
                  <Input
                    value={newTaskTitle}
                    onChange={(e) => setNewTaskTitle(e.target.value)}
                    placeholder="Add deal next step..."
                    className="h-8 text-xs bg-muted border-border"
                  />
                  <Button
                    type="button"
                    size="sm"
                    disabled={creatingTask || !newTaskTitle.trim()}
                    onClick={() => void handleCreateTask()}
                    className="h-8 text-xs"
                  >
                    {creatingTask ? <Loader2 className="size-3 animate-spin" /> : <Plus className="size-3" />}
                    Add
                  </Button>
                </div>
              )}
              {loadingTasks ? (
                <Loader2 className="size-4 animate-spin text-primary" />
              ) : tasks.length === 0 ? (
                <p className="text-xs text-muted-foreground">No tasks linked to this deal.</p>
              ) : (
                <div className="space-y-1.5">
                  {tasks.map((tk) => (
                    <div
                      key={tk.id}
                      className="flex items-center justify-between gap-2 rounded-md border border-border bg-background/50 px-2.5 py-2"
                    >
                      <span className={`text-xs ${tk.status === 'completed' ? 'line-through text-muted-foreground' : 'text-foreground'}`}>
                        {tk.title}
                      </span>
                      {tk.status !== 'completed' && canSendMessages && (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => void handleCompleteTask(tk.id)}
                          className="h-6 px-2 text-[11px] text-emerald-400"
                        >
                          <CheckCircle2 className="size-3 mr-1" /> Done
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* AI Sales Copilot */}
            {canSendMessages && (
              <div className="rounded-xl border border-border bg-muted/40 p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                    <Sparkles className="size-3.5 text-primary" />
                    AI Deal Copilot
                  </span>
                  <Badge variant="outline" className="text-[10px] border-primary/30 text-primary">
                    AI-Generated
                  </Badge>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={copilotLoading}
                    onClick={() => void handleRunCopilot('summarize')}
                    className="h-7 text-xs border-border"
                  >
                    Deal Summary
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={copilotLoading}
                    onClick={() => void handleRunCopilot('next_action')}
                    className="h-7 text-xs border-border"
                  >
                    Next Best Action
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={copilotLoading}
                    onClick={() => void handleRunCopilot('draft_followup')}
                    className="h-7 text-xs border-border"
                  >
                    Draft Follow-Up
                  </Button>
                </div>
                {copilotError && (
                  <p className="text-xs text-amber-400 rounded-md bg-amber-500/10 border border-amber-500/20 px-2.5 py-2">
                    {copilotError}
                  </p>
                )}
                {copilotText && (
                  <div className="rounded-md bg-background/60 border border-border p-2.5 text-xs text-foreground whitespace-pre-wrap">
                    {copilotText}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
