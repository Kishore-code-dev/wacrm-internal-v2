import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import { recordAuditLog } from '@/lib/audit';

function hasExternalDiscoveryKey(): boolean {
  const key =
    process.env.APOLLO_API_KEY?.trim() ||
    process.env.CLEARBIT_API_KEY?.trim() ||
    process.env.LEAD_DISCOVERY_API_KEY?.trim();
  return Boolean(key && !/^(dummy|placeholder|your[-_]|example)/i.test(key));
}

export async function GET() {
  try {
    const ctx = await requireRole('viewer');
    const { data, error } = await supabaseAdmin()
      .from('lead_discovery_jobs')
      .select('*')
      .eq('account_id', ctx.account.id)
      .order('created_at', { ascending: false });
    if (error) throw error;
    return NextResponse.json({
      data: data ?? [],
      providerConfigured: hasExternalDiscoveryKey(),
    });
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
      return NextResponse.json({ error: 'Discovery job name is required' }, { status: 400 });
    }

    const providerConfigured = hasExternalDiscoveryKey();
    const notice = providerConfigured
      ? 'Discovery criteria queued for external B2B enrichment run.'
      : 'External B2B enrichment provider API key is not configured (APOLLO_API_KEY / CLEARBIT_API_KEY). Saved ICP job in paused state — configure an enrichment key or import CSV leads directly.';

    const db = supabaseAdmin();
    const { data, error } = await db
      .from('lead_discovery_jobs')
      .insert({
        account_id: ctx.account.id,
        created_by: ctx.userId,
        name,
        industry: typeof body?.industry === 'string' ? body.industry.trim() || null : null,
        company_size: typeof body?.company_size === 'string' ? body.company_size.trim() || null : null,
        location: typeof body?.location === 'string' ? body.location.trim() || null : null,
        keywords: Array.isArray(body?.keywords)
          ? body.keywords.map(String).filter(Boolean)
          : typeof body?.keywords === 'string'
            ? body.keywords.split(',').map((s: string) => s.trim()).filter(Boolean)
            : [],
        source_provider: 'external_b2b_enrichment',
        status: providerConfigured ? 'running' : 'paused',
        discovered_count: 0,
        qualified_count: 0,
        provider_configured: providerConfigured,
        notice,
      })
      .select('*')
      .single();
    if (error) throw error;

    await recordAuditLog(db, {
      accountId: ctx.account.id,
      actorUserId: ctx.userId,
      actorRole: ctx.role,
      action: 'lead_discovery.created',
      entityType: 'lead_discovery_job',
      entityId: String(data.id),
      summary: `Created lead discovery criteria "${name}" (${providerConfigured ? 'running' : 'paused - missing provider key'})`,
    });

    return NextResponse.json({ data, providerConfigured }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
