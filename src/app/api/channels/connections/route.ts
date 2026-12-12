import { NextResponse } from 'next/server';
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account';
import { verifySameOriginMutation } from '@/lib/security/origin';
import { checkRateLimit, RATE_LIMITS, rateLimitResponse } from '@/lib/rate-limit';
import {
  deleteChannelConnection,
  listChannelConnections,
  updateChannelConnection,
  upsertChannelConnection,
} from '@/lib/channels/connections';
import { evaluateConnectionHealth } from '@/lib/channels/capabilities';
import { isSupportedChannel } from '@/lib/channels/registry';

export async function GET() {
  try {
    const ctx = await getCurrentAccount();
    const connections = await listChannelConnections(ctx.account.id);
    const health = connections.map((c) => evaluateConnectionHealth(c));
    return NextResponse.json({ data: connections, health });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(request: Request) {
  try {
    const originCheck = verifySameOriginMutation(request);
    if (!originCheck.ok) {
      return NextResponse.json({ error: originCheck.reason }, { status: 403 });
    }
    const ctx = await requireRole('admin');
    const limit = checkRateLimit(`admin:${ctx.userId}:channels:upsert`, RATE_LIMITS.adminAction);
    if (!limit.success) return rateLimitResponse(limit);
    const body = await request.json().catch(() => null);
    const channel = typeof body?.channel === 'string' ? body.channel : '';
    if (!isSupportedChannel(channel)) {
      return NextResponse.json({ error: 'Invalid channel' }, { status: 400 });
    }
    const connection = await upsertChannelConnection({
      accountId: ctx.account.id,
      userId: ctx.userId,
      channel,
      status: body?.status === 'connected' || body?.status === 'error' ? body.status : 'disconnected',
      displayName: typeof body?.display_name === 'string' ? body.display_name : null,
      externalId: typeof body?.external_id === 'string' ? body.external_id : null,
      externalAccountId: typeof body?.external_account_id === 'string' ? body.external_account_id : null,
      accessToken: typeof body?.access_token === 'string' ? body.access_token : null,
      verifyToken: typeof body?.verify_token === 'string' ? body.verify_token : null,
      appSecret: typeof body?.app_secret === 'string' ? body.app_secret : null,
      config: body?.config && typeof body.config === 'object' ? body.config : {},
      metadata: body?.metadata && typeof body.metadata === 'object' ? body.metadata : {},
      lastError: typeof body?.last_error === 'string' ? body.last_error : null,
      permissions: Array.isArray(body?.permissions) ? body.permissions.map(String) : undefined,
      webhookSubscribed: typeof body?.webhook_subscribed === 'boolean' ? body.webhook_subscribed : undefined,
    });
    return NextResponse.json({ data: connection }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function PATCH(request: Request) {
  try {
    const originCheck = verifySameOriginMutation(request);
    if (!originCheck.ok) {
      return NextResponse.json({ error: originCheck.reason }, { status: 403 });
    }
    const ctx = await requireRole('admin');
    const limit = checkRateLimit(`admin:${ctx.userId}:channels:patch`, RATE_LIMITS.adminAction);
    if (!limit.success) return rateLimitResponse(limit);

    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const id = typeof body?.id === 'string' ? body.id.trim() : '';
    if (!id) {
      return NextResponse.json({ error: 'id is required' }, { status: 400 });
    }

    const updated = await updateChannelConnection(ctx.account.id, id, {
      display_name: body?.display_name,
      external_id: body?.external_id,
      external_account_id: body?.external_account_id,
      status: body?.status,
      last_error: body?.last_error,
      webhook_subscribed: body?.webhook_subscribed,
      reauthorize: body?.reauthorize,
      access_token: body?.access_token,
      verify_token: body?.verify_token,
      app_secret: body?.app_secret,
    });

    return NextResponse.json({ data: updated, health: evaluateConnectionHealth(updated) });
  } catch (err) {
    const errStatus =
      err && typeof err === 'object' && 'status' in err && typeof (err as { status?: unknown }).status === 'number'
        ? (err as { status: number }).status
        : null;
    if (errStatus && err instanceof Error) {
      return NextResponse.json({ error: err.message }, { status: errStatus });
    }
    return toErrorResponse(err);
  }
}

export async function DELETE(request: Request) {
  try {
    const originCheck = verifySameOriginMutation(request);
    if (!originCheck.ok) {
      return NextResponse.json({ error: originCheck.reason }, { status: 403 });
    }
    const ctx = await requireRole('admin');
    const limit = checkRateLimit(`admin:${ctx.userId}:channels:delete`, RATE_LIMITS.adminAction);
    if (!limit.success) return rateLimitResponse(limit);

    const body = await request.json().catch(() => null);
    const id = typeof body?.id === 'string' ? body.id : '';
    if (!id) return NextResponse.json({ error: 'Missing id' }, { status: 400 });
    await deleteChannelConnection(ctx.account.id, id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return toErrorResponse(err);
  }
}
