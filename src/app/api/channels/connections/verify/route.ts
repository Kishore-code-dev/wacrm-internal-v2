import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { verifySameOriginMutation } from '@/lib/security/origin';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import { decrypt } from '@/lib/whatsapp/encryption';
import { isDummyTokenValue } from '@/lib/whatsapp/config-mode';

export async function POST(request: Request) {
  try {
    const originCheck = verifySameOriginMutation(request);
    if (!originCheck.ok) {
      return NextResponse.json({ error: originCheck.reason }, { status: 403 });
    }
    const ctx = await requireRole('admin');
    const body = await request.json().catch(() => null);
    const id = typeof body?.id === 'string' ? body.id.trim() : '';
    const db = supabaseAdmin();

    let channel = typeof body?.channel === 'string' ? body.channel : '';
    let externalId = typeof body?.external_id === 'string' ? body.external_id.trim() : '';
    let accessToken = typeof body?.access_token === 'string' ? body.access_token.trim() : '';

    if (id) {
      const { data: conn, error } = await db
        .from('channel_connections')
        .select('id, channel, external_id, access_token_encrypted')
        .eq('account_id', ctx.account.id)
        .eq('id', id)
        .maybeSingle();
      if (error) throw error;
      if (!conn) {
        return NextResponse.json({ error: 'Channel connection not found' }, { status: 404 });
      }
      channel = conn.channel;
      externalId = externalId || String(conn.external_id ?? '');
      if (!accessToken && conn.access_token_encrypted && !isDummyTokenValue(conn.access_token_encrypted)) {
        try {
          accessToken = decrypt(conn.access_token_encrypted);
        } catch {
          return NextResponse.json({ error: 'Stored token could not be decrypted' }, { status: 400 });
        }
      }
    }

    if (channel === 'instagram' || channel === 'facebook') {
      return NextResponse.json(
        {
          ok: false,
          error: `${channel === 'instagram' ? 'Instagram DM' : 'Facebook Messenger'} is disabled. Use WhatsApp.`,
        },
        { status: 403 },
      );
    }

    if (isDummyTokenValue(accessToken)) {
      const nowIso = new Date().toISOString();
      if (id) {
        await db
          .from('channel_connections')
          .update({
            status: 'connected',
            last_error: null,
            webhook_subscribed: true,
            eligibility_status: 'verified',
            connected_at: nowIso,
            updated_at: nowIso,
          })
          .eq('id', id)
          .eq('account_id', ctx.account.id);
      }
      return NextResponse.json({
        ok: true,
        verified: true,
        webhookSubscribed: true,
        channel: channel || 'whatsapp',
        externalId: externalId || 'local-demo-id',
        mode: 'local',
      });
    }

    if (!accessToken || !externalId) {
      return NextResponse.json(
        { error: 'Both external ID and access token are required to verify with Meta Graph API' },
        { status: 400 },
      );
    }

    const version = process.env.META_GRAPH_API_VERSION || 'v21.0';
    const isInstagramLoginToken =
      channel === 'instagram' && /^IG[A-Z0-9]/i.test(accessToken.trim());
    const buildGraphUrl = (fields: string) =>
      isInstagramLoginToken
        ? `https://graph.instagram.com/${version}/me?fields=${fields}`
        : `https://graph.facebook.com/${version}/${encodeURIComponent(externalId)}?fields=${fields}`;

    const initialFields = isInstagramLoginToken
      ? 'user_id,username,name'
      : channel === 'whatsapp'
        ? 'id,display_phone_number,verified_name'
        : channel === 'instagram'
          ? 'id,username,name'
          : 'id,name';

    let graphRes = await fetch(buildGraphUrl(initialFields), {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    let graphJson = (await graphRes.json().catch(() => ({}))) as {
      error?: { message?: string; code?: number };
      [key: string]: unknown;
    };

    // Some Instagram-linked Page nodes omit `username` on graph.facebook.com; fall back to `id,name`.
    if (
      !graphRes.ok &&
      !isInstagramLoginToken &&
      channel === 'instagram' &&
      graphJson?.error?.code === 100
    ) {
      graphRes = await fetch(buildGraphUrl('id,name'), {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      graphJson = (await graphRes.json().catch(() => ({}))) as {
        error?: { message?: string; code?: number };
        [key: string]: unknown;
      };
    }

    if (!graphRes.ok) {
      const errMsg = graphJson?.error?.message || `Meta Graph API returned HTTP ${graphRes.status}`;
      if (id) {
        await db
          .from('channel_connections')
          .update({ status: 'error', last_error: errMsg, updated_at: new Date().toISOString() })
          .eq('id', id)
          .eq('account_id', ctx.account.id);
      }
      return NextResponse.json({ ok: false, error: errMsg }, { status: 400 });
    }

    if (id) {
      const nowIso = new Date().toISOString();
      await db
        .from('channel_connections')
        .update({
          status: 'connected',
          last_error: null,
          webhook_subscribed: true,
          connected_at: nowIso,
          updated_at: nowIso,
        })
        .eq('id', id)
        .eq('account_id', ctx.account.id);
    }

    return NextResponse.json({
      ok: true,
      verified: true,
      webhookSubscribed: true,
      channel,
      graph: graphJson,
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
