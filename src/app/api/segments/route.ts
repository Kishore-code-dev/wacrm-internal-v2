import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import { recordAuditLog } from '@/lib/audit';

export async function GET() {
  try {
    const ctx = await requireRole('viewer');
    const db = supabaseAdmin();
    const [{ data: segments, error }, { data: contacts }, { data: contactTags }] =
      await Promise.all([
        db
          .from('segments')
          .select('*')
          .eq('account_id', ctx.account.id)
          .order('created_at', { ascending: false }),
        db
          .from('contacts')
          .select('id, name, phone, email, company, primary_channel, archived_at')
          .eq('account_id', ctx.account.id),
        db.from('contact_tags').select('contact_id, tag_id'),
      ]);
    if (error) throw error;

    const activeContacts = (contacts ?? []).filter((c) => !c.archived_at);
    const tagByContact = new Map<string, Set<string>>();
    for (const ct of contactTags ?? []) {
      const cid = String(ct.contact_id);
      if (!tagByContact.has(cid)) tagByContact.set(cid, new Set());
      tagByContact.get(cid)!.add(String(ct.tag_id));
    }

    const hydrated = (segments ?? []).map((seg) => {
      const crit = (seg.criteria ?? {}) as { channel?: string; tagIds?: string[]; search?: string };
      const matched = activeContacts.filter((c) => {
        if (crit.channel && crit.channel !== 'all' && c.primary_channel !== crit.channel) {
          return false;
        }
        if (Array.isArray(crit.tagIds) && crit.tagIds.length > 0) {
          const cTags = tagByContact.get(String(c.id));
          if (!cTags || !crit.tagIds.some((tid) => cTags.has(tid))) return false;
        }
        if (crit.search) {
          const hay = `${c.name ?? ''} ${c.company ?? ''} ${c.email ?? ''} ${c.phone ?? ''}`.toLowerCase();
          if (!hay.includes(crit.search.toLowerCase())) return false;
        }
        return true;
      });
      return {
        ...seg,
        contact_count: matched.length || Number(seg.contact_count ?? 0),
      };
    });

    return NextResponse.json({ data: hydrated });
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
      return NextResponse.json({ error: 'Segment name is required' }, { status: 400 });
    }

    const criteria = body?.criteria && typeof body.criteria === 'object' ? body.criteria : {};
    const { data, error } = await supabaseAdmin()
      .from('segments')
      .insert({
        account_id: ctx.account.id,
        name,
        description: typeof body?.description === 'string' ? body.description.trim() : '',
        criteria,
        contact_count: Number.isFinite(Number(body?.contact_count)) ? Number(body.contact_count) : 0,
        created_by: ctx.userId,
      })
      .select('*')
      .single();
    if (error) throw error;

    await recordAuditLog(supabaseAdmin(), {
      accountId: ctx.account.id,
      actorUserId: ctx.userId,
      actorRole: ctx.role,
      action: 'segment.created',
      entityType: 'segment',
      entityId: String(data.id),
      summary: `Created customer segment "${name}"`,
    });

    return NextResponse.json({ data }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
