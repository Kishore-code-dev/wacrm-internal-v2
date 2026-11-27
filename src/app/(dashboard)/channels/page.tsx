"use client";
import { useEffect, useState } from "react";

type Row = any;
const inputCls = "border rounded px-2 py-1.5 w-full bg-background";

export default function ChannelsPage() {
  const [rows, setRows] = useState<Row[]>([]);
  const [form, setForm] = useState<any>({ channel: "instagram", status: "connected", display_name: "", external_id: "", access_token: "", verify_token: "", app_secret: "" });
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  async function load() {
    const r = await fetch("/api/channels/connections");
    const j = await r.json();
    setRows(j.data ?? []);
  }
  useEffect(() => { load(); }, []);

  async function save() {
    setBusy(true); setMsg("");
    const r = await fetch("/api/channels/connections", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
    const j = await r.json();
    setBusy(false);
    if (!r.ok) { setMsg(j.error || "Failed"); return; }
    setMsg("Saved");
    setForm((f: any) => ({ ...f, access_token: "", verify_token: "", app_secret: "" }));
    load();
  }

  async function remove(id: string) {
    if (!confirm("Delete this channel connection?")) return;
    await fetch("/api/channels/connections", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) });
    load();
  }

  return (
    <div className="p-6 space-y-6 max-w-5xl">
      <div>
        <h1 className="text-2xl font-semibold">Channels</h1>
        <p className="text-sm text-muted-foreground">Connect WhatsApp, Instagram, and Facebook channels. Secrets are stored encrypted.</p>
      </div>

      <div className="rounded-xl border p-4 space-y-3">
        <div className="font-medium">Add / Update Connection</div>
        <div className="grid md:grid-cols-2 gap-3 text-sm">
          <label className="space-y-1"><span>Channel</span><select className={inputCls} value={form.channel} onChange={e => setForm({ ...form, channel: e.target.value })}><option value="instagram">Instagram</option><option value="facebook">Facebook</option><option value="whatsapp">WhatsApp</option></select></label>
          <label className="space-y-1"><span>Status</span><select className={inputCls} value={form.status} onChange={e => setForm({ ...form, status: e.target.value })}><option value="connected">Connected</option><option value="disconnected">Disconnected</option><option value="error">Error</option></select></label>
          <label className="space-y-1"><span>Display name</span><input className={inputCls} value={form.display_name} onChange={e => setForm({ ...form, display_name: e.target.value })} /></label>
          <label className="space-y-1"><span>External ID (Page/IG ID)</span><input className={inputCls} value={form.external_id} onChange={e => setForm({ ...form, external_id: e.target.value })} placeholder="Required for IG/FB webhook routing" /></label>
          <label className="space-y-1"><span>Access token</span><input className={inputCls} type="password" value={form.access_token} onChange={e => setForm({ ...form, access_token: e.target.value })} /></label>
          <label className="space-y-1"><span>Verify token</span><input className={inputCls} value={form.verify_token} onChange={e => setForm({ ...form, verify_token: e.target.value })} /></label>
          <label className="space-y-1 md:col-span-2"><span>App secret (optional)</span><input className={inputCls} type="password" value={form.app_secret} onChange={e => setForm({ ...form, app_secret: e.target.value })} /></label>
        </div>
        <div className="flex items-center gap-2">
          <button className="border rounded px-3 py-1.5 text-sm bg-primary text-primary-foreground disabled:opacity-50" onClick={save} disabled={busy}>{busy ? "Saving..." : "Save connection"}</button>
          {msg && <span className="text-sm text-muted-foreground">{msg}</span>}
        </div>
      </div>

      <div className="space-y-2">
        {rows.map(r => (
          <div key={r.id} className="rounded-xl border p-4 flex items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="font-medium capitalize">{r.channel} <span className="text-xs uppercase text-muted-foreground">· {r.status}</span></div>
              <div className="text-sm text-muted-foreground truncate">{r.display_name || r.external_id || "No display name"}</div>
              <div className="text-xs text-muted-foreground">External ID: {r.external_id || "-"}</div>
              {r.last_error && <div className="text-xs text-red-500 mt-1">{r.last_error}</div>}
            </div>
            <button className="border rounded px-2 py-1 text-xs hover:bg-muted" onClick={() => remove(r.id)}>Delete</button>
          </div>
        ))}
        {rows.length === 0 && <div className="text-sm text-muted-foreground rounded-xl border p-4">No channel connections yet.</div>}
      </div>
    </div>
  );
}