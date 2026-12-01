'use client';

import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import type { LeadDiscoveryJob } from '@/types';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import {
  AlertTriangle,
  Loader2,
  Pause,
  Play,
  Plus,
  Search,
  Upload,
  XCircle,
} from 'lucide-react';
import { useAuth } from '@/hooks/use-auth';

interface LeadDiscoveryPanelProps {
  onLeadsImported: () => void;
}

export function LeadDiscoveryPanel({ onLeadsImported }: LeadDiscoveryPanelProps) {
  const { canSendMessages } = useAuth();
  const [jobs, setJobs] = useState<LeadDiscoveryJob[]>([]);
  const [providerConfigured, setProviderConfigured] = useState(false);
  const [loading, setLoading] = useState(true);

  const [name, setName] = useState('');
  const [industry, setIndustry] = useState('');
  const [companySize, setCompanySize] = useState('');
  const [location, setLocation] = useState('');
  const [keywords, setKeywords] = useState('');
  const [creatingJob, setCreatingJob] = useState(false);

  const [csvText, setCsvText] = useState(
    'name,company,role_title,email,phone,industry,location,source\nPriya Nair,Nimbus Retail,VP Operations,priya@nimbusretail.io,+14155550191,Retail,Austin TX,csv_import'
  );
  const [importingCsv, setImportingCsv] = useState(false);

  const loadJobs = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/leads/discovery');
      const json = await res.json().catch(() => ({}));
      if (res.ok) {
        setJobs((json.data as LeadDiscoveryJob[]) ?? []);
        setProviderConfigured(Boolean(json.providerConfigured));
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const id = setTimeout(() => {
      void loadJobs();
    }, 0);
    return () => clearTimeout(id);
  }, [loadJobs]);

  async function handleCreateJob(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      toast.error('Discovery job name is required');
      return;
    }
    setCreatingJob(true);
    try {
      const res = await fetch('/api/leads/discovery', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          industry: industry.trim() || undefined,
          company_size: companySize.trim() || undefined,
          location: location.trim() || undefined,
          keywords: keywords.trim(),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || 'Failed to create discovery job');
        return;
      }
      toast.success(
        json.providerConfigured
          ? 'Discovery job started'
          : 'Saved ICP job in paused state (enrichment key not configured)'
      );
      setName('');
      setIndustry('');
      setCompanySize('');
      setLocation('');
      setKeywords('');
      await loadJobs();
    } finally {
      setCreatingJob(false);
    }
  }

  async function handleJobAction(id: string, action: 'pause' | 'resume' | 'cancel') {
    const res = await fetch(`/api/leads/discovery/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error(json.error || 'Failed to update job');
      return;
    }
    toast.success(`Discovery job ${action}d`);
    await loadJobs();
  }

  async function handleImportCsv() {
    const lines = csvText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length < 2) {
      toast.error('Paste a header row plus at least one lead row');
      return;
    }

    const headers = lines[0].split(',').map((h) => h.trim().toLowerCase());
    const parsed = lines.slice(1).map((line) => {
      const cols = line.split(',').map((c) => c.trim());
      const row: Record<string, string> = {};
      headers.forEach((h, idx) => {
        if (cols[idx]) row[h] = cols[idx];
      });
      return row;
    }).filter((r) => Boolean(r.name));

    if (parsed.length === 0) {
      toast.error('No valid rows with a "name" column found');
      return;
    }

    setImportingCsv(true);
    try {
      const res = await fetch('/api/leads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ leads: parsed }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || 'CSV import failed');
        return;
      }
      const importedCount = Number(json.count ?? 1);
      toast.success(`Imported & scored ${importedCount} lead(s)`);
      onLeadsImported();
    } finally {
      setImportingCsv(false);
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
      {/* External B2B Discovery */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Search className="size-4 text-primary" />
              <CardTitle className="text-base">ICP Lead Discovery Engine</CardTitle>
            </div>
            <Badge
              variant="outline"
              className={
                providerConfigured
                  ? 'border-emerald-500/40 text-emerald-400'
                  : 'border-amber-500/40 text-amber-300'
              }
            >
              {providerConfigured ? 'Provider Connected' : 'Provider Not Configured'}
            </Badge>
          </div>
          <CardDescription>
            Define target customer profiles to queue verified B2B enrichment runs when an external provider key is configured.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {!providerConfigured && (
            <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
              <AlertTriangle className="size-4 shrink-0 mt-0.5 text-amber-400" />
              <div>
                <p className="font-medium">External B2B enrichment key not configured</p>
                <p className="mt-0.5 text-amber-200/80">
                  Set <code className="font-mono">APOLLO_API_KEY</code> or <code className="font-mono">CLEARBIT_API_KEY</code> on the server for live external lookup. Discovery jobs saved now are stored in paused state and never fabricate synthetic prospects.
                </p>
              </div>
            </div>
          )}

          <form onSubmit={handleCreateJob} className="space-y-3">
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">ICP Campaign Name *</Label>
              <Input
                value={name}
                disabled={!canSendMessages}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. D2C Apparel Brands - North America"
                className="h-9 bg-muted border-border text-sm"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Industry</Label>
                <Input
                  value={industry}
                  disabled={!canSendMessages}
                  onChange={(e) => setIndustry(e.target.value)}
                  placeholder="SaaS / Retail"
                  className="h-8 bg-muted border-border text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Company Size</Label>
                <Input
                  value={companySize}
                  disabled={!canSendMessages}
                  onChange={(e) => setCompanySize(e.target.value)}
                  placeholder="25-250"
                  className="h-8 bg-muted border-border text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Location</Label>
                <Input
                  value={location}
                  disabled={!canSendMessages}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="US / UK"
                  className="h-8 bg-muted border-border text-xs"
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">Target Keywords (comma-separated)</Label>
              <Input
                value={keywords}
                disabled={!canSendMessages}
                onChange={(e) => setKeywords(e.target.value)}
                placeholder="whatsapp commerce, support automation, ecommerce"
                className="h-8 bg-muted border-border text-xs"
              />
            </div>
            <Button type="submit" size="sm" disabled={!canSendMessages || creatingJob || !name.trim()}>
              {creatingJob ? <Loader2 className="size-3.5 animate-spin mr-1" /> : <Plus className="size-3.5 mr-1" />}
              Save Discovery Job
            </Button>
          </form>

          <div className="space-y-2 pt-2 border-t border-border">
            <p className="text-xs font-semibold text-foreground">Saved Discovery Jobs ({jobs.length})</p>
            {loading ? (
              <div className="py-4 flex items-center gap-2 text-xs text-muted-foreground">
                <Loader2 className="size-3.5 animate-spin" /> Loading discovery jobs...
              </div>
            ) : jobs.length === 0 ? (
              <p className="text-xs text-muted-foreground">No discovery criteria saved yet.</p>
            ) : (
              jobs.map((job) => (
                <div
                  key={job.id}
                  className="rounded-lg border border-border bg-muted/40 p-3 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-medium text-foreground truncate">{job.name}</p>
                    <Badge variant="outline" className="text-[10px] capitalize">
                      {job.status}
                    </Badge>
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    {[job.industry, job.company_size, job.location].filter(Boolean).join(' · ') || 'General ICP'}
                  </p>
                  {job.notice && (
                    <p className="text-[11px] text-amber-300/90">{job.notice}</p>
                  )}
                  {canSendMessages && job.status !== 'cancelled' && (
                    <div className="flex gap-1.5 pt-1">
                      {job.status === 'running' ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => void handleJobAction(job.id, 'pause')}
                          className="h-6 px-2 text-[11px]"
                        >
                          <Pause className="size-3 mr-1" /> Pause
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => void handleJobAction(job.id, 'resume')}
                          className="h-6 px-2 text-[11px]"
                        >
                          <Play className="size-3 mr-1" /> Resume
                        </Button>
                      )}
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => void handleJobAction(job.id, 'cancel')}
                        className="h-6 px-2 text-[11px] text-red-400"
                      >
                        <XCircle className="size-3 mr-1" /> Cancel
                      </Button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </CardContent>
      </Card>

      {/* CSV Lead Import */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Upload className="size-4 text-primary" />
            <CardTitle className="text-base">CSV Lead Batch Import</CardTitle>
          </div>
          <CardDescription>
            Paste or edit CSV lead records. Each imported lead is automatically scored against your active lead scoring rules.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Textarea
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            rows={10}
            className="font-mono text-xs bg-muted border-border text-foreground"
            disabled={!canSendMessages}
          />
          <Button
            type="button"
            onClick={() => void handleImportCsv()}
            disabled={!canSendMessages || importingCsv}
          >
            {importingCsv ? (
              <Loader2 className="size-4 animate-spin mr-1.5" />
            ) : (
              <Upload className="size-4 mr-1.5" />
            )}
            Import &amp; Score Leads
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
