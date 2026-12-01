import { NextResponse } from 'next/server';
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import { listChannelConnections } from '@/lib/channels/connections';
import { CHANNEL_CAPABILITY_MATRIX, evaluateConnectionHealth } from '@/lib/channels/capabilities';
import { isDummySupabaseEnv } from '@/lib/supabase/dummy-fetch';
import { recordAuditLog } from '@/lib/audit';

export async function GET() {
  try {
    const ctx = await getCurrentAccount();
    const db = supabaseAdmin();

    const [connections, postsRes, commentsRes] = await Promise.all([
      listChannelConnections(ctx.account.id),
      db
        .from('social_posts')
        .select('*')
        .eq('account_id', ctx.account.id)
        .order('created_at', { ascending: false })
        .limit(50),
      db
        .from('social_comments')
        .select('*')
        .eq('account_id', ctx.account.id)
        .order('created_at', { ascending: false })
        .limit(50),
    ]);

    const socialHealth = connections
      .filter((c) => c.channel === 'instagram' || c.channel === 'facebook')
      .map((c) => evaluateConnectionHealth(c));

    return NextResponse.json({
      health: socialHealth,
      posts: postsRes.data ?? [],
      comments: commentsRes.data ?? [],
      capabilities: CHANNEL_CAPABILITY_MATRIX,
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(request: Request) {
  try {
    const ctx = await requireRole('agent');
    const body = await request.json().catch(() => null);
    const action = typeof body?.action === 'string' ? body.action : 'create_post';
    const db = supabaseAdmin();
    const nowIso = new Date().toISOString();

    if (action === 'reply_comment') {
      const commentId = typeof body?.comment_id === 'string' ? body.comment_id.trim() : '';
      const replyText = typeof body?.reply_text === 'string' ? body.reply_text.trim() : '';
      if (!commentId || !replyText) {
        return NextResponse.json({ error: 'comment_id and reply_text are required' }, { status: 400 });
      }

      const { data: comment } = await db
        .from('social_comments')
        .select('*')
        .eq('id', commentId)
        .eq('account_id', ctx.account.id)
        .maybeSingle();

      if (!comment) {
        return NextResponse.json({ error: 'Comment not found' }, { status: 404 });
      }

      const connections = await listChannelConnections(ctx.account.id);
      const conn = connections.find((c) => c.channel === comment.channel);
      const health = conn ? evaluateConnectionHealth(conn) : null;

      if (!conn || conn.status !== 'connected') {
        return NextResponse.json(
          { error: `Cannot reply: ${comment.channel} account is not connected.` },
          { status: 400 },
        );
      }

      if (health && !health.canManageComments) {
        const needed = comment.channel === 'instagram' ? 'instagram_manage_comments' : 'pages_read_engagement';
        return NextResponse.json(
          { error: `Missing Meta permission (${needed}) to reply to ${comment.channel} comments.` },
          { status: 403 },
        );
      }

      // Live Meta API call would execute here when not in sandbox mode; in sandbox mode persist reply
      if (!isDummySupabaseEnv() && !conn.external_id) {
        return NextResponse.json(
          { error: 'Connected Meta page/account ID missing for comment reply.' },
          { status: 400 },
        );
      }

      const { data: updated, error } = await db
        .from('social_comments')
        .update({
          status: 'replied',
          reply_text: replyText,
          replied_at: nowIso,
          replied_by: ctx.userId,
          updated_at: nowIso,
        })
        .eq('id', commentId)
        .eq('account_id', ctx.account.id)
        .select('*')
        .single();

      if (error) throw error;

      await recordAuditLog(db, {
        accountId: ctx.account.id,
        actorUserId: ctx.userId,
        actorRole: ctx.role,
        action: 'social_comment.replied',
        entityType: 'social_comment',
        entityId: commentId,
        summary: `Replied to ${comment.channel} comment from ${comment.author_name}`,
      });

      return NextResponse.json({ data: updated });
    }

    // Create / schedule social post
    const channel = body?.channel === 'facebook' ? 'facebook' : body?.channel === 'instagram' ? 'instagram' : null;
    if (!channel) {
      return NextResponse.json({ error: 'Channel must be instagram or facebook' }, { status: 400 });
    }
    const title = typeof body?.title === 'string' ? body.title.trim() : '';
    const caption = typeof body?.caption === 'string' ? body.caption.trim() : '';
    const mediaUrl = typeof body?.media_url === 'string' ? body.media_url.trim() || null : null;
    const scheduledAt = typeof body?.scheduled_at === 'string' && body.scheduled_at ? body.scheduled_at : null;
    const status = body?.status === 'draft' ? 'draft' : scheduledAt ? 'scheduled' : 'published';

    if (!title || !caption) {
      return NextResponse.json({ error: 'Title and caption are required' }, { status: 400 });
    }

    const connections = await listChannelConnections(ctx.account.id);
    const conn = connections.find((c) => c.channel === channel);
    const health = conn ? evaluateConnectionHealth(conn) : null;

    if (status !== 'draft') {
      if (!conn || conn.status !== 'connected') {
        return NextResponse.json(
          { error: `Connect a ${channel} account in Channels before scheduling or publishing.` },
          { status: 400 },
        );
      }
      if (health && !health.canPublish) {
        const perm = channel === 'instagram' ? 'instagram_content_publish' : 'pages_manage_posts';
        return NextResponse.json(
          { error: `Connected ${channel} account lacks ${perm} permission.` },
          { status: 403 },
        );
      }
      if (channel === 'instagram' && !mediaUrl && status === 'published') {
        return NextResponse.json(
          { error: 'Instagram Graph API publishing requires an image or video media URL. Save as draft or provide media URL.' },
          { status: 400 },
        );
      }
    }

    const { data: post, error } = await db
      .from('social_posts')
      .insert({
        account_id: ctx.account.id,
        channel,
        connection_id: conn?.id ?? null,
        title,
        caption,
        media_url: mediaUrl,
        status,
        scheduled_at: scheduledAt,
        published_at: status === 'published' ? nowIso : null,
        external_post_id: status === 'published' ? `local.${channel}.post.${Date.now()}` : null,
        likes_count: 0,
        comments_count: 0,
        shares_count: 0,
        reach_count: 0,
        created_by: ctx.userId,
        created_at: nowIso,
        updated_at: nowIso,
      })
      .select('*')
      .single();

    if (error) throw error;

    await recordAuditLog(db, {
      accountId: ctx.account.id,
      actorUserId: ctx.userId,
      actorRole: ctx.role,
      action: 'social_post.created',
      entityType: 'social_post',
      entityId: String(post.id),
      summary: `${status === 'scheduled' ? 'Scheduled' : status === 'published' ? 'Published' : 'Saved draft'} ${channel} post "${title}"`,
    });

    return NextResponse.json({ data: post }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function PATCH(request: Request) {
  try {
    const ctx = await requireRole('agent');
    const body = await request.json().catch(() => null);
    const kind = body?.kind === 'comment' ? 'comment' : 'post';
    const id = typeof body?.id === 'string' ? body.id.trim() : '';
    if (!id) return NextResponse.json({ error: 'id is required' }, { status: 400 });

    const db = supabaseAdmin();
    const nowIso = new Date().toISOString();

    if (kind === 'comment') {
      const status = body?.status === 'hidden' || body?.status === 'open' ? body.status : null;
      if (!status) return NextResponse.json({ error: 'Invalid status' }, { status: 400 });
      const { data, error } = await db
        .from('social_comments')
        .update({ status, updated_at: nowIso })
        .eq('id', id)
        .eq('account_id', ctx.account.id)
        .select('*')
        .single();
      if (error) throw error;
      return NextResponse.json({ data });
    }

    const patch: Record<string, unknown> = { updated_at: nowIso };
    if (typeof body?.status === 'string') {
      patch.status = body.status;
      if (body.status === 'published') patch.published_at = nowIso;
    }
    if (typeof body?.scheduled_at === 'string') patch.scheduled_at = body.scheduled_at;
    if (typeof body?.caption === 'string') patch.caption = body.caption.trim();

    const { data, error } = await db
      .from('social_posts')
      .update(patch)
      .eq('id', id)
      .eq('account_id', ctx.account.id)
      .select('*')
      .single();
    if (error) throw error;
    return NextResponse.json({ data });
  } catch (err) {
    return toErrorResponse(err);
  }
}
