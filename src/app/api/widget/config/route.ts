import { NextResponse } from 'next/server';
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account';
import { DUMMY_ACCOUNT_ID } from '@/lib/supabase/dummy-store';
import { loadWidgetConfig, resolveWidgetTenant, saveWidgetConfig } from '@/lib/widget/config';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Cache-Control': 'no-store',
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const widgetKey = url.searchParams.get('widgetKey')?.trim() || null;
    const explicitAccountId = url.searchParams.get('accountId')?.trim() || null;

    let sessionAccountId: string | null = null;
    let sessionUserId: string | null = null;
    try {
      const ctx = await getCurrentAccount();
      sessionAccountId = ctx.accountId;
      sessionUserId = ctx.userId;
    } catch {
      sessionAccountId = null;
    }

    const tenant = await resolveWidgetTenant({
      widgetKey,
      accountId: explicitAccountId,
      sessionAccountId,
      sessionUserId,
    });
    if (!tenant) {
      return NextResponse.json(
        { error: 'Widget workspace not found for provided widgetKey' },
        { status: 404, headers: CORS_HEADERS },
      );
    }

    const config = await loadWidgetConfig(tenant.accountId);
    return NextResponse.json({ data: config }, { headers: CORS_HEADERS });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(request: Request) {
  try {
    const ctx = await requireRole('admin');
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid widget configuration payload' }, { status: 400 });
    }
    const saved = await saveWidgetConfig(ctx.account.id, body);
    return NextResponse.json({ data: saved }, { headers: CORS_HEADERS });
  } catch (err) {
    return toErrorResponse(err);
  }
}
