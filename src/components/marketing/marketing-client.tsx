'use client';

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import type {
  Campaign,
  ChannelCapabilityItem,
  ChannelType,
  CustomerSegment,
  MarketingStrategy,
  SocialComment,
  SocialPost,
} from '@/types';
import { useAuth } from '@/hooks/use-auth';
import { formatCurrency } from '@/lib/currency';
import { cn } from '@/lib/utils';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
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
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { AsyncErrorBanner, AsyncLoadingSkeleton } from '@/components/ui/async-state';
import { ChannelRoiPanel } from './channel-roi-panel';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Calendar,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Megaphone,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Rocket,
  Sparkles,
  XCircle,
  MessageSquare,
  Send,
  EyeOff,
  Eye,
  ShieldAlert,
  Camera,
  MessagesSquare,
  UserPlus,
} from 'lucide-react';
import { CampaignDetailDrawer } from '@/components/marketing/campaign-detail-drawer';

export function MarketingClient() {
  return (
    <Suspense fallback={null}>
      <MarketingClientInner />
    </Suspense>
  );
}

function MarketingClientInner() {
  const searchParams = useSearchParams();
  const deepLinkCampaignId = searchParams.get('campaignId');
  const { canSendMessages, canApproveWorkflows, defaultCurrency } = useAuth();

  const [tab, setTab] = useState(deepLinkCampaignId ? 'planner' : 'overview');
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [strategies, setStrategies] = useState<MarketingStrategy[]>([]);
  const [segments, setSegments] = useState<CustomerSegment[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [selectedCampaign, setSelectedCampaign] = useState<Campaign | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);

  // Create campaign modal
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newChannel, setNewChannel] = useState<ChannelType>('whatsapp');
  const [newObjective, setNewObjective] = useState('');
  const [newSegmentId, setNewSegmentId] = useState('');
  const [newBudget, setNewBudget] = useState('500');
  const [newStartDate, setNewStartDate] = useState('');
  const [creatingCampaign, setCreatingCampaign] = useState(false);

  // Strategy generator
  const [stratObjective, setStratObjective] = useState('');
  const [stratAudience, setStratAudience] = useState('');
  const [stratChannels, setStratChannels] = useState<string[]>(['whatsapp']);
  const [stratManualSummary, setStratManualSummary] = useState('');
  const [generatingStrat, setGeneratingStrat] = useState(false);
  const [stratError, setStratError] = useState<string | null>(null);

  // Social Media & Comments state
  const [socialHealth, setSocialHealth] = useState<
    Array<{
      channel: ChannelType;
      displayName: string;
      status: string;
      daysUntilExpiry: number | null;
      webhookSubscribed: boolean;
      missingPermissions: string[];
      canPublish: boolean;
      canManageComments: boolean;
    }>
  >([]);
  const [socialPosts, setSocialPosts] = useState<SocialPost[]>([]);
  const [socialComments, setSocialComments] = useState<SocialComment[]>([]);
  const [socialCapabilities, setSocialCapabilities] = useState<ChannelCapabilityItem[]>([]);
  const [postChannel, setPostChannel] = useState<'instagram' | 'facebook'>('instagram');
  const [postTitle, setPostTitle] = useState('');
  const [postCaption, setPostCaption] = useState('');
  const [postMediaUrl, setPostMediaUrl] = useState('');
  const [postScheduleAt, setPostScheduleAt] = useState('');
  const [convertingCommentId, setConvertingCommentId] = useState<string | null>(null);
  const [postAsDraft, setPostAsDraft] = useState(false);
  const [postPendingApproval, setPostPendingApproval] = useState(true);
  const [savingPost, setSavingPost] = useState(false);
  const [publishingPostId, setPublishingPostId] = useState<string | null>(null);
  const [publishingDue, setPublishingDue] = useState(false);
  const [commentReplies, setCommentReplies] = useState<Record<string, string>>({});
  const [replyingId, setReplyingId] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [campRes, stratRes, segRes, socialRes] = await Promise.all([
        fetch('/api/channels/campaigns'),
        fetch('/api/marketing/strategy'),
        fetch('/api/segments'),
        fetch('/api/channels/social'),
      ]);
      if (!campRes.ok && !stratRes.ok && !segRes.ok && !socialRes.ok) {
        throw new Error('Failed to load marketing workspace data');
      }
      if (campRes.ok) {
        const json = await campRes.json().catch(() => ({}));
        const loaded = (json.data as Campaign[]) ?? [];
        setCampaigns(loaded);
        if (deepLinkCampaignId) {
          const found = loaded.find((c) => c.id === deepLinkCampaignId);
          if (found) {
            setSelectedCampaign(found);
            setDrawerOpen(true);
          }
        }
      }
      if (stratRes.ok) {
        const json = await stratRes.json().catch(() => ({}));
        setStrategies((json.data as MarketingStrategy[]) ?? []);
      }
      if (segRes.ok) {
        const json = await segRes.json().catch(() => ({}));
        setSegments((json.data as CustomerSegment[]) ?? []);
      }
      if (socialRes.ok) {
        const json = await socialRes.json().catch(() => ({}));
        setSocialHealth(json.health ?? []);
        setSocialPosts((json.posts as SocialPost[]) ?? []);
        setSocialComments((json.comments as SocialComment[]) ?? []);
        setSocialCapabilities((json.capabilities as ChannelCapabilityItem[]) ?? []);
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Failed to load marketing workspace');
    } finally {
      setLoading(false);
    }
  }, [deepLinkCampaignId]);

  useEffect(() => {
    const id = setTimeout(() => {
      void loadAll();
    }, 0);
    return () => clearTimeout(id);
  }, [loadAll]);

  const metrics = useMemo(() => {
    const active = campaigns.filter((c) => c.status === 'active').length;
    const pendingApproval = campaigns.filter((c) => c.status === 'pending_approval').length;
    const totalLeads = campaigns.reduce((sum, c) => sum + Number(c.leads_count ?? 0), 0);
    const totalRevenue = campaigns.reduce((sum, c) => sum + Number(c.attributed_revenue ?? 0), 0);
    return { active, pendingApproval, totalLeads, totalRevenue };
  }, [campaigns]);

  async function handleCreateCampaign(e: React.FormEvent) {
    e.preventDefault();
    if (!newName.trim()) return;
    setCreatingCampaign(true);
    try {
      const seg = segments.find((s) => s.id === newSegmentId);
      const res = await fetch('/api/channels/campaigns', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newName.trim(),
          channel: newChannel,
          objective: newObjective.trim() || undefined,
          audience_segment_id: newSegmentId || undefined,
          audience_count: seg?.contact_count ?? 0,
          budget_usd: Number(newBudget) || 0,
          start_date: newStartDate || undefined,
          status: 'draft',
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || 'Failed to create campaign');
        return;
      }
      toast.success(`Created campaign "${newName.trim()}"`);
      setCreateOpen(false);
      setNewName('');
      setNewObjective('');
      setNewSegmentId('');
      await loadAll();
    } finally {
      setCreatingCampaign(false);
    }
  }

  async function handleQuickAction(
    campaignId: string,
    action: 'submit_approval' | 'approve' | 'reject' | 'launch' | 'pause' | 'resume',
  ) {
    const res = await fetch(`/api/channels/campaigns/${encodeURIComponent(campaignId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error(json.error || `Action "${action}" failed`);
      return;
    }
    toast.success(`Campaign ${action.replace('_', ' ')} completed`);
    await loadAll();
  }

  async function handleCreateStrategy(generateWithAi: boolean) {
    if (!stratObjective.trim()) {
      toast.error('Enter a marketing objective first');
      return;
    }
    setGeneratingStrat(true);
    setStratError(null);
    try {
      const res = await fetch('/api/marketing/strategy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          objective: stratObjective.trim(),
          target_audience: stratAudience.trim() || undefined,
          channels: stratChannels,
          summary: generateWithAi ? undefined : stratManualSummary.trim() || stratObjective.trim(),
          generateWithAi,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStratError(json.error || 'Strategy generation failed');
        return;
      }
      toast.success(generateWithAi ? 'AI marketing strategy generated' : 'Marketing strategy saved');
      setStratObjective('');
      setStratAudience('');
      setStratManualSummary('');
      await loadAll();
    } finally {
      setGeneratingStrat(false);
    }
  }

  function toggleChannel(ch: string) {
    setStratChannels((prev) =>
      prev.includes(ch) ? prev.filter((c) => c !== ch) : [...prev, ch]
    );
  }

  async function handleCreateSocialPost(e: React.FormEvent) {
    e.preventDefault();
    if (!postTitle.trim() || !postCaption.trim()) {
      toast.error('Post title and caption are required');
      return;
    }
    setSavingPost(true);
    const targetStatus = postAsDraft
      ? 'draft'
      : postPendingApproval
        ? 'pending_approval'
        : postScheduleAt
          ? 'scheduled'
          : 'published';
    try {
      const res = await fetch('/api/channels/social', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create_post',
          channel: postChannel,
          title: postTitle.trim(),
          caption: postCaption.trim(),
          media_url: postMediaUrl.trim() || undefined,
          scheduled_at: postScheduleAt || undefined,
          status: targetStatus,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || 'Failed to save social post');
        await loadAll();
        return;
      }
      toast.success(
        targetStatus === 'draft'
          ? 'Saved draft post'
          : targetStatus === 'pending_approval'
            ? 'Post saved in DB for approval before auto-posting'
            : targetStatus === 'scheduled'
              ? 'Post scheduled'
              : 'Post published live to Meta',
      );
      setPostTitle('');
      setPostCaption('');
      setPostMediaUrl('');
      setPostScheduleAt('');
      setPostAsDraft(false);
      await loadAll();
    } finally {
      setSavingPost(false);
    }
  }

  async function handleApproveAndPublishPost(postId: string) {
    setPublishingPostId(postId);
    try {
      const res = await fetch('/api/channels/social', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind: 'post', id: postId, action: 'approve_and_publish' }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || 'Live publish failed');
        await loadAll();
        return;
      }
      toast.success('Approved and published to Meta');
      await loadAll();
    } finally {
      setPublishingPostId(null);
    }
  }

  async function handlePublishDuePosts() {
    setPublishingDue(true);
    try {
      const res = await fetch('/api/channels/social/publish-due', { method: 'POST' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || 'Failed to publish scheduled posts');
        return;
      }
      toast.success(`Processed ${json.processed ?? 0} scheduled posts (${json.published ?? 0} published)`);
      await loadAll();
    } finally {
      setPublishingDue(false);
    }
  }

  async function handleReplyComment(commentId: string) {
    const text = (commentReplies[commentId] ?? '').trim();
    if (!text) return;
    setReplyingId(commentId);
    try {
      const res = await fetch('/api/channels/social', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'reply_comment',
          comment_id: commentId,
          reply_text: text,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || 'Reply failed');
        return;
      }
      toast.success('Reply posted');
      setCommentReplies((prev) => ({ ...prev, [commentId]: '' }));
      await loadAll();
    } finally {
      setReplyingId(null);
    }
  }

  async function handleToggleCommentVisibility(comment: SocialComment) {
    const nextStatus = comment.status === 'hidden' ? 'open' : 'hidden';
    const res = await fetch('/api/channels/social', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'comment', id: comment.id, status: nextStatus }),
    });
    if (!res.ok) {
      toast.error('Failed to update comment visibility');
      return;
    }
    toast.success(nextStatus === 'hidden' ? 'Comment hidden' : 'Comment restored');
    await loadAll();
  }

  async function handleConvertCommentToLead(commentId: string) {
    setConvertingCommentId(commentId);
    try {
      const res = await fetch('/api/channels/social', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create_lead',
          comment_id: commentId,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || 'Could not create lead from comment');
        return;
      }
      toast.success(
        json.deduped
          ? 'Lead already linked to this comment'
          : `Lead created in CRM (score ${json.data?.score ?? 0})`,
      );
      await loadAll();
    } catch {
      toast.error('Network error creating lead');
    } finally {
      setConvertingCommentId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Marketing &amp; Social Engagement Hub</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Plan AI-assisted growth strategies, manage Instagram &amp; Facebook posts and comments, enforce approvals, and launch omnichannel campaigns.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => void loadAll()} disabled={loading} className="whitespace-nowrap shrink-0">
            <RefreshCw className={cn('size-3.5 mr-1.5', loading && 'animate-spin')} />
            Refresh
          </Button>
          {canSendMessages && (
            <Button size="sm" onClick={() => setCreateOpen(true)} className="whitespace-nowrap shrink-0">
              <Plus className="size-4 mr-1" />
              New Campaign
            </Button>
          )}
        </div>
      </div>

      {loadError && <AsyncErrorBanner message={loadError} onRetry={() => void loadAll()} />}

      {loading && campaigns.length === 0 ? (
        <AsyncLoadingSkeleton rows={4} />
      ) : (
      <Tabs value={tab} onValueChange={setTab} className="space-y-4">
        <TabsList className="flex-wrap h-auto gap-1">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="social">
            Social &amp; Comments ({socialPosts.length + socialComments.filter((c) => c.status === 'open').length})
          </TabsTrigger>
          <TabsTrigger value="strategy">AI Strategy ({strategies.length})</TabsTrigger>
          <TabsTrigger value="planner">Campaign Planner ({campaigns.length})</TabsTrigger>
          <TabsTrigger value="calendar">Calendar</TabsTrigger>
        </TabsList>

        {/* Overview Tab */}
        <TabsContent value="overview" className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Active Campaigns</CardDescription>
                <CardTitle className="text-3xl font-bold text-emerald-400 in-data-[mode=light]:text-emerald-600">{metrics.active}</CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                Live across WhatsApp, Instagram &amp; Facebook
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Pending Approval</CardDescription>
                <CardTitle className="text-3xl font-bold text-amber-300 in-data-[mode=light]:text-amber-600">{metrics.pendingApproval}</CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                Awaiting Admin or Owner sign-off
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Attributed Leads</CardDescription>
                <CardTitle className="text-3xl font-bold">{metrics.totalLeads}</CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                From active and completed campaigns
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Attributed Revenue</CardDescription>
                <CardTitle className="text-3xl font-bold text-primary">
                  {formatCurrency(metrics.totalRevenue, defaultCurrency)}
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                Tracked CRM revenue from campaign threads
              </CardContent>
            </Card>
          </div>

          <ChannelRoiPanel campaigns={campaigns} />

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">WhatsApp Broadcasts</CardTitle>
                <CardDescription>
                  Send approved Meta WhatsApp templates in bulk to tagged segments.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Link
                  href="/broadcasts"
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
                >
                  Open Broadcast Wizard <ExternalLink className="size-3.5" />
                </Link>
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle className="text-base">AI Content Studio</CardTitle>
                <CardDescription>
                  Generate branded visuals and social creatives for your upcoming launches.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Link
                  href="/content-studio"
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
                >
                  Open Content Studio <ExternalLink className="size-3.5" />
                </Link>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* Social Media & Comments Tab */}
        <TabsContent value="social" className="space-y-5">
          {/* Connected Social Accounts Health */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {socialHealth.length === 0 ? (
              <Card className="md:col-span-2">
                <CardContent className="py-6 flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
                  <span>No Instagram or Facebook pages connected yet.</span>
                  <Link href="/channels" className="text-primary font-medium hover:underline">
                    Connect social channels →
                  </Link>
                </CardContent>
              </Card>
            ) : (
              socialHealth.map((acc) => (
                <Card key={`${acc.channel}-${acc.displayName}`}>
                  <CardHeader className="pb-2">
                    <div className="flex items-center justify-between gap-2">
                      <CardTitle className="text-sm font-semibold flex items-center gap-2">
                        {acc.channel === 'instagram' ? (
                          <Camera className="size-4 text-pink-400" />
                        ) : (
                          <MessagesSquare className="size-4 text-blue-400" />
                        )}
                        {acc.displayName}
                      </CardTitle>
                      <Badge
                        variant="outline"
                        className="text-[10px] capitalize whitespace-nowrap shrink-0 border-zinc-500/40 bg-zinc-500/10 text-zinc-400 in-data-[mode=light]:text-zinc-600"
                      >
                        Disabled
                      </Badge>
                    </div>
                    <CardDescription className="text-xs">
                      {acc.channel === 'instagram' || acc.channel === 'facebook'
                        ? 'Disabled in this workspace — only WhatsApp is active'
                        : acc.webhookSubscribed
                          ? 'Webhooks subscribed'
                          : 'Webhook pending'}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="text-xs space-y-1.5">
                    {acc.channel === 'instagram' || acc.channel === 'facebook' ? (
                      <p className="text-muted-foreground">
                        Channel publishing and comments are paused while WhatsApp is active.
                      </p>
                    ) : acc.missingPermissions.length > 0 ? (
                      <p className="text-amber-300 in-data-[mode=light]:text-amber-700 flex items-center gap-1.5">
                        <ShieldAlert className="size-3.5 shrink-0" />
                        Missing permissions: {acc.missingPermissions.join(', ')}
                      </p>
                    ) : (
                      <p className="text-emerald-400 in-data-[mode=light]:text-emerald-700 flex items-center gap-1.5">
                        <CheckCircle2 className="size-3.5 shrink-0" />
                        Publishing &amp; comment moderation permissions granted
                      </p>
                    )}
                  </CardContent>
                </Card>
              ))
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Post Publisher / Scheduler (Disabled for IG/FB) */}
            <Card className="lg:col-span-5 opacity-70">
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="text-base">Schedule or Publish Social Post</CardTitle>
                  <Badge variant="outline" className="text-[10px] border-zinc-500/40 text-zinc-400">
                    Disabled
                  </Badge>
                </div>
                <CardDescription>
                  Instagram &amp; Facebook publishing is disabled in this workspace. Only WhatsApp broadcasts and campaigns are active.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleCreateSocialPost} className="space-y-3">
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <Label className="text-xs text-muted-foreground">Platform</Label>
                      <Select
                        disabled
                        value={postChannel}
                        onValueChange={(val) => {
                          if (val === 'instagram' || val === 'facebook') setPostChannel(val);
                        }}
                      >
                        <SelectTrigger className="h-9 w-full bg-muted border-border text-sm text-muted-foreground">
                          <SelectValue>
                            {postChannel === 'instagram' ? 'Instagram (Disabled)' : 'Facebook Page (Disabled)'}
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="instagram">Instagram (Disabled)</SelectItem>
                          <SelectItem value="facebook">Facebook Page (Disabled)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs text-muted-foreground">Schedule (optional)</Label>
                      <Input
                        disabled
                        type="datetime-local"
                        value={postScheduleAt}
                        onChange={(e) => setPostScheduleAt(e.target.value)}
                        className="bg-muted border-border h-9 text-xs"
                      />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs text-muted-foreground">Post Title *</Label>
                    <Input
                      disabled
                      value={postTitle}
                      onChange={(e) => setPostTitle(e.target.value)}
                      placeholder="Disabled — IG & FB inactive"
                      className="bg-muted border-border"
                      required
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs text-muted-foreground">Caption *</Label>
                    <Textarea
                      disabled
                      value={postCaption}
                      onChange={(e) => setPostCaption(e.target.value)}
                      rows={3}
                      placeholder="Social publishing disabled while WhatsApp is active."
                      className="bg-muted border-border text-sm"
                      required
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs text-muted-foreground">
                      Media URL {postChannel === 'instagram' ? '(required to publish on IG)' : '(optional)'}
                    </Label>
                    <Input
                      disabled
                      value={postMediaUrl}
                      onChange={(e) => setPostMediaUrl(e.target.value)}
                      placeholder="https://cdn.example.com/creative.jpg"
                      className="bg-muted border-border text-xs"
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="flex flex-wrap items-center gap-3">
                      <Label className="flex items-center gap-1.5 text-xs font-normal text-muted-foreground cursor-pointer">
                        <Checkbox
                          checked={postPendingApproval}
                          disabled
                          onCheckedChange={(checked) => setPostPendingApproval(Boolean(checked))}
                        />
                        Require approval
                      </Label>
                      <Label className="flex items-center gap-1.5 text-xs font-normal text-muted-foreground cursor-pointer">
                        <Checkbox
                          checked={postAsDraft}
                          disabled
                          onCheckedChange={(checked) => setPostAsDraft(Boolean(checked))}
                        />
                        Save as draft
                      </Label>
                    </div>
                    <Button type="submit" size="sm" disabled>
                      {savingPost && <Loader2 className="size-3.5 animate-spin mr-1" />}
                      Publishing Disabled
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>

            {/* Posts & Comment Moderation */}
            <div className="lg:col-span-7 space-y-4">
              <Card>
                <CardHeader className="pb-2 flex flex-row flex-wrap items-center justify-between gap-2">
                  <CardTitle className="text-base">Recent &amp; Scheduled Posts ({socialPosts.length})</CardTitle>
                  {canSendMessages && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={publishingDue}
                      onClick={() => void handlePublishDuePosts()}
                      className="h-7 text-xs"
                    >
                      {publishingDue && <Loader2 className="size-3 animate-spin mr-1" />}
                      Run Due Schedule
                    </Button>
                  )}
                </CardHeader>
                <CardContent className="space-y-2.5">
                  {socialPosts.length === 0 ? (
                    <p className="text-xs text-muted-foreground py-4 text-center">No social posts created yet.</p>
                  ) : (
                    socialPosts.map((post) => {
                      const publishError =
                        post.metrics && typeof post.metrics === 'object' && typeof post.metrics.publish_error === 'string'
                          ? post.metrics.publish_error
                          : null;
                      return (
                        <div key={post.id} className="rounded-lg border border-border bg-muted/30 p-3 space-y-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <Badge variant="outline" className="text-[10px] capitalize shrink-0">
                                {post.channel}
                              </Badge>
                              <span className="text-sm font-semibold text-foreground truncate">{post.title}</span>
                            </div>
                            <div className="flex items-center gap-2">
                              <Badge
                                variant="outline"
                                className={cn(
                                  'text-[10px] capitalize shrink-0',
                                  post.status === 'published'
                                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-400 in-data-[mode=light]:text-emerald-700'
                                    : post.status === 'scheduled'
                                      ? 'border-blue-500/40 bg-blue-500/10 text-blue-300 in-data-[mode=light]:text-blue-700'
                                      : post.status === 'pending_approval'
                                        ? 'border-amber-500/40 bg-amber-500/10 text-amber-300 in-data-[mode=light]:text-amber-700'
                                        : post.status === 'failed'
                                          ? 'border-red-500/40 bg-red-500/10 text-red-400 in-data-[mode=light]:text-red-700'
                                          : 'border-border text-muted-foreground',
                                )}
                              >
                                {post.status.replace(/_/g, ' ')}
                              </Badge>
                              {canApproveWorkflows && post.status !== 'published' && (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  disabled={publishingPostId === post.id}
                                  onClick={() => void handleApproveAndPublishPost(post.id)}
                                  className="h-6 px-2 text-[11px]"
                                >
                                  {publishingPostId === post.id ? (
                                    <Loader2 className="size-3 animate-spin mr-1" />
                                  ) : (
                                    <Rocket className="size-3 mr-1" />
                                  )}
                                  Approve &amp; Publish
                                </Button>
                              )}
                            </div>
                          </div>
                          <p className="text-xs text-muted-foreground line-clamp-2">{post.caption}</p>
                          {publishError && (
                            <p className="text-[11px] text-red-400 in-data-[mode=light]:text-red-700">
                              Publish error: {publishError}
                            </p>
                          )}
                          <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground tabular-nums">
                            <span>Likes: {post.likes_count}</span>
                            <span>Comments: {post.comments_count}</span>
                            <span>Reach: {post.reach_count.toLocaleString()}</span>
                            {post.external_post_id && (
                              <span className="font-mono">Meta ID: {post.external_post_id}</span>
                            )}
                            {post.scheduled_at && (
                              <span>Scheduled: {new Date(post.scheduled_at).toLocaleString()}</span>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base flex items-center gap-2">
                    <MessageSquare className="size-4 text-primary" />
                    Social Comment Moderation ({socialComments.length})
                  </CardTitle>
                  <CardDescription>
                    Auto-captures qualified IG/FB post comments as CRM leads, or convert manually and reply publicly.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  {socialComments.length === 0 ? (
                    <p className="text-xs text-muted-foreground py-4 text-center">No social comments captured yet.</p>
                  ) : (
                    socialComments.map((cmt) => (
                      <div key={cmt.id} className="rounded-lg border border-border bg-muted/30 p-3 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge variant="outline" className="text-[10px] capitalize">
                              {cmt.channel}
                            </Badge>
                            <span className="text-xs font-semibold text-foreground">{cmt.author_name}</span>
                            <Badge
                              variant="outline"
                              className={cn(
                                'text-[10px] capitalize',
                                cmt.status === 'replied'
                                  ? 'border-emerald-500/40 text-emerald-400 in-data-[mode=light]:text-emerald-700'
                                  : cmt.status === 'hidden'
                                    ? 'border-border text-muted-foreground'
                                    : 'border-amber-500/40 text-amber-300 in-data-[mode=light]:text-amber-700',
                              )}
                            >
                              {cmt.status}
                            </Badge>
                            {cmt.lead_id && (
                              <Link
                                href={`/leads?leadId=${encodeURIComponent(cmt.lead_id)}`}
                                className="inline-flex items-center gap-1 rounded border border-emerald-500/35 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-medium text-emerald-400 hover:bg-emerald-500/20 in-data-[mode=light]:text-emerald-700"
                              >
                                <CheckCircle2 className="size-2.5" />
                                Lead{typeof cmt.lead_score === 'number' ? ` · ${cmt.lead_score}` : ''}
                              </Link>
                            )}
                          </div>
                          {canSendMessages && (
                            <div className="flex items-center gap-1">
                              {!cmt.lead_id && cmt.status !== 'hidden' && (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  disabled={convertingCommentId === cmt.id}
                                  className="h-7 text-xs whitespace-nowrap shrink-0"
                                  onClick={() => void handleConvertCommentToLead(cmt.id)}
                                >
                                  {convertingCommentId === cmt.id ? (
                                    <Loader2 className="size-3 animate-spin mr-1" />
                                  ) : (
                                    <UserPlus className="size-3 mr-1" />
                                  )}
                                  Convert to Lead
                                </Button>
                              )}
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                className="h-7 text-xs"
                                onClick={() => void handleToggleCommentVisibility(cmt)}
                              >
                                {cmt.status === 'hidden' ? (
                                  <>
                                    <Eye className="size-3 mr-1" /> Restore
                                  </>
                                ) : (
                                  <>
                                    <EyeOff className="size-3 mr-1" /> Hide
                                  </>
                                )}
                              </Button>
                            </div>
                          )}
                        </div>
                        <p className="text-xs text-foreground">{cmt.comment_text}</p>
                        {cmt.reply_text && (
                          <div className="rounded-md border border-emerald-500/20 bg-emerald-500/5 px-2.5 py-1.5 text-xs text-emerald-200 in-data-[mode=light]:text-emerald-800">
                            <span className="font-semibold">Team Reply:</span> {cmt.reply_text}
                          </div>
                        )}
                        {canSendMessages && cmt.status !== 'hidden' && (
                          <div className="flex gap-2">
                            <Input
                              value={commentReplies[cmt.id] ?? ''}
                              onChange={(e) =>
                                setCommentReplies((prev) => ({ ...prev, [cmt.id]: e.target.value }))
                              }
                              placeholder="Write a public reply..."
                              className="h-8 text-xs bg-muted border-border"
                            />
                            <Button
                              type="button"
                              size="sm"
                              disabled={replyingId === cmt.id || !(commentReplies[cmt.id] ?? '').trim()}
                              onClick={() => void handleReplyComment(cmt.id)}
                              className="h-8 text-xs shrink-0"
                            >
                              {replyingId === cmt.id ? (
                                <Loader2 className="size-3 animate-spin mr-1" />
                              ) : (
                                <Send className="size-3 mr-1" />
                              )}
                              Reply
                            </Button>
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            </div>
          </div>

          {/* Meta API Capability Transparency Matrix */}
          {socialCapabilities.length > 0 && (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">Channel &amp; Meta API Capability Matrix</CardTitle>
                <CardDescription>
                  Live API policy transparency — WACRM never fakes unsupported actions when permissions or Meta eligibility are absent.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {socialCapabilities.map((cap) => (
                    <div key={cap.id} className="rounded-lg border border-border bg-muted/25 p-2.5 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-foreground">{cap.feature}</span>
                        <Badge
                          variant="outline"
                          className={cn(
                            'text-[10px] whitespace-nowrap shrink-0',
                            cap.status === 'supported'
                              ? 'border-emerald-500/40 text-emerald-400 in-data-[mode=light]:text-emerald-700'
                              : cap.status === 'requires_permissions'
                                ? 'border-amber-500/40 text-amber-300 in-data-[mode=light]:text-amber-700'
                                : cap.status === 'requires_eligibility'
                                  ? 'border-blue-500/40 text-blue-300 in-data-[mode=light]:text-blue-700'
                                  : 'border-red-500/40 text-red-400 in-data-[mode=light]:text-red-700',
                          )}
                        >
                          {cap.status.replace(/_/g, ' ')}
                        </Badge>
                      </div>
                      <p className="text-[11px] text-muted-foreground capitalize">
                        {cap.channel} · {cap.details}
                      </p>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        {/* AI Strategy Tab */}
        <TabsContent value="strategy" className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <Sparkles className="size-4 text-primary" />
                Marketing Strategy Builder
              </CardTitle>
              <CardDescription>
                Use Gemini AI to synthesize a concrete execution plan or save a manual strategy brief.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Campaign Objective *</Label>
                <Textarea
                  value={stratObjective}
                  disabled={!canSendMessages}
                  onChange={(e) => setStratObjective(e.target.value)}
                  rows={2}
                  placeholder="Re-engage stalled trial signups and convert 15% into annual plans"
                  className="bg-muted border-border text-sm"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Target Audience</Label>
                <Input
                  value={stratAudience}
                  disabled={!canSendMessages}
                  onChange={(e) => setStratAudience(e.target.value)}
                  placeholder="B2B founders with 70+ lead score"
                  className="bg-muted border-border h-9 text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Channels</Label>
                <div className="flex flex-wrap gap-1.5">
                  {(['whatsapp', 'instagram', 'facebook'] as const).map((ch) => {
                    const isMuted = ch === 'instagram' || ch === 'facebook';
                    return (
                      <Button
                        key={ch}
                        type="button"
                        size="sm"
                        disabled={isMuted}
                        variant={stratChannels.includes(ch) && !isMuted ? 'default' : 'outline'}
                        onClick={() => !isMuted && toggleChannel(ch)}
                        className={cn('h-7 text-xs capitalize', isMuted && 'opacity-50')}
                      >
                        {isMuted ? `${ch} (Disabled)` : ch}
                      </Button>
                    );
                  })}
                </div>
              </div>
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Manual Summary (Optional)</Label>
                <Textarea
                  value={stratManualSummary}
                  disabled={!canSendMessages}
                  onChange={(e) => setStratManualSummary(e.target.value)}
                  rows={2}
                  placeholder="Optional manual summary when saving without AI..."
                  className="bg-muted border-border text-xs"
                />
              </div>

              {stratError && (
                <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs text-amber-200 in-data-[mode=light]:text-amber-800">
                  {stratError}
                </p>
              )}

              <div className="flex flex-wrap gap-2 pt-1">
                <Button
                  type="button"
                  size="sm"
                  disabled={!canSendMessages || generatingStrat || !stratObjective.trim()}
                  onClick={() => void handleCreateStrategy(true)}
                  className="flex-1"
                >
                  {generatingStrat ? (
                    <Loader2 className="size-3.5 animate-spin mr-1" />
                  ) : (
                    <Sparkles className="size-3.5 mr-1" />
                  )}
                  Generate AI Strategy
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={!canSendMessages || generatingStrat || !stratObjective.trim()}
                  onClick={() => void handleCreateStrategy(false)}
                >
                  Save Manual
                </Button>
              </div>
            </CardContent>
          </Card>

          <div className="lg:col-span-2 space-y-3">
            {strategies.length === 0 ? (
              <Card>
                <CardContent className="py-12 text-center text-sm text-muted-foreground">
                  No marketing strategies saved yet.
                </CardContent>
              </Card>
            ) : (
              strategies.map((st) => (
                <Card key={st.id}>
                  <CardHeader className="pb-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <CardTitle className="text-base">{st.title}</CardTitle>
                      <div className="flex items-center gap-1.5">
                        {st.ai_generated && (
                          <Badge variant="outline" className="text-[10px] border-primary/30 text-primary">
                            AI-Generated
                          </Badge>
                        )}
                        <Badge variant="outline" className="text-[10px] capitalize">
                          {st.status}
                        </Badge>
                      </div>
                    </div>
                    <CardDescription className="text-xs">
                      Audience: {st.target_audience} · Channels: {(st.channels ?? []).join(', ')}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-2 text-sm">
                    <p className="text-foreground/90">{st.summary}</p>
                    {st.action_plan && st.action_plan.length > 0 && (
                      <ul className="list-disc pl-5 space-y-1 text-xs text-muted-foreground">
                        {st.action_plan.map((step, idx) => (
                          <li key={idx}>{step}</li>
                        ))}
                      </ul>
                    )}
                  </CardContent>
                </Card>
              ))
            )}
          </div>
        </TabsContent>

        {/* Campaign Planner Tab */}
        <TabsContent value="planner" className="space-y-3">
          {campaigns.length === 0 ? (
            <Card>
              <CardContent className="py-12 text-center text-sm text-muted-foreground">
                No campaigns planned yet. Click &ldquo;New Campaign&rdquo; to launch one.
              </CardContent>
            </Card>
          ) : (
            campaigns.map((camp) => (
              <Card
                key={camp.id}
                className="cursor-pointer hover:border-primary/40 transition-colors"
                onClick={() => {
                  setSelectedCampaign(camp);
                  setDrawerOpen(true);
                }}
              >
                <CardContent className="flex flex-col md:flex-row md:items-center justify-between gap-4 py-4">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Megaphone className="size-4 text-primary shrink-0" />
                      <span className="font-semibold text-foreground">{camp.name}</span>
                      <Badge variant="outline" className="capitalize text-[10px]">
                        {camp.channel}
                      </Badge>
                      <Badge
                        variant="outline"
                        className={cn(
                          'capitalize text-[10px]',
                          camp.status === 'active'
                            ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-400 in-data-[mode=light]:text-emerald-700'
                            : camp.status === 'pending_approval'
                              ? 'border-amber-500/40 bg-amber-500/10 text-amber-300 in-data-[mode=light]:text-amber-700'
                              : 'border-border text-muted-foreground'
                        )}
                      >
                        {camp.status.replace('_', ' ')}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {camp.objective || 'No objective specified'} · Audience {camp.audience_count ?? 0} · Budget{' '}
                      {formatCurrency(Number(camp.budget_usd ?? 0), defaultCurrency)} · Leads {camp.leads_count ?? 0}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                    {canSendMessages && camp.status === 'draft' && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs"
                        onClick={() => void handleQuickAction(camp.id, 'submit_approval')}
                      >
                        Submit Approval
                      </Button>
                    )}
                    {canApproveWorkflows && camp.status === 'pending_approval' && (
                      <>
                        <Button
                          size="sm"
                          className="h-7 text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
                          onClick={() => void handleQuickAction(camp.id, 'approve')}
                        >
                          <CheckCircle2 className="size-3 mr-1" /> Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-xs text-red-400"
                          onClick={() => void handleQuickAction(camp.id, 'reject')}
                        >
                          <XCircle className="size-3 mr-1" /> Reject
                        </Button>
                      </>
                    )}
                    {canSendMessages &&
                      (camp.status === 'approved' || camp.status === 'scheduled' || camp.status === 'draft') && (
                        <Button
                          size="sm"
                          className="h-7 text-xs"
                          onClick={() => void handleQuickAction(camp.id, 'launch')}
                        >
                          <Rocket className="size-3 mr-1" /> Launch
                        </Button>
                      )}
                    {canSendMessages && camp.status === 'active' && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs"
                        onClick={() => void handleQuickAction(camp.id, 'pause')}
                      >
                        <Pause className="size-3 mr-1" /> Pause
                      </Button>
                    )}
                    {canSendMessages && camp.status === 'paused' && (
                      <Button
                        size="sm"
                        className="h-7 text-xs"
                        onClick={() => void handleQuickAction(camp.id, 'resume')}
                      >
                        <Play className="size-3 mr-1" /> Resume
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 text-xs"
                      onClick={() => {
                        setSelectedCampaign(camp);
                        setDrawerOpen(true);
                      }}
                    >
                      Inspect
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))
          )}
        </TabsContent>

        {/* Calendar Tab */}
        <TabsContent value="calendar" className="space-y-3">
          {campaigns.filter((c) => c.start_date).length === 0 ? (
            <Card>
              <CardContent className="py-12 text-center text-sm text-muted-foreground">
                No campaigns have scheduled start dates yet. Set a start date in Campaign Planner.
              </CardContent>
            </Card>
          ) : (
            campaigns
              .filter((c) => c.start_date)
              .sort((a, b) => Date.parse(a.start_date || '') - Date.parse(b.start_date || ''))
              .map((camp) => (
                <Card key={camp.id}>
                  <CardContent className="flex items-center justify-between gap-3 py-3">
                    <div className="flex items-center gap-3">
                      <Calendar className="size-4 text-primary shrink-0" />
                      <div>
                        <p className="text-sm font-medium text-foreground">{camp.name}</p>
                        <p className="text-xs text-muted-foreground">
                          Starts {new Date(camp.start_date!).toLocaleDateString()} · {camp.channel}
                        </p>
                      </div>
                    </div>
                    <Badge variant="outline" className="capitalize text-xs">
                      {camp.status.replace('_', ' ')}
                    </Badge>
                  </CardContent>
                </Card>
              ))
          )}
        </TabsContent>
      </Tabs>
      )}

      <CampaignDetailDrawer
        campaign={selectedCampaign}
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
        segments={segments}
        onUpdated={(updated) => {
          if (updated) setSelectedCampaign(updated);
          void loadAll();
        }}
      />

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="bg-popover border-border text-popover-foreground sm:max-w-md">
          <DialogHeader>
            <DialogTitle>New Marketing Campaign</DialogTitle>
            <DialogDescription>
              Create a campaign brief linked to a customer segment before approval and launch.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateCampaign} className="space-y-3">
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">Campaign Name *</Label>
              <Input
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Q4 VIP Loyalty Winback"
                className="bg-muted border-border"
                required
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Channel</Label>
                <Select
                  value={newChannel}
                  onValueChange={(val) => {
                    if (val === 'whatsapp') setNewChannel(val);
                  }}
                >
                  <SelectTrigger className="h-9 w-full bg-muted border-border text-sm text-foreground">
                    <SelectValue>
                      {newChannel === 'whatsapp'
                        ? 'WhatsApp'
                        : newChannel === 'instagram'
                          ? 'Instagram (Disabled)'
                          : 'Facebook (Disabled)'}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="whatsapp">WhatsApp</SelectItem>
                    <SelectItem value="instagram" disabled>
                      Instagram (Disabled)
                    </SelectItem>
                    <SelectItem value="facebook" disabled>
                      Facebook (Disabled)
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Target Segment</Label>
                <Select
                  value={newSegmentId || '__none__'}
                  onValueChange={(val) => setNewSegmentId(val && val !== '__none__' ? val : '')}
                >
                  <SelectTrigger className="h-9 w-full bg-muted border-border text-sm text-foreground">
                    <SelectValue>
                      {newSegmentId
                        ? (() => {
                            const seg = segments.find((s) => s.id === newSegmentId);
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
            </div>
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">Objective</Label>
              <Input
                value={newObjective}
                onChange={(e) => setNewObjective(e.target.value)}
                placeholder="Book product walkthroughs"
                className="bg-muted border-border"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Budget ({defaultCurrency})</Label>
                <Input
                  type="number"
                  value={newBudget}
                  onChange={(e) => setNewBudget(e.target.value)}
                  className="bg-muted border-border"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Start Date</Label>
                <Input
                  type="date"
                  value={newStartDate}
                  onChange={(e) => setNewStartDate(e.target.value)}
                  className="bg-muted border-border"
                />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={creatingCampaign || !newName.trim()}>
                {creatingCampaign && <Loader2 className="size-4 animate-spin mr-1" />}
                Create Campaign
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
