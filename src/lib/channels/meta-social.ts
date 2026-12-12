import { supabaseAdmin } from '@/lib/flows/admin-client';
import { isDummySupabaseEnv } from '@/lib/supabase/dummy-fetch';
import { decrypt } from '@/lib/whatsapp/encryption';

export type SocialChannel = 'instagram' | 'facebook';

export function resolvePublicMediaUrl(
  mediaUrl: string | null | undefined,
  siteBaseUrl?: string | null,
): { url: string | null; isVideo: boolean; reason?: string } {
  const clean = typeof mediaUrl === 'string' ? mediaUrl.trim() : '';
  if (!clean) return { url: null, isVideo: false };

  const lower = clean.toLowerCase();
  const isVideo =
    /\.(mp4|mov|m4v|webm)(\?|$)/i.test(lower) || lower.startsWith('data:video/');

  if (/^https?:\/\//i.test(clean)) {
    return { url: clean, isVideo };
  }

  if (clean.startsWith('/')) {
    const base = (siteBaseUrl || process.env.NEXT_PUBLIC_SITE_URL || '').trim().replace(/\/+$/, '');
    if (base && /^https?:\/\//i.test(base)) {
      return { url: `${base}${clean}`, isVideo };
    }
    return {
      url: null,
      isVideo,
      reason: 'Set NEXT_PUBLIC_SITE_URL to your public HTTPS domain so Meta Graph API can fetch stored media.',
    };
  }

  if (lower.startsWith('data:')) {
    return {
      url: null,
      isVideo,
      reason: 'Meta Graph API requires a publicly reachable HTTPS media URL (data: URIs cannot be fetched by Meta).',
    };
  }

  return { url: null, isVideo, reason: 'Invalid media URL format.' };
}

