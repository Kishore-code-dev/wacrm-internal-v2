import { NextResponse } from 'next/server';
import { getCurrentAccount, toErrorResponse } from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import { findDuplicatePairs } from '@/lib/contacts/identity';
import type { Contact } from '@/types';

export async function GET() {
  try {
    const ctx = await getCurrentAccount();
    const db = supabaseAdmin();
    const [contactsRes, historyRes] = await Promise.all([
      db
        .from('contacts')
        .select('*')
        .eq('account_id', ctx.account.id)
        .is('archived_at', null)
        .order('created_at', { ascending: true }),
      db
        .from('contact_merge_history')
        .select('*')
        .eq('account_id', ctx.account.id)
        .order('created_at', { ascending: false })
        .limit(25),
    ]);

    if (contactsRes.error) throw contactsRes.error;
    const contacts = (contactsRes.data ?? []) as Contact[];
    const duplicates = findDuplicatePairs(contacts);

    return NextResponse.json({
      duplicates,
      history: historyRes.data ?? [],
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
