'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import type { AuditLog } from '@/types';
import { useAuth } from '@/hooks/use-auth';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Building2,
  CheckCircle2,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  Save,
  Search,
  Shield,
  ShieldAlert,
  X,
} from 'lucide-react';

interface TenantSummary {
  id: string;
  name: string;
  ownerEmail: string | null;
  plan: string;
  status: 'active' | 'suspended' | 'trial';
  monthly_ai_token_limit: number;
  monthly_broadcast_limit: number;
  seat_limit: number;
  seatsUsed: number;
  contactsCount: number;
  aiTokensUsed: number;
  broadcastsSent: number;
  connectedChannels: number;
  createdAt: string | null;
}

interface PlatformResponse {
  isSuperAdmin: boolean;
  selectedAccountId: string;
  tenants: TenantSummary[];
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

function statusDotClass(status: string): string {
  if (status === 'suspended') return 'bg-rose-500';
  if (status === 'trial') return 'bg-amber-400';
  return 'bg-emerald-400';
}

function statusTextClass(status: string): string {
  if (status === 'suspended') return 'text-rose-400';
  if (status === 'trial') return 'text-amber-300';
  return 'text-emerald-400';
}

export function PlatformClient() {
  const { canAccessPlatformAdmin, accountId, accountRole, profileLoading } = useAuth();
  const [data, setData] = useState<PlatformResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [selectedTenantId, setSelectedTenantId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  // Governance edit state for the selected tenant (Super Admin only)
  const [plan, setPlan] = useState('starter');
  const [status, setStatus] = useState<'active' | 'suspended' | 'trial'>('active');
  const [tokenLimit, setTokenLimit] = useState('100000');
  const [broadcastLimit, setBroadcastLimit] = useState('1000');
  const [seatLimit, setSeatLimit] = useState('3');

  // New company provisioning form state (Super Admin only)
  const [showProvisionForm, setShowProvisionForm] = useState(false);
  const [provisioning, setProvisioning] = useState(false);
  const [newCompanyName, setNewCompanyName] = useState('');
  const [newFullName, setNewFullName] = useState('');
  const [newOwnerEmail, setNewOwnerEmail] = useState('');
  const [newOwnerPassword, setNewOwnerPassword] = useState('');
  const [newPlan, setNewPlan] = useState<'starter' | 'growth' | 'enterprise'>('growth');
  const [newStatus, setNewStatus] = useState<'active' | 'trial'>('active');
  const [includeSampleData, setIncludeSampleData] = useState(false);

  const loadPlatform = useCallback(
    async (targetId?: string | null) => {
      if (profileLoading) return;
      if (!canAccessPlatformAdmin) {
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const effectiveId = targetId === undefined ? selectedTenantId : targetId;
        const url = effectiveId
          ? `/api/platform?accountId=${encodeURIComponent(effectiveId)}`
          : '/api/platform';
        const res = await fetch(url, { cache: 'no-store' });
        const json = await res.json().catch(() => ({}));
        if (res.ok) {
          const p = json as PlatformResponse;
          setData(p);
          setSelectedTenantId(p.selectedAccountId);
          setPlan(p.tenant.plan);
          setStatus(p.tenant.status);
          setTokenLimit(String(p.tenant.monthly_ai_token_limit));
          setBroadcastLimit(String(p.tenant.monthly_broadcast_limit));
          setSeatLimit(String(p.tenant.seat_limit));
        } else {
          toast.error((json as { error?: string }).error || 'Failed to load platform console');
        }
      } finally {
        setLoading(false);
      }
    },
    [canAccessPlatformAdmin, profileLoading, selectedTenantId],
  );

  useEffect(() => {
    const id = setTimeout(() => {
      void loadPlatform();
    }, 0);
    return () => clearTimeout(id);
  }, [loadPlatform]);

  const filteredTenants = useMemo(() => {
    if (!data?.tenants) return [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return data.tenants;
    return data.tenants.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        (t.ownerEmail ?? '').toLowerCase().includes(q) ||
        t.plan.toLowerCase().includes(q) ||
        t.status.toLowerCase().includes(q),
    );
  }, [data, searchQuery]);

  async function handleSaveGovernance(e: React.FormEvent) {
    e.preventDefault();
    if (!data?.isSuperAdmin) return;
    setSaving(true);
    try {
      const res = await fetch('/api/platform', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetAccountId: data.selectedAccountId,
          plan: plan.trim(),
          status,
          monthly_ai_token_limit: Number(tokenLimit) || 100000,
          monthly_broadcast_limit: Number(broadcastLimit) || 1000,
          seat_limit: Number(seatLimit) || 3,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || 'Failed to save tenant governance settings');
        return;
      }
      toast.success(`Updated governance settings for ${data.tenant.name}`);
      await loadPlatform(data.selectedAccountId);
    } finally {
      setSaving(false);
    }
  }

  async function handleProvisionTenant(e: React.FormEvent) {
    e.preventDefault();
    if (!data?.isSuperAdmin) return;
    setProvisioning(true);
    try {
      const res = await fetch('/api/platform', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          companyName: newCompanyName.trim(),
          fullName: newFullName.trim(),
          ownerEmail: newOwnerEmail.trim(),
          ownerPassword: newOwnerPassword,
          plan: newPlan,
          status: newStatus,
          includeSampleData,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        tenant?: { id: string; name: string };
      };
      if (!res.ok) {
        toast.error(json.error || 'Failed to provision company workspace');
        return;
      }
      toast.success(`Provisioned workspace for ${json.tenant?.name ?? newCompanyName}`);
      setNewCompanyName('');
      setNewFullName('');
      setNewOwnerEmail('');
      setNewOwnerPassword('');
      setIncludeSampleData(false);
      setShowProvisionForm(false);
      await loadPlatform(json.tenant?.id ?? null);
    } finally {
      setProvisioning(false);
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
            Your active role ({accountRole ?? 'viewer'}) does not have permission to view workspace governance and audit logs.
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

  const inspectingExternalTenant = Boolean(
    accountId && data.selectedAccountId && data.selectedAccountId !== accountId,
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <Shield className="size-6 text-primary shrink-0" />
            <h1 className="text-2xl font-bold text-foreground">
              {data.isSuperAdmin
                ? 'Platform Super Admin & Multi-Tenant Governance'
                : 'Workspace Usage & Governance'}
            </h1>
          </div>
          <p className="text-sm text-muted-foreground mt-1">
            {data.isSuperAdmin
              ? 'Onboard independent companies across domains, control quotas, monitor cross-tenant usage, and enforce suspension locks.'
              : 'View your workspace quotas, channel integration health, and immutable audit logs.'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {data.isSuperAdmin && (
            <Button
              size="sm"
              onClick={() => setShowProvisionForm((prev) => !prev)}
            >
              {showProvisionForm ? (
                <>
                  <X className="size-3.5 mr-1.5" /> Close Form
                </>
              ) : (
                <>
                  <Plus className="size-3.5 mr-1.5" /> Provision Company
                </>
              )}
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={() => void loadPlatform(data.selectedAccountId)}>
            <RefreshCw className="size-3.5 mr-1.5" /> Refresh
          </Button>
        </div>
      </div>

      {/* Super Admin Company Provisioning Form */}
      {data.isSuperAdmin && showProvisionForm && (
        <Card className="border-primary/30 bg-card/90">
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Building2 className="size-4 text-primary" />
              Onboard New Company Workspace
            </CardTitle>
            <CardDescription>
              Creates an isolated multi-tenant workspace, dedicated encryption/webhook keys, and company admin credentials.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleProvisionTenant} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">Company / Domain Name</Label>
                  <Input
                    required
                    minLength={2}
                    maxLength={80}
                    placeholder="Acme Healthcare Ltd"
                    value={newCompanyName}
                    onChange={(e) => setNewCompanyName(e.target.value)}
                    className="bg-muted border-border h-9 text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">Primary Admin Name</Label>
                  <Input
                    placeholder="Alex Rivera"
                    value={newFullName}
                    onChange={(e) => setNewFullName(e.target.value)}
                    className="bg-muted border-border h-9 text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">Company Admin Email</Label>
                  <Input
                    required
                    type="email"
                    placeholder="admin@acme-health.com"
                    value={newOwnerEmail}
                    onChange={(e) => setNewOwnerEmail(e.target.value)}
                    className="bg-muted border-border h-9 text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">Initial Password (8+ chars)</Label>
                  <Input
                    required
                    type="password"
                    minLength={8}
                    placeholder="••••••••••••"
                    value={newOwnerPassword}
                    onChange={(e) => setNewOwnerPassword(e.target.value)}
                    className="bg-muted border-border h-9 text-sm"
                  />
                </div>
              </div>
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div className="flex flex-wrap items-end gap-3">
                  <div className="space-y-1 w-40">
                    <Label className="text-xs text-muted-foreground">Plan Tier</Label>
                    <Select
                      value={newPlan}
                      onValueChange={(v) =>
                        v && setNewPlan(v as 'starter' | 'growth' | 'enterprise')
                      }
                    >
                      <SelectTrigger className="h-9 w-full bg-muted border-border text-sm">
                        <SelectValue>
                          {newPlan === 'starter'
                            ? 'Starter (3 seats)'
                            : newPlan === 'growth'
                              ? 'Growth (15 seats)'
                              : 'Enterprise (50 seats)'}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="starter">Starter (3 seats)</SelectItem>
                        <SelectItem value="growth">Growth (15 seats)</SelectItem>
                        <SelectItem value="enterprise">Enterprise (50 seats)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1 w-36">
                    <Label className="text-xs text-muted-foreground">Initial Status</Label>
                    <Select
                      value={newStatus}
                      onValueChange={(v) => v && setNewStatus(v as 'active' | 'trial')}
                    >
                      <SelectTrigger className="h-9 w-full bg-muted border-border text-sm">
                        <SelectValue>
                          {newStatus === 'trial' ? 'trial (14d)' : 'active'}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="active">active</SelectItem>
                        <SelectItem value="trial">trial (14d)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <Label className="flex items-center gap-2 text-xs font-normal text-muted-foreground pb-2 cursor-pointer select-none">
                    <Checkbox
                      checked={includeSampleData}
                      onCheckedChange={(c) => setIncludeSampleData(c === true)}
                    />
                    Seed starter CRM demo records
                  </Label>
                </div>
                <Button type="submit" size="sm" disabled={provisioning}>
                  {provisioning ? (
                    <Loader2 className="size-3.5 animate-spin mr-1.5" />
                  ) : (
                    <Building2 className="size-3.5 mr-1.5" />
                  )}
                  Create Isolated Company Workspace
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Multi-Company Directory (Platform Super Admin Only) */}
      {data.isSuperAdmin && (
        <Card>
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <CardTitle className="text-base">
                  Onboarded Companies ({data.tenants.length})
                </CardTitle>
                <CardDescription>
                  Select any company workspace to inspect usage, adjust limits, or suspend access.
                </CardDescription>
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="size-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
                <Input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter by company, email, plan..."
                  className="bg-muted border-border h-8 pl-8 text-xs"
                />
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {filteredTenants.length === 0 ? (
              <p className="text-sm text-muted-foreground py-6 text-center">
                No matching company workspaces found.
              </p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Company</TableHead>
                    <TableHead>Owner</TableHead>
                    <TableHead>Plan</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Seats</TableHead>
                    <TableHead>Contacts</TableHead>
                    <TableHead>AI Tokens</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredTenants.map((t) => {
                    const isSelected = t.id === data.selectedAccountId;
                    return (
                      <TableRow
                        key={t.id}
                        className={isSelected ? 'bg-primary/5' : undefined}
                      >
                        <TableCell className="font-medium text-foreground">
                          <div className="flex items-center gap-2">
                            <span>{t.name}</span>
                            {t.id === accountId && (
                              <span className="text-[10px] uppercase tracking-wider text-primary font-semibold">
                                Primary
                              </span>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {t.ownerEmail || '—'}
                        </TableCell>
                        <TableCell className="text-xs capitalize text-foreground">
                          {t.plan}
                        </TableCell>
                        <TableCell>
                          <span className={`inline-flex items-center gap-1.5 text-xs font-medium capitalize ${statusTextClass(t.status)}`}>
                            <span className={`size-1.5 rounded-full ${statusDotClass(t.status)}`} />
                            {t.status}
                          </span>
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {t.seatsUsed} / {t.seat_limit}
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {t.contactsCount.toLocaleString()}
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {t.aiTokensUsed.toLocaleString()}
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            size="sm"
                            variant={isSelected ? 'secondary' : 'outline'}
                            className="h-7 px-2.5 text-xs"
                            onClick={() => void loadPlatform(t.id)}
                          >
                            {isSelected ? 'Inspecting' : 'Manage'}
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      )}

      {/* Active Workspace Context Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/60">
        <div className="flex items-center gap-2 text-sm">
          <Building2 className="size-4 text-primary" />
          <span className="text-muted-foreground">Workspace:</span>
          <span className="font-semibold text-foreground">{data.tenant.name}</span>
          <span className={`inline-flex items-center gap-1.5 text-xs font-medium capitalize ml-2 ${statusTextClass(data.tenant.status)}`}>
            <span className={`size-1.5 rounded-full ${statusDotClass(data.tenant.status)}`} />
            {data.tenant.status}
          </span>
        </div>
        {inspectingExternalTenant && (
          <Button
            variant="ghost"
            size="sm"
            className="text-xs h-7"
            onClick={() => void loadPlatform(accountId)}
          >
            Return to My Workspace
          </Button>
        )}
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
            <CardTitle className="text-2xl">{data.usage.contactsCount.toLocaleString()}</CardTitle>
          </CardHeader>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Tenant Quotas Form (Editable only by Platform Super Admin) */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              {!data.isSuperAdmin && <Lock className="size-4 text-muted-foreground" />}
              Tenant Plan &amp; Quota Controls
            </CardTitle>
            <CardDescription>Workspace: {data.tenant.name}</CardDescription>
          </CardHeader>
          <CardContent>
            {data.isSuperAdmin ? (
              <form onSubmit={handleSaveGovernance} className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-xs text-muted-foreground">Plan Tier</Label>
                    <Select value={plan} onValueChange={(v) => v && setPlan(v)}>
                      <SelectTrigger className="h-9 w-full bg-muted border-border text-sm">
                        <SelectValue>{plan}</SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="starter">starter</SelectItem>
                        <SelectItem value="growth">growth</SelectItem>
                        <SelectItem value="enterprise">enterprise</SelectItem>
                        {plan !== 'starter' && plan !== 'growth' && plan !== 'enterprise' && (
                          <SelectItem value={plan}>{plan}</SelectItem>
                        )}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs text-muted-foreground">Status</Label>
                    <Select
                      value={status}
                      onValueChange={(v) =>
                        v && setStatus(v as 'active' | 'suspended' | 'trial')
                      }
                    >
                      <SelectTrigger className="h-9 w-full bg-muted border-border text-sm">
                        <SelectValue>{status}</SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="active">active</SelectItem>
                        <SelectItem value="trial">trial</SelectItem>
                        <SelectItem value="suspended">suspended</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div className="space-y-1">
                    <Label className="text-xs text-muted-foreground">AI Token Limit</Label>
                    <Input
                      type="number"
                      min={10000}
                      value={tokenLimit}
                      onChange={(e) => setTokenLimit(e.target.value)}
                      className="bg-muted border-border h-8 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs text-muted-foreground">Broadcast Limit</Label>
                    <Input
                      type="number"
                      min={100}
                      value={broadcastLimit}
                      onChange={(e) => setBroadcastLimit(e.target.value)}
                      className="bg-muted border-border h-8 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs text-muted-foreground">Seat Limit</Label>
                    <Input
                      type="number"
                      min={1}
                      value={seatLimit}
                      onChange={(e) => setSeatLimit(e.target.value)}
                      className="bg-muted border-border h-8 text-xs"
                    />
                  </div>
                </div>
                <Button type="submit" size="sm" disabled={saving}>
                  {saving ? (
                    <Loader2 className="size-3.5 animate-spin mr-1" />
                  ) : (
                    <Save className="size-3.5 mr-1" />
                  )}
                  Save Governance Settings
                </Button>
              </form>
            ) : (
              <div className="space-y-3 text-sm">
                <div className="grid grid-cols-2 gap-3 rounded-lg border border-border bg-muted/30 p-3">
                  <div>
                    <div className="text-xs text-muted-foreground">Active Plan</div>
                    <div className="font-medium capitalize text-foreground">{data.tenant.plan}</div>
                  </div>
                  <div>
                    <div className="text-xs text-muted-foreground">Account Status</div>
                    <div className={`font-medium capitalize ${statusTextClass(data.tenant.status)}`}>
                      {data.tenant.status}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-muted-foreground">Monthly AI Tokens</div>
                    <div className="font-medium text-foreground">
                      {data.tenant.monthly_ai_token_limit.toLocaleString()}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-muted-foreground">Monthly Broadcasts</div>
                    <div className="font-medium text-foreground">
                      {data.tenant.monthly_broadcast_limit.toLocaleString()}
                    </div>
                  </div>
                </div>
                <p className="text-xs text-muted-foreground">
                  Plan limits and workspace suspension locks are managed centrally by the Platform Super Admin.
                </p>
              </div>
            )}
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
              <span>Gemini AI Engine</span>
              <span className={`text-xs font-medium ${data.integrations.geminiConfigured ? 'text-emerald-400' : 'text-amber-300'}`}>
                {data.integrations.geminiConfigured ? 'Configured' : 'Not Configured'}
              </span>
            </div>
            <div className="flex items-center justify-between rounded-lg border border-border bg-muted/40 px-3 py-2">
              <span>External B2B Lead Discovery</span>
              <span className={`text-xs font-medium ${data.integrations.discoveryProviderConfigured ? 'text-emerald-400' : 'text-amber-300'}`}>
                {data.integrations.discoveryProviderConfigured ? 'Connected' : 'No Provider Key'}
              </span>
            </div>
            {data.integrations.channels.map((ch) => (
              <div key={ch.id} className="flex items-center justify-between rounded-lg border border-border bg-muted/40 px-3 py-2">
                <span className="capitalize">
                  {ch.channel} {ch.display_name ? `(${ch.display_name})` : ''}
                </span>
                <span className="inline-flex items-center gap-1 text-xs font-medium capitalize text-foreground">
                  <CheckCircle2 className="size-3 text-emerald-400" />
                  {ch.status}
                </span>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      {/* Audit Logs */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Workspace Audit Log</CardTitle>
          <CardDescription>
            Recent mutations across leads, campaigns, tasks, AI actions, and governance settings.
          </CardDescription>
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
                    <TableCell className="capitalize text-xs text-muted-foreground">
                      {log.actor_role || 'system'}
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
