'use client';

import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import type { Campaign, CustomerSegment } from '@/types';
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
  CheckCircle2,
  Loader2,
  Pause,
  Play,
  Rocket,
  Save,
  Send,
  XCircle,
} from 'lucide-react';
import { useAuth } from '@/hooks/use-auth';

interface CampaignDetailDrawerProps {
  campaign: Campaign | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  segments: CustomerSegment[];
  onUpdated: (updated?: Campaign) => void;
}

export function CampaignDetailDrawer({
  campaign,
  open,
  onOpenChange,
  segments,
  onUpdated,
}: CampaignDetailDrawerProps) {
  const { canSendMessages, canApproveWorkflows } = useAuth();
  const [name, setName] = useState('');
  const [objective, setObjective] = useState('');
  const [segmentId, setSegmentId] = useState('');
  const [audienceCount, setAudienceCount] = useState('0');
  const [budgetUsd, setBudgetUsd] = useState('0');
  const [contentText, setContentText] = useState('');
  const [startDate, setStartDate] = useState('');
  const [saving, setSaving] = useState(false);
  const [acting, setActing] = useState<string | null>(null);

  useEffect(() => {
    if (!campaign) return;
    const id = setTimeout(() => {
      setName(campaign.name);
      setObjective(campaign.objective ?? '');
      setSegmentId(campaign.audience_segment_id ?? '');
      setAudienceCount(String(campaign.audience_count ?? 0));
      setBudgetUsd(String(campaign.budget_usd ?? 0));
      setContentText(campaign.content_text ?? '');
      setStartDate(campaign.start_date ? campaign.start_date.slice(0, 10) : '');
    }, 0);
    return () => clearTimeout(id);
  }, [campaign]);

  if (!campaign) return null;

  async function runAction(
    action?: 'submit_approval' | 'approve' | 'reject' | 'launch' | 'pause' | 'resume' | 'cancel' | 'complete',
  ) {
    if (!campaign) return;
    if (action) setActing(action);
    else setSaving(true);
    try {
      const res = await fetch(`/api/channels/campaigns/${encodeURIComponent(campaign.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          name: name.trim(),
          objective: objective.trim() || null,
          audience_segment_id: segmentId || null,
          audience_count: Number(audienceCount) || 0,
          budget_usd: Number(budgetUsd) || 0,
          content_text: contentText.trim() || null,
          start_date: startDate || null,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || 'Campaign update failed');
        return;
      }
      toast.success(action ? `Campaign ${action.replace('_', ' ')} succeeded` : 'Campaign details saved');
      onUpdated(json.data as Campaign);
    } finally {
      setSaving(false);
      setActing(null);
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
                <SheetTitle className="truncate">{campaign.name}</SheetTitle>
                <SheetDescription className="text-xs mt-0.5 capitalize">
                  Channel: {campaign.channel} · Approval: {campaign.approval_status ?? 'not_requested'}
                </SheetDescription>
              </div>
              <Badge variant="outline" className="capitalize shrink-0">
                {campaign.status.replace('_', ' ')}
              </Badge>
            </div>
          </SheetHeader>

          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg border border-border bg-muted/40 p-2.5">
                <p className="text-[11px] text-muted-foreground">Leads</p>
                <p className="text-lg font-bold text-foreground">{campaign.leads_count ?? 0}</p>
              </div>
              <div className="rounded-lg border border-border bg-muted/40 p-2.5">
                <p className="text-[11px] text-muted-foreground">Conversions</p>
                <p className="text-lg font-bold text-emerald-400">{campaign.conversions ?? 0}</p>
              </div>
              <div className="rounded-lg border border-border bg-muted/40 p-2.5">
                <p className="text-[11px] text-muted-foreground">Attributed Rev</p>
                <p className="text-lg font-bold text-primary">
                  ${Number(campaign.attributed_revenue ?? 0).toLocaleString()}
                </p>
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">Campaign Name</Label>
              <Input
                value={name}
                disabled={!canSendMessages}
                onChange={(e) => setName(e.target.value)}
                className="bg-muted border-border h-9 text-sm"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">Objective</Label>
              <Input
                value={objective}
                disabled={!canSendMessages}
                onChange={(e) => setObjective(e.target.value)}
                placeholder="Drive Q4 demo bookings from inactive trial leads"
                className="bg-muted border-border h-9 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Target Segment</Label>
                <Select
                  value={segmentId || '__none__'}
                  disabled={!canSendMessages}
                  onValueChange={(val) => {
                    const id = val && val !== '__none__' ? val : '';
                    setSegmentId(id);
                    const seg = segments.find((s) => s.id === id);
                    if (seg && typeof seg.contact_count === 'number') {
                      setAudienceCount(String(seg.contact_count));
                    }
                  }}
                >
                  <SelectTrigger className="h-9 w-full border-border bg-muted text-sm text-foreground">
                    <SelectValue>
                      {segmentId
                        ? (() => {
                            const seg = segments.find((s) => s.id === segmentId);
                            return seg ? `${seg.name} (${seg.contact_count ?? 0})` : 'Select segment...';
                          })()
                        : 'Select segment...'}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">Select segment...</SelectItem>
                    {segments.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name} ({s.contact_count ?? 0})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Audience Size</Label>
                <Input
                  type="number"
                  value={audienceCount}
                  disabled={!canSendMessages}
                  onChange={(e) => setAudienceCount(e.target.value)}
                  className="bg-muted border-border h-9 text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Budget (INR)</Label>
                <Input
                  type="number"
                  value={budgetUsd}
                  disabled={!canSendMessages}
                  onChange={(e) => setBudgetUsd(e.target.value)}
                  className="bg-muted border-border h-9 text-sm"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Start Date</Label>
                <Input
                  type="date"
                  value={startDate}
                  disabled={!canSendMessages}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="bg-muted border-border h-9 text-sm"
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">Campaign Message / Creative Brief</Label>
              <Textarea
                value={contentText}
                disabled={!canSendMessages}
                onChange={(e) => setContentText(e.target.value)}
                rows={4}
                placeholder="Write the WhatsApp/IG/FB message angle, offer, and CTA..."
                className="bg-muted border-border text-sm"
              />
            </div>

            {canSendMessages && (
              <Button
                type="button"
                size="sm"
                onClick={() => void runAction(undefined)}
                disabled={saving}
                className="w-full"
              >
                {saving ? <Loader2 className="size-3.5 animate-spin mr-1" /> : <Save className="size-3.5 mr-1" />}
                Save Campaign Brief
              </Button>
            )}

            {/* Lifecycle Governance Controls */}
            <div className="rounded-xl border border-border bg-muted/40 p-3 space-y-2.5">
              <p className="text-xs font-semibold text-foreground">Campaign Lifecycle &amp; Approval</p>
              <div className="flex flex-wrap gap-2">
                {canSendMessages && (campaign.status === 'draft' || campaign.approval_status === 'rejected') && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={Boolean(acting)}
                    onClick={() => void runAction('submit_approval')}
                    className="h-8 text-xs"
                  >
                    <Send className="size-3.5 mr-1" /> Submit for Approval
                  </Button>
                )}

                {canApproveWorkflows && campaign.status === 'pending_approval' && (
                  <>
                    <Button
                      type="button"
                      size="sm"
                      disabled={Boolean(acting)}
                      onClick={() => void runAction('approve')}
                      className="h-8 text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
                    >
                      <CheckCircle2 className="size-3.5 mr-1" /> Approve Campaign
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={Boolean(acting)}
                      onClick={() => void runAction('reject')}
                      className="h-8 text-xs text-red-400 border-red-500/30"
                    >
                      <XCircle className="size-3.5 mr-1" /> Reject
                    </Button>
                  </>
                )}

                {canSendMessages &&
                  (campaign.status === 'approved' ||
                    campaign.status === 'scheduled' ||
                    campaign.status === 'draft') && (
                    <Button
                      type="button"
                      size="sm"
                      disabled={Boolean(acting)}
                      onClick={() => void runAction('launch')}
                      className="h-8 text-xs"
                    >
                      <Rocket className="size-3.5 mr-1" /> Launch Campaign
                    </Button>
                  )}

                {canSendMessages && campaign.status === 'active' && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={Boolean(acting)}
                    onClick={() => void runAction('pause')}
                    className="h-8 text-xs"
                  >
                    <Pause className="size-3.5 mr-1" /> Pause
                  </Button>
                )}

                {canSendMessages && campaign.status === 'paused' && (
                  <Button
                    type="button"
                    size="sm"
                    disabled={Boolean(acting)}
                    onClick={() => void runAction('resume')}
                    className="h-8 text-xs"
                  >
                    <Play className="size-3.5 mr-1" /> Resume
                  </Button>
                )}

                {canSendMessages &&
                  campaign.status !== 'cancelled' &&
                  campaign.status !== 'completed' && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={Boolean(acting)}
                      onClick={() => void runAction('cancel')}
                      className="h-8 text-xs text-red-400"
                    >
                      Cancel Campaign
                    </Button>
                  )}
              </div>
              {!canApproveWorkflows && campaign.status === 'pending_approval' && (
                <p className="text-[11px] text-amber-300">
                  Admin or Owner approval is required before launching pending campaigns.
                </p>
              )}
            </div>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
