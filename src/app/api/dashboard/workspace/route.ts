import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { parseOverviewRange } from '@/lib/dashboard/overview';
import { loadWorkspaceDashboardData } from '@/lib/crm-dashboard/load-workspace';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const ctx = await requireRole('viewer');
    const url = new URL(request.url);
    const range = parseOverviewRange(url.searchParams.get('days'));
    const timeZone = url.searchParams.get('tz') || 'UTC';

    const data = await loadWorkspaceDashboardData(ctx.supabase, range, timeZone);
    return NextResponse.json(data);
  } catch (err) {
    return toErrorResponse(err);
  }
}
