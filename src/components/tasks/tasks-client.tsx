'use client';

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/hooks/use-auth';
import type { AccountMember, Contact, CrmTask, TaskPriority } from '@/types';
import { cn } from '@/lib/utils';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { AsyncErrorBanner } from '@/components/ui/async-state';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  Loader2,
  MessageSquare,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Sparkles,
} from 'lucide-react';

export function TasksClient() {
  return (
    <Suspense fallback={null}>
      <TasksClientInner />
    </Suspense>
  );
}

function TasksClientInner() {
  const searchParams = useSearchParams();
  const deepLinkTaskId = searchParams.get('taskId');
  const { canSendMessages, user } = useAuth();
  const supabase = createClient();

  const [view, setView] = useState<'all' | 'mine' | 'overdue' | 'calendar'>('all');
  const [tasks, setTasks] = useState<CrmTask[]>([]);
  const [members, setMembers] = useState<AccountMember[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [busyId, setBusyId] = useState<string | null>(null);

  // Create modal
  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [dueAt, setDueAt] = useState(() => new Date(Date.now() + 86_400_000).toISOString().slice(0, 16));
  const [contactId, setContactId] = useState('');
  const [assignedTo, setAssignedTo] = useState('');
  const [creating, setCreating] = useState(false);

  // Draft / Send dialog
  const [draftTask, setDraftTask] = useState<CrmTask | null>(null);
  const [draftText, setDraftText] = useState('');
  const [draftLoading, setDraftLoading] = useState(false);
  const [sendingWa, setSendingWa] = useState(false);

  const loadTasks = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const apiView = view === 'calendar' ? 'all' : view;
      const [tasksRes, memRes, contactsRes] = await Promise.all([
        fetch(`/api/tasks?view=${encodeURIComponent(apiView)}`),
        fetch('/api/account/members'),
        supabase.from('contacts').select('id, name, phone').order('name').limit(100),
      ]);
      if (!tasksRes.ok) {
        const errJson = await tasksRes.json().catch(() => ({}));
        throw new Error(errJson.error || `Failed to load tasks (${tasksRes.status})`);
      }
      const json = await tasksRes.json().catch(() => ({}));
      setTasks((json.data as CrmTask[]) ?? []);
      if (memRes.ok) {
        const memJson = await memRes.json().catch(() => ({}));
        setMembers((memJson.members as AccountMember[]) ?? []);
      }
      if (contactsRes.data) {
        setContacts(contactsRes.data as Contact[]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load tasks');
    } finally {
      setLoading(false);
    }
  }, [view, supabase]);

  const [nowMs, setNowMs] = useState(0);

  useEffect(() => {
    const t = setTimeout(() => {
      setNowMs(Date.now());
      void loadTasks();
    }, 0);
    return () => clearTimeout(t);
  }, [loadTasks]);

  const filteredTasks = useMemo(() => {
    return tasks.filter((t) => {
      if (priorityFilter !== 'all' && t.priority !== priorityFilter) return false;
      if (search.trim()) {
        const hay = `${t.title} ${t.description ?? ''} ${t.contact?.name ?? ''} ${t.lead?.name ?? ''}`.toLowerCase();
        if (!hay.includes(search.trim().toLowerCase())) return false;
      }
      return true;
    });
  }, [tasks, priorityFilter, search]);

  const calendarGroups = useMemo(() => {
    const groups = new Map<string, CrmTask[]>();
    for (const tk of filteredTasks) {
      const key = tk.due_at ? new Date(tk.due_at).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }) : 'No due date';
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(tk);
    }
    return Array.from(groups.entries());
  }, [filteredTasks]);

  async function handleAction(taskId: string, action: 'complete' | 'reopen' | 'snooze' | 'escalate' | 'cancel') {
    setBusyId(taskId);
    try {
      const res = await fetch(`/api/tasks/${encodeURIComponent(taskId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, hours: 24 }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || `Failed to ${action} task`);
        return;
      }
      toast.success(`Task ${action === 'complete' ? 'completed' : action === 'snooze' ? 'snoozed 24h' : `${action}d`}`);
      await loadTasks();
    } finally {
      setBusyId(null);
    }
  }

  async function handleCreateTask(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setCreating(true);
    try {
      const res = await fetch('/api/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim() || undefined,
          priority,
          due_at: dueAt ? new Date(dueAt).toISOString() : undefined,
          contact_id: contactId || undefined,
          assigned_to: assignedTo || user?.id || undefined,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || 'Failed to create task');
        return;
      }
      toast.success(`Created task "${title.trim()}"`);
      setCreateOpen(false);
      setTitle('');
      setDescription('');
      setContactId('');
      await loadTasks();
    } finally {
      setCreating(false);
    }
  }

  async function openAiFollowup(task: CrmTask) {
    setDraftTask(task);
    setDraftText(task.ai_followup_draft || '');
    if (!task.ai_followup_draft) {
      setDraftLoading(true);
      try {
        const res = await fetch('/api/ai/workforce/copilot', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ kind: 'task', action: 'draft_followup', entityId: task.id }),
        });
        const json = await res.json().catch(() => ({}));
        if (res.ok && json.text) {
          setDraftText(json.text);
        } else {
          toast.info(json.error || 'Gemini AI key not configured — compose follow-up manually.');
        }
      } finally {
        setDraftLoading(false);
      }
    }
  }

  async function handleSendWhatsAppFollowup() {
    if (!draftTask?.contact_id || !draftText.trim()) {
      toast.error('Link a contact and enter message text before sending');
      return;
    }
    setSendingWa(true);
    try {
      const res = await fetch('/api/whatsapp/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contact_id: draftTask.contact_id,
          message_type: 'text',
          text: draftText.trim(),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || 'Failed to send message');
        return;
      }
      toast.success('Follow-up sent via WhatsApp');
      setDraftTask(null);
      await loadTasks();
    } finally {
      setSendingWa(false);
    }
  }

  function renderTaskRow(task: CrmTask) {
    const isHighlighted = deepLinkTaskId === task.id;
    const isOverdue =
      nowMs > 0 &&
      task.status !== 'completed' &&
      task.status !== 'cancelled' &&
      Boolean(task.due_at) &&
      Date.parse(task.due_at!) < nowMs;

    return (
      <div
        key={task.id}
        className={cn(
          'flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border bg-card p-4 transition-colors',
          isHighlighted ? 'border-primary ring-1 ring-primary/40' : 'border-border'
        )}
      >
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={cn(
                'text-sm font-semibold',
                task.status === 'completed' ? 'line-through text-muted-foreground' : 'text-foreground'
              )}
            >
              {task.title}
            </span>
            <Badge
              variant="outline"
              className={cn(
                'text-[10px] capitalize',
                task.priority === 'urgent'
                  ? 'border-red-500/40 bg-red-500/10 text-red-400 in-data-[mode=light]:text-red-700'
                  : task.priority === 'high'
                    ? 'border-amber-500/40 bg-amber-500/10 text-amber-300 in-data-[mode=light]:text-amber-700'
                    : 'border-border text-muted-foreground'
              )}
            >
              {task.priority}
            </Badge>
            <Badge variant="outline" className="text-[10px] capitalize">
              {task.status}
            </Badge>
            {task.escalated && (
              <Badge variant="outline" className="text-[10px] border-red-500/40 text-red-400 in-data-[mode=light]:text-red-700">
                Escalated
              </Badge>
            )}
            {isOverdue && (
              <span className="text-[11px] font-medium text-red-400 in-data-[mode=light]:text-red-600">Overdue</span>
            )}
          </div>
          {task.description && (
            <p className="text-xs text-muted-foreground">{task.description}</p>
          )}
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
            {task.due_at && (
              <span className="flex items-center gap-1">
                <Calendar className="size-3" />
                Due {new Date(task.due_at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
              </span>
            )}
            {task.contact && (
              <Link
                href={`/contacts?contactId=${encodeURIComponent(task.contact.id)}`}
                className="text-primary hover:underline inline-flex items-center gap-1"
              >
                {task.contact.name || task.contact.phone} <ExternalLink className="size-2.5" />
              </Link>
            )}
            {task.lead && (
              <Link
                href={`/leads?leadId=${encodeURIComponent(task.lead.id)}`}
                className="text-primary hover:underline inline-flex items-center gap-1"
              >
                Lead: {task.lead.name} <ExternalLink className="size-2.5" />
              </Link>
            )}
          </div>
        </div>

        {canSendMessages && (
          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            {task.status !== 'completed' ? (
              <Button
                size="sm"
                variant="outline"
                disabled={busyId === task.id}
                onClick={() => void handleAction(task.id, 'complete')}
                className="h-7 text-xs border-emerald-500/30 text-emerald-400 in-data-[mode=light]:text-emerald-700 hover:bg-emerald-500/10"
              >
                <CheckCircle2 className="size-3 mr-1" /> Complete
              </Button>
            ) : (
              <Button
                size="sm"
                variant="outline"
                disabled={busyId === task.id}
                onClick={() => void handleAction(task.id, 'reopen')}
                className="h-7 text-xs"
              >
                <RotateCcw className="size-3 mr-1" /> Reopen
              </Button>
            )}
            {task.status !== 'completed' && (
              <>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busyId === task.id}
                  onClick={() => void handleAction(task.id, 'snooze')}
                  className="h-7 text-xs"
                >
                  <Clock className="size-3 mr-1" /> Snooze 24h
                </Button>
                {!task.escalated && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busyId === task.id}
                    onClick={() => void handleAction(task.id, 'escalate')}
                    className="h-7 text-xs"
                  >
                    <AlertTriangle className="size-3 mr-1 text-amber-400" /> Escalate
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void openAiFollowup(task)}
                  className="h-7 text-xs"
                >
                  <Sparkles className="size-3 mr-1 text-primary" /> Follow-Up
                </Button>
              </>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Follow-Ups &amp; Tasks</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Track scheduled outreach, overdue escalations, and AI-drafted customer follow-ups.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => void loadTasks()} disabled={loading}>
            <RefreshCw className={cn('size-3.5 mr-1.5', loading && 'animate-spin')} />
            Refresh
          </Button>
          {canSendMessages && (
            <Button size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="size-4 mr-1" />
              New Task
            </Button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs value={view} onValueChange={(v) => setView(v as typeof view)}>
          <TabsList className="flex-wrap h-auto">
            <TabsTrigger value="all">All Tasks</TabsTrigger>
            <TabsTrigger value="mine">My Tasks</TabsTrigger>
            <TabsTrigger value="overdue">Overdue</TabsTrigger>
            <TabsTrigger value="calendar">Calendar</TabsTrigger>
          </TabsList>
        </Tabs>

        <div className="flex w-full sm:w-auto flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-60">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search tasks..."
              className="pl-8 h-9 bg-muted/50 border-border"
            />
          </div>
          <Select value={priorityFilter} onValueChange={(v) => v && setPriorityFilter(v)}>
            <SelectTrigger aria-label="Filter by priority" className="h-9 w-36 bg-card border-border text-sm">
              <SelectValue>
                {priorityFilter === 'all'
                  ? 'All Priorities'
                  : priorityFilter.charAt(0).toUpperCase() + priorityFilter.slice(1)}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Priorities</SelectItem>
              <SelectItem value="urgent">Urgent</SelectItem>
              <SelectItem value="high">High</SelectItem>
              <SelectItem value="medium">Medium</SelectItem>
              <SelectItem value="low">Low</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {error && <AsyncErrorBanner message={error} onRetry={() => void loadTasks()} />}

      {loading ? (
        <div className="py-12 flex items-center justify-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-5 animate-spin text-primary" /> Loading tasks...
        </div>
      ) : filteredTasks.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            No tasks match this view.
          </CardContent>
        </Card>
      ) : view === 'calendar' ? (
        <div className="space-y-5">
          {calendarGroups.map(([dateLabel, items]) => (
            <div key={dateLabel} className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                {dateLabel} ({items.length})
              </h3>
              <div className="space-y-2">{items.map(renderTaskRow)}</div>
            </div>
          ))}
        </div>
      ) : (
        <div className="space-y-2.5">{filteredTasks.map(renderTaskRow)}</div>
      )}

      {/* Create Task Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="bg-popover border-border text-popover-foreground sm:max-w-md">
          <DialogHeader>
            <DialogTitle>New Follow-Up Task</DialogTitle>
            <DialogDescription>Schedule a follow-up action linked to a contact or assignee.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateTask} className="space-y-3">
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">Title *</Label>
              <Input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Send onboarding proposal on WhatsApp"
                className="bg-muted border-border"
                required
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">Description</Label>
              <Textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={2}
                className="bg-muted border-border"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Priority</Label>
                <Select value={priority} onValueChange={(v) => v && setPriority(v as TaskPriority)}>
                  <SelectTrigger className="h-9 w-full bg-muted border-border text-sm capitalize">
                    <SelectValue>{priority}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="low">low</SelectItem>
                    <SelectItem value="medium">medium</SelectItem>
                    <SelectItem value="high">high</SelectItem>
                    <SelectItem value="urgent">urgent</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Due At</Label>
                <Input
                  type="datetime-local"
                  value={dueAt}
                  onChange={(e) => setDueAt(e.target.value)}
                  className="bg-muted border-border text-xs"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Linked Contact</Label>
                <Select
                  value={contactId || '__none__'}
                  onValueChange={(v) => setContactId(!v || v === '__none__' ? '' : v)}
                >
                  <SelectTrigger className="h-9 w-full bg-muted border-border text-sm">
                    <SelectValue>
                      {contactId
                        ? (() => {
                            const c = contacts.find((x) => x.id === contactId);
                            return c ? c.name || c.phone : 'None';
                          })()
                        : 'None'}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">None</SelectItem>
                    {contacts.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name || c.phone}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Assignee</Label>
                <Select
                  value={assignedTo || '__me__'}
                  onValueChange={(v) => setAssignedTo(!v || v === '__me__' ? '' : v)}
                >
                  <SelectTrigger className="h-9 w-full bg-muted border-border text-sm">
                    <SelectValue>
                      {assignedTo
                        ? (() => {
                            const m = members.find((x) => x.user_id === assignedTo);
                            return m ? m.full_name || m.role : 'Me';
                          })()
                        : 'Me'}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__me__">Me</SelectItem>
                    {members.map((m) => (
                      <SelectItem key={m.user_id} value={m.user_id}>
                        {m.full_name || m.role}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={creating || !title.trim()}>
                {creating && <Loader2 className="size-4 animate-spin mr-1" />}
                Create Task
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* AI Draft & WhatsApp Follow-Up Dialog */}
      <Dialog open={Boolean(draftTask)} onOpenChange={(v) => !v && setDraftTask(null)}>
        <DialogContent className="bg-popover border-border text-popover-foreground sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <MessageSquare className="size-4 text-primary" />
              Follow-Up Composer
              <Badge variant="outline" className="text-[10px] border-primary/30 text-primary">
                AI-Generated Draft
              </Badge>
            </DialogTitle>
            <DialogDescription>
              {draftTask?.title}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-1">
            {draftLoading ? (
              <div className="py-6 flex items-center justify-center gap-2 text-xs text-muted-foreground">
                <Loader2 className="size-4 animate-spin text-primary" /> Generating follow-up draft...
              </div>
            ) : (
              <Textarea
                value={draftText}
                onChange={(e) => setDraftText(e.target.value)}
                rows={4}
                placeholder="Write your WhatsApp follow-up message..."
                className="bg-muted border-border text-sm"
              />
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setDraftTask(null)}>
              Close
            </Button>
            <Button
              type="button"
              disabled={sendingWa || !draftTask?.contact_id || !draftText.trim()}
              onClick={() => void handleSendWhatsAppFollowup()}
            >
              {sendingWa ? <Loader2 className="size-4 animate-spin mr-1" /> : <Send className="size-4 mr-1" />}
              Send via WhatsApp
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
