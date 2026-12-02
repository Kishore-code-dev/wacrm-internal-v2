import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { loadCostSummary } from '@/lib/ai/cost-summary';

export async function GET(request: Request) {
  try {
    const ctx = await requireRole('admin');
    const url = new URL(request.url);
    const days = Math.min(90, Math.max(1, Number(url.searchParams.get('days') || 30)));
    const summary = await loadCostSummary(ctx.account.id, days);
    return NextResponse.json({ data: summary });
  } catch (err) {
    return toErrorResponse(err);
  }
}
