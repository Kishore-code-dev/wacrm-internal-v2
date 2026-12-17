'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import type { AccountMember, Lead, LeadStage } from '@/types';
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
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Mail,
  MapPin,
  Phone,
  Save,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useAuth } from '@/hooks/use-auth';

const LEAD_STAGES: LeadStage[] = [
  'new',
  'discovered',
  'validated',
  'qualified',
  'assigned',
  'contacted',
  'interested',
  'negotiation',
  'won',
  'lost',
];

interface LeadDetailDrawerProps {
  lead: Lead | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  members: AccountMember[];
  onChanged: (updated?: Lead) => void;
}

export function LeadDetailDrawer({
  lead,
  open,
  onOpenChange,
  members,
  onChanged,
}: LeadDetailDrawerProps) {
  const { canSendMessages, canEditSettings } = useAuth();
  const [stage, setStage] = useState<LeadStage>('new');
  const [assignedTo, setAssignedTo] = useState('');
  const [notes, setNotes] = useState('');
  const [lostReason, setLostReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [qualifying, setQualifying] = useState(false);
  const [converting, setConverting] = useState(false);
  const [dealTitle, setDealTitle] = useState('');
  const [dealValue, setDealValue] = useState('2500');
  const [taskTitle, setTaskTitle] = useState('');
  const [creatingTask, setCreatingTask] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const [copilotLoading, setCopilotLoading] = useState(false);
  const [copilotText, setCopilotText] = useState<string | null>(null);
  const [copilotError, setCopilotError] = useState<string | null>(null);

  useEffect(() => {
    if (!lead) return;
    const id = setTimeout(() => {
      setStage(lead.stage);
      setAssignedTo(lead.assigned_to ?? '');
      setNotes(lead.notes ?? '');
      setLostReason(lead.lost_reason ?? '');
      setDealTitle(`${lead.company || lead.name} — Opportunity`);
      setCopilotText(null);
      setCopilotError(null);
    }, 0);
    return () => clearTimeout(id);
  }, [lead]);

  if (!lead) return null;

  async function handleSave() {
    if (!lead) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/leads/${encodeURIComponent(lead.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          stage,
          assigned_to: assignedTo || null,
          notes,
          lost_reason: stage === 'lost' ? lostReason.trim() || null : null,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || 'Failed to save lead');
        return;
      }
      toast.success('Lead updated');
      onChanged(json.data as Lead);
    } finally {
      setSaving(false);
    }
  }

  async function handleQualify(useAi: boolean) {
    if (!lead) return;
    setQualifying(true);
    try {
      const res = await fetch(`/api/leads/${encodeURIComponent(lead.id)}/qualify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ useAi }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || 'Qualification failed');
        return;
      }
      if (json.aiNotice) {
        toast.info(json.aiNotice);
      } else {
        toast.success(`Lead scored ${json.data?.score ?? 0}/100 (${json.data?.stage})`);
      }
      onChanged(json.data as Lead);
    } finally {
      setQualifying(false);
    }
  }

  async function handleConvert() {
    if (!lead) return;
    setConverting(true);
    try {
      const res = await fetch(`/api/leads/${encodeURIComponent(lead.id)}/convert`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          createDeal: true,
          dealTitle: dealTitle.trim() || undefined,
          dealValue: Number(dealValue) || 1500,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 409) {
          toast.info(json.error || 'Lead is already converted — linked records are preserved.');
          onChanged(lead);
          return;
        }
        toast.error(json.error || 'Conversion failed');
        return;
      }
      toast.success('Converted lead to CRM Contact & Pipeline Deal');
      onChanged(json.data as Lead);
    } finally {
      setConverting(false);
    }
  }

  async function handleCreateTask() {
    if (!lead || !taskTitle.trim()) return;
    setCreatingTask(true);
    try {
      const res = await fetch('/api/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: taskTitle.trim(),
          lead_id: lead.id,
          contact_id: lead.contact_id ?? undefined,
          priority: lead.score >= 70 ? 'high' : 'medium',
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || 'Failed to create follow-up task');
        return;
      }
      setTaskTitle('');
      toast.success('Follow-up task scheduled');
    } finally {
      setCreatingTask(false);
    }
  }

  async function handleRunCopilot(action: 'summarize' | 'next_action' | 'draft_followup') {
    if (!lead) return;
    setCopilotLoading(true);
    setCopilotError(null);
    try {
      const res = await fetch('/api/ai/workforce/copilot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind: 'lead', action, entityId: lead.id }),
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

  async function handleDelete() {
    if (!lead) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/leads/${encodeURIComponent(lead.id)}`, {
        method: 'DELETE',
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || 'Failed to delete lead');
        return;
      }
      toast.success('Lead deleted');
      onOpenChange(false);
      onChanged();
    } finally {
      setDeleting(false);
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
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <SheetTitle className="text-popover-foreground truncate">
                  {lead.name}
                </SheetTitle>
                <SheetDescription className="text-muted-foreground text-xs mt-0.5">
                  {lead.role_title ? `${lead.role_title} · ` : ''}
                  {lead.company || 'Independent'} · Source: {lead.source}
                </SheetDescription>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <Badge
                  variant="outline"
                  className={
                    lead.score >= 70
                      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-400'
                      : lead.score >= 45
                        ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                        : 'border-border text-muted-foreground'
                  }
                >
                  Score {lead.score}/100
                </Badge>
              </div>
            </div>
            <div className="mt-2 flex flex-wrap gap-3 text-xs text-muted-foreground">
              {lead.email && (
                <span className="flex items-center gap-1">
                  <Mail className="size-3" /> {lead.email}
                </span>
              )}
              {lead.phone && (
                <span className="flex items-center gap-1">
                  <Phone className="size-3" /> {lead.phone}
                </span>
              )}
              {lead.industry && (
                <span className="flex items-center gap-1">
                  <Building2 className="size-3" /> {lead.industry}
                </span>
              )}
              {lead.location && (
                <span className="flex items-center gap-1">
                  <MapPin className="size-3" /> {lead.location}
                </span>
              )}
            </div>
            {lead.source_platform && (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <Badge variant="outline" className="text-[10px] capitalize">
                  Platform: {lead.source_platform.replace('_', ' ')}
                </Badge>
                {lead.conversation_id && (
                  <Link
                    href={`/inbox?conversation=${encodeURIComponent(lead.conversation_id)}`}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline"
                  >
                    Open Inbox Thread <ExternalLink className="size-3" />
                  </Link>
                )}
              </div>
            )}
          </SheetHeader>

          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {lead.enquiry_details && Object.values(lead.enquiry_details).some(Boolean) && (
              <div className="rounded-xl border border-border bg-muted/40 p-3 space-y-1.5 text-xs">
                <p className="font-semibold text-foreground">Enquiry Context</p>
                {typeof lead.enquiry_details.campaign === 'string' && lead.enquiry_details.campaign && (
                  <p className="text-muted-foreground">
                    Campaign / Form: <span className="text-foreground">{lead.enquiry_details.campaign}</span>
                  </p>
                )}
                {typeof lead.enquiry_details.page_url === 'string' && lead.enquiry_details.page_url && (
                  <p className="text-muted-foreground truncate">
                    Page URL: <span className="text-foreground">{lead.enquiry_details.page_url}</span>
                  </p>
                )}
                {typeof lead.enquiry_details.message === 'string' && lead.enquiry_details.message && (
                  <p className="rounded-md border border-border bg-background/60 p-2 text-foreground">
                    {lead.enquiry_details.message}
                  </p>
                )}
              </div>
            )}
            {/* Score reasons & qualification summary */}
            <div className="rounded-xl border border-border bg-muted/40 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-foreground">Qualification &amp; Scoring</span>
                {lead.ai_generated && (
                  <Badge variant="outline" className="text-[10px] border-primary/30 text-primary">
                    AI-Generated Summary
                  </Badge>
                )}
              </div>
              {lead.score_reasons && lead.score_reasons.length > 0 ? (
                <ul className="space-y-1 text-xs text-muted-foreground list-disc pl-4">
                  {lead.score_reasons.map((reason, idx) => (
                    <li key={idx}>{reason}</li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-muted-foreground">No scoring rules matched yet.</p>
              )}
              {lead.qualification_summary && (
                <p className="rounded-md bg-background/60 border border-border p-2 text-xs text-foreground">
                  {lead.qualification_summary}
                </p>
              )}
              {canSendMessages && (
                <div className="flex flex-wrap gap-2 pt-1">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={qualifying}
                    onClick={() => void handleQualify(false)}
                    className="h-7 text-xs border-border"
                  >
                    {qualifying && <Loader2 className="size-3 animate-spin mr-1" />}
                    Run Rule Scoring
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={qualifying}
                    onClick={() => void handleQualify(true)}
                    className="h-7 text-xs"
                  >
                    {qualifying ? (
                      <Loader2 className="size-3 animate-spin mr-1" />
                    ) : (
                      <Sparkles className="size-3 mr-1" />
                    )}
                    AI Qualify Lead
                  </Button>
                </div>
              )}
            </div>

            {/* Stage, Owner, Notes */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Lifecycle Stage</Label>
                <Select
                  value={stage}
                  disabled={!canSendMessages}
                  onValueChange={(val) => {
                    if (val) setStage(val as LeadStage);
                  }}
                >
                  <SelectTrigger aria-label="Lead lifecycle stage" className="h-9 w-full border-border bg-muted text-sm text-foreground capitalize">
                    <SelectValue>{stage}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {LEAD_STAGES.map((st) => (
                      <SelectItem key={st} value={st} className="capitalize">
                        {st}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Assigned Owner</Label>
                <Select
                  value={assignedTo || '__unassigned__'}
                  disabled={!canSendMessages}
                  onValueChange={(val) =>
                    setAssignedTo(val && val !== '__unassigned__' ? val : '')
                  }
                >
                  <SelectTrigger aria-label="Assigned owner" className="h-9 w-full border-border bg-muted text-sm text-foreground">
                    <SelectValue>
                      {assignedTo
                        ? (() => {
                            const member = members.find((m) => m.user_id === assignedTo);
                            return member?.full_name || member?.email || member?.role || 'Assigned';
                          })()
                        : 'Unassigned'}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__unassigned__">Unassigned</SelectItem>
                    {members.map((m) => (
                      <SelectItem key={m.user_id} value={m.user_id}>
                        {m.full_name || m.email || m.role}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">Qualification Notes</Label>
              <Textarea
                value={notes}
                disabled={!canSendMessages}
                onChange={(e) => setNotes(e.target.value)}
                rows={3}
                className="bg-muted border-border text-foreground text-sm"
                placeholder="Discovery call notes, budget signals, decision timeline..."
              />
            </div>

            {stage === 'lost' && (
              <div className="space-y-1">
                <Label className="text-xs text-amber-300">Lost Reason (used for Intent Recovery)</Label>
                <Input
                  value={lostReason}
                  disabled={!canSendMessages}
                  onChange={(e) => setLostReason(e.target.value)}
                  placeholder="e.g. Out of stock, budget timing, chose competitor..."
                  className="h-8 bg-muted border-amber-500/30 text-foreground text-sm"
                />
              </div>
            )}

            {canSendMessages && (
              <Button
                type="button"
                size="sm"
                onClick={() => void handleSave()}
                disabled={saving}
                className="w-full"
              >
                {saving ? <Loader2 className="size-3.5 animate-spin mr-1" /> : <Save className="size-3.5 mr-1" />}
                Save Lead Changes
              </Button>
            )}

            {/* Convert to Contact & Deal */}
            <div className="rounded-xl border border-border bg-muted/40 p-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-foreground">
                  CRM &amp; Pipeline Conversion
                </span>
                {lead.converted_at && (
                  <Badge variant="outline" className="text-[10px] border-emerald-500/40 text-emerald-400">
                    <CheckCircle2 className="size-3 mr-1" />
                    Converted
                  </Badge>
                )}
              </div>

              {lead.contact_id || lead.deal_id ? (
                <div className="flex flex-wrap gap-2">
                  {lead.contact_id && (
                    <Link
                      href={`/contacts?contactId=${encodeURIComponent(lead.contact_id)}`}
                      className="inline-flex items-center gap-1 rounded-md border border-border bg-background/60 px-2.5 py-1.5 text-xs text-primary hover:underline"
                    >
                      Open Contact <ExternalLink className="size-3" />
                    </Link>
                  )}
                  {lead.deal_id && (
                    <Link
                      href={`/pipelines?dealId=${encodeURIComponent(lead.deal_id)}`}
                      className="inline-flex items-center gap-1 rounded-md border border-border bg-background/60 px-2.5 py-1.5 text-xs text-primary hover:underline"
                    >
                      Open Pipeline Deal <ExternalLink className="size-3" />
                    </Link>
                  )}
                </div>
              ) : null}

              {canSendMessages && !lead.deal_id && (
                <div className="space-y-2 pt-1">
                  <div className="grid grid-cols-[1fr_110px] gap-2">
                    <Input
                      value={dealTitle}
                      onChange={(e) => setDealTitle(e.target.value)}
                      placeholder="Deal title"
                      className="h-8 text-xs bg-muted border-border"
                    />
                    <Input
                      type="number"
                      value={dealValue}
                      onChange={(e) => setDealValue(e.target.value)}
                      placeholder="2500"
                      className="h-8 text-xs bg-muted border-border"
                    />
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={converting}
                    onClick={() => void handleConvert()}
                    className="w-full h-8 text-xs border-primary/40 text-primary hover:bg-primary/10"
                  >
                    {converting ? (
                      <Loader2 className="size-3.5 animate-spin mr-1" />
                    ) : (
                      <ArrowRight className="size-3.5 mr-1" />
                    )}
                    Convert to Contact + Pipeline Deal
                  </Button>
                </div>
              )}
            </div>

            {/* Quick Follow-Up Task */}
            {canSendMessages && (
              <div className="rounded-xl border border-border bg-muted/40 p-3 space-y-2">
                <span className="text-xs font-semibold text-foreground block">
                  Schedule Follow-Up Task
                </span>
                <div className="flex gap-2">
                  <Input
                    value={taskTitle}
                    onChange={(e) => setTaskTitle(e.target.value)}
                    placeholder={`Follow up with ${lead.name}...`}
                    className="h-8 text-xs bg-muted border-border"
                  />
                  <Button
                    type="button"
                    size="sm"
                    disabled={creatingTask || !taskTitle.trim()}
                    onClick={() => void handleCreateTask()}
                    className="h-8 text-xs"
                  >
                    {creatingTask ? <Loader2 className="size-3 animate-spin" /> : 'Add Task'}
                  </Button>
                </div>
              </div>
            )}

            {/* AI Lead Copilot */}
            {canSendMessages && (
              <div className="rounded-xl border border-border bg-muted/40 p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                    <Sparkles className="size-3.5 text-primary" />
                    AI Lead Copilot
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
                    Summarize
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={copilotLoading}
                    onClick={() => void handleRunCopilot('next_action')}
                    className="h-7 text-xs border-border"
                  >
                    Next Action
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

            {canEditSettings && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={deleting}
                onClick={() => void handleDelete()}
                className="w-full text-red-400 hover:text-red-300 hover:bg-red-500/10"
              >
                {deleting ? <Loader2 className="size-3.5 animate-spin mr-1" /> : <Trash2 className="size-3.5 mr-1" />}
                Delete Lead
              </Button>
            )}
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
