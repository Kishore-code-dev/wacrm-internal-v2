"use client";

import { useEffect, useState } from "react";
import { Check, CreditCard, ExternalLink, Loader2, Sparkles, Users, Radio, Cpu, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatCurrency } from "@/lib/currency";

interface PlanItem {
  id: "starter" | "growth" | "enterprise";
  name: string;
  tagline: string;
  monthlyPriceInr?: number;
  monthlyPriceUsd: number;
  seatLimit: number;
  monthlyBroadcastLimit: number;
  monthlyAiTokenLimit: number;
  highlighted?: boolean;
  features: string[];
  priceConfigured: boolean;
}

interface SubscriptionPayload {
  account: { id: string; name: string };
  role: string;
  stripeConfigured: boolean;
  snapshot: {
    planId: "starter" | "growth" | "enterprise";
    subscriptionStatus: string;
    trialEndsAt: string | null;
    currentPeriodEnd: string | null;
    cancelAtPeriodEnd: boolean;
    limits: {
      seats: number;
      monthlyBroadcasts: number;
      monthlyAiTokens: number;
    };
    usage: {
      seatsUsed: number;
      pendingInvites: number;
      monthlyBroadcastsUsed: number;
      monthlyAiTokensUsed: number;
    };
  };
  plans: PlanItem[];
}

