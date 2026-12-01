import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import { recordAuditLog } from '@/lib/audit';

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const ctx = await requireRole('viewer');
    const { id } = await context.params;
    const db = supabaseAdmin();

    const { data: comp, error } = await db
      .from('companies')
      .select('*')
      .eq('id', id)
      .eq('account_id', ctx.account.id)
      .maybeSingle();

    if (error) throw error;
    if (!comp) return NextResponse.json({ error: 'Company not found' }, { status: 404 });

    const links = Array.isArray(comp.contacts_links) ? comp.contacts_links : [];
    const contactIds = new Set(links.map((l: { contact_id?: string }) => String(l.contact_id ?? '')));

    const [reqsRes, oppsRes, asRes, dealsRes, tasksRes] = await Promise.all([
      db.from('customer_requirements').select('*').eq('account_id', ctx.account.id),
      db.from('recovery_opportunities').select('*').eq('account_id', ctx.account.id),
      db.from('after_sales_records').select('*').eq('account_id', ctx.account.id),
      db.from('deals').select('*').eq('account_id', ctx.account.id),
      db.from('tasks').select('*').eq('account_id', ctx.account.id),
    ]);

    return NextResponse.json({
      data: {
        ...comp,
        requirements: (reqsRes.data ?? []).filter((r) => r.company_id === id || contactIds.has(String(r.contact_id ?? ''))),
        opportunities: (oppsRes.data ?? []).filter((o) => o.company_id === id || contactIds.has(String(o.contact_id ?? ''))),
        afterSales: (asRes.data ?? []).filter((a) => a.company_id === id || contactIds.has(String(a.contact_id ?? ''))),
        deals: (dealsRes.data ?? []).filter((d) => contactIds.has(String(d.contact_id ?? ''))),
        tasks: (tasksRes.data ?? []).filter((t) => t.company_id === id || contactIds.has(String(t.contact_id ?? ''))),
      },
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const ctx = await requireRole('agent');
    const { id } = await context.params;
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid payload' }, { status: 400 });
    }

    const db = supabaseAdmin();
    const { data: existing, error: fetchErr } = await db
      .from('companies')
      .select('*')
      .eq('id', id)
      .eq('account_id', ctx.account.id)
      .maybeSingle();

    if (fetchErr) throw fetchErr;
    if (!existing) return NextResponse.json({ error: 'Company not found' }, { status: 404 });

    const updates: Record<string, unknown> = {};
    for (const key of [
      'name',
      'industry',
      'website',
      'phone',
      'email',
      'location',
      'employee_band',
      'annual_revenue_usd',
      'relationship_health',
      'owner_user_id',
      'notes',
    ]) {
      if (key in body) updates[key] = body[key];
    }

    if (body.add_contact_link && typeof body.add_contact_link === 'object') {
      const curLinks = Array.isArray(existing.contacts_links) ? [...existing.contacts_links] : [];
      const link = body.add_contact_link as Record<string, unknown>;
      const cid = String(link.contact_id ?? '').trim();
      if (!cid || !String(link.name ?? '').trim()) {
        return NextResponse.json({ error: 'Contact ID and name are required' }, { status: 400 });
      }
      const nextIdx = curLinks.findIndex((l) => l.contact_id === cid);
      const normalizedLink = {
        contact_id: cid,
        name: String(link.name).trim(),
        email: typeof link.email === 'string' ? link.email.trim() : null,
        phone: typeof link.phone === 'string' ? link.phone.trim() : null,
        role: typeof link.role === 'string' && link.role.trim() ? link.role.trim() : 'Stakeholder',
        department: typeof link.department === 'string' ? link.department.trim() : null,
        designation: typeof link.designation === 'string' ? link.designation.trim() : null,
        is_decision_maker: Boolean(link.is_decision_maker),
      };
      if (nextIdx >= 0) curLinks[nextIdx] = normalizedLink;
      else curLinks.push(normalizedLink);
      updates.contacts_links = curLinks;
    }

    if (typeof body.remove_contact_id === 'string') {
      const curLinks = Array.isArray(existing.contacts_links) ? existing.contacts_links : [];
      updates.contacts_links = curLinks.filter(
        (l: { contact_id?: string }) => l.contact_id !== body.remove_contact_id,
      );
    }

    if (body.add_contract && typeof body.add_contract === 'object') {
      const curContracts = Array.isArray(existing.contracts) ? [...existing.contracts] : [];
      const ctr = body.add_contract as Record<string, unknown>;
      if (!String(ctr.title ?? '').trim()) {
        return NextResponse.json({ error: 'Contract title is required' }, { status: 400 });
      }
      curContracts.push({
        id: `ctr-${Date.now()}`,
        title: String(ctr.title).trim(),
        value_usd: Math.max(0, Number(ctr.value_usd ?? 0)),
        status: ctr.status || 'active',
        start_date: ctr.start_date || new Date().toISOString().slice(0, 10),
        end_date: ctr.end_date || null,
      });
      updates.contracts = curContracts;
    }

    const { data, error } = await db
      .from('companies')
      .update(updates)
      .eq('id', id)
      .eq('account_id', ctx.account.id)
      .select('*')
      .single();

    if (error) throw error;

    await recordAuditLog(db, {
      accountId: ctx.account.id,
      actorUserId: ctx.userId,
      actorRole: ctx.role,
      action: 'company.updated',
      entityType: 'company',
      entityId: id,
      summary: `Updated company "${data.name}"`,
    });

    return NextResponse.json({ data });
  } catch (err) {
    return toErrorResponse(err);
  }
}
