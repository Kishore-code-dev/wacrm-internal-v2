import { NextResponse } from 'next/server';
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account';
import { verifySameOriginMutation } from '@/lib/security/origin';
import { checkRateLimit, RATE_LIMITS, rateLimitResponse } from '@/lib/rate-limit';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import { decrypt, encrypt } from '@/lib/whatsapp/encryption';
import { isDummyTokenValue } from '@/lib/whatsapp/config-mode';
import {
  deleteChannelConnection,
  listChannelConnections,
  updateChannelConnection,
  upsertChannelConnection,
} from '@/lib/channels/connections';
import { evaluateConnectionHealth } from '@/lib/channels/capabilities';
import { isSupportedChannel } from '@/lib/channels/registry';

function hasUsableToken(encrypted: string | null | undefined): boolean {
  if (!encrypted || isDummyTokenValue(encrypted)) return false;
  try {
    const val = decrypt(encrypted).trim();
    return Boolean(val) && !isDummyTokenValue(val);
  } catch {
    return false;
  }
}

async function syncWhatsappChannelToConfig(args: {
  accountId: string;
  userId: string;
  externalId?: string | null;
  externalAccountId?: string | null;
  status?: string | null;
  accessToken?: string | null;
  verifyToken?: string | null;
}) {
  if (!args.externalId) return;
  try {
    const admin = supabaseAdmin();
    const { data: existing } = await admin
      .from('whatsapp_config')
      .select('id, access_token, verify_token, registered_at')
      .eq('account_id', args.accountId)
      .maybeSingle();

    const cleanAccess = args.accessToken?.trim() || '';
    const encryptedAccess =
      cleanAccess && !isDummyTokenValue(cleanAccess)
        ? encrypt(cleanAccess)
        : existing?.access_token || 'dummy-encrypted-token';

    const cleanVerify = args.verifyToken?.trim() || '';
    const encryptedVerify = cleanVerify
      ? encrypt(cleanVerify)
      : existing?.verify_token || null;

    const nowIso = new Date().toISOString();
    const row = {
      phone_number_id: args.externalId,
      waba_id: args.externalAccountId || null,
      access_token: encryptedAccess,
      verify_token: encryptedVerify,
      status: args.status === 'connected' ? 'connected' : 'disconnected',
      connected_at: args.status === 'connected' ? nowIso : null,
      registered_at: existing?.registered_at ?? nowIso,
      updated_at: nowIso,
    };

    if (existing?.id) {
      await admin
        .from('whatsapp_config')
        .update(row)
        .eq('account_id', args.accountId);
    } else {
      await admin.from('whatsapp_config').insert({
        account_id: args.accountId,
        user_id: args.userId,
        ...row,
      });
    }
  } catch (err) {
    console.warn('[channels/connections] whatsapp_config sync failed:', err);
  }
}

export async function GET() {
  try {
    const ctx = await getCurrentAccount();
    const [connections, secretRes] = await Promise.all([
      listChannelConnections(ctx.account.id),
      supabaseAdmin()
        .from('channel_connections')
        .select('id, channel, external_id, access_token_encrypted, verify_token_encrypted, app_secret_encrypted')
        .eq('account_id', ctx.account.id)
        .limit(100),
    ]);
    const secretMap = new Map(
      ((secretRes.data ?? []) as Array<{
        id: string;
        channel?: string;
        external_id?: string | null;
        access_token_encrypted?: string | null;
        verify_token_encrypted?: string | null;
        app_secret_encrypted?: string | null;
      }>).map((r) => [r.id, r]),
    );
    const hasEnvAppSecret = Boolean(process.env.META_APP_SECRET);
    const readiness = connections.map((c) => {
      const s = secretMap.get(c.id);
      const hasAccessToken = hasUsableToken(s?.access_token_encrypted);
      const hasVerifyToken =
        hasUsableToken(s?.verify_token_encrypted) ||
        (c.channel === 'whatsapp' && Boolean(process.env.META_WHATSAPP_VERIFY_TOKEN));
      const hasAppSecret =
        hasUsableToken(s?.app_secret_encrypted) || hasEnvAppSecret;
      const ext = (c.external_id ?? '').trim();
      const isDemoPlaceholder =
        !hasAccessToken &&
        (/^(ig_biz_|page_)/.test(ext) || ext === '123456789012345');
      return {
        connectionId: c.id,
        hasAccessToken,
        hasVerifyToken,
        hasAppSecret,
        isDemoPlaceholder,
      };
    });
    const health = connections.map((c) => evaluateConnectionHealth(c));
    return NextResponse.json({ data: connections, health, readiness });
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
    if (channel === 'instagram' || channel === 'facebook') {
      return NextResponse.json(
        {
          error: `${channel === 'instagram' ? 'Instagram DM' : 'Facebook Messenger'} is disabled. Connect WhatsApp instead.`,
        },
        { status: 403 },
      );
    }

    const accessTokenInput = typeof body?.access_token === 'string' ? body.access_token.trim() : null;
    const verifyTokenInput = typeof body?.verify_token === 'string' ? body.verify_token.trim() : null;
    const statusInput = body?.status === 'connected' || body?.status === 'error' ? body.status : 'disconnected';
    const externalIdInput = typeof body?.external_id === 'string' ? body.external_id.trim() : null;
    const externalAccountIdInput =
      typeof body?.external_account_id === 'string' ? body.external_account_id.trim() : null;

    const connection = await upsertChannelConnection({
      accountId: ctx.account.id,
      userId: ctx.userId,
      channel,
      status: statusInput,
      displayName: typeof body?.display_name === 'string' ? body.display_name : null,
      externalId: externalIdInput,
      externalAccountId: externalAccountIdInput,
      accessToken: accessTokenInput,
      verifyToken: verifyTokenInput,
      appSecret: typeof body?.app_secret === 'string' ? body.app_secret : null,
      config: body?.config && typeof body.config === 'object' ? body.config : {},
      metadata: body?.metadata && typeof body.metadata === 'object' ? body.metadata : {},
      lastError: typeof body?.last_error === 'string' ? body.last_error : null,
      permissions: Array.isArray(body?.permissions) ? body.permissions.map(String) : undefined,
      webhookSubscribed: typeof body?.webhook_subscribed === 'boolean' ? body.webhook_subscribed : undefined,
    });

    await syncWhatsappChannelToConfig({
      accountId: ctx.account.id,
      userId: ctx.userId,
      externalId: externalIdInput,
      externalAccountId: externalAccountIdInput,
      status: statusInput,
      accessToken: accessTokenInput,
      verifyToken: verifyTokenInput,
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

    const { data: existing } = await supabaseAdmin()
      .from('channel_connections')
      .select('id, channel, external_id, external_account_id, status')
      .eq('account_id', ctx.account.id)
      .eq('id', id)
      .maybeSingle();

    if (
      existing &&
      (existing.channel === 'instagram' || existing.channel === 'facebook') &&
      body?.status !== 'disconnected'
    ) {
      return NextResponse.json(
        {
          error: `${existing.channel === 'instagram' ? 'Instagram DM' : 'Facebook Messenger'} is disabled.`,
        },
        { status: 403 },
      );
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

    if (updated.channel === 'whatsapp') {
      await syncWhatsappChannelToConfig({
        accountId: ctx.account.id,
        userId: ctx.userId,
        externalId: updated.external_id,
        externalAccountId: updated.external_account_id,
        status: updated.status,
        accessToken: typeof body?.access_token === 'string' ? body.access_token : null,
        verifyToken: typeof body?.verify_token === 'string' ? body.verify_token : null,
      });
    }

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