function MeterBar({ used, limit }: { used: number; limit: number }) {
  const pct = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  const barColor =
    pct >= 90 ? "bg-rose-500" : pct >= 70 ? "bg-amber-400" : "bg-emerald-400";
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-white/10 in-data-[mode=light]:bg-black/10">
      <div className={`h-full rounded-full transition-all ${barColor}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

function formatNumber(n: number): string {
  return new Intl.NumberFormat().format(n);
}

export default function BillingPage() {
  const [data, setData] = useState<SubscriptionPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyPlan, setBusyPlan] = useState<string | null>(null);
  const [openingPortal, setOpeningPortal] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/billing/subscription", { credentials: "include", cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error("Failed to load subscription details");
        return (await res.json()) as SubscriptionPayload;
      })
      .then((json) => {
        if (!cancelled) setData(json);
      })
      .catch((err) => {
        if (!cancelled) {
          toast.error(err instanceof Error ? err.message : "Could not load billing");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleCheckout = async (planId: string) => {
    setBusyPlan(planId);
    try {
      const res = await fetch("/api/billing/checkout", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planId }),
      });
      const payload = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!res.ok || !payload.url) {
        toast.error(payload.error || "Unable to start Stripe checkout");
        return;
      }
      window.location.href = payload.url;
    } finally {
      setBusyPlan(null);
    }
  };

  const handlePortal = async () => {
    setOpeningPortal(true);
    try {
      const res = await fetch("/api/billing/portal", {
        method: "POST",
        credentials: "include",
      });
      const payload = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!res.ok || !payload.url) {
        toast.error(payload.error || "Unable to open billing portal");
        return;
      }
      window.location.href = payload.url;
    } finally {
      setOpeningPortal(false);
    }
  };

  if (loading || !data) {
    return (
      <div className="flex min-h-[320px] items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  const { snapshot, plans, stripeConfigured, account, role } = data;
  const canManageBilling = role === "owner" || role === "admin";
  const currentPlan = plans.find((p) => p.id === snapshot.planId) ?? plans[0];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-foreground">
            Subscription & Quotas
          </h2>
          <p className="text-sm text-muted-foreground">
            Manage workspace plan, monthly seat/broadcast/AI quotas, and Stripe billing for{" "}
            <span className="font-medium text-foreground">{account.name}</span>.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/30 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold uppercase tracking-wide text-emerald-300 in-data-[mode=light]:text-emerald-800">
            <CreditCard className="h-3.5 w-3.5" />
            {currentPlan.name} · {snapshot.subscriptionStatus}
          </span>
          {canManageBilling && (
            <Button
              variant="outline"
              onClick={handlePortal}
              disabled={openingPortal || !stripeConfigured}
              className="gap-1.5"
            >
              {openingPortal ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ExternalLink className="h-4 w-4" />
              )}
              Manage Billing
            </Button>
          )}
        </div>
      </div>

      {!stripeConfigured && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-400/30 bg-amber-500/10 p-4 text-sm text-amber-100 in-data-[mode=light]:text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300 in-data-[mode=light]:text-amber-700" />
          <div>
            <p className="font-semibold">Stripe checkout keys not configured yet</p>
            <p className="mt-0.5 text-xs opacity-90">
              Set <code className="rounded bg-black/25 px-1 py-0.5">STRIPE_SECRET_KEY</code>,{" "}
              <code className="rounded bg-black/25 px-1 py-0.5">STRIPE_WEBHOOK_SECRET</code>, and{" "}
              <code className="rounded bg-black/25 px-1 py-0.5">STRIPE_PRICE_STARTER / GROWTH / ENTERPRISE</code>{" "}
              in your server environment to accept live card payments.
            </p>
          </div>
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-3">
        <Card className="border-white/15 bg-white/[0.06] in-data-[mode=light]:border-black/10 in-data-[mode=light]:bg-white/80">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
              <Users className="h-4 w-4 text-emerald-400" />
              Team Seats
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <div className="text-2xl font-bold text-foreground tabular-nums">
              {snapshot.usage.seatsUsed + snapshot.usage.pendingInvites}{" "}
              <span className="text-sm font-normal text-muted-foreground">
                / {formatNumber(snapshot.limits.seats)}
              </span>
            </div>
            <MeterBar
              used={snapshot.usage.seatsUsed + snapshot.usage.pendingInvites}
              limit={snapshot.limits.seats}
            />
            <p className="text-xs text-muted-foreground">
              {snapshot.usage.seatsUsed} active · {snapshot.usage.pendingInvites} pending invites
            </p>
          </CardContent>
        </Card>

        <Card className="border-white/15 bg-white/[0.06] in-data-[mode=light]:border-black/10 in-data-[mode=light]:bg-white/80">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
              <Radio className="h-4 w-4 text-sky-400" />
              Monthly Broadcasts
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <div className="text-2xl font-bold text-foreground tabular-nums">
              {formatNumber(snapshot.usage.monthlyBroadcastsUsed)}{" "}
              <span className="text-sm font-normal text-muted-foreground">
                / {formatNumber(snapshot.limits.monthlyBroadcasts)}
              </span>
            </div>
            <MeterBar
              used={snapshot.usage.monthlyBroadcastsUsed}
              limit={snapshot.limits.monthlyBroadcasts}
            />
            <p className="text-xs text-muted-foreground">Resets on the 1st of each UTC month</p>
          </CardContent>
        </Card>

        <Card className="border-white/15 bg-white/[0.06] in-data-[mode=light]:border-black/10 in-data-[mode=light]:bg-white/80">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
              <Cpu className="h-4 w-4 text-purple-400" />
              Monthly AI Tokens
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <div className="text-2xl font-bold text-foreground tabular-nums">
              {formatNumber(snapshot.usage.monthlyAiTokensUsed)}{" "}
              <span className="text-sm font-normal text-muted-foreground">
                / {formatNumber(snapshot.limits.monthlyAiTokens)}
              </span>
            </div>
            <MeterBar
              used={snapshot.usage.monthlyAiTokensUsed}
              limit={snapshot.limits.monthlyAiTokens}
            />
            <p className="text-xs text-muted-foreground">Auto-reply & AI copilot usage</p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        {plans.map((plan) => {
          const isCurrent = plan.id === snapshot.planId;
          return (
            <Card
              key={plan.id}
              className={`flex flex-col justify-between border transition-all ${
                plan.highlighted
                  ? "border-emerald-400/50 bg-gradient-to-b from-emerald-500/15 to-white/[0.04]"
                  : "border-white/15 bg-white/[0.06] in-data-[mode=light]:border-black/10 in-data-[mode=light]:bg-white/80"
              }`}
            >
              <div>
                <CardHeader>
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle className="text-lg font-bold text-foreground">{plan.name}</CardTitle>
                    {plan.highlighted && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/40 bg-emerald-500/20 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-200">
                        <Sparkles className="h-3 w-3" /> Popular
                      </span>
                    )}
                  </div>
                  <CardDescription>{plan.tagline}</CardDescription>
                  <div className="pt-2">
                    <span className="text-3xl font-bold text-foreground tabular-nums">
                      {formatCurrency(plan.monthlyPriceInr ?? plan.monthlyPriceUsd, "INR")}
                    </span>
                    <span className="text-sm text-muted-foreground"> / month</span>
                  </div>
                </CardHeader>
                <CardContent>
                  <ul className="space-y-2.5 text-sm text-foreground/90">
                    {plan.features.map((feat) => (
                      <li key={feat} className="flex items-start gap-2">
                        <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </div>

              <div className="p-6 pt-2">
                {canManageBilling ? (
                  <Button
                    className="w-full"
                    variant={isCurrent ? "outline" : "default"}
                    disabled={isCurrent || busyPlan === plan.id || !stripeConfigured || !plan.priceConfigured}
                    onClick={() => void handleCheckout(plan.id)}
                  >
                    {busyPlan === plan.id ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        Redirecting…
                      </>
                    ) : isCurrent ? (
                      "Current Plan"
                    ) : !plan.priceConfigured ? (
                      "Set Stripe Price ID"
                    ) : (
                      `Switch to ${plan.name}`
                    )}
                  </Button>
                ) : (
                  <p className="text-center text-xs text-muted-foreground">
                    Contact a workspace admin to change plans.
                  </p>
                )}
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
