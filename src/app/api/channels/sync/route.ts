import { NextResponse } from 'next/server';
import { getCurrentAccount, toErrorResponse } from '@/lib/auth/account';
import { verifySameOriginMutation } from '@/lib/security/origin';
import { syncMetaChannelConversations } from '@/lib/channels/meta-sync';

export async function POST(request: Request) {
  try {
    const originCheck = verifySameOriginMutation(request);
    if (!originCheck.ok) {
      return NextResponse.json({ error: originCheck.reason }, { status: 403 });
    }
    const ctx = await getCurrentAccount();
    const body = await request.json().catch(() => null);
    const channels = Array.isArray(body?.channels)
      ? body.channels.filter((c: unknown): c is 'instagram' | 'facebook' => c === 'instagram' || c === 'facebook')
      : undefined;

    const result = await syncMetaChannelConversations(ctx.accountId, { channels });
    return NextResponse.json(result, { status: result.ok ? 200 : 500 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
