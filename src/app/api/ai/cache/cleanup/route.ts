import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/flows/admin-client';

export async function POST() {
  try {
    const ctx = await requireRole('admin');
    const now = new Date().toISOString();
    const { error, count } = await supabaseAdmin()
      .from('ai_response_cache')
      .delete({ count: 'exact' })
      .eq('account_id', ctx.account.id)
      .lt('expires_at', now);
    if (error) throw error;
    return NextResponse.json({ data: { deleted: count ?? 0 } });
  } catch (err) { return toErrorResponse(err); }
}