async function materializePublicMediaUrl(args: {
  accountId: string;
  mediaUrl: string | null | undefined;
  siteBaseUrl?: string | null;
}): Promise<{ url: string | null; isVideo: boolean }> {
  const clean = typeof args.mediaUrl === 'string' ? args.mediaUrl.trim() : '';
  if (!clean) return { url: null, isVideo: false };

  // If it's a base64 raster data URI (or SVG), persist to chat-media storage so it gets an HTTP URL when NEXT_PUBLIC_SITE_URL is configured
  const dataMatch = /^data:(image\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=]+)$/i.exec(clean);
  if (dataMatch) {
    const mimeType = dataMatch[1].toLowerCase();
    const ext = mimeType.includes('jpeg') || mimeType.includes('jpg')
      ? 'jpg'
      : mimeType.includes('webp')
        ? 'webp'
        : mimeType.includes('svg')
          ? 'svg'
          : 'png';
    const bytes = Buffer.from(dataMatch[2], 'base64');
    const path = `account-${args.accountId}/social/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const db = supabaseAdmin();
    const { error: upErr } = await db.storage
      .from('chat-media')
      .upload(path, bytes, { contentType: mimeType, upsert: true });
    if (!upErr) {
      const { data: pub } = db.storage.from('chat-media').getPublicUrl(path);
      const resolved = resolvePublicMediaUrl(pub.publicUrl, args.siteBaseUrl);
      if (resolved.url) return { url: resolved.url, isVideo: false };
    }
  }

  const resolved = resolvePublicMediaUrl(clean, args.siteBaseUrl);
  if (!resolved.url && resolved.reason) {
    throw new Error(resolved.reason);
  }
  return { url: resolved.url, isVideo: resolved.isVideo };
}

export async function publishMetaSocialPost(args: {
  accountId: string;
  channel: SocialChannel;
  title: string;
  caption: string;
  mediaUrl?: string | null;
  siteBaseUrl?: string | null;
}): Promise<{ externalPostId: string; mode: 'live' | 'sandbox'; containerId?: string }> {
  const db = supabaseAdmin();
  const { data: conn, error } = await db
    .from('channel_connections')
    .select('id, external_id, access_token_encrypted, status')
    .eq('account_id', args.accountId)
    .eq('channel', args.channel)
    .limit(1)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to verify ${args.channel} connection: ${error.message}`);
  }
  if (!conn || conn.status !== 'connected') {
    throw new Error(`Connect a ${args.channel} account in Channels before publishing.`);
  }

  if (isDummySupabaseEnv()) {
    return {
      externalPostId: `local.${args.channel}.post.${Date.now()}`,
      mode: 'sandbox',
    };
  }

  if (!conn.external_id) {
    throw new Error(
      `Missing ${args.channel === 'instagram' ? 'Instagram Business Account ID' : 'Facebook Page ID'} in Channels.`,
    );
  }
  if (!conn.access_token_encrypted) {
    throw new Error(`Missing access token for ${args.channel} connection in Channels.`);
  }

  const accessToken = decrypt(conn.access_token_encrypted);
  const version = process.env.META_GRAPH_API_VERSION?.trim() || 'v21.0';
  const message = args.caption.trim() || args.title.trim();

  const resolvedMedia = args.mediaUrl
    ? await materializePublicMediaUrl({
        accountId: args.accountId,
        mediaUrl: args.mediaUrl,
        siteBaseUrl: args.siteBaseUrl,
      })
    : { url: null, isVideo: false };

  if (args.channel === 'facebook') {
    if (resolvedMedia.url) {
      const endpoint = resolvedMedia.isVideo
        ? `https://graph.facebook.com/${version}/${encodeURIComponent(conn.external_id)}/videos`
        : `https://graph.facebook.com/${version}/${encodeURIComponent(conn.external_id)}/photos`;
      const payload = resolvedMedia.isVideo
        ? { file_url: resolvedMedia.url, description: message }
        : { url: resolvedMedia.url, caption: message };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify(payload),
      });
      const json = (await res.json().catch(() => ({}))) as {
        id?: string;
        post_id?: string;
        error?: { message?: string };
      };
      if (!res.ok) {
        throw new Error(json?.error?.message || `Facebook media publish failed (${res.status})`);
      }
      return { externalPostId: json.post_id || json.id || `fb.${Date.now()}`, mode: 'live' };
    }

    const feedRes = await fetch(
      `https://graph.facebook.com/${version}/${encodeURIComponent(conn.external_id)}/feed`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ message }),
      },
    );
    const feedJson = (await feedRes.json().catch(() => ({}))) as {
      id?: string;
      error?: { message?: string };
    };
    if (!feedRes.ok) {
      throw new Error(feedJson?.error?.message || `Facebook post failed (${feedRes.status})`);
    }
    return { externalPostId: feedJson.id || `fb.${Date.now()}`, mode: 'live' };
  }

  // Instagram Graph API: 2-step media container creation -> media_publish
  if (!resolvedMedia.url) {
    throw new Error(
      'Instagram Graph API publishing requires a publicly reachable HTTPS image or video URL.',
    );
  }

  const containerPayload = resolvedMedia.isVideo
    ? { media_type: 'REELS', video_url: resolvedMedia.url, caption: message }
    : { image_url: resolvedMedia.url, caption: message };

  const containerRes = await fetch(
    `https://graph.facebook.com/${version}/${encodeURIComponent(conn.external_id)}/media`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify(containerPayload),
    },
  );
  const containerJson = (await containerRes.json().catch(() => ({}))) as {
    id?: string;
    error?: { message?: string };
  };
  if (!containerRes.ok || !containerJson.id) {
    throw new Error(
      containerJson?.error?.message || `Instagram media container creation failed (${containerRes.status})`,
    );
  }

  const publishRes = await fetch(
    `https://graph.facebook.com/${version}/${encodeURIComponent(conn.external_id)}/media_publish`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ creation_id: containerJson.id }),
    },
  );
  const publishJson = (await publishRes.json().catch(() => ({}))) as {
    id?: string;
    error?: { message?: string };
  };
  if (!publishRes.ok || !publishJson.id) {
    throw new Error(
      publishJson?.error?.message || `Instagram media publish failed (${publishRes.status})`,
    );
  }

  return {
    externalPostId: publishJson.id,
    containerId: containerJson.id,
    mode: 'live',
  };
}

