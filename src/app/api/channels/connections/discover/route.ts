import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { verifySameOriginMutation } from '@/lib/security/origin';
import { checkRateLimit, RATE_LIMITS, rateLimitResponse } from '@/lib/rate-limit';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import { decrypt } from '@/lib/whatsapp/encryption';
import {
  deleteChannelConnection,
  listChannelConnections,
  upsertChannelConnection,
} from '@/lib/channels/connections';
import { evaluateConnectionHealth } from '@/lib/channels/capabilities';
import { isDummySupabaseEnv } from '@/lib/supabase/dummy-fetch';
import {
  extractCandidateNumericIds,
  extractInstagramAccountsFromPages,
  isMismatchedInstagramConnection,
  type GraphPageItem,
} from '@/lib/channels/meta-discovery';

function tryDecrypt(val: string | null | undefined): string {
  if (!val) return '';
  try {
    return decrypt(val);
  } catch {
    return '';
  }
}

async function resolveFallbackCredentials(accountId: string) {
  const db = supabaseAdmin();
  const [connRes, waRes] = await Promise.all([
    db
      .from('channel_connections')
      .select('channel, access_token_encrypted, verify_token_encrypted, app_secret_encrypted')
      .eq('account_id', accountId)
      .limit(20),
    db
      .from('whatsapp_config')
      .select('access_token, verify_token')
      .eq('account_id', accountId)
      .maybeSingle(),
  ]);

  let fallbackToken = '';
  let fallbackVerify = '';
  let fallbackSecret = '';

  for (const row of (connRes.data ?? []) as Array<Record<string, unknown>>) {
    if (!fallbackToken) fallbackToken = tryDecrypt(row.access_token_encrypted as string | null);
    if (!fallbackVerify) fallbackVerify = tryDecrypt(row.verify_token_encrypted as string | null);
    if (!fallbackSecret) fallbackSecret = tryDecrypt(row.app_secret_encrypted as string | null);
  }

  if (!fallbackToken && waRes.data?.access_token) {
    fallbackToken = tryDecrypt(waRes.data.access_token as string);
  }
  if (!fallbackVerify && waRes.data?.verify_token) {
    fallbackVerify = tryDecrypt(waRes.data.verify_token as string);
  }

  return { fallbackToken, fallbackVerify, fallbackSecret };
}

