"use client";
import { useEffect, useState } from "react";

export default function LeadsPage() {
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => { (async () => {
    const res = await fetch("/api/leads/signals"); const json = await res.json();
    setRows(json.data ?? []); setLoading(false);
  })(); }, []);
  return <div className="p-6"><h1 className="text-2xl font-semibold mb-4">Lead Signals</h1>
    {loading ? <p>Loading...</p> : <div className="space-y-2">{rows.map((r) => (
      <div key={r.id} className="rounded border p-3"><div className="font-medium">{r.intent} · score {r.score}</div>
      <div className="text-sm text-muted-foreground">{r.contact?.name || r.contact?.phone || "Unknown contact"} · {r.recommended_action}</div></div>
    ))}{rows.length===0 && <p className="text-muted-foreground">No lead signals yet.</p>}</div>}</div>;
}
