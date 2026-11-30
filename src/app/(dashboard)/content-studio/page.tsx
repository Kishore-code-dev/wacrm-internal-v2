"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Send, Image, Video, CheckCircle, AlertCircle, Clock, Loader2, ExternalLink, Globe, Smartphone, MessageSquare, Zap, Settings, RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";

interface ContentAsset {
  id: string;
  type: 'caption' | 'description' | 'image' | 'thumbnail' | 'campaign_pack';
  title: string | null;
  prompt: string | null;
  content_text: string | null;
  media_url: string | null;
  status: 'draft' | 'approved' | 'archived' | 'published' | 'failed';
  estimated_cost_usd: number;
  metadata: Record<string, unknown>;
  created_at: string;
  published_at: string | null;
  publish_channels: string[];
}

interface AICostSummary {
  totals: { requests: number; total_tokens: number; estimated_cost_usd: number; cache_hits: number };
}

interface AICostSettings {
  enable_response_cache: boolean;
  response_cache_ttl_seconds: number;
  monthly_token_budget: number | null;
  monthly_request_budget: number | null;
  max_context_messages: number;
  max_output_tokens: number;
}

interface ChannelConnection {
  id: string;
  channel: 'whatsapp' | 'instagram' | 'facebook';
  display_name: string | null;
  external_id: string | null;
  status: 'connected' | 'disconnected' | 'error';
}

interface PublishPermission {
  channel: 'instagram' | 'facebook';
  valid: boolean;
  missing?: string[];
}

