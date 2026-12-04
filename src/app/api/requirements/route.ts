import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import {
  findDuplicateRequirement,
  isValidRequirementStatus,
} from '@/lib/requirements/matcher';
import { recordAuditLog } from '@/lib/audit';
import type { CustomerRequirement } from '@/types';

export async function GET(request: Request) {
  try {
    const ctx = await requireRole('viewer');
    const url = new URL(request.url);
    const status = url.searchParams.get('status')?.trim() ?? 'all';
    const source = url.searchParams.get('source')?.trim() ?? 'all';
    const contactId = url.searchParams.get('contact_id')?.trim() ?? '';
    const companyId = url.searchParams.get('company_id')?.trim() ?? '';
    const q = url.searchParams.get('q')?.trim().toLowerCase() ?? '';
    const rawDays = Number(url.searchParams.get('days'));
    const cutoffMs = Number.isFinite(rawDays) && rawDays > 0 ? Date.now() - rawDays * 86_400_000 : null;

    const db = supabaseAdmin();
    let query = db
      .from('customer_requirements')
      .select('*, contact:contacts(*), company:companies(*), product:products(*)')
      .eq('account_id', ctx.account.id)
      .order('updated_at', { ascending: false });

    if (contactId) query = query.eq('contact_id', contactId);
    if (companyId) query = query.eq('company_id', companyId);

    const { data, error } = await query;
    if (error) throw error;

    let rows = (data ?? []) as CustomerRequirement[];
    if (cutoffMs !== null) {
      rows = rows.filter((r) => {
        const ms = Date.parse(r.updated_at || r.created_at || '');
        return Number.isFinite(ms) && ms >= cutoffMs;
      });
    }
    if (status !== 'all') {
      rows = rows.filter((r) => r.status === status);
    }
    if (source !== 'all') {
      rows = rows.filter((r) => r.memory_source === source);
    }
    if (q) {
      rows = rows.filter((r) =>
        `${r.title} ${r.product_category} ${r.contact?.name ?? ''} ${r.company?.name ?? ''} ${r.source_quote ?? ''}`
          .toLowerCase()
          .includes(q),
      );
    }

    return NextResponse.json({ data: rows });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(request: Request) {
  try {
    const ctx = await requireRole('agent');
    const body = await request.json().catch(() => null);

    const contactId = typeof body?.contact_id === 'string' ? body.contact_id.trim() : '';
    const title = typeof body?.title === 'string' ? body.title.trim() : '';
    if (!contactId || !title) {
      return NextResponse.json(
        { error: 'Contact and requirement title are required' },
        { status: 400 },
      );
    }

    const db = supabaseAdmin();
    const { data: existingReqs } = await db
      .from('customer_requirements')
      .select('*')
      .eq('account_id', ctx.account.id)
      .eq('contact_id', contactId);

    const duplicate = findDuplicateRequirement(
      (existingReqs ?? []) as CustomerRequirement[],
      {
        contact_id: contactId,
        product_id: typeof body?.product_id === 'string' ? body.product_id : null,
        title,
      },
    );

    if (duplicate && !body?.allow_duplicate) {
      return NextResponse.json(
        {
          error: `An active requirement "${duplicate.title}" (${duplicate.status.replace(/_/g, ' ')}) already exists for this customer.`,
          duplicateId: duplicate.id,
        },
        { status: 409 },
      );
    }

    const status = isValidRequirementStatus(body?.status) ? body.status : 'waiting_for_stock';
    const now = new Date().toISOString();
    const memorySource = body?.memory_source || 'employee_verified';

    const { data, error } = await db
      .from('customer_requirements')
      .insert({
        account_id: ctx.account.id,
        contact_id: contactId,
        company_id: typeof body?.company_id === 'string' && body.company_id ? body.company_id : null,
        conversation_id: typeof body?.conversation_id === 'string' && body.conversation_id ? body.conversation_id : null,
        channel: body?.channel || 'whatsapp',
        product_id: typeof body?.product_id === 'string' && body.product_id ? body.product_id : null,
        product_category: typeof body?.product_category === 'string' && body.product_category.trim() ? body.product_category.trim() : 'General',
        title,
        requested_specs: body?.requested_specs && typeof body.requested_specs === 'object' ? body.requested_specs : {},
        quantity: Math.max(1, Math.floor(Number(body?.quantity ?? 1))),
        max_budget_usd: body?.max_budget_usd !== undefined && body?.max_budget_usd !== null && body?.max_budget_usd !== '' ? Math.max(0, Number(body.max_budget_usd)) : null,
        urgency: body?.urgency || 'high',
        desired_by: body?.desired_by || null,
        expires_at: body?.expires_at || new Date(Date.now() + 30 * 86_400_000).toISOString(),
        status,
        reason_unavailable: typeof body?.reason_unavailable === 'string' ? body.reason_unavailable.trim() : null,
        memory_source: memorySource,
        confidence: memorySource === 'customer_stated' || memorySource === 'employee_verified' ? 1 : Number(body?.confidence ?? 0.75),
        source_quote: typeof body?.source_quote === 'string' ? body.source_quote.trim() : null,
        verified_by: memorySource === 'employee_verified' || memorySource === 'customer_stated' ? ctx.userId : null,
        verified_at: memorySource === 'employee_verified' || memorySource === 'customer_stated' ? now : null,
        assigned_to: body?.assigned_to || ctx.userId,
        audit_history: [
          {
            id: `raud-${Date.now()}`,
            action: 'created',
            actor_user_id: ctx.userId,
            actor_name: 'CRM Member',
            previous_value: null,
            new_value: `${status} (${memorySource})`,
            note: typeof body?.reason_unavailable === 'string' ? body.reason_unavailable.trim() : 'Requirement recorded',
            created_at: now,
          },
        ],
      })
      .select('*, contact:contacts(*), company:companies(*), product:products(*)')
      .single();

    if (error) throw error;

    await recordAuditLog(db, {
      accountId: ctx.account.id,
      actorUserId: ctx.userId,
      actorRole: ctx.role,
      action: 'requirement.created',
      entityType: 'customer_requirement',
      entityId: String(data.id),
      summary: `Captured requirement "${title}" (${status})`,
    });

    return NextResponse.json({ data }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
