import { NextResponse } from 'next/server';
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/flows/admin-client';

export async function GET() {
  try {
    const ctx = await getCurrentAccount();
    const { data, error } = await supabaseAdmin()
      .from('campaigns')
      .select('*')
      .eq('account_id', ctx.account.id)
      .order('created_at', { ascending: false })
      .limit(50);
    if (error) throw error;
    return NextResponse.json({ data: data ?? [] });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(request: Request) {
  try {
    const ctx = await requireRole('agent');
    const body = await request.json().catch(() => null);
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    if (!name) {
      return NextResponse.json({ error: 'Campaign name is required' }, { status: 400 });
    }
    const channel =
      body?.channel === 'whatsapp' || body?.channel === 'instagram' || body?.channel === 'facebook'
        ? body.channel
        : 'whatsapp';

    const { data, error } = await supabaseAdmin()
      .from('campaigns')
      .insert({
        account_id: ctx.account.id,
        name,
        channel,
        status: typeof body?.status === 'string' ? body.status : 'draft',
        budget_usd: Number.isFinite(Number(body?.budget_usd)) ? Number(body.budget_usd) : 0,
        spent_usd: 0,
        leads_count: 0,
      })
      .select('*')
      .single();
    if (error) throw error;
    return NextResponse.json({ data }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
