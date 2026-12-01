'use client';

import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import type { AuditLog } from '@/types';
import { useAuth } from '@/hooks/use-auth';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { CheckCircle2, Loader2, RefreshCw, Save, Shield, ShieldAlert } from 'lucide-react';

interface PlatformResponse {
  tenant: {
    id: string;
    name: string;
    plan: string;
    status: 'active' | 'suspended' | 'trial';
    monthly_ai_token_limit: number;
    monthly_broadcast_limit: number;
    seat_limit: number;
  };
  usage: {
    aiTokensUsed: number;
    broadcastsSent: number;
    contactsCount: number;
    seatsUsed: number;
  };
  integrations: {
    geminiConfigured: boolean;
    discoveryProviderConfigured: boolean;
    channels: Array<{ id: string; channel: string; status: string; display_name?: string | null }>;
  };
  members: Array<{ user_id: string; full_name: string; email?: string | null; role: string }>;
  auditLogs: AuditLog[];
}

export function PlatformClient() {
  const { canAccessPlatformAdmin, accountRole, profileLoading } = useAuth();
  const [data, setData] = useState<PlatformResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [plan, setPlan] = useState('Growth AI');
  const [status, setStatus] = useState<'active' | 'suspended' | 'trial'>('active');
  const [tokenLimit, setTokenLimit] = useState('500000');
  const [broadcastLimit, setBroadcastLimit] = useState('5000');
  const [seatLimit, setSeatLimit] = useState('15');

  const loadPlatform = useCallback(async () => {
    if (profileLoading) return;
    if (!canAccessPlatformAdmin) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await fetch('/api/platform');
      const json = await res.json().catch(() => ({}));
      if (res.ok) {
        const p = json as PlatformResponse;
        setData(p);
        setPlan(p.tenant.plan);
        setStatus(p.tenant.status);
        setTokenLimit(String(p.tenant.monthly_ai_token_limit));
        setBroadcastLimit(String(p.tenant.monthly_broadcast_limit));
        setSeatLimit(String(p.tenant.seat_limit));
      }
    } finally {
      setLoading(false);
    }
  }, [canAccessPlatformAdmin, profileLoading]);

  useEffect(() => {
    const id = setTimeout(() => {
      void loadPlatform();
    }, 0);
    return () => clearTimeout(id);
  }, [loadPlatform]);

  async function handleSaveGovernance(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch('/api/platform', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          plan: plan.trim(),
          status,
          monthly_ai_token_limit: Number(tokenLimit) || 500000,
          monthly_broadcast_limit: Number(broadcastLimit) || 5000,
          seat_limit: Number(seatLimit) || 15,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || 'Failed to save platform quotas');
        return;
      }
      toast.success('Updated workspace governance quotas');
      await loadPlatform();
    } finally {
      setSaving(false);
    }
  }

  if (profileLoading) {
    return (
      <div className="py-12 flex items-center justify-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="size-5 animate-spin text-primary" /> Loading Platform Admin console...
      </div>
    );
  }

  if (!canAccessPlatformAdmin) {
    return (
      <Card className="max-w-xl mx-auto mt-10 border-amber-500/30 bg-amber-500/5">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-amber-300">
            <ShieldAlert className="size-5" />
            Platform Governance Restricted
          </CardTitle>
          <CardDescription>
            Your active role ({accountRole ?? 'viewer'}) does not have permission to view or modify tenant quotas and platform audit logs. Switch to Owner or Admin in the header profile menu.
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  if (loading || !data) {
    return (
      <div className="py-12 flex items-center justify-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="size-5 animate-spin text-primary" /> Loading Platform Admin console...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
            <Shield className="size-6 text-primary" />
            Platform Administration &amp; Governance
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Monitor workspace quotas, API integration health, team roles, and immutable audit logs.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void loadPlatform()}>
          <RefreshCw className="size-3.5 mr-1.5" /> Refresh
        </Button>
      </div>

      {/* Usage KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>AI Token Usage</CardDescription>
            <CardTitle className="text-2xl">
              {data.usage.aiTokensUsed.toLocaleString()} / {data.tenant.monthly_ai_token_limit.toLocaleString()}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Broadcasts Sent</CardDescription>
            <CardTitle className="text-2xl">
              {data.usage.broadcastsSent.toLocaleString()} / {data.tenant.monthly_broadcast_limit.toLocaleString()}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Active Seats</CardDescription>
            <CardTitle className="text-2xl">
              {data.usage.seatsUsed} / {data.tenant.seat_limit}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Contacts Stored</CardDescription>
            <CardTitle className="text-2xl">{data.usage.contactsCount}</CardTitle>
          </CardHeader>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Tenant Quotas Form */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Tenant Plan &amp; Quota Controls</CardTitle>
            <CardDescription>Workspace: {data.tenant.name}</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveGovernance} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">Plan Name</Label>
                  <Input value={plan} onChange={(e) => setPlan(e.target.value)} className="bg-muted border-border h-9 text-sm" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">Status</Label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as 'active' | 'suspended' | 'trial')}
                    className="h-9 w-full rounded-md border border-border bg-muted px-2.5 text-sm text-foreground"
                  >
                    <option value="active">active</option>
                    <option value="trial">trial</option>
                    <option value="suspended">suspended</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">AI Token Limit</Label>
                  <Input type="number" value={tokenLimit} onChange={(e) => setTokenLimit(e.target.value)} className="bg-muted border-border h-8 text-xs" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">Broadcast Limit</Label>
                  <Input type="number" value={broadcastLimit} onChange={(e) => setBroadcastLimit(e.target.value)} className="bg-muted border-border h-8 text-xs" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">Seat Limit</Label>
                  <Input type="number" value={seatLimit} onChange={(e) => setSeatLimit(e.target.value)} className="bg-muted border-border h-8 text-xs" />
                </div>
              </div>
              <Button type="submit" size="sm" disabled={saving}>
                {saving ? <Loader2 className="size-3.5 animate-spin mr-1" /> : <Save className="size-3.5 mr-1" />}
                Save Governance Settings
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Integration Health */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Integration &amp; Provider Health</CardTitle>
            <CardDescription>Real-time environment key &amp; channel status.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5 text-sm">
            <div className="flex items-center justify-between rounded-lg border border-border bg-muted/40 px-3 py-2">
              <span>Gemini AI Engine (`GEMINI_API_KEY`)</span>
              <Badge variant="outline" className={data.integrations.geminiConfigured ? 'text-emerald-400 border-emerald-500/40' : 'text-amber-300 border-amber-500/40'}>
                {data.integrations.geminiConfigured ? 'Configured' : 'Not Configured'}
              </Badge>
            </div>
            <div className="flex items-center justify-between rounded-lg border border-border bg-muted/40 px-3 py-2">
              <span>External B2B Lead Discovery</span>
              <Badge variant="outline" className={data.integrations.discoveryProviderConfigured ? 'text-emerald-400 border-emerald-500/40' : 'text-amber-300 border-amber-500/40'}>
                {data.integrations.discoveryProviderConfigured ? 'Connected' : 'No Provider Key'}
              </Badge>
            </div>
            {data.integrations.channels.map((ch) => (
              <div key={ch.id} className="flex items-center justify-between rounded-lg border border-border bg-muted/40 px-3 py-2">
                <span className="capitalize">
                  {ch.channel} {ch.display_name ? `(${ch.display_name})` : ''}
                </span>
                <Badge variant="outline" className="capitalize">
                  <CheckCircle2 className="size-3 mr-1 text-emerald-400" />
                  {ch.status}
                </Badge>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      {/* Audit Logs */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Workspace Audit Log</CardTitle>
          <CardDescription>Recent mutations across leads, campaigns, tasks, AI actions, and governance settings.</CardDescription>
        </CardHeader>
        <CardContent>
          {data.auditLogs.length === 0 ? (
            <p className="text-sm text-muted-foreground py-6 text-center">No audit events logged yet.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Time</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>Action</TableHead>
                  <TableHead>Summary</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.auditLogs.map((log) => (
                  <TableRow key={log.id}>
                    <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                      {new Date(log.created_at).toLocaleString()}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className="capitalize text-[10px]">
                        {log.actor_role || 'system'}
                      </Badge>
                    </TableCell>
                    <TableCell className="font-mono text-xs text-primary">{log.action}</TableCell>
                    <TableCell className="text-xs text-foreground">{log.summary}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
