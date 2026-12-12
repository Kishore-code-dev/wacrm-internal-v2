"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import {
  Archive,
  CheckCircle2,
  Coins,
  Copy,
  Download,
  Image as ImageIcon,
  Loader2,
  Save,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { AsyncErrorBanner } from "@/components/ui/async-state";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import {
  downloadAssetToLocal,
  getExportDimensions,
  isSvgMediaUrl,
  type DownloadFormat,
} from "@/lib/content/download-image";
import { Eye } from "lucide-react";

export type AssetType = "caption" | "description" | "image" | "thumbnail" | "campaign_pack";
export type AssetStatus = "draft" | "approved" | "archived" | "failed";

export interface ContentAssetRow {
  id: string;
  type: AssetType;
  title: string | null;
  prompt: string | null;
  content_text: string | null;
  media_url: string | null;
  provider: string | null;
  model: string | null;
  status: AssetStatus;
  metadata: Record<string, unknown> | null;
  estimated_cost_usd: number | null;
  created_at: string;
}

export interface CostSummaryData {
  days: number;
  totals: {
    requests: number;
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
    estimated_cost_usd: number;
    cache_hits: number;
  };
}

export interface CostSettingsData {
  enable_response_cache: boolean;
  response_cache_ttl_seconds: number;
  monthly_token_budget: number | null;
  monthly_request_budget: number | null;
  max_context_messages: number;
  max_output_tokens: number;
}

const ASSET_TYPE_LABEL: Record<AssetType, string> = {
  caption: "Social Caption",
  description: "Product Description",
  campaign_pack: "Omnichannel Campaign Pack",
  image: "Social Graphic (1080x1080)",
  thumbnail: "Banner Thumbnail (1200x630)",
};

const STATUS_STYLE: Record<AssetStatus, string> = {
  draft: "border-border bg-muted/60 text-muted-foreground",
  approved: "border-emerald-500/30 bg-emerald-500/10 text-emerald-500",
  archived: "border-border bg-muted/30 text-muted-foreground",
  failed: "border-destructive/40 bg-destructive/10 text-destructive",
};

const DEFAULT_COST_SETTINGS: CostSettingsData = {
  enable_response_cache: true,
  response_cache_ttl_seconds: 3600,
  monthly_token_budget: 500000,
  monthly_request_budget: 5000,
  max_context_messages: 20,
  max_output_tokens: 512,
};

export interface ContentStudioClientProps {
  initialAssets?: ContentAssetRow[];
  initialCost?: CostSummaryData | null;
  initialSettings?: Partial<CostSettingsData> | null;
  initialLoaded?: boolean;
}

