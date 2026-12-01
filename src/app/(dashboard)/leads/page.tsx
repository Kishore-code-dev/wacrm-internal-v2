'use client';

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import type { AccountMember, Lead, LeadStage } from '@/types';
import { useAuth } from '@/hooks/use-auth';
import { cn } from '@/lib/utils';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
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

const STAGE_OPTIONS: LeadStage[] = [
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

export default function LeadsPage() {
  return (
    <Suspense fallback={null}>
      <LeadsCommandCenter />
    </Suspense>
  );
}

function LeadsCommandCenter() {
  const searchParams = useSearchParams();
  const deepLinkLeadId = searchParams.get('leadId');
  const { canSendMessages } = useAuth();

  const [tab, setTab] = useState(deepLinkLeadId ? 'database' : 'overview');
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
          name: enqName.trim(),
          email: enqEmail.trim() || undefined,
          phone: enqPhone.trim() || undefined,
          company: enqCompany.trim() || undefined,
          source_platform: enqPlatform,
          campaign: enqCampaign.trim() || undefined,
          page_url: enqPageUrl.trim() || undefined,
          message: enqMessage.trim() || undefined,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || 'Enquiry capture failed');
        return;
      }
      toast.success(json.deduped ? 'Duplicate enquiry already recorded' : `Captured ${enqPlatform} enquiry`);
      setEnquiryOpen(false);
      setEnqName('');
      setEnqEmail('');
      setEnqPhone('');
      setEnqCompany('');
      setEnqCampaign('');
      setEnqPageUrl('');
      setEnqMessage('');
      await loadAll();
      setTab('database');
    } finally {
      setCapturingEnquiry(false);
    }
  }

  async function handleQuickQualify(lead: Lead) {
    const res = await fetch(`/api/leads/${encodeURIComponent(lead.id)}/qualify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ useAi: false }),
    });
    const json = await res.json().catch(() => ({}));
    if (res.ok) {
      toast.success(`Scored ${lead.name}: ${json.data?.score ?? 0}/100`);
      await loadAll();
    } else {
      toast.error(json.error || 'Failed to qualify');
    }
  }

  async function handleQuickConvert(lead: Lead) {
    const res = await fetch(`/api/leads/${encodeURIComponent(lead.id)}/convert`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ createDeal: true }),
    });
    const json = await res.json().catch(() => ({}));
    if (res.ok) {
      toast.success(`Converted "${lead.name}" to Contact + Deal`);
      await loadAll();
    } else {
      toast.error(json.error || 'Conversion failed');
    }
  }

  async function handleReanalyzeSignal(row: LeadSignalRow) {
    if (!row.conversation_id) return;
    setAnalyzingId(row.id);
    try {
      const res = await fetch('/api/leads/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ conversationId: row.conversation_id }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || 'Lead analysis failed');
        return;
      }
      toast.success(`Lead re-scored (${json.analysis?.score ?? 0}/100)`);
      await loadAll();
    } finally {
      setAnalyzingId(null);
    }
  }

  async function handlePromoteSignalToLead(row: LeadSignalRow) {
    const res = await fetch('/api/leads', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: row.contact?.name || row.contact?.phone || `Inbound ${row.intent} lead`,
        phone: row.contact?.phone || undefined,
        email: row.contact?.email || undefined,
        contact_id: row.contact?.id || undefined,
        conversation_id: row.conversation_id || undefined,
        source: row.conversation?.channel || row.contact?.primary_channel || 'whatsapp',
        stage: row.score >= 60 ? 'qualified' : 'new',
        score: row.score,
        notes: row.qualification?.summary || row.recommended_action || undefined,
      }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error(json.error || 'Failed to promote signal');
      return;
    }
    toast.success('Promoted intent signal into Leads Database');
    await loadAll();
    setTab('database');
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Leads &amp; Qualification Engine</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Discover, capture, score, qualify, and convert high-intent prospects into Contacts and Pipeline Deals.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => void loadAll()} disabled={loading} className="whitespace-nowrap shrink-0">
            <RefreshCw className={cn('size-3.5 mr-1.5', loading && 'animate-spin')} />
            Refresh
          </Button>
          {canSendMessages && (
            <>
              <Button variant="outline" size="sm" onClick={() => setEnquiryOpen(true)} className="whitespace-nowrap shrink-0">
                <Globe className="size-3.5 mr-1.5 text-primary" />
                Capture Enquiry
              </Button>
              <Button size="sm" onClick={() => setAddOpen(true)} className="whitespace-nowrap shrink-0">
                <Plus className="size-4 mr-1" />
                Add Lead
              </Button>
            </>
          )}
        </div>
      </div>

      {loadError && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-2.5 text-sm text-destructive">
          <span className="flex items-center gap-2">
            <AlertCircle className="size-4 shrink-0" />
            {loadError}
          </span>
          <Button size="sm" variant="outline" onClick={() => void loadAll()} className="h-7 text-xs border-destructive/40">
            Retry
          </Button>
        </div>
      )}

      <Tabs value={tab} onValueChange={setTab} className="space-y-4">
        <TabsList className="flex-wrap h-auto gap-1">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="database">Database ({leads.length})</TabsTrigger>
          <TabsTrigger value="discovery">Discovery &amp; CSV Import</TabsTrigger>
          <TabsTrigger value="signals">Intent Signals ({signals.length})</TabsTrigger>
          <TabsTrigger value="scoring">Scoring Rules</TabsTrigger>
        </TabsList>

        {/* Overview Tab */}
        <TabsContent value="overview" className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Total Leads</CardDescription>
                <CardTitle className="text-3xl font-bold">{metrics.total}</CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                Active across all acquisition channels
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Qualified (Score 60+)</CardDescription>
                <CardTitle className="text-3xl font-bold text-emerald-400">{metrics.qualified}</CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                Ready for rep outreach or deal creation
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Converted to CRM / Deal</CardDescription>
                <CardTitle className="text-3xl font-bold text-primary">{metrics.converted}</CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                {metrics.total > 0 ? Math.round((metrics.converted / metrics.total) * 100) : 0}% conversion rate
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Average Lead Score</CardDescription>
                <CardTitle className="text-3xl font-bold">{metrics.avgScore}/100</CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                Evaluated deterministically via scoring rules
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="text-base flex items-center gap-2">
                    <TrendingUp className="size-4 text-primary" />
                    Lead Funnel by Stage
                  </CardTitle>
                  <CardDescription>Click any stage to open filtered records in Database.</CardDescription>
                </div>
                <Button size="sm" variant="outline" onClick={() => setTab('database')}>
                  Open Lead Database
                </Button>
              </div>
            </CardHeader>
            <CardContent className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              {STAGE_OPTIONS.map((st) => {
                const count = leads.filter((l) => l.stage === st).length;
                return (
                  <button
                    key={st}
                    type="button"
                    onClick={() => {
                      setStageFilter(st);
                      setTab('database');
                    }}
                    className="rounded-xl border border-border bg-muted/40 p-3 text-left hover:bg-muted/70 transition-colors cursor-pointer"
                  >
                    <p className="text-xs uppercase tracking-wider text-muted-foreground">{st}</p>
                    <p className="mt-1 text-2xl font-bold text-foreground">{count}</p>
                  </button>
                );
              })}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Database Tab */}
        <TabsContent value="database" className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[220px] max-w-sm">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, company, email, industry..."
                className="pl-8 bg-white/[0.07] border-white/15"
              />
            </div>
            <select
              aria-label="Filter by stage"
              value={stageFilter}
              onChange={(e) => setStageFilter(e.target.value)}
              className="h-9 rounded-lg border border-white/15 bg-white/[0.07] px-3 text-sm text-foreground capitalize"
            >
              <option value="all">All Stages</option>
              {STAGE_OPTIONS.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter by source"
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value)}
              className="h-9 rounded-lg border border-white/15 bg-white/[0.07] px-3 text-sm text-foreground"
            >
              <option value="all">All Sources</option>
              {uniqueSources.map((src) => (
                <option key={src} value={src}>
                  {src}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter by owner"
              value={assigneeFilter}
              onChange={(e) => setAssigneeFilter(e.target.value)}
              className="h-9 rounded-lg border border-white/15 bg-white/[0.07] px-3 text-sm text-foreground"
            >
              <option value="all">All Owners</option>
              <option value="unassigned">Unassigned</option>
              {members.map((m) => (
                <option key={m.user_id} value={m.user_id}>
                  {m.full_name || m.role}
                </option>
              ))}
            </select>
          </div>

          <div className="rounded-2xl border border-white/15 bg-white/[0.04] backdrop-blur-sm overflow-hidden">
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
                          {(lead.source_platform || lead.source).replace('_', ' ')}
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

        {/* Discovery & Import Tab */}
        <TabsContent value="discovery">
          <LeadDiscoveryPanel onLeadsImported={() => void loadAll()} />
        </TabsContent>

        {/* Intent Signals Tab (preserved & connected) */}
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
                              href={`/inbox?conversationId=${encodeURIComponent(r.conversation_id)}`}
                              className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                            >
                              Open thread <ArrowUpRight className="size-3.5" />
                            </Link>
                          )}
                        </div>
                      </div>
                      {r.qualification?.summary && (
                        <p className="rounded-lg border border-border/60 bg-muted/25 px-3 py-2 text-xs text-muted-foreground">
                          {r.qualification.summary}
                        </p>
                      )}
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
        members={members}
        onChanged={(updated) => {
          if (updated) setSelectedLead(updated);
          void loadAll();
        }}
      />

      {/* Add Lead Dialog */}
      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="bg-popover border-border text-popover-foreground sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add New Lead</DialogTitle>
            <DialogDescription>
              Create a prospect record. Active scoring rules will evaluate it automatically.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateLead} className="space-y-3">
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">Full Name *</Label>
              <Input
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Jordan Ellis"
                className="bg-muted border-border"
                required
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Company</Label>
                <Input
                  value={newCompany}
                  onChange={(e) => setNewCompany(e.target.value)}
                  placeholder="Acme Logistics"
                  className="bg-muted border-border"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Role Title</Label>
                <Input
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value)}
                  placeholder="VP Operations"
                  className="bg-muted border-border"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Email</Label>
                <Input
                  type="email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="jordan@acme.io"
                  className="bg-muted border-border"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Phone</Label>
                <Input
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                  placeholder="+14155550144"
                  className="bg-muted border-border"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Industry</Label>
                <Input
                  value={newIndustry}
                  onChange={(e) => setNewIndustry(e.target.value)}
                  placeholder="SaaS"
                  className="bg-muted border-border"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Source</Label>
                <select
                  value={newSource}
                  onChange={(e) => setNewSource(e.target.value)}
                  className="h-9 w-full rounded-md border border-border bg-muted px-2.5 text-sm text-foreground"
                >
                  <option value="manual">manual</option>
                  <option value="whatsapp">whatsapp</option>
                  <option value="instagram">instagram</option>
                  <option value="facebook">facebook</option>
                  <option value="website_widget">website_widget</option>
                </select>
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setAddOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={creating || !newName.trim()}>
                {creating && <Loader2 className="size-4 animate-spin mr-1" />}
                Create Lead
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Omnichannel Website / Landing-Page Enquiry Capture Modal */}
      <Dialog open={enquiryOpen} onOpenChange={setEnquiryOpen}>
        <DialogContent className="bg-popover border-border text-popover-foreground sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Globe className="size-4 text-primary" />
              Capture Website or Landing-Page Enquiry
            </DialogTitle>
            <DialogDescription>
              Log or test a form submission from your website, landing page, or Meta Lead Ad. Matches existing contacts automatically.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCaptureEnquiry} className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Source Channel</Label>
                <select
                  value={enqPlatform}
                  onChange={(e) => setEnqPlatform(e.target.value)}
                  className="h-9 w-full rounded-md border border-border bg-muted px-2.5 text-sm text-foreground"
                >
                  <option value="website">Website Form</option>
                  <option value="landing_page">Landing Page</option>
                  <option value="facebook">Facebook Lead Ad</option>
                  <option value="instagram">Instagram Bio / Ad</option>
                  <option value="third_party">Third-Party Webhook</option>
                </select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Campaign / Form Name</Label>
                <Input
                  value={enqCampaign}
                  onChange={(e) => setEnqCampaign(e.target.value)}
                  placeholder="Enterprise Demo LP"
                  className="bg-muted border-border"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Prospect Name *</Label>
                <Input
                  value={enqName}
                  onChange={(e) => setEnqName(e.target.value)}
                  placeholder="Alex Mercer"
                  className="bg-muted border-border"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Company</Label>
                <Input
                  value={enqCompany}
                  onChange={(e) => setEnqCompany(e.target.value)}
                  placeholder="Horizon Logistics"
                  className="bg-muted border-border"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Email</Label>
                <Input
                  type="email"
                  value={enqEmail}
                  onChange={(e) => setEnqEmail(e.target.value)}
                  placeholder="alex@horizon.io"
                  className="bg-muted border-border"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Phone</Label>
                <Input
                  value={enqPhone}
                  onChange={(e) => setEnqPhone(e.target.value)}
                  placeholder="+14155550192"
                  className="bg-muted border-border"
                />
              </div>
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
