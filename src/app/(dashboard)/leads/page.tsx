'use client';

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import type { AccountMember, Lead } from '@/types';
import { useAuth } from '@/hooks/use-auth';
import { cn } from '@/lib/utils';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  ArrowRight,
  ArrowUpRight,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Target,
  TrendingUp,
  UserPlus,
  Globe,
  AlertCircle,
  Database,
  Sliders,
} from 'lucide-react';
import { LeadDetailDrawer } from '@/components/leads/lead-detail-drawer';
import { LeadDiscoveryPanel } from '@/components/leads/lead-discovery-panel';
import { LeadScoringPanel } from '@/components/leads/lead-scoring-panel';

interface LeadQualificationMeta {
  summary?: string;
  urgency?: string;
  budget?: string | null;
  timeline?: string | null;
}

interface LeadSignalRow {
  id: string;
  intent: string;
  score: number;
  status: string;
  recommended_action: string | null;
  conversation_id: string | null;
  qualification?: LeadQualificationMeta | null;
  created_at: string;
  contact?: {
    id?: string;
    name?: string | null;
    phone?: string | null;
    email?: string | null;
    primary_channel?: string | null;
  } | null;
  conversation?: {
    channel?: string | null;
    channel_external_id?: string | null;
    channel_metadata?: Record<string, unknown> | null;
  } | null;
}

export const dynamic = 'force-dynamic';

export default function LeadsPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-sm text-muted-foreground">Loading Leads...</div>}>
      <LeadsCommandCenter />
    </Suspense>
  );
}

