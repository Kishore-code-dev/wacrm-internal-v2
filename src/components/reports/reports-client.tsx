'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import type { ReportsPayload } from '@/lib/workforce/analytics';
import { apiClient } from '@/lib/api/client';
import { sanitizeCsvCell } from '@/lib/requirements/matcher';
import { useAuth } from '@/hooks/use-auth';
import { formatCurrency } from '@/lib/currency';
import { cn } from '@/lib/utils';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { BarChart3, Download, ExternalLink, Loader2, RefreshCw, Sparkles } from 'lucide-react';

export function ReportsClient() {
  const { canManageMembers, isAgent, isOwner, isAdmin, canSendMessages, defaultCurrency } = useAuth();
  const fmt = (n: number) => formatCurrency(n, defaultCurrency);
  const canViewMembers = canManageMembers || isAgent || isOwner || isAdmin;
  const [days, setDays] = useState<7 | 30 | 90>(30);
  const [report, setReport] = useState<ReportsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);

  const loadReports = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const json = await apiClient.get<{ report: ReportsPayload }>(`/api/reports?days=${days}`);
      setReport(json.report);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Failed to compute workspace reports');
    } finally {
      setLoading(false);
    }
  }, [days]);

  useEffect(() => {
    const id = setTimeout(() => {
      void loadReports();
    }, 0);
    return () => clearTimeout(id);
  }, [loadReports]);

  async function handleGenerateInsights() {
    setGenerating(true);
    try {
      const res = await fetch('/api/ai/workforce/insights', { method: 'POST' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || 'Gemini AI insights unavailable');
        return;
      }
      toast.success('Generated new AI business recommendations in AI Workforce');
    } finally {
      setGenerating(false);
    }
  }

  function handleExportCsv() {
    if (!report) return;
    const rows = [
      ['Metric', 'Value'],
      ['Period Days', String(report.days)],
      ['Active Contacts', String(report.business.totalContacts)],
      ['New Contacts in Period', String(report.business.newContactsInPeriod)],
      ['Open Conversations', String(report.business.openConversations)],
      [`Won Revenue (${defaultCurrency})`, String(report.business.wonRevenue)],
      [`Open Pipeline Value (${defaultCurrency})`, String(report.business.openPipelineValue)],
      ['Total Leads', String(report.leads.total)],
      ['Qualified Leads', String(report.leads.qualified)],
      ['Lead Conversion Rate %', String(report.leads.conversionRatePercent)],
      ['Sales Win Rate %', String(report.sales.winRatePercent)],
      ['Active Campaigns', String(report.marketing.activeCampaigns)],
      [`Campaign Attributed Revenue (${defaultCurrency})`, String(report.marketing.attributedRevenueUsd)],
      ['Completed Tasks', String(report.business.completedTasks)],
      ['Overdue Tasks', String(report.business.overdueTasks)],
      ['Automation Executions', String(report.automation.totalExecutions)],
      ['Recovery Matches Total', String(report.recovery?.total ?? 0)],
      ['Recovery Ready Matches', String(report.recovery?.ready ?? 0)],
      ['Recovery Converted Deals', String(report.recovery?.converted ?? 0)],
      [`Recovered Revenue (${defaultCurrency})`, String(report.recovery?.recoveredRevenueUsd ?? 0)],
      [`Recoverable Revenue (${defaultCurrency})`, String(report.recovery?.recoverableRevenueUsd ?? 0)],
      ['Recovery Conversion Rate %', String(report.recovery?.recoveryConversionRatePercent ?? 0)],
      ['Waiting Customer Intents', String(report.requirements?.waiting ?? 0)],
      ['After-Sales Average CSAT', String(report.retention?.avgCsat ?? 0)],
    ];
    const csv = rows.map((r) => r.map((v) => sanitizeCsvCell(v)).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `wacrm-reports-${report.days}d-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('Exported report summary CSV');
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
            <BarChart3 className="size-6 text-primary" />
            Reports &amp; Analytics
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Live CRM, Lead Engine, Marketing attribution, Sales velocity, Team performance, and Automation metrics.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-border bg-card p-0.5">
            {([7, 30, 90] as const).map((d) => (
              <Button
                key={d}
                type="button"
                size="sm"
                variant={days === d ? 'default' : 'ghost'}
                onClick={() => setDays(d)}
                className="h-7 px-2.5 text-xs"
              >
                {d}d
              </Button>
            ))}
          </div>
          <Button variant="outline" size="sm" onClick={handleExportCsv} disabled={!report}>
            <Download className="size-3.5 mr-1.5" /> Export CSV
          </Button>
          {canSendMessages && (
            <Button size="sm" disabled={generating} onClick={() => void handleGenerateInsights()}>
              {generating ? <Loader2 className="size-3.5 animate-spin mr-1.5" /> : <Sparkles className="size-3.5 mr-1.5" />}
              Generate AI Insights
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={() => void loadReports()} disabled={loading}>
            <RefreshCw className={cn('size-3.5', loading && 'animate-spin')} />
          </Button>
        </div>
      </div>

      {loadError && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-2.5 text-sm text-destructive">
          <span>{loadError}</span>
          <Button size="sm" variant="outline" onClick={() => void loadReports()} className="h-7 text-xs border-destructive/40">
            Retry
          </Button>
        </div>
      )}

      {loading || !report ? (
        <div className="py-12 flex items-center justify-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-5 animate-spin text-primary" /> Computing workspace reports...
        </div>
      ) : (
        <Tabs defaultValue="business" className="space-y-4">
          <TabsList className="flex-wrap h-auto gap-1">
            <TabsTrigger value="business">Business &amp; Channels</TabsTrigger>
            <TabsTrigger value="recovery">Recovery &amp; Retention</TabsTrigger>
            <TabsTrigger value="leads">Leads</TabsTrigger>
            <TabsTrigger value="marketing">Marketing</TabsTrigger>
            <TabsTrigger value="sales">Sales</TabsTrigger>
            {canViewMembers && <TabsTrigger value="team">Team</TabsTrigger>}
            <TabsTrigger value="automation">Automation</TabsTrigger>
          </TabsList>

          <TabsContent value="business" className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <Card>
                <CardHeader className="pb-2">
                  <CardDescription>Active Contacts</CardDescription>
                  <CardTitle className="text-3xl tabular-nums">{report.business.totalContacts}</CardTitle>
                </CardHeader>
                <CardContent className="text-xs text-muted-foreground">
                  +{report.business.newContactsInPeriod} added in last {report.days} days
                </CardContent>
              </Card>
              <Card>
                <CardHeader className="pb-2">
                  <CardDescription>Won Revenue</CardDescription>
                  <CardTitle className="text-3xl text-emerald-400 tabular-nums">
                    {fmt(report.business.wonRevenue)}
                  </CardTitle>
                </CardHeader>
                <CardContent className="text-xs text-muted-foreground">
                  Open pipeline: {fmt(report.business.openPipelineValue)}
                </CardContent>
              </Card>
              <Card>
                <CardHeader className="pb-2">
                  <CardDescription>Open Conversations</CardDescription>
                  <CardTitle className="text-3xl tabular-nums">{report.business.openConversations}</CardTitle>
                </CardHeader>
                <CardContent className="text-xs text-muted-foreground">
                  {report.business.unreadConversations} awaiting reply
                </CardContent>
              </Card>
              <Card>
                <CardHeader className="pb-2">
                  <CardDescription>Tasks Completed</CardDescription>
                  <CardTitle className="text-3xl tabular-nums">{report.business.completedTasks}</CardTitle>
                </CardHeader>
                <CardContent className="text-xs text-muted-foreground">
                  {report.business.overdueTasks} currently overdue
                </CardContent>
              </Card>
            </div>

            {Array.isArray(report.byChannel) && report.byChannel.length > 0 && (
              <Card>
                <CardHeader>
                  <CardTitle className="text-sm">Omnichannel Engagement &amp; Revenue Breakdown</CardTitle>
                  <CardDescription>
                    Cross-channel attribution across WhatsApp Business, Instagram, Facebook, and Website / Landing-Page enquiries.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Channel</TableHead>
                        <TableHead className="text-right">Conversations</TableHead>
                        <TableHead className="text-right">Open</TableHead>
                        <TableHead className="text-right">Leads</TableHead>
                        <TableHead className="text-right">Qualified</TableHead>
                        <TableHead className="text-right">Won Deals</TableHead>
                        <TableHead className="text-right">Revenue</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {report.byChannel.map((row) => (
                        <TableRow key={row.channel}>
                          <TableCell className="font-medium">{row.label}</TableCell>
                          <TableCell className="text-right tabular-nums">{row.conversations}</TableCell>
                          <TableCell className="text-right tabular-nums">{row.openConversations}</TableCell>
                          <TableCell className="text-right tabular-nums">{row.leads}</TableCell>
                          <TableCell className="text-right tabular-nums">{row.qualifiedLeads}</TableCell>
                          <TableCell className="text-right tabular-nums">{row.wonDeals}</TableCell>
                          <TableCell className="text-right text-primary tabular-nums">
                            {fmt(row.revenueUsd)}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            )}

            {report.definitions && Object.keys(report.definitions).length > 0 && (
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm">Metric Definitions</CardTitle>
                </CardHeader>
                <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
                  {Object.entries(report.definitions).map(([key, desc]) => (
                    <div key={key} className="rounded-lg border border-border/60 bg-muted/20 px-3 py-2">
                      <span className="font-semibold text-foreground">{key}:</span>{' '}
                      <span className="text-muted-foreground">{desc}</span>
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}
          </TabsContent>

          <TabsContent value="recovery" className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <Card>
                <CardHeader className="pb-2">
                  <CardDescription>Recovered Revenue</CardDescription>
                  <CardTitle className="text-3xl text-emerald-400 tabular-nums">
                    {fmt(report.recovery?.recoveredRevenueUsd ?? 0)}
                  </CardTitle>
                </CardHeader>
                <CardContent className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>{report.recovery?.converted ?? 0} converted deals</span>
                  <Link href="/recovery" className="inline-flex items-center gap-0.5 text-primary hover:underline">
                    Recovery <ExternalLink className="size-3" />
                  </Link>
                </CardContent>
              </Card>
              <Card>
                <CardHeader className="pb-2">
                  <CardDescription>Recovery Conversion</CardDescription>
                  <CardTitle className="text-3xl tabular-nums">
                    {report.recovery?.recoveryConversionRatePercent ?? 0}%
                  </CardTitle>
                </CardHeader>
                <CardContent className="text-xs text-muted-foreground">
                  {report.recovery?.ready ?? 0} ready · {report.recovery?.contacted ?? 0} contacted
                </CardContent>
              </Card>
              <Card>
                <CardHeader className="pb-2">
                  <CardDescription>Intent Memory Waiting</CardDescription>
                  <CardTitle className="text-3xl text-amber-300 tabular-nums">
                    {report.requirements?.waiting ?? 0}
                  </CardTitle>
                </CardHeader>
                <CardContent className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>{report.requirements?.total ?? 0} total captured</span>
                  <Link href="/requirements" className="inline-flex items-center gap-0.5 text-primary hover:underline">
                    Intents <ExternalLink className="size-3" />
                  </Link>
                </CardContent>
              </Card>
              <Card>
                <CardHeader className="pb-2">
                  <CardDescription>Retention &amp; CSAT</CardDescription>
                  <CardTitle className="text-3xl text-sky-300 tabular-nums">
                    {report.retention?.avgCsat ?? '—'}{report.retention?.avgCsat !== null ? '/5' : ''}
                  </CardTitle>
                </CardHeader>
                <CardContent className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>{report.retention?.openTickets ?? 0} open support cases</span>
                  <Link href="/after-sales" className="inline-flex items-center gap-0.5 text-primary hover:underline">
                    After-Sales <ExternalLink className="size-3" />
                  </Link>
                </CardContent>
              </Card>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Card>
                <CardHeader>
                  <CardTitle className="text-sm">Inventory &amp; Restock Demand</CardTitle>
                  <CardDescription>Live catalog health affecting open customer intents.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-2.5 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Total Active SKUs</span>
                    <span className="font-semibold tabular-nums">{report.inventory?.totalProducts ?? 0}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Out of Stock SKUs</span>
                    <span className="font-semibold text-rose-400 tabular-nums">{report.inventory?.outOfStock ?? 0}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Low Stock Alerts</span>
                    <span className="font-semibold text-amber-300 tabular-nums">{report.inventory?.lowStock ?? 0}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Matched Ready Intents</span>
                    <span className="font-semibold text-emerald-400 tabular-nums">{report.requirements?.matched ?? 0}</span>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="text-sm">After-Sales &amp; Retention Health</CardTitle>
                  <CardDescription>Warranties, renewals, and service quality metrics.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-2.5 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Total After-Sales Records</span>
                    <span className="font-semibold tabular-nums">{report.retention?.totalRecords ?? 0}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Open Support Cases</span>
                    <span className="font-semibold text-amber-300 tabular-nums">{report.retention?.openTickets ?? 0}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Open Complaints</span>
                    <span className="font-semibold text-rose-400 tabular-nums">{report.retention?.complaints ?? 0}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Expiring Warranties</span>
                    <span className="font-semibold text-primary tabular-nums">{report.retention?.expiringWarranties ?? 0}</span>
                  </div>
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          <TabsContent value="leads" className="space-y-4">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <Card>
                <CardHeader className="pb-2"><CardDescription>Total Leads</CardDescription><CardTitle className="text-2xl">{report.leads.total}</CardTitle></CardHeader>
              </Card>
              <Card>
                <CardHeader className="pb-2"><CardDescription>Qualified</CardDescription><CardTitle className="text-2xl text-emerald-400">{report.leads.qualified}</CardTitle></CardHeader>
              </Card>
              <Card>
                <CardHeader className="pb-2"><CardDescription>Conversion Rate</CardDescription><CardTitle className="text-2xl">{report.leads.conversionRatePercent}%</CardTitle></CardHeader>
              </Card>
              <Card>
                <CardHeader className="pb-2"><CardDescription>Avg Score</CardDescription><CardTitle className="text-2xl">{report.leads.avgScore}/100</CardTitle></CardHeader>
              </Card>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Card>
                <CardHeader><CardTitle className="text-sm">Leads by Stage</CardTitle></CardHeader>
                <CardContent className="space-y-2">
                  {report.leads.byStage.map((s) => (
                    <div key={s.stage} className="flex items-center justify-between text-sm">
                      <span className="capitalize text-muted-foreground">{s.stage}</span>
                      <span className="font-semibold text-foreground">{s.count}</span>
                    </div>
                  ))}
                </CardContent>
              </Card>
              <Card>
                <CardHeader><CardTitle className="text-sm">Leads by Source</CardTitle></CardHeader>
                <CardContent className="space-y-2">
                  {report.leads.bySource.map((s) => (
                    <div key={s.source} className="flex items-center justify-between text-sm">
                      <span className="text-muted-foreground">{s.source}</span>
                      <span className="font-semibold text-foreground">{s.count}</span>
                    </div>
                  ))}
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          <TabsContent value="marketing" className="space-y-4">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <Card><CardHeader className="pb-2"><CardDescription>Active Campaigns</CardDescription><CardTitle className="text-2xl">{report.marketing.activeCampaigns} / {report.marketing.totalCampaigns}</CardTitle></CardHeader></Card>
              <Card><CardHeader className="pb-2"><CardDescription>Attributed Leads</CardDescription><CardTitle className="text-2xl">{report.marketing.attributedLeads}</CardTitle></CardHeader></Card>
              <Card><CardHeader className="pb-2"><CardDescription>Conversions</CardDescription><CardTitle className="text-2xl text-emerald-400">{report.marketing.conversions}</CardTitle></CardHeader></Card>
              <Card><CardHeader className="pb-2"><CardDescription>Attributed Revenue</CardDescription><CardTitle className="text-2xl text-primary">{fmt(report.marketing.attributedRevenueUsd)}</CardTitle></CardHeader></Card>
            </div>
            <Card>
              <CardHeader><CardTitle className="text-sm">Campaign Performance Breakdown</CardTitle></CardHeader>
              <CardContent>
                <Table>
                  <TableHeader>
                    <TableRow><TableHead>Campaign</TableHead><TableHead>Channel</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Leads</TableHead><TableHead className="text-right">Conversions</TableHead><TableHead className="text-right">Revenue</TableHead></TableRow>
                  </TableHeader>
                  <TableBody>
                    {report.marketing.campaigns.map((c) => (
                      <TableRow key={c.id}>
                        <TableCell className="font-medium">{c.name}</TableCell>
                        <TableCell className="capitalize">{c.channel}</TableCell>
                        <TableCell className="capitalize">{c.status.replace('_', ' ')}</TableCell>
                        <TableCell className="text-right">{c.leads}</TableCell>
                        <TableCell className="text-right">{c.conversions}</TableCell>
                        <TableCell className="text-right text-primary">{fmt(c.revenue)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="sales" className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <Card><CardHeader className="pb-2"><CardDescription>Total Deals</CardDescription><CardTitle className="text-2xl">{report.sales.totalDeals}</CardTitle></CardHeader></Card>
            <Card><CardHeader className="pb-2"><CardDescription>Win Rate</CardDescription><CardTitle className="text-2xl text-emerald-400">{report.sales.winRatePercent}%</CardTitle></CardHeader></Card>
            <Card><CardHeader className="pb-2"><CardDescription>Avg Deal Size</CardDescription><CardTitle className="text-2xl">{fmt(report.sales.avgDealValue)}</CardTitle></CardHeader></Card>
            <Card><CardHeader className="pb-2"><CardDescription>Open Pipeline</CardDescription><CardTitle className="text-2xl text-primary">{fmt(report.sales.openPipelineValue)}</CardTitle></CardHeader></Card>
          </TabsContent>

          {canViewMembers && (
            <TabsContent value="team">
              <Card>
                <CardHeader><CardTitle className="text-sm">Team Workload &amp; Performance</CardTitle></CardHeader>
                <CardContent>
                  <Table>
                    <TableHeader>
                      <TableRow><TableHead>Member</TableHead><TableHead>Role</TableHead><TableHead className="text-right">Assigned Leads</TableHead><TableHead className="text-right">Open Tasks</TableHead><TableHead className="text-right">Completed Tasks</TableHead><TableHead className="text-right">Open Deals Value</TableHead></TableRow>
                    </TableHeader>
                    <TableBody>
                      {report.team.map((m) => (
                        <TableRow key={m.userId}>
                          <TableCell className="font-medium">{m.name}</TableCell>
                          <TableCell className="capitalize">{m.role}</TableCell>
                          <TableCell className="text-right">{m.assignedLeads}</TableCell>
                          <TableCell className="text-right">{m.openTasks}</TableCell>
                          <TableCell className="text-right">{m.completedTasks}</TableCell>
                          <TableCell className="text-right text-primary">{fmt(m.openDealsValue)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            </TabsContent>
          )}

          <TabsContent value="automation" className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Card><CardHeader className="pb-2"><CardDescription>Total Automations</CardDescription><CardTitle className="text-2xl">{report.automation.totalAutomations}</CardTitle></CardHeader></Card>
            <Card><CardHeader className="pb-2"><CardDescription>Active Rules</CardDescription><CardTitle className="text-2xl text-emerald-400">{report.automation.activeAutomations}</CardTitle></CardHeader></Card>
            <Card><CardHeader className="pb-2"><CardDescription>Total Executions</CardDescription><CardTitle className="text-2xl text-primary">{report.automation.totalExecutions}</CardTitle></CardHeader></Card>
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}
