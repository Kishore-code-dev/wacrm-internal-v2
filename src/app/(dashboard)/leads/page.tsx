"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowUpRight, Loader2, Target } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

interface LeadSignalRow {
  id: string;
  intent: string;
  score: number;
  status: string;
  recommended_action: string | null;
  conversation_id: string | null;
  created_at: string;
  contact?: {
    name?: string | null;
    phone?: string | null;
    primary_channel?: string | null;
  } | null;
}

export default function LeadsPage() {
  const [rows, setRows] = useState<LeadSignalRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetch("/api/leads/signals")
      .then((res) => res.json())
      .then((json) => {
        if (!active) return;
        setRows((json.data as LeadSignalRow[]) ?? []);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div>
        <h2 className="text-xl font-semibold tracking-tight text-foreground">
          Lead Intelligence &amp; Intent Signals
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          High-intent inquiries captured across WhatsApp, Instagram, Facebook Messenger, and your floating website widget.
        </p>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center gap-2">
            <Target className="size-4 text-primary" />
            <CardTitle className="text-base font-semibold">Recent Lead Signals</CardTitle>
          </div>
          <CardDescription>
            Automatically scored inquiries routed from inbound conversations and Website Widget chats.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin text-primary" />
              Loading lead signals...
            </div>
          ) : rows.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
              No lead signals yet.
            </p>
          ) : (
            <div className="space-y-2.5">
              {rows.map((r) => (
                <div
                  key={r.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-3.5"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold capitalize text-foreground">
                        {r.intent}
                      </span>
                      <span className="rounded border border-border bg-muted/50 px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-foreground">
                        Score {r.score}/100
                      </span>
                      <span className="rounded border border-border px-1.5 py-0.5 text-[11px] capitalize text-muted-foreground">
                        {r.status}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {r.contact?.name || r.contact?.phone || "Unknown contact"}
                      {r.recommended_action ? ` · ${r.recommended_action}` : ""}
                    </p>
                  </div>
                  {r.conversation_id && (
                    <Link
                      href={`/inbox?conversationId=${encodeURIComponent(r.conversation_id)}`}
                      className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                    >
                      Open thread
                      <ArrowUpRight className="size-3.5" />
                    </Link>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