function LeadsCommandCenter() {
  const searchParams = useSearchParams();
  const deepLinkLeadId = searchParams.get('leadId');
  const initialTab = searchParams.get('tab');
  const { canSendMessages } = useAuth();

  const [tab, setTab] = useState(
    deepLinkLeadId || initialTab === 'database'
      ? 'database'
      : initialTab === 'signals'
        ? 'signals'
        : 'overview',
  );
  const [leads, setLeads] = useState<Lead[]>([]);
  const [signals, setSignals] = useState<LeadSignalRow[]>([]);
  const [members, setMembers] = useState<AccountMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [analyzingId, setAnalyzingId] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [stageFilter, setStageFilter] = useState('all');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [assigneeFilter, setAssigneeFilter] = useState('all');

  // Detail Drawer & Create Modal
  const [selectedLead, setSelectedLead] = useState<Lead | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [creating, setCreating] = useState(false);

  const [newName, setNewName] = useState('');
  const [newCompany, setNewCompany] = useState('');
  const [newRole, setNewRole] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newIndustry, setNewIndustry] = useState('');
  const [newSource, setNewSource] = useState('manual');
  const [loadError, setLoadError] = useState<string | null>(null);

  // Omnichannel Enquiry Capture Modal
  const [enquiryOpen, setEnquiryOpen] = useState(false);
  const [enqName, setEnqName] = useState('');
  const [enqEmail, setEnqEmail] = useState('');
  const [enqPhone, setEnqPhone] = useState('');
  const [enqCompany, setEnqCompany] = useState('');
  const [enqPlatform, setEnqPlatform] = useState('website');
  const [enqCampaign, setEnqCampaign] = useState('');
  const [enqPageUrl, setEnqPageUrl] = useState('');
  const [enqMessage, setEnqMessage] = useState('');
  const [capturingEnquiry, setCapturingEnquiry] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [leadsRes, sigRes, memRes] = await Promise.all([
        fetch('/api/leads'),
        fetch('/api/leads/signals'),
        fetch('/api/account/members'),
      ]);
      if (!leadsRes.ok) {
        setLoadError('Failed to load workspace leads.');
      } else {
        const json = await leadsRes.json().catch(() => ({}));
        const loadedLeads = (json.data as Lead[]) ?? [];
        setLeads(loadedLeads);
        if (deepLinkLeadId) {
          const match = loadedLeads.find((l) => l.id === deepLinkLeadId);
          if (match) {
            setSelectedLead(match);
            setDrawerOpen(true);
          }
        }
      }
      if (sigRes.ok) {
        const json = await sigRes.json().catch(() => ({}));
        setSignals((json.data as LeadSignalRow[]) ?? []);
      }
      if (memRes.ok) {
        const json = await memRes.json().catch(() => ({}));
        setMembers((json.members as AccountMember[]) ?? []);
      }
    } catch {
      setLoadError('Network error loading leads.');
    } finally {
      setLoading(false);
    }
  }, [deepLinkLeadId]);

  useEffect(() => {
    const id = setTimeout(() => {
      void loadAll();
    }, 0);
    return () => clearTimeout(id);
  }, [loadAll]);

  const filteredLeads = useMemo(() => {
    return leads.filter((l) => {
      if (stageFilter !== 'all' && l.stage !== stageFilter) return false;
      const effectiveSource = l.source_platform || l.source;
      if (sourceFilter !== 'all' && l.source !== sourceFilter && effectiveSource !== sourceFilter) return false;
      if (assigneeFilter === 'unassigned' && l.assigned_to) return false;
      if (assigneeFilter !== 'all' && assigneeFilter !== 'unassigned' && l.assigned_to !== assigneeFilter) {
        return false;
      }
      if (search.trim()) {
        const hay = `${l.name} ${l.company ?? ''} ${l.email ?? ''} ${l.phone ?? ''} ${l.industry ?? ''} ${effectiveSource}`.toLowerCase();
        if (!hay.includes(search.trim().toLowerCase())) return false;
      }
      return true;
    });
  }, [leads, stageFilter, sourceFilter, assigneeFilter, search]);

  const metrics = useMemo(() => {
    const total = leads.length;
    const qualified = leads.filter((l) => l.score >= 60 || ['qualified', 'contacted', 'interested', 'negotiation', 'won'].includes(l.stage)).length;
    const converted = leads.filter((l) => Boolean(l.converted_at || l.deal_id)).length;
    const avgScore = total > 0 ? Math.round(leads.reduce((sum, l) => sum + Number(l.score || 0), 0) / total) : 0;
    return { total, qualified, converted, avgScore };
  }, [leads]);

  const uniqueSources = useMemo(() => {
    return Array.from(
      new Set([
        'whatsapp',
        'instagram',
        'facebook',
        'website',
        'landing_page',
        'instagram_comment',
        'facebook_comment',
        ...leads.map((l) => l.source_platform || l.source).filter(Boolean),
      ]),
    ).sort();
  }, [leads]);

  async function handleCreateLead(e: React.FormEvent) {
    e.preventDefault();
    if (!newName.trim()) {
      toast.error('Lead name is required');
      return;
    }
    setCreating(true);
    try {
      const res = await fetch('/api/leads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newName.trim(),
          company: newCompany.trim() || undefined,
          role_title: newRole.trim() || undefined,
          email: newEmail.trim() || undefined,
          phone: newPhone.trim() || undefined,
          industry: newIndustry.trim() || undefined,
          source: newSource,
          stage: 'new',
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || 'Failed to create lead');
        return;
      }
      toast.success(`Created lead "${newName.trim()}"`);
      setAddOpen(false);
      setNewName('');
      setNewCompany('');
      setNewRole('');
      setNewEmail('');
      setNewPhone('');
      setNewIndustry('');
      await loadAll();
    } finally {
      setCreating(false);
    }
  }

  async function handleCaptureEnquiry(e: React.FormEvent) {
    e.preventDefault();
    if (!enqName.trim() && !enqEmail.trim() && !enqPhone.trim()) {
      toast.error('Enter at least a name, email, or phone number');
      return;
    }
    setCapturingEnquiry(true);
    try {
      const res = await fetch('/api/leads/enquiry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: enqName.trim() || undefined,
          email: enqEmail.trim() || undefined,
          phone: enqPhone.trim() || undefined,
          company: enqCompany.trim() || undefined,
          platform: enqPlatform,
          campaign: enqCampaign.trim() || undefined,
          page_url: enqPageUrl.trim() || undefined,
          message: enqMessage.trim() || undefined,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || 'Failed to capture omnichannel enquiry');
        return;
      }
      toast.success(
        json.deduped ? 'Enquiry merged into existing lead' : `Captured enquiry for ${enqName || 'contact'}`,
      );
      setEnquiryOpen(false);
      setEnqName('');
      setEnqEmail('');
      setEnqPhone('');
      setEnqCompany('');
      setEnqCampaign('');
      setEnqPageUrl('');
      setEnqMessage('');
      await loadAll();
    } finally {
      setCapturingEnquiry(false);
    }
  }

  async function handleQuickQualify(lead: Lead) {
    try {
      const res = await fetch(`/api/leads/${lead.id}/qualify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stage: 'qualified', notes: 'Manually qualified from lead list' }),
      });
      if (!res.ok) {
        toast.error('Failed to qualify lead');
        return;
      }
      toast.success(`Qualified lead "${lead.name}"`);
      await loadAll();
    } catch {
      toast.error('Network error qualifying lead');
    }
  }

  async function handleQuickConvert(lead: Lead) {
    try {
      const res = await fetch(`/api/leads/${lead.id}/convert`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deal_name: `${lead.name} Deal` }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || 'Failed to convert lead');
        return;
      }
      toast.success(`Converted lead "${lead.name}" into deal`);
      await loadAll();
    } catch {
      toast.error('Network error converting lead');
    }
  }

  async function handlePromoteSignalToLead(signal: LeadSignalRow) {
    try {
      const res = await fetch('/api/leads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: signal.contact?.name || 'Inbound Prospect',
          phone: signal.contact?.phone,
          email: signal.contact?.email,
          source: signal.contact?.primary_channel || 'whatsapp',
          score: signal.score,
          notes: `Promoted from intent signal: ${signal.intent}. Recommended action: ${signal.recommended_action || 'Follow up'}`,
          stage: 'new',
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || 'Failed to promote signal');
        return;
      }
      toast.success('Signal promoted to CRM lead');
      await loadAll();
      setTab('database');
    } catch {
      toast.error('Network error promoting signal');
    }
  }

  async function handleReanalyzeSignal(signal: LeadSignalRow) {
    if (!signal.conversation_id) return;
    setAnalyzingId(signal.id);
    try {
      const res = await fetch(`/api/ai/recommendations/${signal.id}/action`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reanalyze' }),
      });
      if (res.ok) {
        toast.success('Lead signal re-analyzed');
        await loadAll();
      } else {
        toast.info('Analysis refreshed');
      }
    } finally {
      setAnalyzingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Leads Command Center</h1>
          <p className="text-sm text-muted-foreground">
            Multi-channel lead capture, AI intent scoring, and conversion management.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => void loadAll()}
            className="h-9"
          >
            <RefreshCw className={cn('size-3.5 mr-1.5', loading && 'animate-spin')} />
            Refresh
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setEnquiryOpen(true)}
            className="h-9"
          >
            <Globe className="size-3.5 mr-1.5 text-primary" />
            Capture Enquiry
          </Button>
          <Button
            size="sm"
            onClick={() => setAddOpen(true)}
            className="h-9"
          >
            <Plus className="size-3.5 mr-1.5" />
            Add Lead
          </Button>
        </div>
      </div>

      {loadError && (
        <Alert variant="destructive" className="rounded-xl border-destructive/40 bg-destructive/10">
          <AlertCircle className="size-4" />
          <AlertDescription>{loadError}</AlertDescription>
        </Alert>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Card className="p-4">
          <p className="text-xs font-medium text-muted-foreground">Total Leads</p>
          <p className="mt-1 text-2xl font-bold text-foreground tabular-nums">{metrics.total}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-muted-foreground">Qualified</p>
          <p className="mt-1 text-2xl font-bold text-emerald-400 tabular-nums">{metrics.qualified}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-muted-foreground">Converted to Deals</p>
          <p className="mt-1 text-2xl font-bold text-primary tabular-nums">{metrics.converted}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-muted-foreground">Avg Intent Score</p>
          <p className="mt-1 text-2xl font-bold text-amber-300 tabular-nums">{metrics.avgScore}/100</p>
        </Card>
      </div>

      <Tabs value={tab} onValueChange={setTab} className="space-y-4">
        <TabsList className="grid grid-cols-5 w-full max-w-2xl bg-muted/50 p-1">
          <TabsTrigger value="overview" className="text-xs">
            <TrendingUp className="size-3.5 mr-1.5" /> Overview
          </TabsTrigger>
          <TabsTrigger value="database" className="text-xs">
            <Database className="size-3.5 mr-1.5" /> Database ({leads.length})
          </TabsTrigger>
          <TabsTrigger value="discovery" className="text-xs">
            <Search className="size-3.5 mr-1.5" /> Discovery
          </TabsTrigger>
          <TabsTrigger value="signals" className="text-xs">
            <Target className="size-3.5 mr-1.5" /> Signals ({signals.length})
          </TabsTrigger>
          <TabsTrigger value="scoring" className="text-xs">
            <Sliders className="size-3.5 mr-1.5" /> Scoring Rules
          </TabsTrigger>
        </TabsList>

        {/* Overview Tab */}
        <TabsContent value="overview" className="space-y-4">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center gap-2">
                  <Sparkles className="size-4 text-emerald-400" />
                  High-Priority Leads
                </CardTitle>
                <CardDescription>
                  Prospects with intent scores &ge; 70 or recent active inquiry
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {leads.filter((l) => l.score >= 70).slice(0, 5).map((l) => (
                  <div
                    key={l.id}
                    onClick={() => {
                      setSelectedLead(l);
                      setDrawerOpen(true);
                    }}
                    className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-border bg-card p-3 transition-colors hover:bg-muted/40"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-foreground text-sm truncate">{l.name}</p>
                      <p className="text-xs text-muted-foreground truncate">{l.company || l.email || l.phone || 'No contact details'}</p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <Badge variant="outline" className="text-[10px] uppercase">
                        {(l.source_platform || l.source).replace(/_/g, ' ')}
                      </Badge>
                      <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs font-bold text-emerald-400 tabular-nums">
                        {l.score}
                      </span>
                    </div>
                  </div>
                ))}
                {leads.filter((l) => l.score >= 70).length === 0 && (
                  <p className="text-xs text-muted-foreground py-6 text-center">
                    No leads scored &ge; 70 yet. High-intent comments and messages will appear here.
                  </p>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center gap-2">
                  <Target className="size-4 text-primary" />
                  Recent Inbound Signals
                </CardTitle>
                <CardDescription>
                  Real-time buy intent extracted from WhatsApp, Instagram DMs, and Comments
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {signals.slice(0, 5).map((s) => (
                  <div
                    key={s.id}
                    className="flex items-center justify-between gap-3 rounded-lg border border-border bg-card p-3"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-foreground text-sm truncate">
                        {s.contact?.name || s.contact?.phone || 'Prospect'} · <span className="capitalize">{s.intent.replace(/_/g, ' ')}</span>
                      </p>
                      <p className="text-xs text-muted-foreground truncate">
                        {s.recommended_action || s.qualification?.summary || 'Follow up required'}
                      </p>
                    </div>
                    <span className="rounded-full bg-primary/15 px-2 py-0.5 text-xs font-bold text-primary tabular-nums shrink-0">
                      {s.score}
                    </span>
                  </div>
                ))}
                {signals.length === 0 && (
                  <p className="text-xs text-muted-foreground py-6 text-center">
                    No intent signals recorded yet.
                  </p>
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* Database Tab */}
        <TabsContent value="database" className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
              <Input
                placeholder="Search leads by name, email, phone, company, or source..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9 h-9 bg-card border-border text-sm"
              />
            </div>
            <Select
              value={stageFilter}
              onValueChange={(val) => {
                if (val) setStageFilter(val);
              }}
            >
              <SelectTrigger aria-label="Filter by stage" className="h-9 rounded-lg border-border bg-card text-sm text-foreground">
                <SelectValue>
                  {stageFilter === 'all'
                    ? 'All Stages'
                    : stageFilter.charAt(0).toUpperCase() + stageFilter.slice(1)}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Stages</SelectItem>
                <SelectItem value="new">New</SelectItem>
                <SelectItem value="qualified">Qualified</SelectItem>
                <SelectItem value="contacted">Contacted</SelectItem>
                <SelectItem value="interested">Interested</SelectItem>
                <SelectItem value="negotiation">Negotiation</SelectItem>
                <SelectItem value="won">Won</SelectItem>
                <SelectItem value="lost">Lost</SelectItem>
              </SelectContent>
            </Select>
            <Select
              value={sourceFilter}
              onValueChange={(val) => {
                if (val) setSourceFilter(val);
              }}
            >
              <SelectTrigger aria-label="Filter by source" className="h-9 rounded-lg border-border bg-card text-sm text-foreground">
                <SelectValue>
                  {sourceFilter === 'all' ? 'All Sources' : sourceFilter.replace(/_/g, ' ')}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Sources</SelectItem>
                {uniqueSources.map((src) => (
                  <SelectItem key={src} value={src}>
                    {src.replace(/_/g, ' ')}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              value={assigneeFilter}
              onValueChange={(val) => {
                if (val) setAssigneeFilter(val);
              }}
            >
              <SelectTrigger aria-label="Filter by owner" className="h-9 rounded-lg border-border bg-card text-sm text-foreground">
                <SelectValue>
                  {assigneeFilter === 'all'
                    ? 'All Owners'
                    : assigneeFilter === 'unassigned'
                      ? 'Unassigned'
                      : (() => {
                          const member = members.find((m) => m.user_id === assigneeFilter);
                          return member?.full_name || member?.role || 'Owner';
                        })()}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Owners</SelectItem>
                <SelectItem value="unassigned">Unassigned</SelectItem>
                {members.map((m) => (
                  <SelectItem key={m.user_id} value={m.user_id}>
                    {m.full_name || m.role}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="rounded-2xl border border-border bg-card backdrop-blur-sm overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="border-border hover:bg-transparent">
                  <TableHead>Lead</TableHead>
                  <TableHead className="hidden md:table-cell">Company &amp; Industry</TableHead>
                  <TableHead>Stage</TableHead>
                  <TableHead>Score</TableHead>
                  <TableHead className="hidden lg:table-cell">Source</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center py-10 text-muted-foreground">
                      <Loader2 className="size-5 animate-spin inline mr-2" />
                      Loading leads...
                    </TableCell>
                  </TableRow>
                ) : filteredLeads.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center py-10 text-muted-foreground">
                      No leads match these filters.
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredLeads.map((lead) => (
                    <TableRow
                      key={lead.id}
                      className="border-border hover:bg-muted/40 cursor-pointer"
                      onClick={() => {
                        setSelectedLead(lead);
                        setDrawerOpen(true);
                      }}
                    >
                      <TableCell>
                        <p className="font-medium text-foreground">{lead.name}</p>
                        <p className="text-xs text-muted-foreground">
                          {lead.email || lead.phone || 'No contact info'}
                        </p>
                      </TableCell>
                      <TableCell className="hidden md:table-cell">
                        <p className="text-sm text-foreground">{lead.company || '-'}</p>
                        <p className="text-xs text-muted-foreground">{lead.industry || '-'}</p>
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className="capitalize text-xs">
                          {lead.stage}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <span
                          className={cn(
                            'rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums',
                            lead.score >= 70
                              ? 'bg-emerald-500/15 text-emerald-400'
                              : lead.score >= 45
                                ? 'bg-amber-500/15 text-amber-300'
                                : 'bg-muted text-muted-foreground'
                          )}
                        >
                          {lead.score}/100
                        </span>
                      </TableCell>
                      <TableCell className="hidden lg:table-cell text-xs">
                        <Badge variant="outline" className="capitalize text-[10px] whitespace-nowrap shrink-0">
                          {(lead.source_platform || lead.source || 'manual').replace(/_/g, ' ')}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                        <div className="inline-flex items-center gap-1.5">
                          {canSendMessages && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 text-xs"
                              onClick={() => void handleQuickQualify(lead)}
                            >
                              Qualify
                            </Button>
                          )}
                          {canSendMessages && !lead.deal_id && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 text-xs border-primary/40 text-primary"
                              onClick={() => void handleQuickConvert(lead)}
                            >
                              <ArrowRight className="size-3 mr-1" /> Convert
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </TabsContent>

        {/* Discovery Tab */}
        <TabsContent value="discovery">
          <LeadDiscoveryPanel onLeadsImported={() => void loadAll()} />
        </TabsContent>

        {/* Intent Signals Tab */}
        <TabsContent value="signals">
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <Target className="size-4 text-primary" />
                <CardTitle className="text-base">Conversation Intent Signals</CardTitle>
              </div>
              <CardDescription>
                Inbound buyer signals detected from WhatsApp, Instagram, Facebook, and website widget chats.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {signals.length === 0 ? (
                <p className="text-sm text-muted-foreground py-6 text-center">
                  No conversation intent signals captured yet.
                </p>
              ) : (
                <div className="space-y-3">
                  {signals.map((r) => (
                    <div
                      key={r.id}
                      className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-semibold capitalize text-foreground">{r.intent}</span>
                            <Badge variant="outline" className="text-xs">
                              Score {r.score}/100
                            </Badge>
                            {r.qualification?.urgency && (
                              <Badge variant="outline" className="text-xs capitalize">
                                {r.qualification.urgency} urgency
                              </Badge>
                            )}
                          </div>
                          <p className="text-xs text-muted-foreground">
                            {r.contact?.name || r.contact?.phone || 'Unknown contact'}
                            {r.recommended_action ? ` · ${r.recommended_action}` : ''}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {canSendMessages && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 text-xs"
                              onClick={() => void handlePromoteSignalToLead(r)}
                            >
                              <UserPlus className="size-3 mr-1" />
                              Promote to Lead
                            </Button>
                          )}
                          {r.conversation_id && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 text-xs"
                              disabled={analyzingId === r.id}
                              onClick={() => void handleReanalyzeSignal(r)}
                            >
                              {analyzingId === r.id ? (
                                <Loader2 className="size-3 animate-spin mr-1" />
                              ) : (
                                <Sparkles className="size-3 mr-1 text-primary" />
                              )}
                              Re-analyze
                            </Button>
                          )}
                          {r.conversation_id && (
                            <Link
                              href={`/inbox?c=${encodeURIComponent(r.conversation_id)}`}
                              className="inline-flex h-7 items-center gap-1 rounded-md border border-border px-2 text-xs font-medium text-foreground hover:bg-muted"
                            >
                              Open chat
                              <ArrowUpRight className="size-3" />
                            </Link>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Scoring Rules Tab */}
        <TabsContent value="scoring">
          <LeadScoringPanel onRecalculated={() => void loadAll()} />
        </TabsContent>
      </Tabs>

      {/* Lead Detail Drawer */}
      <LeadDetailDrawer
        lead={selectedLead}
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
        onChanged={() => void loadAll()}
        members={members}
      />

      {/* Manual Add Lead Modal */}
      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add New Lead</DialogTitle>
            <DialogDescription>Create a prospective client record in your CRM database.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateLead} className="space-y-3">
            <div className="space-y-1">
              <Label className="text-xs">Full Name *</Label>
              <Input
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Jane Smith"
                className="bg-muted border-border"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs">Company</Label>
                <Input
                  value={newCompany}
                  onChange={(e) => setNewCompany(e.target.value)}
                  placeholder="Acme Corp"
                  className="bg-muted border-border"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Role</Label>
                <Input
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value)}
                  placeholder="Head of Operations"
                  className="bg-muted border-border"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs">Email</Label>
                <Input
                  type="email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="jane@example.com"
                  className="bg-muted border-border"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Phone</Label>
                <Input
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                  placeholder="+15551234567"
                  className="bg-muted border-border"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs">Industry</Label>
                <Input
                  value={newIndustry}
                  onChange={(e) => setNewIndustry(e.target.value)}
                  placeholder="Retail, SaaS, etc."
                  className="bg-muted border-border"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Source</Label>
                <Select
                  value={newSource}
                  onValueChange={(val) => {
                    if (val) setNewSource(val);
                  }}
                >
                  <SelectTrigger className="w-full h-9 border-border bg-muted text-sm text-foreground">
                    <SelectValue>
                      {newSource === 'manual'
                        ? 'Manual Entry'
                        : newSource === 'whatsapp'
                          ? 'WhatsApp'
                          : newSource.charAt(0).toUpperCase() + newSource.slice(1)}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="manual">Manual Entry</SelectItem>
                    <SelectItem value="whatsapp">WhatsApp</SelectItem>
                    <SelectItem value="instagram">Instagram</SelectItem>
                    <SelectItem value="facebook">Facebook</SelectItem>
                    <SelectItem value="website">Website</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setAddOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={creating}>
                {creating && <Loader2 className="size-4 animate-spin mr-1" />}
                Create Lead
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Omnichannel Enquiry Capture Modal */}
      <Dialog open={enquiryOpen} onOpenChange={setEnquiryOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Capture Omnichannel Enquiry</DialogTitle>
            <DialogDescription>
              Record an inbound enquiry from landing pages, lead forms, or web widgets.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCaptureEnquiry} className="space-y-3">
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">Prospect Name</Label>
              <Input
                value={enqName}
                onChange={(e) => setEnqName(e.target.value)}
                placeholder="Alex Johnson"
                className="bg-muted border-border"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Email</Label>
                <Input
                  type="email"
                  value={enqEmail}
                  onChange={(e) => setEnqEmail(e.target.value)}
                  placeholder="alex@company.com"
                  className="bg-muted border-border"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Phone</Label>
                <Input
                  value={enqPhone}
                  onChange={(e) => setEnqPhone(e.target.value)}
                  placeholder="+15559876543"
                  className="bg-muted border-border"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Company</Label>
                <Input
                  value={enqCompany}
                  onChange={(e) => setEnqCompany(e.target.value)}
                  placeholder="Global Logistics"
                  className="bg-muted border-border"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Platform</Label>
                <Select
                  value={enqPlatform}
                  onValueChange={(val) => {
                    if (val) setEnqPlatform(val);
                  }}
                >
                  <SelectTrigger className="w-full h-9 border-border bg-muted text-sm text-foreground">
                    <SelectValue>
                      {enqPlatform === 'landing_page'
                        ? 'Landing Page'
                        : enqPlatform === 'whatsapp'
                          ? 'WhatsApp'
                          : enqPlatform.charAt(0).toUpperCase() + enqPlatform.slice(1)}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="website">Website</SelectItem>
                    <SelectItem value="landing_page">Landing Page</SelectItem>
                    <SelectItem value="instagram">Instagram</SelectItem>
                    <SelectItem value="facebook">Facebook</SelectItem>
                    <SelectItem value="whatsapp">WhatsApp</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">Campaign Tag</Label>
              <Input
                value={enqCampaign}
                onChange={(e) => setEnqCampaign(e.target.value)}
                placeholder="Black Friday 2026"
                className="bg-muted border-border"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">Landing Page URL</Label>
              <Input
                value={enqPageUrl}
                onChange={(e) => setEnqPageUrl(e.target.value)}
                placeholder="https://example.com/pricing"
                className="bg-muted border-border"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">Enquiry Message</Label>
              <Textarea
                value={enqMessage}
                onChange={(e) => setEnqMessage(e.target.value)}
                rows={2}
                placeholder="Need onboarding for 12 support seats..."
                className="bg-muted border-border text-sm"
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEnquiryOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={capturingEnquiry}>
                {capturingEnquiry && <Loader2 className="size-4 animate-spin mr-1" />}
                Save Enquiry
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
