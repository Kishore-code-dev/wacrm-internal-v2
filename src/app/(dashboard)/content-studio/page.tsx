"use client";
import { useEffect, useState } from "react";

export default function ContentStudioPage() {
  const [rows, setRows] = useState<any[]>([]);
  const [cost, setCost] = useState<any>(null);
  const [settings, setSettings] = useState<any>({ enable_response_cache: true, response_cache_ttl_seconds: 3600, max_context_messages: 20, max_output_tokens: 512 });
  const [prompt, setPrompt] = useState("");
  const [type, setType] = useState("caption");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  async function load() {
    const [a,c,s] = await Promise.all([fetch("/api/content/assets"), fetch("/api/ai/cost-summary"), fetch("/api/ai/cost-settings")]);
    const aj = await a.json(); const cj = await c.json(); const sj = await s.json();
    setRows(aj.data ?? []); setCost(cj.data ?? null); if (sj.data) setSettings((p:any)=>({ ...p, ...sj.data }));
  }
  useEffect(() => { load(); }, []);
  async function generate() {
    setLoading(true);
    await fetch("/api/content/assets", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type, prompt, title: prompt.slice(0,40) }) });
    setPrompt(""); setLoading(false); load();
  }
  async function saveSettings() {
    setSaving(true);
    await fetch("/api/ai/cost-settings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(settings) });
    setSaving(false); load();
  }
  async function setStatus(id:string,status:string){ await fetch(`/api/content/assets/${id}`, {method:'PATCH', headers:{'Content-Type':'application/json'}, body:JSON.stringify({status})}); load(); }
  return <div className="p-6 space-y-4"><h1 className="text-2xl font-semibold">Content Studio & AI Cost Controls</h1>
    {cost && <div className="rounded border p-3 text-sm">AI cost (30d): requests {cost.totals?.requests ?? 0} · tokens {cost.totals?.total_tokens ?? 0} · est ${Number(cost.totals?.estimated_cost_usd ?? 0).toFixed(4)} · cache hits {cost.totals?.cache_hits ?? 0}</div>}
    <div className="rounded border p-3 space-y-2"><div className="font-medium">Cost settings</div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-sm">
        <label className="flex gap-2 items-center"><input type="checkbox" checked={!!settings.enable_response_cache} onChange={e=>setSettings({...settings, enable_response_cache:e.target.checked})}/>Cache responses</label>
        <label>Cache TTL (s)<input className="border rounded px-2 py-1 w-full" type="number" value={settings.response_cache_ttl_seconds ?? 3600} onChange={e=>setSettings({...settings, response_cache_ttl_seconds:Number(e.target.value)})}/></label>
        <label>Monthly token budget<input className="border rounded px-2 py-1 w-full" type="number" value={settings.monthly_token_budget ?? ''} onChange={e=>setSettings({...settings, monthly_token_budget:e.target.value===''?null:Number(e.target.value)})}/></label>
        <label>Monthly request budget<input className="border rounded px-2 py-1 w-full" type="number" value={settings.monthly_request_budget ?? ''} onChange={e=>setSettings({...settings, monthly_request_budget:e.target.value===''?null:Number(e.target.value)})}/></label>
      </div>
      <button className="border rounded px-3 py-1 text-sm" onClick={saveSettings} disabled={saving}>{saving?"Saving...":"Save cost settings"}</button>
    </div>
    <div className="flex gap-2"><select className="border rounded px-2 py-1" value={type} onChange={e=>setType(e.target.value)}><option value="caption">Caption</option><option value="description">Description</option><option value="image">Image</option><option value="thumbnail">Thumbnail</option><option value="campaign_pack">Campaign pack</option></select>
    <input className="border rounded px-2 py-1 flex-1" value={prompt} onChange={e=>setPrompt(e.target.value)} placeholder="Prompt..." />
    <button className="border rounded px-3 py-1" disabled={loading||!prompt.trim()} onClick={generate}>{loading?"Generating...":"Generate"}</button></div>
    <div className="space-y-2">{rows.map(r=> <div key={r.id} className="rounded border p-3"><div className="flex items-center justify-between gap-2"><div className="font-medium">{r.type} · {r.status} · ${Number(r.estimated_cost_usd||0).toFixed(4)}</div><div className="flex gap-2 text-xs"><button className="border rounded px-2 py-1" onClick={()=>setStatus(r.id,'approved')}>Approve</button><button className="border rounded px-2 py-1" onClick={()=>setStatus(r.id,'archived')}>Archive</button></div></div>{r.media_url && <img src={r.media_url} alt="" className="mt-2 max-h-48 rounded" />}<div className="text-sm whitespace-pre-wrap mt-2">{r.content_text || (!r.media_url ? JSON.stringify(r.metadata) : "")}</div></div>)}</div></div>;
}
