import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { verifySameOriginMutation } from '@/lib/security/origin';
import { checkRateLimit, RATE_LIMITS, rateLimitResponse } from '@/lib/rate-limit';

export async function POST(request: Request) {
  try {
    const originCheck = verifySameOriginMutation(request);
    if (!originCheck.ok) {
      return NextResponse.json({ error: originCheck.reason }, { status: 403 });
    }

    const ctx = await requireRole('admin');
    const limit = checkRateLimit(`admin:${ctx.userId}:channels:discover`, RATE_LIMITS.adminAction);
    if (!limit.success) return rateLimitResponse(limit);

    return NextResponse.json(
      {
        ok: false,
        disabled: true,
        error: 'Instagram and Facebook channel discovery is disabled. Only WhatsApp is active.',
      },
      { status: 403 },
    );
  } catch (err) {
    return toErrorResponse(err);
  }
}
