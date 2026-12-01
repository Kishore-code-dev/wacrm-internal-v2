import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import { isDummySupabaseEnv } from '@/lib/supabase/dummy-fetch';
import { decrypt } from '@/lib/whatsapp/encryption';

export async function POST(request: Request) {
  try {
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
      if (!accessToken && conn.access_token_encrypted && !isDummySupabaseEnv()) {
        try {
          accessToken = decrypt(conn.access_token_encrypted);
        } catch {
          return NextResponse.json({ error: 'Stored token could not be decrypted' }, { status: 400 });
        }
      }
    }

    if (isDummySupabaseEnv() || accessToken.startsWith('dummy')) {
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
    const fields = channel === 'whatsapp' ? 'id,display_phone_number,verified_name' : 'id,name';
    const graphRes = await fetch(
      `https://graph.facebook.com/${version}/${encodeURIComponent(externalId)}?fields=${fields}`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      },
    );
    const graphJson = await graphRes.json().catch(() => ({}));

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
