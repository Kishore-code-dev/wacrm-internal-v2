import { NextResponse } from 'next/server';
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import { listChannelConnections } from '@/lib/channels/connections';
import { CHANNEL_CAPABILITY_MATRIX, evaluateConnectionHealth } from '@/lib/channels/capabilities';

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
      disabled: true,
      health: socialHealth,
      posts: postsRes.data ?? [],
      comments: enrichedComments,
      capabilities: CHANNEL_CAPABILITY_MATRIX,
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST() {
  try {
    await requireRole('agent');
    return NextResponse.json(
      { error: 'Instagram and Facebook social actions are disabled. Only WhatsApp is active.' },
      { status: 403 },
    );
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function PATCH() {
  try {
    await requireRole('agent');
    return NextResponse.json(
      { error: 'Instagram and Facebook social actions are disabled. Only WhatsApp is active.' },
      { status: 403 },
    );
  } catch (err) {
    return toErrorResponse(err);
  }
}
