import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import { recordAuditLog } from '@/lib/audit';

export async function GET(request: Request) {
  try {
    const ctx = await requireRole('viewer');
    const url = new URL(request.url);
    const search = url.searchParams.get('q')?.trim().toLowerCase() ?? '';
    const health = url.searchParams.get('health')?.trim() ?? 'all';
    const db = supabaseAdmin();
    const accountId = ctx.account.id;

    const [compRes, reqRes, oppRes, asRes, dealsRes] = await Promise.all([
      db.from('companies').select('*').eq('account_id', accountId).order('updated_at', { ascending: false }),
      db.from('customer_requirements').select('*').eq('account_id', accountId),
      db.from('recovery_opportunities').select('*').eq('account_id', accountId),
      db.from('after_sales_records').select('*').eq('account_id', accountId),
      db.from('deals').select('*').eq('account_id', accountId),
    ]);

    if (compRes.error) throw compRes.error;
    const reqs = reqRes.data ?? [];
    const opps = oppRes.data ?? [];
    const afterSales = asRes.data ?? [];
    const deals = dealsRes.data ?? [];

    let companies = (compRes.data ?? []).map((comp) => {
      const links = Array.isArray(comp.contacts_links) ? comp.contacts_links : [];
      const contactIds = new Set(links.map((l: { contact_id?: string }) => String(l.contact_id ?? '')));
      const compReqs = reqs.filter((r) => r.company_id === comp.id || contactIds.has(String(r.contact_id ?? '')));
      const compOpps = opps.filter((o) => o.company_id === comp.id || contactIds.has(String(o.contact_id ?? '')));
      const compAs = afterSales.filter((a) => a.company_id === comp.id || contactIds.has(String(a.contact_id ?? '')));
      const compDeals = deals.filter((d) => contactIds.has(String(d.contact_id ?? '')));
      const purchaseTotalUsd = compDeals
        .filter((d) => d.status === 'won')
        .reduce((s, d) => s + Number(d.value ?? 0), 0);

      return {
        ...comp,
        metrics: {
          contactsCount: links.length,
          decisionMakersCount: links.filter((l: { is_decision_maker?: boolean }) => Boolean(l.is_decision_maker)).length,
          openRequirementsCount: compReqs.filter((r) => !['converted', 'lost', 'cancelled', 'expired'].includes(String(r.status))).length,
          recoveryOpportunitiesCount: compOpps.filter((o) => !['converted', 'lost', 'rejected', 'expired'].includes(String(o.status))).length,
          openServiceTicketsCount: compAs.filter((a) => ['open', 'in_progress', 'churn_risk'].includes(String(a.status))).length,
          wonRevenueUsd: purchaseTotalUsd,
        },
      };
    });

    if (health !== 'all') {
      companies = companies.filter((c) => c.relationship_health === health);
    }
    if (search) {
      companies = companies.filter((c) =>
        `${c.name} ${c.industry ?? ''} ${c.location ?? ''} ${c.email ?? ''}`.toLowerCase().includes(search),
      );
    }

    return NextResponse.json({ data: companies });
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
      return NextResponse.json({ error: 'Company name is required' }, { status: 400 });
    }

    const db = supabaseAdmin();
    const { data, error } = await db
      .from('companies')
      .insert({
        account_id: ctx.account.id,
        name,
        industry: typeof body?.industry === 'string' ? body.industry.trim() : null,
        website: typeof body?.website === 'string' ? body.website.trim() : null,
        phone: typeof body?.phone === 'string' ? body.phone.trim() : null,
        email: typeof body?.email === 'string' ? body.email.trim() : null,
        location: typeof body?.location === 'string' ? body.location.trim() : null,
        employee_band: typeof body?.employee_band === 'string' ? body.employee_band.trim() : null,
        annual_revenue_usd: Number.isFinite(Number(body?.annual_revenue_usd)) ? Number(body.annual_revenue_usd) : 0,
        owner_user_id: ctx.userId,
        relationship_health: body?.relationship_health || 'healthy',
        contacts_links: Array.isArray(body?.contacts_links) ? body.contacts_links : [],
        contracts: Array.isArray(body?.contracts) ? body.contracts : [],
        notes: typeof body?.notes === 'string' ? body.notes.trim() : null,
      })
      .select('*')
      .single();

    if (error) throw error;

    await recordAuditLog(db, {
      accountId: ctx.account.id,
      actorUserId: ctx.userId,
      actorRole: ctx.role,
      action: 'company.created',
      entityType: 'company',
      entityId: String(data.id),
      summary: `Created company "${name}"`,
    });

    return NextResponse.json({ data }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