export default function ContentStudioPage() {
  const t = useTranslations("ContentStudio");
  const [rows, setRows] = useState<ContentAsset[]>([]);
  const [cost, setCost] = useState<AICostSummary | null>(null);
  const [settings, setSettings] = useState<AICostSettings>({ 
    enable_response_cache: true, 
    response_cache_ttl_seconds: 3600, 
    monthly_token_budget: null,
    monthly_request_budget: null,
    max_context_messages: 20, 
    max_output_tokens: 512 
  });
  const [connections, setConnections] = useState<ChannelConnection[]>([]);
  const [permissions, setPermissions] = useState<Record<string, PublishPermission>>({});
  const [prompt, setPrompt] = useState("");
  const [type, setType] = useState<ContentAsset['type']>("caption");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState<Record<string, boolean>>({});
  const [showPublishModal, setShowPublishModal] = useState<ContentAsset | null>(null);
  const [selectedChannels, setSelectedChannels] = useState<('instagram' | 'facebook')[]>([]);
  const [customCaption, setCustomCaption] = useState("");
  const [imagePreview, setImagePreview] = useState<string | null>(null);

  async function load() {
    const [a, c, s, conn] = await Promise.all([
      fetch("/api/content/assets"),
      fetch("/api/ai/cost-summary"),
      fetch("/api/ai/cost-settings"),
      fetch("/api/channels/connections"),
    ]);
    const aj = await a.json(); 
    const cj = await c.json(); 
    const sj = await s.json();
    const connj = await conn.json();
    setRows(aj.data ?? []); 
    setCost(cj.data ?? null); 
    if (sj.data) setSettings((p: any) => ({ ...p, ...sj.data }));
    setConnections(connj.data ?? []);
    
    // Check permissions for connected IG/FB channels
    for (const conn of connj.data ?? []) {
      if ((conn.channel === 'instagram' || conn.channel === 'facebook') && conn.status === 'connected') {
        checkPermission(conn.channel);
      }
    }
  }

  async function checkPermission(channel: 'instagram' | 'facebook') {
    try {
      const res = await fetch(`/api/content/publish/permissions?channel=${channel}`);
      const json = await res.json();
      if (json.data) setPermissions(prev => ({ ...prev, [channel]: json.data }));
    } catch {}
  }

  useEffect(() => { load(); }, []);

  async function generate() {
    setLoading(true);
    await fetch("/api/content/assets", { 
      method: "POST", 
      headers: { "Content-Type": "application/json" }, 
      body: JSON.stringify({ type, prompt, title: prompt.slice(0, 40) }) 
    });
    setPrompt(""); 
    setLoading(false); 
    load();
  }

  async function saveSettings() {
    setSaving(true);
    await fetch("/api/ai/cost-settings", { 
      method: "POST", 
      headers: { "Content-Type": "application/json" }, 
      body: JSON.stringify(settings) 
    });
    setSaving(false); 
    load();
  }

  async function setStatus(id: string, status: ContentAsset['status']) { 
    await fetch(`/api/content/assets/${id}`, {
      method: 'PATCH', 
      headers: { 'Content-Type': 'application/json' }, 
      body: JSON.stringify({ status }) 
    }); 
    load(); 
  }

  function openPublishModal(asset: ContentAsset) {
    setShowPublishModal(asset);
    setSelectedChannels([]);
    setCustomCaption(asset.content_text || asset.prompt || "");
    // Auto-select connected channels
    const available = connections
      .filter(c => (c.channel === 'instagram' || c.channel === 'facebook') && c.status === 'connected')
      .map(c => c.channel as 'instagram' | 'facebook');
    setSelectedChannels(available);
  }

  async function handlePublish() {
    if (!showPublishModal || selectedChannels.length === 0) return;
    setPublishing(prev => ({ ...prev, [showPublishModal.id]: true }));
    
    try {
      const res = await fetch("/api/content/publish", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          asset_id: showPublishModal.id,
          channels: selectedChannels,
          custom_caption: customCaption,
        }),
      });
      const json = await res.json();
      
      if (json.data) {
        const allSuccess = json.data.every((r: any) => r.success);
        if (allSuccess) {
          alert(t("publishSuccess"));
        } else {
          const errors = json.data.filter((r: any) => !r.success).map((r: any) => `${r.channel}: ${r.error}`).join("\n");
          alert(t("publishPartial") + "\n" + errors);
        }
      } else {
        alert(t("publishError") + ": " + (json.error || "Unknown error"));
      }
    } catch (err: any) {
      alert(t("publishError") + ": " + err.message);
    } finally {
      setPublishing(prev => ({ ...prev, [showPublishModal!.id]: false }));
      setShowPublishModal(null);
      load();
    }
  }

  const channelIcons: Record<string, React.ReactNode> = {
    instagram: <Smartphone className="h-4 w-4" />,
    facebook: <Globe className="h-4 w-4" />,
    whatsapp: <MessageSquare className="h-4 w-4" />,
  };

  const channelColors: Record<string, string> = {
    instagram: "text-pink-400",
    facebook: "text-blue-400",
    whatsapp: "text-green-400",
  };

  const statusColors: Record<ContentAsset['status'], string> = {
    draft: "bg-gray-500/20 text-gray-400",
    approved: "bg-green-500/20 text-green-400",
    published: "bg-blue-500/20 text-blue-400",
    archived: "bg-gray-500/20 text-gray-500",
    failed: "bg-red-500/20 text-red-400",
  };

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Zap className="h-4 w-4" /> AI Cost Controls
        </div>
      </div>

      {/* AI Cost Summary */}
      {cost && (
        <div className="rounded-xl border border-border/50 bg-card p-4 space-y-3">
          <div className="font-medium">{t("costSummary")}</div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
            <div className="rounded-lg border p-3 bg-muted/50">
              <div className="text-xs text-muted-foreground">{t("requests")}</div>
              <div className="font-semibold text-2xl">{cost.totals?.requests ?? 0}</div>
            </div>
            <div className="rounded-lg border p-3 bg-muted/50">
              <div className="text-xs text-muted-foreground">{t("tokens")}</div>
              <div className="font-semibold text-2xl">{cost.totals?.total_tokens?.toLocaleString() ?? 0}</div>
            </div>
            <div className="rounded-lg border p-3 bg-muted/50">
              <div className="text-xs text-muted-foreground">{t("estCost")}</div>
              <div className="font-semibold text-2xl">${Number(cost.totals?.estimated_cost_usd ?? 0).toFixed(4)}</div>
            </div>
            <div className="rounded-lg border p-3 bg-muted/50">
              <div className="text-xs text-muted-foreground">{t("cacheHits")}</div>
              <div className="font-semibold text-2xl">{cost.totals?.cache_hits ?? 0}</div>
            </div>
          </div>
        </div>
      )}

      {/* Cost Settings */}
      <div className="rounded-xl border border-border/50 bg-card p-4 space-y-4">
        <div className="flex items-center justify-between">
          <div className="font-medium">{t("costSettings")}</div>
          <button className="border rounded px-3 py-1 text-sm" onClick={saveSettings} disabled={saving}>
            {saving ? t("saving") : t("saveSettings")}
          </button>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
          <label className="flex gap-2 items-center">
            <input type="checkbox" checked={!!settings.enable_response_cache} onChange={e => setSettings({ ...settings, enable_response_cache: e.target.checked })} />
            {t("cacheResponses")}
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs text-muted-foreground">{t("cacheTTL")}</span>
            <input className="border rounded px-2 py-1" type="number" value={settings.response_cache_ttl_seconds ?? 3600} onChange={e => setSettings({ ...settings, response_cache_ttl_seconds: Number(e.target.value) })} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs text-muted-foreground">{t("tokenBudget")}</span>
            <input className="border rounded px-2 py-1" type="number" value={settings.monthly_token_budget ?? ''} onChange={e => setSettings({ ...settings, monthly_token_budget: e.target.value === '' ? null : Number(e.target.value) })} placeholder="Unlimited" />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs text-muted-foreground">{t("requestBudget")}</span>
            <input className="border rounded px-2 py-1" type="number" value={settings.monthly_request_budget ?? ''} onChange={e => setSettings({ ...settings, monthly_request_budget: e.target.value === '' ? null : Number(e.target.value) })} placeholder="Unlimited" />
          </label>
        </div>
        <div className="grid grid-cols-2 gap-3 text-sm pt-2 border-t">
          <label className="flex flex-col gap-1">
            <span className="text-xs text-muted-foreground">{t("maxContext")}</span>
            <input className="border rounded px-2 py-1" type="number" value={settings.max_context_messages ?? 20} onChange={e => setSettings({ ...settings, max_context_messages: Number(e.target.value) })} min={1} max={50} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs text-muted-foreground">{t("maxOutput")}</span>
            <input className="border rounded px-2 py-1" type="number" value={settings.max_output_tokens ?? 512} onChange={e => setSettings({ ...settings, max_output_tokens: Number(e.target.value) })} min={64} max={4096} />
          </label>
        </div>
      </div>

      {/* Generate Content */}
      <div className="rounded-xl border border-border/50 bg-card p-4 space-y-3">
        <div className="font-medium">{t("generateContent")}</div>
        <div className="flex flex-wrap gap-2">
          <select className="border rounded px-2 py-1 min-w-[140px]" value={type} onChange={e => setType(e.target.value as ContentAsset['type'])}>
            <option value="caption">{t("type.caption")}</option>
            <option value="description">{t("type.description")}</option>
            <option value="image">{t("type.image")}</option>
            <option value="thumbnail">{t("type.thumbnail")}</option>
            <option value="campaign_pack">{t("type.campaign_pack")}</option>
          </select>
          <input className="border rounded px-2 py-1 flex-1 min-w-[200px]" value={prompt} onChange={e => setPrompt(e.target.value)} placeholder={t("promptPlaceholder")} />
          <button className="border rounded px-4 py-1 bg-primary text-primary-foreground hover:bg-primary/90" disabled={loading || !prompt.trim()} onClick={generate}>
            {loading ? <span className="flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" /> {t("generating")}</span> : t("generate")}
          </button>
        </div>
      </div>

      {/* Content Assets */}
      <div className="rounded-xl border border-border/50 bg-card overflow-hidden">
        <div className="border-b p-4 font-medium">{t("assets")}</div>
        <div className="divide-y">
          {rows.length === 0 ? (
            <div className="p-8 text-center text-muted-foreground">
              <Image className="h-12 w-12 mx-auto mb-4 opacity-30" />
              <p>{t("noAssets")}</p>
            </div>
          ) : (
            rows.map(r => (
              <div key={r.id} className="p-4 hover:bg-muted/30 transition-colors">
                <div className="flex flex-wrap items-start justify-between gap-4 mb-3">
                  <div className="flex items-center gap-3">
                    <span className={cn("px-2 py-0.5 rounded text-xs font-medium", statusColors[r.status])}>
                      {t(`status.${r.status}`)}
                    </span>
                    <span className="text-sm text-muted-foreground capitalize">{r.type}</span>
                    <span className="text-xs text-muted-foreground">${Number(r.estimated_cost_usd || 0).toFixed(4)}</span>
                  </div>
                  <div className="flex items-center gap-1">
                    {r.status === 'approved' && (
                      <button
                        onClick={() => openPublishModal(r)}
                        disabled={publishing[r.id]}
                        className={cn(
                          "flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-all",
                          "bg-primary/10 text-primary hover:bg-primary/20",
                          publishing[r.id] && "opacity-50 cursor-not-allowed"
                        )}
                      >
                        <Send className="h-4 w-4" />
                        {publishing[r.id] ? <Loader2 className="h-4 w-4 animate-spin" /> : t("publish")}
                      </button>
                    )}
                    <button onClick={() => setStatus(r.id, r.status === 'archived' ? 'draft' : 'archived')} className="px-3 py-1.5 rounded-lg text-sm border hover:bg-muted transition-colors">
                      {r.status === 'archived' ? t("restore") : t("archive")}
                    </button>
                    <button onClick={() => setStatus(r.id, 'approved')} className="px-3 py-1.5 rounded-lg text-sm border hover:bg-muted transition-colors">
                      {r.status === 'approved' ? t("approved") : t("approve")}
                    </button>
                  </div>
                </div>

                {r.media_url && (
                  <div className="mb-3 rounded-lg overflow-hidden border cursor-zoom-in" onClick={() => setImagePreview(r.media_url!)}>
                    <img src={r.media_url} alt="" className="w-full max-h-96 object-cover transition-transform duration-200 hover:scale-[1.02]" />
                    <div className="absolute bottom-2 right-2 bg-black/70 text-white text-xs px-2 py-1 rounded">
                      Click to enlarge
                    </div>
                  </div>
                )}

                <div className="text-sm whitespace-pre-wrap text-muted-foreground font-mono">
                  {r.content_text || (!r.media_url ? JSON.stringify(r.metadata, null, 2) : "")}
                </div>

                {(r.publish_channels?.length ?? 0) > 0 && (
                  <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <ExternalLink className="h-3 w-3" />
                    <span>{t("publishedTo")}:</span>
                    {(r.publish_channels ?? []).map(ch => (
                      <span key={ch} className={cn("px-2 py-0.5 rounded bg-muted", channelColors[ch])}>
                        {channelIcons[ch]} {ch}
                      </span>
                    ))}
                  </div>
                )}

                {r.published_at && (
                  <div className="mt-2 text-xs text-muted-foreground flex items-center gap-1">
                    <Clock className="h-3 w-3" />
                    {t("publishedAt")} {new Date(r.published_at).toLocaleString()}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </div>

      {/* Publish Modal */}
      {showPublishModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
          <div className="w-full max-w-2xl rounded-xl bg-card border p-6 space-y-4 animate-in slide-in-from-top-4">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-semibold">{t("publishToSocial")}</h2>
              <button onClick={() => setShowPublishModal(null)} className="p-1 hover:bg-muted rounded">
                ✕
              </button>
            </div>

            <div className="space-y-2">
              <label className="block text-sm font-medium">{t("caption")}</label>
              <textarea
                value={customCaption}
                onChange={e => setCustomCaption(e.target.value)}
                rows={4}
                className="w-full border rounded px-3 py-2 resize-none"
                placeholder={t("captionPlaceholder")}
              />
            </div>

            <div>
              <label className="block text-sm font-medium mb-2">{t("selectChannels")}</label>
              <div className="flex flex-wrap gap-2">
                {connections
                  .filter(c => (c.channel === 'instagram' || c.channel === 'facebook') && c.status === 'connected')
                  .map(c => {
                    const perm = permissions[c.channel];
                    const disabled = perm && !perm.valid;
                    const ch = c.channel as 'instagram' | 'facebook';
                    return (
                      <label key={c.id} className={cn(
                        "flex items-center gap-2 px-3 py-2 rounded-lg border cursor-pointer transition-all",
                        selectedChannels.includes(ch)
                          ? "border-primary bg-primary/10 text-primary"
                          : "border-border hover:border-primary/50",
                        disabled && "opacity-50 cursor-not-allowed"
                      )}>
                        <input
                          type="checkbox"
                          checked={selectedChannels.includes(ch)}
                          onChange={e => setSelectedChannels(prev => 
                            e.target.checked ? [...prev, ch] : prev.filter(c2 => c2 !== ch)
                          )}
                          disabled={disabled}
                        />
                        <span className={cn("flex items-center gap-2", channelColors[ch])}>
                          {channelIcons[ch]}
                          {c.display_name || ch}
                        </span>
                        {disabled && perm && (
                          <span className="text-xs text-amber-400 ml-auto">Missing: {perm.missing?.join(', ')}</span>
                        )}
                      </label>
                    );
                  })}
                {connections.filter(c => (c.channel === 'instagram' || c.channel === 'facebook')).length === 0 && (
                  <div className="text-sm text-muted-foreground col-span-full">
                    {t("noChannelsConnected")}
                  </div>
                )}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t">
              <button onClick={() => setShowPublishModal(null)} className="px-4 py-2 rounded-lg border">
                {t("cancel")}
              </button>
              <button
                onClick={handlePublish}
                disabled={selectedChannels.length === 0 || publishing[showPublishModal.id]}
                className="px-4 py-2 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
              >
                {publishing[showPublishModal.id] ? (
                  <span className="flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" /> {t("publishing")}</span>
                ) : (
                  t("publishNow")
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Image Preview Modal */}
      {imagePreview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/90" onClick={() => setImagePreview(null)}>
          <div className="relative max-w-5xl max-h-[90vh] w-full" onClick={e => e.stopPropagation()}>
            <button 
              onClick={() => setImagePreview(null)} 
              className="absolute top-4 right-4 z-10 p-2 bg-black/50 text-white rounded-full hover:bg-black/70 transition-colors"
              aria-label="Close"
            >
              <svg className="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
            </button>
            <img 
              src={imagePreview} 
              alt="Preview" 
              className="max-w-full max-h-[90vh] object-contain rounded-lg shadow-2xl"
            />
          </div>
        </div>
      )}
    </div>
  );
}