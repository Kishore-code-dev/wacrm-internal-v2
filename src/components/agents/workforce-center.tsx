'use client';

import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import type { AiRecommendation, AiWorkforceTask } from '@/types';
import { useAuth } from '@/hooks/use-auth';
import { cn } from '@/lib/utils';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { AsyncErrorBanner, AsyncLoadingSkeleton } from '@/components/ui/async-state';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Edit3,
  History,
  Lightbulb,
  Loader2,
  Megaphone,
  Play,
  RefreshCw,
  RotateCcw,
  Sparkles,
  UserCheck,
  XCircle,
} from 'lucide-react';

export function WorkforceCenter({ defaultSection = 'assistant' }: { defaultSection?: 'assistant' | 'recommendations' | 'history' }) {
  const { canSendMessages, canApproveWorkflows } = useAuth();
  const [section, setSection] = useState<'assistant' | 'recommendations' | 'history'>(defaultSection);
  const [history, setHistory] = useState<AiWorkforceTask[]>([]);
  const [recommendations, setRecommendations] = useState<AiRecommendation[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [prompt, setPrompt] = useState('');
  const [running, setRunning] = useState(false);
  const [assistantError, setAssistantError] = useState<string | null>(null);
  const [latestRun, setLatestRun] = useState<AiWorkforceTask | null>(null);

  const [generatingInsights, setGeneratingInsights] = useState(false);
  const [actingRecId, setActingRecId] = useState<string | null>(null);
  const [editingRecId, setEditingRecId] = useState<string | null>(null);
  const [editSummaryText, setEditSummaryText] = useState('');
  const [reportingTaskId, setReportingTaskId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [histRes, recRes] = await Promise.all([
        fetch('/api/ai/workforce/assistant'),
        fetch('/api/ai/recommendations'),
      ]);
      if (!histRes.ok && !recRes.ok) {
        throw new Error('Failed to load AI Workforce history and recommendations');
      }
      if (histRes.ok) {
        const json = await histRes.json().catch(() => ({}));
        const rows = (json.data as AiWorkforceTask[]) ?? [];
        setHistory(rows);
        if (rows.length > 0) setLatestRun((prev) => prev ?? rows[0]);
      }
      if (recRes.ok) {
        const json = await recRes.json().catch(() => ({}));
        setRecommendations((json.data as AiRecommendation[]) ?? []);
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Failed to load AI Workforce data');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const id = setTimeout(() => {
      void loadData();
    }, 0);
    return () => clearTimeout(id);
  }, [loadData]);

  async function runAssistant(opts: { prompt?: string; presetAction?: string }) {
    setRunning(true);
    setAssistantError(null);
    try {
      const res = await fetch('/api/ai/workforce/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(opts),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setAssistantError(json.error || 'Assistant execution failed');
        toast.error(json.error || 'Assistant execution failed');
        return;
      }
      const task = json.data as AiWorkforceTask;
      setLatestRun(task);
      setPrompt('');
      toast.success(task.result_summary || 'AI Workforce action executed');
      await loadData();
    } finally {
      setRunning(false);
    }
  }

  async function handleGenerateInsights() {
    setGeneratingInsights(true);
    try {
      const res = await fetch('/api/ai/workforce/insights', { method: 'POST' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || 'Failed to generate AI insights');
        return;
      }
      toast.success(`Generated ${(json.data as unknown[] | undefined)?.length ?? 0} recommendation(s)`);
      await loadData();
    } finally {
      setGeneratingInsights(false);
    }
  }

  async function handleRecAction(
    id: string,
    action: 'approve' | 'apply' | 'reject' | 'dismiss' | 'edit' | 'report_incorrect',
    summary?: string,
  ) {
    setActingRecId(id);
    try {
      const res = await fetch(`/api/ai/recommendations/${encodeURIComponent(id)}/action`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, summary }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || `Failed to ${action} recommendation`);
        return;
      }
      if (action === 'edit') {
        setEditingRecId(null);
      }
      toast.success(json.executedNote || `Recommendation ${action}d`);
      await loadData();
    } finally {
      setActingRecId(null);
    }
  }

  async function handleReportTaskIncorrect(taskId: string) {
    setReportingTaskId(taskId);
    try {
      const res = await fetch('/api/ai/workforce/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          taskId,
          note: 'Flagged by operator for review',
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || 'Failed to flag task');
        return;
      }
      toast.success('Feedback recorded — AI run flagged for review');
      await loadData();
    } finally {
      setReportingTaskId(null);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          <Button
            type="button"
            size="sm"
            variant={section === 'assistant' ? 'default' : 'outline'}
            onClick={() => setSection('assistant')}
          >
            <Bot className="size-3.5 mr-1.5" />
            AI Business Assistant
          </Button>
          <Button
            type="button"
            size="sm"
            variant={section === 'recommendations' ? 'default' : 'outline'}
            onClick={() => setSection('recommendations')}
          >
            <Lightbulb className="size-3.5 mr-1.5" />
            Recommendations ({recommendations.filter((r) => r.status === 'pending').length})
          </Button>
          <Button
            type="button"
            size="sm"
            variant={section === 'history' ? 'default' : 'outline'}
            onClick={() => setSection('history')}
          >
            <History className="size-3.5 mr-1.5" />
            Execution History ({history.length})
          </Button>
        </div>

        <Button variant="outline" size="sm" onClick={() => void loadData()} disabled={loading}>
          <RefreshCw className={cn('size-3.5 mr-1.5', loading && 'animate-spin')} />
          Refresh
        </Button>
      </div>

      {loadError && <AsyncErrorBanner message={loadError} onRetry={() => void loadData()} />}

      {loading && history.length === 0 && recommendations.length === 0 ? (
        <AsyncLoadingSkeleton rows={3} />
      ) : (
        <>
      {/* Assistant Section */}
      {section === 'assistant' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <Card className="lg:col-span-2">
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="text-base flex items-center gap-2">
                  <Sparkles className="size-4 text-primary" />
                  Operational Command Center
                </CardTitle>
                <Badge variant="outline" className="text-[10px] border-primary/30 text-primary">
                  Grounded CRM Tools
                </Badge>
              </div>
              <CardDescription>
                Execute deterministic workspace automations immediately or ask Gemini AI questions grounded in your live CRM database.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={!canSendMessages || running}
                  onClick={() => void runAssistant({ presetAction: 'surface_recovery_matches', prompt: 'Surface top restock recovery opportunities' })}
                  className="h-auto py-2.5 px-3 justify-start text-left flex-col items-start gap-1 border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20"
                >
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-emerald-300 in-data-[mode=light]:text-emerald-700">
                    <Sparkles className="size-3.5 text-emerald-400 in-data-[mode=light]:text-emerald-600" /> Recovery Matches
                  </span>
                  <span className="text-[11px] text-muted-foreground font-normal">
                    Scan waiting intents vs inventory
                  </span>
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  disabled={!canSendMessages || running}
                  onClick={() => void runAssistant({ presetAction: 'create_followups_hot_leads', prompt: 'Create follow-up tasks for hot leads (75+)' })}
                  className="h-auto py-2.5 px-3 justify-start text-left flex-col items-start gap-1"
                >
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                    <Play className="size-3.5 text-primary" /> Hot Lead Follow-Ups
                  </span>
                  <span className="text-[11px] text-muted-foreground font-normal">
                    Create tasks for score 75+ leads
                  </span>
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  disabled={!canSendMessages || running}
                  onClick={() => void runAssistant({ presetAction: 'assign_unassigned_leads', prompt: 'Assign unassigned leads to active rep' })}
                  className="h-auto py-2.5 px-3 justify-start text-left flex-col items-start gap-1"
                >
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                    <UserCheck className="size-3.5 text-primary" /> Route Unassigned Leads
                  </span>
                  <span className="text-[11px] text-muted-foreground font-normal">
                    Assign orphaned leads automatically
                  </span>
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  disabled={!canSendMessages || running}
                  onClick={() => void runAssistant({ presetAction: 'draft_campaign', prompt: 'Draft WhatsApp re-engagement campaign' })}
                  className="h-auto py-2.5 px-3 justify-start text-left flex-col items-start gap-1"
                >
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                    <Megaphone className="size-3.5 text-primary" /> Draft Campaign
                  </span>
                  <span className="text-[11px] text-muted-foreground font-normal">
                    Stage a campaign pending approval
                  </span>
                </Button>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!prompt.trim()) return;
                  void runAssistant({ prompt: prompt.trim() });
                }}
                className="flex gap-2"
              >
                <Input
                  value={prompt}
                  disabled={!canSendMessages || running}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder="Ask AI Workforce e.g. 'Summarize our stalled deals and overdue tasks'..."
                  className="bg-muted border-border"
                />
                <Button type="submit" disabled={!canSendMessages || running || !prompt.trim()}>
                  {running ? <Loader2 className="size-4 animate-spin mr-1" /> : <Sparkles className="size-4 mr-1" />}
                  Execute
                </Button>
              </form>

              {assistantError && (
                <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200 in-data-[mode=light]:text-amber-800">
                  {assistantError}
                </p>
              )}

              {latestRun && (
                <div className="rounded-xl border border-border bg-muted/40 p-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-foreground">
                      Latest Run: {latestRun.prompt}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {latestRun.ai_generated && (
                        <Badge variant="outline" className="text-[10px] border-primary/30 text-primary">
                          AI-Generated
                        </Badge>
                      )}
                      <Badge variant="outline" className="text-[10px] capitalize">
                        {latestRun.intent.replace(/_/g, ' ')}
                      </Badge>
                    </div>
                  </div>
                  <p className="text-sm text-foreground whitespace-pre-wrap">{latestRun.result_summary}</p>
                  {latestRun.executed_tools && latestRun.executed_tools.length > 0 && (
                    <div className="space-y-1 pt-1 border-t border-border/60">
                      {latestRun.executed_tools.map((tool, i) => (
                        <p key={i} className="text-xs text-muted-foreground">
                          <code className="font-mono text-primary">{tool.tool}</code> — {tool.summary}
                        </p>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Active AI Workforce Roles</CardTitle>
              <CardDescription>Governed operational capabilities in your workspace.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5 text-xs">
              <div className="rounded-lg border border-border bg-muted/40 p-3">
                <p className="font-semibold text-foreground">Lead Qualification Copilot</p>
                <p className="text-muted-foreground mt-0.5">Scores prospects via deterministic rules + optional Gemini summaries.</p>
              </div>
              <div className="rounded-lg border border-border bg-muted/40 p-3">
                <p className="font-semibold text-foreground">Follow-Up &amp; Task Dispatcher</p>
                <p className="text-muted-foreground mt-0.5">Schedules tasks for hot leads and drafts WhatsApp follow-ups.</p>
              </div>
              <div className="rounded-lg border border-border bg-muted/40 p-3">
                <p className="font-semibold text-foreground">Marketing Strategist</p>
                <p className="text-muted-foreground mt-0.5">Proposes multi-channel strategies and campaign briefs gated by approval.</p>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Recommendations Section */}
      {section === 'recommendations' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-muted-foreground">
              Review AI-generated operational recommendations and approve or apply them directly to CRM records.
            </p>
            {canSendMessages && (
              <Button
                type="button"
                size="sm"
                disabled={generatingInsights}
                onClick={() => void handleGenerateInsights()}
              >
                {generatingInsights ? (
                  <Loader2 className="size-3.5 animate-spin mr-1.5" />
                ) : (
                  <Sparkles className="size-3.5 mr-1.5" />
                )}
                Generate Fresh Insights
              </Button>
            )}
          </div>

          {recommendations.length === 0 ? (
            <Card>
              <CardContent className="py-10 text-center text-sm text-muted-foreground">
                No recommendations queued yet.
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-3">
              {recommendations.map((rec) => (
                <Card key={rec.id}>
                  <CardContent className="flex flex-col md:flex-row md:items-center justify-between gap-4 py-4">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-foreground">{rec.title}</span>
                        <Badge variant="outline" className="text-[10px] capitalize">
                          {rec.category}
                        </Badge>
                        {typeof rec.confidence === 'number' && (
                          <Badge variant="outline" className="text-[10px] border-sky-500/30 text-sky-300 in-data-[mode=light]:text-sky-700 tabular-nums">
                            {rec.confidence}% confidence
                          </Badge>
                        )}
                        {rec.source_context && (
                          <Badge variant="outline" className="text-[10px] border-primary/30 text-primary">
                            AI-Generated
                          </Badge>
                        )}
                        <Badge variant="outline" className="text-[10px] capitalize">
                          {rec.status.replace(/_/g, ' ')}
                        </Badge>
                      </div>
                      {editingRecId === rec.id ? (
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <Input
                            value={editSummaryText}
                            onChange={(e) => setEditSummaryText(e.target.value)}
                            className="h-8 flex-1 text-sm bg-muted border-border"
                          />
                          <Button
                            size="sm"
                            disabled={actingRecId === rec.id || !editSummaryText.trim()}
                            onClick={() => void handleRecAction(rec.id, 'edit', editSummaryText.trim())}
                            className="h-8 text-xs"
                          >
                            Save
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setEditingRecId(null)}
                            className="h-8 text-xs"
                          >
                            Cancel
                          </Button>
                        </div>
                      ) : (
                        <p className="text-sm text-foreground/90">{rec.summary}</p>
                      )}
                      <p className="text-xs text-muted-foreground">{rec.rationale}</p>
                    </div>

                    {rec.status === 'pending' && canSendMessages && (
                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        {canApproveWorkflows && (
                          <Button
                            size="sm"
                            disabled={actingRecId === rec.id}
                            onClick={() => void handleRecAction(rec.id, 'approve')}
                            className="h-7 text-xs bg-emerald-600 hover:bg-emerald-700 text-white whitespace-nowrap"
                          >
                            <CheckCircle2 className="size-3 mr-1" /> Approve
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={actingRecId === rec.id}
                          onClick={() => void handleRecAction(rec.id, 'apply')}
                          className="h-7 text-xs whitespace-nowrap"
                        >
                          Apply
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={actingRecId === rec.id}
                          onClick={() => {
                            setEditingRecId(rec.id);
                            setEditSummaryText(rec.summary);
                          }}
                          className="h-7 text-xs whitespace-nowrap"
                        >
                          <Edit3 className="size-3 mr-1" /> Edit
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={actingRecId === rec.id}
                          onClick={() => void handleRecAction(rec.id, 'report_incorrect')}
                          className="h-7 text-xs text-amber-300 in-data-[mode=light]:text-amber-700 border-amber-500/30 whitespace-nowrap"
                        >
                          <AlertTriangle className="size-3 mr-1" /> Report Incorrect
                        </Button>
                        {canApproveWorkflows && (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={actingRecId === rec.id}
                            onClick={() => void handleRecAction(rec.id, 'reject')}
                            className="h-7 text-xs text-red-400 in-data-[mode=light]:text-red-600 whitespace-nowrap"
                          >
                            <XCircle className="size-3 mr-1" /> Reject
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={actingRecId === rec.id}
                          onClick={() => void handleRecAction(rec.id, 'dismiss')}
                          className="h-7 text-xs text-muted-foreground whitespace-nowrap"
                        >
                          Dismiss
                        </Button>
                      </div>
                    )}
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {/* History Section */}
      {section === 'history' && (
        <div className="space-y-3">
          {history.length === 0 ? (
            <Card>
              <CardContent className="py-10 text-center text-sm text-muted-foreground">
                No AI Workforce runs recorded yet.
              </CardContent>
            </Card>
          ) : (
            history.map((item) => (
              <Card key={item.id}>
                <CardContent className="py-3.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-foreground">{item.prompt}</span>
                    <div className="flex flex-wrap items-center gap-2">
                      {typeof item.confidence === 'number' && (
                        <Badge variant="outline" className="text-[10px] border-sky-500/30 text-sky-300 in-data-[mode=light]:text-sky-700 tabular-nums">
                          {item.confidence}% conf
                        </Badge>
                      )}
                      {item.ai_generated && (
                        <Badge variant="outline" className="text-[10px] border-primary/30 text-primary">
                          AI-Generated
                        </Badge>
                      )}
                      {item.reported_incorrect && (
                        <Badge variant="outline" className="text-[10px] border-amber-500/40 bg-amber-500/15 text-amber-300 in-data-[mode=light]:text-amber-700">
                          Flagged Incorrect
                        </Badge>
                      )}
                      <Badge variant="outline" className="text-[10px]">
                        {item.intent}
                      </Badge>
                      <span className="text-[11px] text-muted-foreground">
                        {new Date(item.created_at).toLocaleString()}
                      </span>
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground whitespace-pre-wrap">{item.result_summary}</p>
                  {canSendMessages && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {!item.reported_incorrect && (
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={reportingTaskId === item.id}
                          onClick={() => void handleReportTaskIncorrect(item.id)}
                          className="h-6 px-2 text-[11px] text-amber-300 in-data-[mode=light]:text-amber-700 hover:bg-amber-500/10"
                        >
                          <AlertTriangle className="size-3 mr-1" /> Report Incorrect Result
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={running}
                        onClick={() => void runAssistant({ prompt: item.prompt })}
                        className="h-6 px-2 text-[11px] text-primary hover:bg-primary/10"
                      >
                        <RotateCcw className="size-3 mr-1" /> Retry
                      </Button>
                    </div>
                  )}
                </CardContent>
              </Card>
            ))
          )}
        </div>
      )}
        </>
      )}
    </div>
  );
}
