"use client";

import { useState, useEffect, useCallback } from "react";
import { Sparkles, Hand, Undo2, Loader2, Target, ArrowDownLeft } from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { useTranslations } from "next-intl";
import { useAuth } from "@/hooks/use-auth";
import { fetchAiAccountStatus } from "@/lib/ai/account-status-cache";

interface LeadAnalysisView {
  intent: string;
  score: number;
  urgency: string;
  summary: string;
  recommendedAction: string;
  suggestedReply: string;
}

interface AiThreadBannerProps {
  conversationId: string;
  /** `conversations.ai_autoreply_disabled` — bot paused on this thread. */
  disabled: boolean;
  /** `conversations.ai_handoff_summary` — note the bot left on handoff. */
  handoffSummary?: string | null;
  /** Current assignee; when a human owns the thread the bot won't run,
   *  so the "AI active" banner is suppressed. */
  assignedAgentId?: string | null;
  /** The acting agent — "Take over" assigns the thread to them. */
  currentUserId?: string | null;
  /** Called after a successful toggle so the parent can patch its local
   *  conversation state. */
  onChange?: (patch: {
    ai_autoreply_disabled: boolean;
    assigned_agent_id?: string | null;
  }) => void;
  /** Drops an AI-suggested reply directly into the chat composer. */
  onApplySuggestedReply?: (replyText: string) => void;
}

export function AiThreadBanner({
  conversationId,
  disabled,
  handoffSummary,
  assignedAgentId,
  currentUserId,
  onChange,
  onApplySuggestedReply,
}: AiThreadBannerProps) {
  const t = useTranslations("Inbox.aiBanner");
  const { accountId } = useAuth();
  const [autoReplyOn, setAutoReplyOn] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [analyzingLead, setAnalyzingLead] = useState(false);
  const [leadAnalysis, setLeadAnalysis] = useState<LeadAnalysisView | null>(null);

  const [paused, setPaused] = useState(disabled);
  useEffect(() => {
    queueMicrotask(() => {
      setPaused(disabled);
      setLeadAnalysis(null);
    });
  }, [conversationId, disabled]);

  useEffect(() => {
    if (!accountId) return;
    let alive = true;
    fetchAiAccountStatus(accountId).then((s) => alive && setAutoReplyOn(s.autoReplyOn));
    return () => {
      alive = false;
    };
  }, [accountId]);

  const toggle = useCallback(
    async (nextPaused: boolean) => {
      setBusy(true);
      try {
        const res = await fetch(`/api/ai/autoreply/${conversationId}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ paused: nextPaused, assign_to_me: nextPaused }),
        });
        if (!res.ok) {
          const j = await res.json().catch(() => ({}));
          toast.error(j?.error ?? t("updateError"));
          return;
        }
        setPaused(nextPaused);
        onChange?.({
          ai_autoreply_disabled: nextPaused,
          ...(nextPaused
            ? currentUserId
              ? { assigned_agent_id: currentUserId }
              : {}
            : { assigned_agent_id: null }),
        });
        toast.success(nextPaused ? t("tookOver") : t("resumed"));
      } catch {
        toast.error(t("networkError"));
      } finally {
        setBusy(false);
      }
    },
    [conversationId, currentUserId, onChange, t],
  );

  const analyzeLead = useCallback(async () => {
    if (analyzingLead) return;
    setAnalyzingLead(true);
    try {
      const res = await fetch("/api/leads/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversation_id: conversationId }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json?.error || "Lead analysis failed");
        return;
      }
      if (json.analysis) {
        setLeadAnalysis(json.analysis as LeadAnalysisView);
        toast.success(
          `Lead scored ${json.analysis.score}/100 (${json.analysis.intent})`
        );
      }
    } catch {
      toast.error(t("networkError"));
    } finally {
      setAnalyzingLead(false);
    }
  }, [analyzingLead, conversationId, t]);

  const showAutoReplyBanner = Boolean(autoReplyOn) && (paused || !assignedAgentId);

  return (
    <div className="flex flex-col">
      {showAutoReplyBanner && (
        paused ? (
          <Banner tone="muted">
            <div className="min-w-0 flex-1">
              <p className="font-medium text-foreground">{t("pausedTitle")}</p>
              {handoffSummary && (
                <p className="truncate text-muted-foreground" title={handoffSummary}>
                  {handoffSummary}
                </p>
              )}
            </div>
            <BannerButton onClick={() => toggle(false)} busy={busy} icon={Undo2}>
              {t("resume")}
            </BannerButton>
          </Banner>
        ) : (
          <Banner tone="primary">
            <div className="flex min-w-0 flex-1 items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 flex-shrink-0 text-primary" />
              <span className="truncate font-medium text-foreground">
                {t("activeText")}
              </span>
            </div>
            <BannerButton onClick={() => toggle(true)} busy={busy} icon={Hand}>
              {t("takeOver")}
            </BannerButton>
          </Banner>
        )
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-card/50 px-3 py-1.5 text-xs sm:px-4">
        {leadAnalysis ? (
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-md border border-emerald-400/35 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-200 in-data-[mode=light]:text-emerald-700 tabular-nums">
              <Target className="h-3 w-3" />
              {leadAnalysis.score}/100 · {leadAnalysis.intent} · {leadAnalysis.urgency}
            </span>
            <span className="min-w-0 flex-1 truncate text-foreground" title={leadAnalysis.summary}>
              {leadAnalysis.summary}
            </span>
          </div>
        ) : (
          <div className="flex items-center gap-1.5 text-muted-foreground">
            <Target className="h-3.5 w-3.5 text-emerald-400 in-data-[mode=light]:text-emerald-600" />
            <span>AI Lead Intelligence ready for this conversation</span>
          </div>
        )}

        <div className="flex shrink-0 items-center gap-1.5">
          {leadAnalysis?.suggestedReply && onApplySuggestedReply && (
            <button
              type="button"
              onClick={() => onApplySuggestedReply(leadAnalysis.suggestedReply)}
              className="inline-flex items-center gap-1 rounded-md border border-emerald-400/35 bg-emerald-500/20 px-2 py-1 text-[11px] font-medium text-emerald-100 in-data-[mode=light]:text-emerald-800 hover:bg-emerald-500/30"
            >
              <ArrowDownLeft className="h-3 w-3" />
              Use suggested reply
            </button>
          )}
          <BannerButton onClick={analyzeLead} busy={analyzingLead} icon={Target}>
            {leadAnalysis ? "Re-analyze Lead" : "Analyze Lead"}
          </BannerButton>
        </div>
      </div>
    </div>
  );
}

function Banner({
  tone,
  children,
}: {
  tone: "primary" | "muted";
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex items-center gap-3 border-b px-3 py-2 text-xs sm:px-4",
        tone === "primary"
          ? "border-primary/20 bg-primary/5"
          : "border-border bg-muted/40",
      )}
    >
      {children}
    </div>
  );
}

function BannerButton({
  onClick,
  busy,
  icon: Icon,
  children,
}: {
  onClick: () => void;
  busy: boolean;
  icon: typeof Hand;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy}
      className="inline-flex flex-shrink-0 items-center gap-1 rounded-md border border-border bg-card px-2.5 py-1 font-medium text-foreground transition-colors hover:bg-muted disabled:opacity-60"
    >
      {busy ? (
        <Loader2 className="h-3 w-3 animate-spin" />
      ) : (
        <Icon className="h-3 w-3" />
      )}
      {children}
    </button>
  );
}
