'use client';

import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import type { LeadScoringRule } from '@/types';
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
import { Loader2, Plus, RefreshCw, SlidersHorizontal } from 'lucide-react';
import { useAuth } from '@/hooks/use-auth';

interface LeadScoringPanelProps {
  onRecalculated: () => void;
}

export function LeadScoringPanel({ onRecalculated }: LeadScoringPanelProps) {
  const { canEditSettings } = useAuth();
  const [rules, setRules] = useState<LeadScoringRule[]>([]);
  const [loading, setLoading] = useState(true);
  const [recalculating, setRecalculating] = useState(false);

  const [name, setName] = useState('');
  const [field, setField] = useState('industry');
  const [operator, setOperator] = useState<'contains' | 'equals' | 'gte' | 'exists'>('contains');
  const [matchValue, setMatchValue] = useState('');
  const [points, setPoints] = useState('20');
  const [creating, setCreating] = useState(false);

  const loadRules = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/leads/scoring-rules');
      const json = await res.json().catch(() => ({}));
      if (res.ok) setRules((json.data as LeadScoringRule[]) ?? []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const id = setTimeout(() => {
      void loadRules();
    }, 0);
    return () => clearTimeout(id);
  }, [loadRules]);

  async function handleToggle(rule: LeadScoringRule) {
    if (!canEditSettings) return;
    const res = await fetch('/api/leads/scoring-rules', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: rule.id, is_active: !rule.is_active }),
    });
    if (res.ok) {
      toast.success(`Rule "${rule.name}" ${rule.is_active ? 'disabled' : 'enabled'}`);
      await loadRules();
    }
  }

  async function handleCreateRule(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setCreating(true);
    try {
      const res = await fetch('/api/leads/scoring-rules', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          field,
          operator,
          match_value: matchValue.trim(),
          points: Number(points) || 15,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || 'Failed to add scoring rule');
        return;
      }
      toast.success('Scoring rule created');
      setName('');
      setMatchValue('');
      await loadRules();
    } finally {
      setCreating(false);
    }
  }

  async function handleRecalculate() {
    setRecalculating(true);
    try {
      const res = await fetch('/api/leads/scoring-rules', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'recalculate_all' }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || 'Failed to recalculate');
        return;
      }
      toast.success(`Recalculated scores for ${json.updatedCount ?? 0} lead(s)`);
      onRecalculated();
    } finally {
      setRecalculating(false);
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
      <Card className="lg:col-span-2">
        <CardHeader className="flex flex-row items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="size-4 text-primary" />
              <CardTitle className="text-base">Deterministic Lead Scoring Rules</CardTitle>
            </div>
            <CardDescription>
              Active rules automatically evaluate lead readiness (0–100) on creation, qualification, and recalculation.
            </CardDescription>
          </div>
          {canEditSettings && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={recalculating}
              onClick={() => void handleRecalculate()}
            >
              {recalculating ? (
                <Loader2 className="size-3.5 animate-spin mr-1.5" />
              ) : (
                <RefreshCw className="size-3.5 mr-1.5" />
              )}
              Recalculate All Leads
            </Button>
          )}
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="py-6 flex items-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="size-4 animate-spin" /> Loading rules...
            </div>
          ) : rules.length === 0 ? (
            <p className="text-xs text-muted-foreground">No scoring rules configured.</p>
          ) : (
            <div className="space-y-2">
              {rules.map((rule) => (
                <div
                  key={rule.id}
                  className="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted/40 px-3 py-2.5"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Checkbox
                      checked={rule.is_active}
                      disabled={!canEditSettings}
                      onCheckedChange={() => void handleToggle(rule)}
                      aria-label={`Toggle ${rule.name}`}
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-foreground truncate">{rule.name}</p>
                      <p className="text-xs text-muted-foreground">
                        When <code className="font-mono">{rule.field}</code> {rule.operator}{' '}
                        {rule.match_value ? <code className="font-mono">&ldquo;{rule.match_value}&rdquo;</code> : ''}
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 rounded-full bg-primary/15 px-2.5 py-0.5 text-xs font-semibold text-primary">
                    +{rule.points} pts
                  </span>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Add Scoring Rule</CardTitle>
          <CardDescription>
            {canEditSettings ? 'Create a new qualification signal.' : 'Admin+ role required to edit scoring rules.'}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreateRule} className="space-y-3">
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">Rule Name</Label>
              <Input
                value={name}
                disabled={!canEditSettings}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. SaaS ICP Match"
                className="h-8 text-xs bg-muted border-border"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Field</Label>
                <Select
                  value={field}
                  disabled={!canEditSettings}
                  onValueChange={(val) => {
                    if (val) setField(val);
                  }}
                >
                  <SelectTrigger className="h-8 w-full border-border bg-muted text-xs text-foreground">
                    <SelectValue>{field}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="industry">industry</SelectItem>
                    <SelectItem value="role_title">role_title</SelectItem>
                    <SelectItem value="company">company</SelectItem>
                    <SelectItem value="email">email</SelectItem>
                    <SelectItem value="phone">phone</SelectItem>
                    <SelectItem value="source">source</SelectItem>
                    <SelectItem value="location">location</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Operator</Label>
                <Select
                  value={operator}
                  disabled={!canEditSettings}
                  onValueChange={(val) => {
                    if (val) setOperator(val as 'contains' | 'equals' | 'gte' | 'exists');
                  }}
                >
                  <SelectTrigger className="h-8 w-full border-border bg-muted text-xs text-foreground">
                    <SelectValue>{operator}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="contains">contains</SelectItem>
                    <SelectItem value="equals">equals</SelectItem>
                    <SelectItem value="exists">exists</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-[1fr_80px] gap-2">
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Match Value</Label>
                <Input
                  value={matchValue}
                  disabled={!canEditSettings || operator === 'exists'}
                  onChange={(e) => setMatchValue(e.target.value)}
                  placeholder="saas"
                  className="h-8 text-xs bg-muted border-border"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Points</Label>
                <Input
                  type="number"
                  value={points}
                  disabled={!canEditSettings}
                  onChange={(e) => setPoints(e.target.value)}
                  className="h-8 text-xs bg-muted border-border"
                />
              </div>
            </div>
            <Button
              type="submit"
              size="sm"
              disabled={!canEditSettings || creating || !name.trim()}
              className="w-full"
            >
              {creating ? <Loader2 className="size-3.5 animate-spin mr-1" /> : <Plus className="size-3.5 mr-1" />}
              Add Scoring Rule
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