export async function replyMetaSocialComment(args: {
  accountId: string;
  channel: SocialChannel;
  externalCommentId: string;
  replyText: string;
}): Promise<{ externalReplyId: string; mode: 'live' | 'sandbox' }> {
  const db = supabaseAdmin();
  const { data: conn, error } = await db
    .from('channel_connections')
    .select('id, external_id, access_token_encrypted, status')
    .eq('account_id', args.accountId)
    .eq('channel', args.channel)
    .limit(1)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to verify ${args.channel} connection: ${error.message}`);
  }
  if (!conn || conn.status !== 'connected') {
    throw new Error(`Cannot reply: ${args.channel} account is not connected.`);
  }

  if (isDummySupabaseEnv()) {
    return {
      externalReplyId: `local.${args.channel}.reply.${Date.now()}`,
      mode: 'sandbox',
    };
  }

  if (!conn.external_id || !conn.access_token_encrypted) {
    throw new Error(`Connected ${args.channel} account ID or access token is missing.`);
  }

  const cleanCommentId = args.externalCommentId.trim();
  if (!cleanCommentId) {
    throw new Error('Missing Meta comment ID on this comment record.');
  }

  const accessToken = decrypt(conn.access_token_encrypted);
  const version = process.env.META_GRAPH_API_VERSION?.trim() || 'v21.0';
  const endpoint = `https://graph.facebook.com/${version}/${encodeURIComponent(cleanCommentId)}/replies`;

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ message: args.replyText.trim() }),
  });
  const json = (await res.json().catch(() => ({}))) as {
    id?: string;
    error?: { message?: string };
  };
  if (!res.ok) {
    throw new Error(json?.error?.message || `Meta comment reply failed (${res.status})`);
  }

  return {
    externalReplyId: json.id || `reply.${Date.now()}`,
    mode: 'live',
  };
}

export async function publishDueScheduledPosts(args: {
  accountId?: string;
  siteBaseUrl?: string | null;
}) {
  const db = supabaseAdmin();
  const nowIso = new Date().toISOString();

  let query = db
    .from('social_posts')
    .select('*')
    .eq('status', 'scheduled')
    .lte('scheduled_at', nowIso)
    .order('scheduled_at', { ascending: true })
    .limit(25);

  if (args.accountId) {
    query = query.eq('account_id', args.accountId);
  }

  const { data: duePosts, error } = await query;
  if (error) throw new Error(error.message);
  if (!duePosts || duePosts.length === 0) {
    return { processed: 0, published: 0, failed: 0, results: [] as Array<{ id: string; ok: boolean; error?: string }> };
  }

  const results: Array<{ id: string; ok: boolean; error?: string }> = [];
  let published = 0;
  let failed = 0;

  for (const post of duePosts) {
    const channel = post.channel === 'facebook' ? 'facebook' : 'instagram';
    const existingMetrics =
      post.metrics && typeof post.metrics === 'object'
        ? (post.metrics as Record<string, unknown>)
        : {};
    try {
      const res = await publishMetaSocialPost({
        accountId: String(post.account_id),
        channel,
        title: String(post.title || ''),
        caption: String(post.caption || ''),
        mediaUrl: typeof post.media_url === 'string' ? post.media_url : null,
        siteBaseUrl: args.siteBaseUrl,
      });

      const doneAt = new Date().toISOString();
      await db
        .from('social_posts')
        .update({
          status: 'published',
          external_post_id: res.externalPostId,
          published_at: doneAt,
          metrics: { ...existingMetrics, publish_mode: res.mode, container_id: res.containerId ?? null },
          updated_at: doneAt,
        })
        .eq('id', post.id)
        .eq('account_id', post.account_id);

      published += 1;
      results.push({ id: String(post.id), ok: true });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Scheduled publish failed';
      await db
        .from('social_posts')
        .update({
          status: 'failed',
          metrics: { ...existingMetrics, publish_error: msg },
          updated_at: new Date().toISOString(),
        })
        .eq('id', post.id)
        .eq('account_id', post.account_id);

      failed += 1;
      results.push({ id: String(post.id), ok: false, error: msg });
    }
  }

  return { processed: duePosts.length, published, failed, results };
}
