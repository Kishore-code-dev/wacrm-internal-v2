import { timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { publishDueScheduledPosts } from '@/lib/channels/meta-social';

function hasValidCronSecret(request: Request): boolean {
  const expected = process.env.AUTOMATION_CRON_SECRET?.trim();
  if (!expected) return false;
  const supplied = request.headers.get('x-cron-secret')?.trim() ?? '';
  const a = Buffer.from(supplied);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(request: Request) {
  try {
    const siteBaseUrl = new URL(request.url).origin;

    if (hasValidCronSecret(request)) {
      const summary = await publishDueScheduledPosts({ siteBaseUrl });
      return NextResponse.json(summary);
    }

    const ctx = await requireRole('agent');
    const summary = await publishDueScheduledPosts({
      accountId: ctx.account.id,
      siteBaseUrl,
    });
    return NextResponse.json(summary);
  } catch (err) {
    return toErrorResponse(err);
  }
}
