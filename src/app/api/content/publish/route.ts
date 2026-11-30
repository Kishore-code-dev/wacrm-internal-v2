import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import { publishToInstagram, publishToFacebook } from '@/lib/channels/meta-publish';

export async function POST(request: Request) {
  try {
    const ctx = await requireRole('agent');
    const body = await request.json().catch(() => null);
    
    const assetId = typeof body?.asset_id === 'string' ? body.asset_id : '';
    const channels = Array.isArray(body?.channels) ? body.channels : [];
    const customCaption = typeof body?.custom_caption === 'string' ? body.custom_caption : null;
    
    if (!assetId) return NextResponse.json({ error: 'Missing asset_id' }, { status: 400 });
    if (channels.length === 0) return NextResponse.json({ error: 'No channels selected' }, { status: 400 });

    const db = supabaseAdmin();
    
    // Get the content asset
    const { data: asset, error: assetError } = await db
      .from('content_assets')
      .select('*')
      .eq('id', assetId)
      .eq('account_id', ctx.account.id)
      .single();
    
    if (assetError || !asset) {
      return NextResponse.json({ error: 'Asset not found' }, { status: 404 });
    }

    if (asset.status !== 'approved') {
      return NextResponse.json({ error: 'Asset must be approved before publishing' }, { status: 400 });
    }

    // Get channel connections for this account
    const { data: connections } = await db
      .from('channel_connections')
      .select('*')
      .eq('account_id', ctx.account.id)
      .eq('status', 'connected')
      .in('channel', channels);

    if (!connections || connections.length === 0) {
      return NextResponse.json({ error: 'No connected channels found for selected platforms' }, { status: 400 });
    }

    const results: Array<{ channel: string; success: boolean; postId?: string; error?: string }> = [];

    for (const channel of channels) {
      const connection = connections.find(c => c.channel === channel);
      if (!connection) {
        results.push({ channel, success: false, error: 'Channel not connected' });
        continue;
      }

      try {
        let result: { success: boolean; postId?: string; error?: string };
        
        const caption = customCaption || asset.content_text || asset.prompt || '';
        const mediaUrl = asset.media_url;

        if (channel === 'instagram') {
          result = await publishToInstagram({
            accessToken: connection.access_token!,
            instagramUserId: connection.external_id!, // instagram_business_account_id
            caption,
            mediaUrl,
            mediaType: asset.type === 'image' ? 'IMAGE' : 'CAROUSEL',
          });
        } else if (channel === 'facebook') {
          result = await publishToFacebook({
            accessToken: connection.access_token!,
            pageId: connection.external_id!, // page_id
            message: caption,
            mediaUrl,
          });
        } else {
          result = { success: false, error: `Unsupported channel: ${channel}` };
        }

        results.push({ channel, ...result });

        // Log the publish event
        await db.from('content_publish_logs').insert({
          account_id: ctx.account.id,
          asset_id: assetId,
          channel,
          connection_id: connection.id,
          status: result.success ? 'published' : 'failed',
          external_post_id: result.postId || null,
          error: result.error || null,
          published_by: ctx.userId,
        });

      } catch (err: any) {
        results.push({ channel, success: false, error: err?.message || 'Unknown error' });
      }
    }

    // Update asset status if all succeeded
    const allSuccess = results.every(r => r.success);
    if (allSuccess) {
      await db.from('content_assets').update({ status: 'published' }).eq('id', assetId);
    }

    return NextResponse.json({ data: results });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function GET(request: Request) {
  try {
    const ctx = await requireRole('viewer');
    const url = new URL(request.url);
    const assetId = url.searchParams.get('asset_id');
    
    if (!assetId) return NextResponse.json({ error: 'Missing asset_id' }, { status: 400 });

    const db = supabaseAdmin();
    const { data, error } = await db
      .from('content_publish_logs')
      .select('*')
      .eq('asset_id', assetId)
      .eq('account_id', ctx.account.id)
      .order('created_at', { ascending: false });
    
    if (error) throw error;
    return NextResponse.json({ data: data ?? [] });
  } catch (err) {
    return toErrorResponse(err);
  }
}