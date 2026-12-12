import { NextResponse } from 'next/server';
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import { listChannelConnections } from '@/lib/channels/connections';
import { CHANNEL_CAPABILITY_MATRIX, evaluateConnectionHealth } from '@/lib/channels/capabilities';
import { publishMetaSocialPost, replyMetaSocialComment } from '@/lib/channels/meta-social';
import { captureLeadFromSocialComment } from '@/lib/leads/comment-lead';
import { recordAuditLog } from '@/lib/audit';

export async function GET() {
  try {
    const ctx = await getCurrentAccount();
    const db = supabaseAdmin();

    const [connections, postsRes, commentsRes, commentLeadsRes] = await Promise.all([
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
      db
        .from('leads')
        .select('id, score, external_event_id, enquiry_details')
        .eq('account_id', ctx.account.id)
        .in('source', ['instagram_comment', 'facebook_comment'])
        .limit(200),
    ]);

    const leadByKey = new Map<string, { id: string; score: number }>();
    for (const lead of (commentLeadsRes.data ?? []) as Array<{
      id: string;
      score?: number | null;
      external_event_id?: string | null;
      enquiry_details?: Record<string, unknown> | null;
    }>) {
      const score = Number(lead.score ?? 0);
      if (lead.external_event_id) {
        leadByKey.set(lead.external_event_id, { id: lead.id, score });
      }
      const socialCommentId =
        lead.enquiry_details && typeof lead.enquiry_details.social_comment_id === 'string'
          ? lead.enquiry_details.social_comment_id
          : null;
      if (socialCommentId) {
        leadByKey.set(`comment:${socialCommentId}`, { id: lead.id, score });
      }
    }

    const enrichedComments = ((commentsRes.data ?? []) as Array<Record<string, unknown>>).map(
      (c) => {
        const extKey = c.external_comment_id ? `comment:${String(c.external_comment_id)}` : '';
        const idKey = c.id ? `comment:${String(c.id)}` : '';
        const match = (extKey && leadByKey.get(extKey)) || (idKey && leadByKey.get(idKey)) || null;
        return {
          ...c,
          lead_id: match?.id ?? null,
          lead_score: match?.score ?? null,
        };
      },
    );

    const socialHealth = connections
      .filter((c) => c.channel === 'instagram' || c.channel === 'facebook')
      .map((c) => evaluateConnectionHealth(c));

    return NextResponse.json({
      health: socialHealth,
      posts: postsRes.data ?? [],
      comments: enrichedComments,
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
    const siteBaseUrl = new URL(request.url).origin;

    if (action === 'create_lead') {
      const commentId = typeof body?.comment_id === 'string' ? body.comment_id.trim() : '';
      if (!commentId) {
        return NextResponse.json({ error: 'comment_id is required' }, { status: 400 });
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

      const result = await captureLeadFromSocialComment({
        accountId: ctx.account.id,
        userId: ctx.userId,
        channel: comment.channel === 'facebook' ? 'facebook' : 'instagram',
        socialCommentId: String(comment.id),
        externalCommentId: comment.external_comment_id ? String(comment.external_comment_id) : null,
        externalPostId: comment.external_post_id ? String(comment.external_post_id) : null,
        authorExternalId: comment.author_external_id ? String(comment.author_external_id) : null,
        authorName: comment.author_name ? String(comment.author_name) : null,
        commentText: String(comment.comment_text ?? comment.body ?? ''),
        contactId: comment.contact_id ? String(comment.contact_id) : null,
        force: true,
      });

      if (!result.deduped && result.lead?.id) {
        await recordAuditLog(db, {
          accountId: ctx.account.id,
          actorUserId: ctx.userId,
          actorRole: ctx.role,
          action: 'social_comment.lead_created',
          entityType: 'lead',
          entityId: String(result.lead.id),
          summary: `Converted ${comment.channel} comment from ${comment.author_name || 'commenter'} to CRM lead`,
        });
      }

      return NextResponse.json(
        {
          ok: true,
          data: result.lead,
          deduped: result.deduped,
          contactId: result.contactId,
        },
        { status: result.deduped ? 200 : 201 },
      );
    }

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

      const replyChannel = comment.channel === 'facebook' ? 'facebook' : 'instagram';
      const externalCommentId =
        typeof comment.external_comment_id === 'string' ? comment.external_comment_id : '';

      try {
        await replyMetaSocialComment({
          accountId: ctx.account.id,
          channel: replyChannel,
          externalCommentId,
          replyText,
        });
      } catch (metaErr) {
        const msg = metaErr instanceof Error ? metaErr.message : 'Meta comment reply failed';
        return NextResponse.json({ error: msg }, { status: 502 });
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

    // Create / schedule / publish social post
    const channel = body?.channel === 'facebook' ? 'facebook' : body?.channel === 'instagram' ? 'instagram' : null;
    if (!channel) {
      return NextResponse.json({ error: 'Channel must be instagram or facebook' }, { status: 400 });
    }
    const title = typeof body?.title === 'string' ? body.title.trim() : '';
    const caption = typeof body?.caption === 'string' ? body.caption.trim() : '';
    const mediaUrl = typeof body?.media_url === 'string' ? body.media_url.trim() || null : null;
    const scheduledAt = typeof body?.scheduled_at === 'string' && body.scheduled_at ? body.scheduled_at : null;
    const rawStatus = typeof body?.status === 'string' ? body.status : '';
    const status: 'draft' | 'pending_approval' | 'scheduled' | 'published' =
      rawStatus === 'draft'
        ? 'draft'
        : rawStatus === 'pending_approval'
          ? 'pending_approval'
          : scheduledAt
            ? 'scheduled'
            : 'published';

    if (!title || !caption) {
      return NextResponse.json({ error: 'Title and caption are required' }, { status: 400 });
    }

    const connections = await listChannelConnections(ctx.account.id);
    const conn = connections.find((c) => c.channel === channel);
    const health = conn ? evaluateConnectionHealth(conn) : null;

    if (status !== 'draft' && status !== 'pending_approval') {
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
          { error: 'Instagram Graph API publishing requires an image or video media URL. Save as draft/approval or provide media URL.' },
          { status: 400 },
        );
      }
    }

    const { data: createdPost, error } = await db
      .from('social_posts')
      .insert({
        account_id: ctx.account.id,
        channel,
        connection_id: conn?.id ?? null,
        title,
        caption,
        media_url: mediaUrl,
        status: status === 'published' ? 'pending_approval' : status,
        scheduled_at: scheduledAt,
        published_at: null,
        external_post_id: null,
        likes_count: 0,
        comments_count: 0,
        shares_count: 0,
        reach_count: 0,
        metrics: {},
        created_by: ctx.userId,
        created_at: nowIso,
        updated_at: nowIso,
      })
      .select('*')
      .single();

    if (error || !createdPost) throw error ?? new Error('Failed to create social_posts DB record');

    let finalPost = createdPost;

    if (status === 'published') {
      try {
        const published = await publishMetaSocialPost({
          accountId: ctx.account.id,
          channel,
          title,
          caption,
          mediaUrl,
          siteBaseUrl,
        });
        const doneIso = new Date().toISOString();
        const { data: updated } = await db
          .from('social_posts')
          .update({
            status: 'published',
            external_post_id: published.externalPostId,
            published_at: doneIso,
            metrics: { publish_mode: published.mode, container_id: published.containerId ?? null },
            updated_at: doneIso,
          })
          .eq('id', createdPost.id)
          .eq('account_id', ctx.account.id)
          .select('*')
          .single();
        if (updated) finalPost = updated;
      } catch (metaErr) {
        const errMsg = metaErr instanceof Error ? metaErr.message : 'Meta Graph API publish failed';
        await db
          .from('social_posts')
          .update({
            status: 'failed',
            metrics: { publish_error: errMsg },
            updated_at: new Date().toISOString(),
          })
          .eq('id', createdPost.id)
          .eq('account_id', ctx.account.id);
        return NextResponse.json(
          { error: errMsg, data: { ...createdPost, status: 'failed' } },
          { status: 502 },
        );
      }
    }

    await recordAuditLog(db, {
      accountId: ctx.account.id,
      actorUserId: ctx.userId,
      actorRole: ctx.role,
      action: 'social_post.created',
      entityType: 'social_post',
      entityId: String(finalPost.id),
      summary: `${status === 'scheduled' ? 'Scheduled' : status === 'published' ? 'Published' : status === 'pending_approval' ? 'Queued for approval' : 'Saved draft'} ${channel} post "${title}"`,
    });

    return NextResponse.json({ data: finalPost }, { status: 201 });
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
    const siteBaseUrl = new URL(request.url).origin;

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

    const { data: existingPost } = await db
      .from('social_posts')
      .select('*')
      .eq('id', id)
      .eq('account_id', ctx.account.id)
      .maybeSingle();

    if (!existingPost) {
      return NextResponse.json({ error: 'Social post not found' }, { status: 404 });
    }

    const nextCaption = typeof body?.caption === 'string' ? body.caption.trim() : String(existingPost.caption || '');
    const nextMediaUrl = typeof body?.media_url === 'string' ? body.media_url.trim() || null : (existingPost.media_url as string | null);
    const shouldPublishNow = body?.action === 'approve_and_publish' || body?.status === 'published';

    if (shouldPublishNow) {
      const channel = existingPost.channel === 'facebook' ? 'facebook' : 'instagram';
      const existingMetrics =
        existingPost.metrics && typeof existingPost.metrics === 'object'
          ? (existingPost.metrics as Record<string, unknown>)
          : {};
      try {
        const published = await publishMetaSocialPost({
          accountId: ctx.account.id,
          channel,
          title: String(existingPost.title || ''),
          caption: nextCaption,
          mediaUrl: nextMediaUrl,
          siteBaseUrl,
        });
        const doneIso = new Date().toISOString();
        const { data, error } = await db
          .from('social_posts')
          .update({
            status: 'published',
            caption: nextCaption,
            media_url: nextMediaUrl,
            external_post_id: published.externalPostId,
            published_at: doneIso,
            metrics: {
              ...existingMetrics,
              publish_mode: published.mode,
              container_id: published.containerId ?? null,
              approved_by: ctx.userId,
              publish_error: null,
            },
            updated_at: doneIso,
          })
          .eq('id', id)
          .eq('account_id', ctx.account.id)
          .select('*')
          .single();
        if (error) throw error;

        await recordAuditLog(db, {
          accountId: ctx.account.id,
          actorUserId: ctx.userId,
          actorRole: ctx.role,
          action: 'social_post.published',
          entityType: 'social_post',
          entityId: id,
          summary: `Approved and published ${channel} post "${existingPost.title}"`,
        });
        return NextResponse.json({ data });
      } catch (metaErr) {
        const errMsg = metaErr instanceof Error ? metaErr.message : 'Meta Graph API publish failed';
        await db
          .from('social_posts')
          .update({
            status: 'failed',
            metrics: { ...existingMetrics, publish_error: errMsg },
            updated_at: nowIso,
          })
          .eq('id', id)
          .eq('account_id', ctx.account.id);
        return NextResponse.json({ error: errMsg }, { status: 502 });
      }
    }

    const patch: Record<string, unknown> = { updated_at: nowIso };
    if (typeof body?.status === 'string') patch.status = body.status;
    if (typeof body?.scheduled_at === 'string') patch.scheduled_at = body.scheduled_at;
    if (typeof body?.caption === 'string') patch.caption = nextCaption;
    if (typeof body?.media_url === 'string') patch.media_url = nextMediaUrl;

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