export async function POST(request: Request) {
  try {
    const originCheck = verifySameOriginMutation(request);
    if (!originCheck.ok) {
      return NextResponse.json({ error: originCheck.reason }, { status: 403 });
    }

    const ctx = await requireRole('admin');
    const limit = checkRateLimit(`admin:${ctx.userId}:channels:discover`, RATE_LIMITS.adminAction);
    if (!limit.success) return rateLimitResponse(limit);

    const body = await request.json().catch(() => null);
    const inputToken = typeof body?.access_token === 'string' ? body.access_token.trim() : '';
    const inputVerify = typeof body?.verify_token === 'string' ? body.verify_token.trim() : '';
    const inputSecret = typeof body?.app_secret === 'string' ? body.app_secret.trim() : '';
    const inputPageId = typeof body?.page_id === 'string' ? body.page_id.trim() : '';
    const autoConnect = body?.auto_connect !== false;

    const [{ fallbackToken, fallbackVerify, fallbackSecret }, existingConnections] = await Promise.all([
      resolveFallbackCredentials(ctx.account.id),
      listChannelConnections(ctx.account.id),
    ]);

    const accessToken = inputToken || fallbackToken;
    const verifyToken = inputVerify || fallbackVerify || process.env.META_WHATSAPP_VERIFY_TOKEN || '';
    const appSecret = inputSecret || fallbackSecret || process.env.META_APP_SECRET || '';

    if (isDummySupabaseEnv() || accessToken.startsWith('dummy')) {
      return NextResponse.json({
        ok: true,
        mode: 'local',
        discovered: { pages: [], instagramAccounts: [] },
        connected: [],
      });
    }

    if (!accessToken) {
      return NextResponse.json(
        {
          error:
            'Paste a Meta Graph / System User Access Token (or save your WhatsApp System User token first) so WACRM can look up your Facebook Page and Instagram Business IDs.',
        },
        { status: 400 },
      );
    }

    const version = process.env.META_GRAPH_API_VERSION || 'v21.0';
    const authHeader = { Authorization: `Bearer ${accessToken}` };

    const pages: GraphPageItem[] = [];
    const seenPageIds = new Set<string>();
    const addPage = (p: GraphPageItem) => {
      if (p?.id && !seenPageIds.has(String(p.id))) {
        seenPageIds.add(String(p.id));
        pages.push(p);
      }
    };

    const accountsRes = await fetch(
      `https://graph.facebook.com/${version}/me/accounts?fields=id,name,access_token,instagram_business_account{id,username,name}&limit=25`,
      { headers: authHeader },
    );
    const accountsJson = (await accountsRes.json().catch(() => ({}))) as {
      data?: GraphPageItem[];
      error?: { message?: string };
    };
    if (accountsRes.ok && Array.isArray(accountsJson.data)) {
      for (const p of accountsJson.data) addPage(p);
    }

    // System user tokens often expose Pages via /{business_id}/owned_pages if /me/accounts is empty.
    if (pages.length === 0) {
      const bizIds = extractCandidateNumericIds([
        typeof body?.business_id === 'string' ? body.business_id : null,
        process.env.META_BUSINESS_ID,
      ]);
      const bizRes = await fetch(`https://graph.facebook.com/${version}/me/businesses?fields=id&limit=10`, {
        headers: authHeader,
      }).catch(() => null);
      if (bizRes?.ok) {
        const bizJson = (await bizRes.json().catch(() => ({}))) as { data?: Array<{ id?: string }> };
        for (const b of bizJson.data ?? []) {
          if (b.id && !bizIds.includes(b.id)) bizIds.push(b.id);
        }
      }

      for (const bizId of bizIds) {
        const ownedRes = await fetch(
          `https://graph.facebook.com/${version}/${encodeURIComponent(bizId)}/owned_pages?fields=id,name,access_token,instagram_business_account{id,username,name}&limit=25`,
          { headers: authHeader },
        ).catch(() => null);
        if (ownedRes?.ok) {
          const ownedJson = (await ownedRes.json().catch(() => ({}))) as { data?: GraphPageItem[] };
          for (const p of ownedJson.data ?? []) addPage(p);
        }
      }
    }

    // If operator already entered a Facebook Page ID (e.g. 1512381731956291) in the form or
    // existing FB/IG connection, query that Page directly to fetch its linked instagram_business_account.
    const candidatePageIds = extractCandidateNumericIds([
      inputPageId,
      ...existingConnections
        .filter((c) => c.channel === 'facebook' || c.channel === 'instagram')
        .flatMap((c) => [c.external_id, c.external_account_id]),
    ]);
    for (const pageId of candidatePageIds) {
      if (seenPageIds.has(pageId)) continue;
      const directRes = await fetch(
        `https://graph.facebook.com/${version}/${encodeURIComponent(pageId)}?fields=id,name,access_token,instagram_business_account{id,username,name}`,
        { headers: authHeader },
      ).catch(() => null);
      if (directRes?.ok) {
        const directJson = (await directRes.json().catch(() => ({}))) as GraphPageItem & {
          instagram_business_account?: { id?: string; username?: string; name?: string };
        };
        if (directJson?.id && directJson?.name) {
          addPage(directJson);
        }
      }
    }

    // Derive IG Business Accounts from resolved Pages first, then fallback to graph.instagram.com/me.
    const igOnlyAccounts = extractInstagramAccountsFromPages(pages);

    if (igOnlyAccounts.length === 0) {
      const igMeRes = await fetch(
        `https://graph.instagram.com/${version}/me?fields=user_id,username,name`,
        { headers: authHeader },
      ).catch(() => null);
      if (igMeRes?.ok) {
        const igMe = (await igMeRes.json().catch(() => ({}))) as {
          id?: string;
          user_id?: string;
          username?: string;
          name?: string;
        };
        const resolvedId = igMe.user_id || igMe.id;
        if (resolvedId && /^\d+$/.test(String(resolvedId))) {
          igOnlyAccounts.push({
            id: String(resolvedId),
            username: igMe.username,
            name: igMe.name,
          });
        }
      }
    }

    if (pages.length === 0 && igOnlyAccounts.length === 0) {
      const metaErr = accountsJson?.error?.message;
      return NextResponse.json(
        {
          error: metaErr
            ? `Meta Graph API: ${metaErr}`
            : 'No Facebook Pages or Instagram Business accounts were returned by this token. In Meta Business Settings → System Users, assign your Facebook Page and Instagram account to the System User with pages_show_list, pages_messaging, instagram_basic, and instagram_manage_messages.',
        },
        { status: 400 },
      );
    }

    const connected: Array<{ channel: string; externalId: string; displayName: string }> = [];

    if (autoConnect) {
      const firstPage = pages[0];
      const firstIg = igOnlyAccounts[0];
      const discoveredPageIds = pages.map((p) => String(p.id ?? '')).filter(Boolean);

      if (firstPage?.id) {
        await upsertChannelConnection({
          accountId: ctx.account.id,
          userId: ctx.userId,
          channel: 'facebook',
          status: 'connected',
          displayName: firstPage.name || 'Facebook Page',
          externalId: String(firstPage.id),
          accessToken: firstPage.access_token || accessToken,
          verifyToken: verifyToken || null,
          appSecret: appSecret || null,
          webhookSubscribed: true,
          connectedAt: new Date().toISOString(),
        });
        connected.push({
          channel: 'facebook',
          externalId: String(firstPage.id),
          displayName: firstPage.name || 'Facebook Page',
        });

        for (const stale of existingConnections) {
          if (
            stale.channel === 'facebook' &&
            stale.external_id !== String(firstPage.id) &&
            !/^\d+$/.test((stale.external_id ?? '').trim())
          ) {
            await deleteChannelConnection(ctx.account.id, stale.id).catch(() => {});
          }
        }
      }

      if (firstIg?.id) {
        const igDisplay = firstIg.username ? `@${firstIg.username}` : firstIg.name || 'Instagram Business';
        const linkedPageToken =
          pages.find((p) => p.id === firstIg.pageId)?.access_token || accessToken;
        await upsertChannelConnection({
          accountId: ctx.account.id,
          userId: ctx.userId,
          channel: 'instagram',
          status: 'connected',
          displayName: igDisplay,
          externalId: String(firstIg.id),
          externalAccountId: firstIg.pageId ?? null,
          accessToken: linkedPageToken,
          verifyToken: verifyToken || null,
          appSecret: appSecret || null,
          metadata: firstIg.username ? { ig_username: firstIg.username } : {},
          webhookSubscribed: true,
          connectedAt: new Date().toISOString(),
        });
        connected.push({
          channel: 'instagram',
          externalId: String(firstIg.id),
          displayName: igDisplay,
        });

        for (const stale of existingConnections) {
          if (
            stale.channel === 'instagram' &&
            isMismatchedInstagramConnection(stale.external_id, discoveredPageIds, String(firstIg.id))
          ) {
            await deleteChannelConnection(ctx.account.id, stale.id).catch(() => {});
          }
        }
      }
    }

    const updatedConnections = await listChannelConnections(ctx.account.id);
    return NextResponse.json({
      ok: true,
      discovered: {
        pages: pages.map((p) => ({
          id: String(p.id ?? ''),
          name: String(p.name ?? ''),
          instagramId: p.instagram_business_account?.id
            ? String(p.instagram_business_account.id)
            : null,
          instagramUsername: p.instagram_business_account?.username ?? null,
        })),
        instagramAccounts: igOnlyAccounts,
      },
      connected,
      data: updatedConnections,
      health: updatedConnections.map((c) => evaluateConnectionHealth(c)),
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