export function ContentStudioClient({
  initialAssets = [],
  initialCost = null,
  initialSettings = null,
  initialLoaded = false,
}: ContentStudioClientProps) {
  const [rows, setRows] = useState<ContentAssetRow[]>(initialAssets);
  const [cost, setCost] = useState<CostSummaryData | null>(initialCost);
  const [settings, setSettings] = useState<CostSettingsData>({
    ...DEFAULT_COST_SETTINGS,
    ...(initialSettings ?? {}),
  });

  const [prompt, setPrompt] = useState("");
  const [title, setTitle] = useState("");
  const [type, setType] = useState<AssetType>("image");
  const [loadingList, setLoadingList] = useState(!initialLoaded);
  const [error, setError] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);
  const [previewAsset, setPreviewAsset] = useState<ContentAssetRow | null>(
    () => initialAssets.find((item) => Boolean(item.media_url)) ?? null,
  );

  const loadAll = useCallback(async () => {
    setError(null);
    try {
      const [aRes, cRes, sRes] = await Promise.all([
        fetch("/api/content/assets", { cache: "no-store" }),
        fetch("/api/ai/cost-summary", { cache: "no-store" }),
        fetch("/api/ai/cost-settings", { cache: "no-store" }),
      ]);
      const [aJson, cJson, sJson] = await Promise.all([
        aRes.json().catch(() => ({})),
        cRes.json().catch(() => ({})),
        sRes.json().catch(() => ({})),
      ]);
      if (!aRes.ok) {
        throw new Error(aJson.error || "Failed to load Content Studio assets");
      }
      const nextRows = (aJson.data as ContentAssetRow[]) ?? [];
      setRows(nextRows);
      setPreviewAsset((prev) => {
        if (prev) {
          const refreshed = nextRows.find((r) => r.id === prev.id && Boolean(r.media_url));
          if (refreshed) return refreshed;
        }
        return nextRows.find((r) => Boolean(r.media_url)) ?? null;
      });
      if (cRes.ok && cJson.data) setCost(cJson.data as CostSummaryData);
      if (sRes.ok && sJson.data) {
        setSettings((prev) => ({
          ...prev,
          ...(sJson.data as Partial<CostSettingsData>),
        }));
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to load Content Studio data";
      setError(msg);
      toast.error(msg);
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    if (initialLoaded) return;
    const timer = window.setTimeout(() => {
      void loadAll();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [initialLoaded, loadAll]);

  async function handleGenerate(e: React.FormEvent) {
    e.preventDefault();
    if (!prompt.trim() || generating) return;
    setGenerating(true);
    try {
      const res = await fetch("/api/content/assets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type,
          prompt: prompt.trim(),
          title: title.trim() || prompt.trim().slice(0, 48),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Asset generation failed");
        return;
      }
      const created = json.data as ContentAssetRow | undefined;
      if (created) {
        setRows((prev) => [created, ...prev.filter((r) => r.id !== created.id)]);
        if (created.media_url) {
          setPreviewAsset(created);
        }
      }
      toast.success(
        created?.media_url ? "Visual asset ready — preview & download below" : "Marketing asset created",
      );
      setPrompt("");
      setTitle("");
      await loadAll();
    } catch {
      toast.error("Network error while generating asset");
    } finally {
      setGenerating(false);
    }
  }

  async function handleSaveSettings() {
    setSavingSettings(true);
    try {
      const res = await fetch("/api/ai/cost-settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(settings),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Failed to save cost controls");
        return;
      }
      toast.success("AI budget & cache settings updated");
      await loadAll();
    } catch {
      toast.error("Network error saving settings");
    } finally {
      setSavingSettings(false);
    }
  }

  async function handleStatusChange(id: string, status: AssetStatus) {
    try {
      const res = await fetch(`/api/content/assets/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        toast.error(json.error || "Could not update asset");
        return;
      }
      toast.success(`Marked as ${status}`);
      await loadAll();
    } catch {
      toast.error("Failed to update asset status");
    }
  }

  async function handleDeleteAsset(id: string) {
    try {
      const res = await fetch(`/api/content/assets/${id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        toast.error(json.error || "Could not delete asset");
        return;
      }
      toast.success("Asset deleted");
      await loadAll();
    } catch {
      toast.error("Failed to delete asset");
    }
  }

  async function handleCopyText(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Copied copy to clipboard");
    } catch {
      toast.error("Copy failed");
    }
  }

  async function handleDownloadAsset(asset: ContentAssetRow, format: DownloadFormat = "png") {
    if (!asset.media_url) return;
    const key = `${asset.id}:${format}`;
    setDownloadingKey(key);
    try {
      const savedName = await downloadAssetToLocal(
        {
          id: asset.id,
          type: asset.type,
          title: asset.title,
          media_url: asset.media_url,
        },
        format,
      );
      toast.success(`Downloaded ${savedName}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Download failed");
    } finally {
      setDownloadingKey(null);
    }
  }

  const cacheHitRate =
    cost && cost.totals.requests > 0
      ? Math.round((cost.totals.cache_hits / cost.totals.requests) * 100)
      : 0;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-foreground">
            Content Studio &amp; AI Cost Controls
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Generate WhatsApp, Instagram, and Facebook copy plus campaign graphics with smart model routing, response caching, and monthly spend caps.
          </p>
        </div>
      </div>

      {error && (
        <AsyncErrorBanner
          message={error}
          onRetry={() => {
            setLoadingList(true);
            void loadAll();
          }}
        />
      )}

      {/* KPI Summary Bar */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-medium text-muted-foreground">AI Requests (30d)</p>
            <p className="mt-1 text-2xl font-semibold text-foreground tabular-nums">
              {cost?.totals.requests ?? 0}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-medium text-muted-foreground">Tokens Processed</p>
            <p className="mt-1 text-2xl font-semibold text-foreground tabular-nums">
              {(cost?.totals.total_tokens ?? 0).toLocaleString("en-US")}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-medium text-muted-foreground">Estimated Spend (30d)</p>
            <p className="mt-1 text-2xl font-semibold text-foreground tabular-nums">
              ₹{(Number(cost?.totals.estimated_cost_usd ?? 0) * 84).toFixed(2)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-medium text-muted-foreground">Cache Savings</p>
            <p className="mt-1 text-2xl font-semibold text-emerald-500 tabular-nums">
              {cost?.totals.cache_hits ?? 0}{" "}
              <span className="text-xs font-normal text-muted-foreground">
                ({cacheHitRate}%)
              </span>
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Generator Panel */}
        <Card className="lg:col-span-7">
          <CardHeader className="pb-3">
            <div className="flex items-center gap-2">
              <Sparkles className="size-4 text-primary" />
              <CardTitle className="text-base font-semibold">
                Create Campaign Asset
              </CardTitle>
            </div>
            <CardDescription>
              Produce ad captions, campaign packs, or crisp SVG creative graphics ready to share on Meta channels.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleGenerate} className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="studio-asset-type">Asset format</Label>
                  <Select
                    value={type}
                    onValueChange={(val) => {
                      if (val) setType(val as AssetType);
                    }}
                  >
                    <SelectTrigger id="studio-asset-type">
                      <SelectValue>{ASSET_TYPE_LABEL[type]}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {(Object.keys(ASSET_TYPE_LABEL) as AssetType[]).map((key) => (
                        <SelectItem key={key} value={key}>
                          {ASSET_TYPE_LABEL[key]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="studio-asset-title">Asset title (optional)</Label>
                  <Input
                    id="studio-asset-title"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Spring Promo — WhatsApp Ad"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="studio-asset-prompt">Campaign brief or creative prompt</Label>
                <Textarea
                  id="studio-asset-prompt"
                  rows={3}
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder="Example: Announce 20% off annual omnichannel plans for D2C brands switching from expensive per-seat CRMs..."
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Zap className="size-3.5 text-primary" />
                  Uses free-tier Gemini / built-in studio composer with local PNG &amp; SVG download
                </span>
                <Button type="submit" disabled={generating || !prompt.trim()}>
                  {generating ? (
                    <Loader2 className="mr-2 size-4 animate-spin" />
                  ) : type === "image" || type === "thumbnail" ? (
                    <ImageIcon className="mr-2 size-4" />
                  ) : (
                    <Sparkles className="mr-2 size-4" />
                  )}
                  {generating ? "Generating..." : "Generate asset"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        {/* Cost & Caching Controls */}
        <Card className="lg:col-span-5">
          <CardHeader className="pb-3">
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="size-4 text-muted-foreground" />
              <CardTitle className="text-base font-semibold">
                Budget &amp; Caching Guardrails
              </CardTitle>
            </div>
            <CardDescription>
              Keep LLM costs predictable across auto-replies and Content Studio generations.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between rounded-lg border border-border bg-muted/30 px-3 py-2.5">
              <div>
                <p className="text-sm font-medium text-foreground">Enable response cache</p>
                <p className="text-xs text-muted-foreground">
                  Deduplicate identical FAQ &amp; campaign prompts
                </p>
              </div>
              <Switch
                checked={settings.enable_response_cache}
                onCheckedChange={(checked: boolean) =>
                  setSettings((prev) => ({ ...prev, enable_response_cache: checked }))
                }
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="cost-ttl" className="text-xs">
                  Cache TTL (seconds)
                </Label>
                <Input
                  id="cost-ttl"
                  type="number"
                  min={60}
                  max={604800}
                  value={settings.response_cache_ttl_seconds}
                  onChange={(e) =>
                    setSettings((prev) => ({
                      ...prev,
                      response_cache_ttl_seconds: Number(e.target.value) || 3600,
                    }))
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cost-max-tokens" className="text-xs">
                  Max output tokens
                </Label>
                <Input
                  id="cost-max-tokens"
                  type="number"
                  min={64}
                  max={4096}
                  value={settings.max_output_tokens}
                  onChange={(e) =>
                    setSettings((prev) => ({
                      ...prev,
                      max_output_tokens: Number(e.target.value) || 512,
                    }))
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cost-token-budget" className="text-xs">
                  Monthly token cap
                </Label>
                <Input
                  id="cost-token-budget"
                  type="number"
                  value={settings.monthly_token_budget ?? ""}
                  placeholder="Unlimited"
                  onChange={(e) =>
                    setSettings((prev) => ({
                      ...prev,
                      monthly_token_budget:
                        e.target.value === "" ? null : Number(e.target.value),
                    }))
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cost-req-budget" className="text-xs">
                  Monthly request cap
                </Label>
                <Input
                  id="cost-req-budget"
                  type="number"
                  value={settings.monthly_request_budget ?? ""}
                  placeholder="Unlimited"
                  onChange={(e) =>
                    setSettings((prev) => ({
                      ...prev,
                      monthly_request_budget:
                        e.target.value === "" ? null : Number(e.target.value),
                    }))
                  }
                />
              </div>
            </div>

            <div className="flex justify-end">
              <Button
                variant="outline"
                size="sm"
                onClick={() => void handleSaveSettings()}
                disabled={savingSettings}
              >
                {savingSettings ? (
                  <Loader2 className="mr-2 size-3.5 animate-spin" />
                ) : (
                  <Save className="mr-2 size-3.5" />
                )}
                Save cost controls
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Live Image Preview & Local Download */}
      {previewAsset?.media_url && (
        <Card data-testid="content-studio-preview-card">
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <CardTitle className="flex items-center gap-2 text-base font-semibold">
                  <ImageIcon className="size-4 text-primary" />
                  Visual Preview &amp; Local Export
                </CardTitle>
                <CardDescription>
                  {previewAsset.title || ASSET_TYPE_LABEL[previewAsset.type]} ·{" "}
                  {getExportDimensions(previewAsset.type).width}×
                  {getExportDimensions(previewAsset.type).height} px ·{" "}
                  <span className="font-mono">{previewAsset.model || previewAsset.provider || "studio"}</span>
                </CardDescription>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  onClick={() => void handleDownloadAsset(previewAsset, "png")}
                  disabled={downloadingKey === `${previewAsset.id}:png`}
                >
                  {downloadingKey === `${previewAsset.id}:png` ? (
                    <Loader2 className="mr-1.5 size-4 animate-spin" />
                  ) : (
                    <Download className="mr-1.5 size-4" />
                  )}
                  Download PNG
                </Button>
                {isSvgMediaUrl(previewAsset.media_url) && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void handleDownloadAsset(previewAsset, "svg")}
                    disabled={downloadingKey === `${previewAsset.id}:svg`}
                  >
                    <Download className="mr-1.5 size-3.5" />
                    SVG
                  </Button>
                )}
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <div className="flex items-center justify-center overflow-hidden rounded-xl border border-border bg-slate-950/60 p-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={previewAsset.media_url}
                alt={previewAsset.title || "Generated visual preview"}
                className="max-h-[420px] w-full rounded-lg object-contain"
              />
            </div>
          </CardContent>
        </Card>
      )}

      {/* Assets Library */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base font-semibold">Generated Asset Library</CardTitle>
              <CardDescription>
                Review, copy, download, or approve assets before launching broadcasts and ad replies.
              </CardDescription>
            </div>
            <span className="inline-flex items-center gap-1 text-xs text-muted-foreground tabular-nums">
              <Coins className="size-3.5" />
              {rows.length} {rows.length === 1 ? "asset" : "assets"}
            </span>
          </div>
        </CardHeader>
        <CardContent>
          {loadingList ? (
            <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin text-primary" />
              Loading campaign assets...
            </div>
          ) : rows.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
              No assets generated yet. Create your first WhatsApp/IG/FB caption or campaign graphic above.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {rows.map((asset) => (
                <div
                  key={asset.id}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-card p-4"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-foreground">
                          {asset.title || ASSET_TYPE_LABEL[asset.type] || asset.type}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {asset.type.replace("_", " ")} ·{" "}
                          <span className="font-mono">{asset.model || "studio"}</span> · ₹
                          {(Number(asset.estimated_cost_usd ?? 0) * 84).toFixed(2)}
                        </p>
                      </div>
                      <span
                        className={cn(
                          "shrink-0 rounded-md border px-2 py-0.5 text-[11px] font-medium capitalize",
                          STATUS_STYLE[asset.status] ?? STATUS_STYLE.draft,
                        )}
                      >
                        {asset.status}
                      </span>
                    </div>

                    {asset.media_url && (
                      <div className="overflow-hidden rounded-lg border border-border bg-muted/40">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={asset.media_url}
                          alt={asset.title || "Generated campaign creative"}
                          className="max-h-56 w-full object-contain"
                        />
                      </div>
                    )}

                    {asset.content_text && (
                      <p className="whitespace-pre-wrap rounded-lg border border-border/70 bg-muted/25 p-3 text-xs leading-relaxed text-foreground">
                        {asset.content_text}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-2.5">
                    <div className="flex items-center gap-1.5">
                      {asset.content_text && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 px-2 text-xs"
                          onClick={() => void handleCopyText(asset.content_text || "")}
                        >
                          <Copy className="mr-1 size-3.5" />
                          Copy
                        </Button>
                      )}
                      {asset.media_url && (
                        <>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2 text-xs"
                            onClick={() => setPreviewAsset(asset)}
                          >
                            <Eye className="mr-1 size-3.5" />
                            Preview
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-7 px-2 text-xs"
                            onClick={() => void handleDownloadAsset(asset, "png")}
                            disabled={downloadingKey === `${asset.id}:png`}
                          >
                            {downloadingKey === `${asset.id}:png` ? (
                              <Loader2 className="mr-1 size-3.5 animate-spin" />
                            ) : (
                              <Download className="mr-1 size-3.5" />
                            )}
                            Download PNG
                          </Button>
                          {isSvgMediaUrl(asset.media_url) && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="h-7 px-2 text-xs text-muted-foreground"
                              onClick={() => void handleDownloadAsset(asset, "svg")}
                              disabled={downloadingKey === `${asset.id}:svg`}
                            >
                              SVG
                            </Button>
                          )}
                        </>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      {asset.status !== "approved" && (
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-7 px-2 text-xs"
                          onClick={() => void handleStatusChange(asset.id, "approved")}
                        >
                          <CheckCircle2 className="mr-1 size-3.5 text-emerald-500" />
                          Approve
                        </Button>
                      )}
                      {asset.status !== "archived" && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 px-2 text-xs text-muted-foreground"
                          onClick={() => void handleStatusChange(asset.id, "archived")}
                        >
                          <Archive className="mr-1 size-3.5" />
                          Archive
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={`Delete ${asset.title || "asset"}`}
                        className="h-7 px-2 text-xs text-muted-foreground hover:text-destructive"
                        onClick={() => void handleDeleteAsset(asset.id)}
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
