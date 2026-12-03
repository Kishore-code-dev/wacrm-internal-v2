import { getCurrentAccount } from "@/lib/auth/account";
import { listContentAssets } from "@/lib/content/assets";
import { supabaseAdmin } from "@/lib/flows/admin-client";
import {
  ContentStudioClient,
  type ContentAssetRow,
  type CostSettingsData,
  type CostSummaryData,
} from "@/components/content-studio/content-studio-client";

export const dynamic = "force-dynamic";

function getSinceIso(days: number): string {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
}

export default async function ContentStudioPage() {
  let assets: ContentAssetRow[] = [];
  let costSummary: CostSummaryData | null = null;
  let costSettings: Partial<CostSettingsData> | null = null;

  try {
    const { accountId, supabase } = await getCurrentAccount();
    const days = 30;
    const since = getSinceIso(days);

    const [loadedAssets, usageRes, settingsRes] = await Promise.allSettled([
      listContentAssets(accountId),
      supabaseAdmin()
        .from("ai_usage_log")
        .select(
          "task_type, prompt_tokens, completion_tokens, total_tokens, estimated_cost_usd, cache_hit",
        )
        .eq("account_id", accountId)
        .gte("created_at", since)
        .limit(10000),
      supabase
        .from("ai_configs")
        .select(
          "enable_response_cache, response_cache_ttl_seconds, monthly_token_budget, monthly_request_budget, max_context_messages, max_output_tokens",
        )
        .eq("account_id", accountId)
        .maybeSingle(),
    ]);

    if (loadedAssets.status === "fulfilled") {
      assets = (loadedAssets.value ?? []) as ContentAssetRow[];
    }

    if (usageRes.status === "fulfilled" && !usageRes.value.error) {
      const rows = usageRes.value.data ?? [];
      const totals = {
        requests: rows.length,
        prompt_tokens: 0,
        completion_tokens: 0,
        total_tokens: 0,
        estimated_cost_usd: 0,
        cache_hits: 0,
      };
      for (const r of rows) {
        totals.prompt_tokens += r.prompt_tokens ?? 0;
        totals.completion_tokens += r.completion_tokens ?? 0;
        totals.total_tokens += r.total_tokens ?? 0;
        totals.estimated_cost_usd += Number(r.estimated_cost_usd ?? 0);
        if (r.cache_hit) totals.cache_hits += 1;
      }
      totals.estimated_cost_usd = Number(totals.estimated_cost_usd.toFixed(6));
      costSummary = { days, totals };
    }

    if (settingsRes.status === "fulfilled" && settingsRes.value.data) {
      costSettings = settingsRes.value.data as Partial<CostSettingsData>;
    }
  } catch {
    // Fallback cleanly to empty defaults
  }

  return (
    <ContentStudioClient
      initialAssets={assets}
      initialCost={costSummary}
      initialSettings={costSettings}
      initialLoaded={true}
    />
  );
}
