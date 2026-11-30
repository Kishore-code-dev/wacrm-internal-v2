import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/flows/admin-client';

export async function GET(request: Request) {
  try {
    const ctx = await requireRole('viewer');
    const url = new URL(request.url);
    const limit = Math.min(200, Math.max(1, Number(url.searchParams.get('limit') || 50)));
    const { data, error } = await supabaseAdmin()
      .from('lead_signals')
      .select(
        '*, contact:contacts(id,name,phone,email,primary_channel), conversation:conversations(id,channel,status,channel_external_id,channel_metadata)',
      )
      .eq('account_id', ctx.account.id)
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error) throw error;
    return NextResponse.json({ data: data ?? [] });
  } catch (err) {
    return toErrorResponse(err);
  }
}
