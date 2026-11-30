import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { validatePublishPermissions } from '@/lib/channels/meta-publish';

export async function GET(request: Request) {
  try {
    const ctx = await requireRole('viewer');
    const url = new URL(request.url);
    const channel = url.searchParams.get('channel') as 'instagram' | 'facebook' | null;
    
    if (!channel || (channel !== 'instagram' && channel !== 'facebook')) {
      return NextResponse.json({ error: 'Invalid channel' }, { status: 400 });
    }

    // Get the connected channel's access token
    const { supabaseAdmin } = await import('@/lib/flows/admin-client');
    const db = supabaseAdmin();
    
    const { data: connection } = await db
      .from('channel_connections')
      .select('access_token')
      .eq('account_id', ctx.account.id)
      .eq('channel', channel)
      .eq('status', 'connected')
      .single();

    if (!connection?.access_token) {
      return NextResponse.json({ data: { channel, valid: false, missing: ['not_connected'] } });
    }

    const result = await validatePublishPermissions(connection.access_token, channel);
    return NextResponse.json({ data: { channel, ...result } });
  } catch (err) {
    return toErrorResponse(err);
  }
}