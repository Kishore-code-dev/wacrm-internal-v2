'use client';

import { useMemo } from 'react';
import type { Campaign } from '@/types';
import { useAuth } from '@/hooks/use-auth';
import { formatCurrency } from '@/lib/currency';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

interface Row {
  channel: string;
  campaigns: number;
  spent: number;
  leads: number;
  conversions: number;
  revenue: number;
}

const ratio = (a: number, b: number) => (b > 0 ? a / b : null);

/** Per-channel funnel: spend → leads → conversions → revenue, with CPL and ROI. */
export function ChannelRoiPanel({ campaigns }: { campaigns: Campaign[] }) {
  const { defaultCurrency } = useAuth();
  const money = (n: number) => formatCurrency(Math.round(n), defaultCurrency);
  const rows = useMemo(() => {
    const map = new Map<string, Row>();
    for (const c of campaigns) {
      const r = map.get(c.channel) ?? {
        channel: c.channel, campaigns: 0, spent: 0, leads: 0, conversions: 0, revenue: 0,
      };
      r.campaigns += 1;
      r.spent += Number(c.spent_usd ?? 0);
      r.leads += Number(c.leads_count ?? 0);
      r.conversions += Number(c.conversions ?? 0);
      r.revenue += Number(c.attributed_revenue ?? 0);
      map.set(c.channel, r);
    }
    return [...map.values()].sort((a, b) => b.revenue - a.revenue);
  }, [campaigns]);

  const best = rows.find((r) => r.spent > 0 && r.revenue > 0);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Channel performance</CardTitle>
        <CardDescription>
          {best
            ? `Top earner: ${best.channel} (${money(best.revenue)} revenue)`
            : 'Spend, leads and revenue per channel'}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">No campaigns yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-sm">
              <thead className="text-left text-xs text-muted-foreground">
                <tr>
                  {['Channel', 'Spend', 'Leads', 'Cost/lead', 'Conv.', 'Revenue', 'ROI'].map((h) => (
                    <th key={h} className="pb-2 pr-3 font-medium">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const cpl = ratio(r.spent, r.leads);
                  const roi = r.spent > 0 ? (r.revenue - r.spent) / r.spent : null;
                  return (
                    <tr key={r.channel} className="border-t border-border/50">
                      <td className="py-2 pr-3 font-medium capitalize">{r.channel}</td>
                      <td className="pr-3">{money(r.spent)}</td>
                      <td className="pr-3">{r.leads}</td>
                      <td className="pr-3">{cpl === null ? '—' : money(cpl)}</td>
                      <td className="pr-3">{r.conversions}</td>
                      <td className="pr-3">{money(r.revenue)}</td>
                      <td className={`pr-3 font-semibold ${roi === null ? '' : roi >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                        {roi === null ? '—' : `${Math.round(roi * 100)}%`}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
