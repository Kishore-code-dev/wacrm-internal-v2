import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/flows/admin-client';

export async function GET(request: Request) {
  try {
    const ctx = await requireRole('viewer');
    const url = new URL(request.url);
    const search = (url.searchParams.get('q') ?? '').trim().toLowerCase();
    const db = supabaseAdmin();

    const { data, error } = await db
      .from('contacts')
      .select('*')
      .eq('account_id', ctx.account.id)
      .is('archived_at', null)
      .order('created_at', { ascending: false });

    if (error) throw error;

    let rows = data ?? [];
    if (search) {
      rows = rows.filter((c) => {
        const hay = `${c.name ?? ''} ${c.phone ?? ''} ${c.email ?? ''}`.toLowerCase();
        return hay.includes(search);
      });
    }

    return NextResponse.json({ data: rows });
  } catch (err) {
    return toErrorResponse(err);
  }
}
