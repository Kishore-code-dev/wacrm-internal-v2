import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import { evaluateLeadScore, isValidLeadStage } from '@/lib/workforce/scoring';
import { recordAuditLog } from '@/lib/audit';
import type { LeadScoringRule } from '@/types';

export async function GET(request: Request) {
  try {
    const ctx = await requireRole('viewer');
    const url = new URL(request.url);
    const stage = url.searchParams.get('stage');
    const source = url.searchParams.get('source');
    const sourcePlatform = url.searchParams.get('source_platform');
    const assignedTo = url.searchParams.get('assigned_to');
    const contactId = url.searchParams.get('contact_id');
    const search = (url.searchParams.get('search') ?? '').trim().toLowerCase();

    const db = supabaseAdmin();
    const { data, error } = await db
      .from('leads')
      .select('*, contact:contacts(id, name, phone, email, primary_channel)')
      .eq('account_id', ctx.account.id)
      .order('updated_at', { ascending: false })
      .limit(200);
    if (error) throw error;

    let rows = data ?? [];
    if (contactId) {
      rows = rows.filter((r) => r.contact_id === contactId);
    }
    if (stage && stage !== 'all') {
      rows = rows.filter((r) => r.stage === stage);
    }
    if (source && source !== 'all') {
      rows = rows.filter((r) => r.source === source);
    }
    if (sourcePlatform && sourcePlatform !== 'all') {
      rows = rows.filter(
        (r) => (r.source_platform || r.source) === sourcePlatform,
      );
    }
    if (assignedTo === 'unassigned') {
      rows = rows.filter((r) => !r.assigned_to);
    } else if (assignedTo && assignedTo !== 'all') {
      rows = rows.filter((r) => r.assigned_to === assignedTo);
    }
    if (search) {
      rows = rows.filter((r) => {
        const hay = `${r.name ?? ''} ${r.company ?? ''} ${r.email ?? ''} ${r.phone ?? ''} ${r.industry ?? ''}`.toLowerCase();
        return hay.includes(search);
      });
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
    const db = supabaseAdmin();

    // Support CSV batch import (`leads: [...]`) or single lead creation
    const batch = Array.isArray(body?.leads) ? body.leads : [body];
    if (batch.length === 0) {
      return NextResponse.json({ error: 'Lead payload is required' }, { status: 400 });
    }

    const { data: rules } = await db
      .from('lead_scoring_rules')
      .select('*')
      .eq('account_id', ctx.account.id);

    const activeRules = (rules ?? []) as LeadScoringRule[];
    const created: unknown[] = [];

    for (const item of batch) {
      const name = typeof item?.name === 'string' ? item.name.trim() : '';
      if (!name) continue;
      const stage = isValidLeadStage(item?.stage) ? item.stage : 'new';
      const candidate = {
        name,
        company: typeof item?.company === 'string' ? item.company.trim() || null : null,
        role_title: typeof item?.role_title === 'string' ? item.role_title.trim() || null : null,
        email: typeof item?.email === 'string' ? item.email.trim() || null : null,
        phone: typeof item?.phone === 'string' ? item.phone.trim() || null : null,
        industry: typeof item?.industry === 'string' ? item.industry.trim() || null : null,
        location: typeof item?.location === 'string' ? item.location.trim() || null : null,
        source: typeof item?.source === 'string' && item.source.trim() ? item.source.trim() : 'manual',
        source_platform:
          typeof item?.source_platform === 'string' && item.source_platform.trim()
            ? item.source_platform.trim()
            : typeof item?.source === 'string' && item.source.trim()
              ? item.source.trim()
              : 'manual',
        connected_account_id:
          typeof item?.connected_account_id === 'string' ? item.connected_account_id : null,
        enquiry_details:
          item?.enquiry_details && typeof item.enquiry_details === 'object'
            ? item.enquiry_details
            : {},
        external_event_id:
          typeof item?.external_event_id === 'string' ? item.external_event_id : null,
        stage,
        notes: typeof item?.notes === 'string' ? item.notes.trim() || null : null,
        tags: Array.isArray(item?.tags) ? item.tags.map(String) : [],
      };

      const evalResult = evaluateLeadScore(candidate, activeRules);
      const { data, error } = await db
        .from('leads')
        .insert({
          account_id: ctx.account.id,
          user_id: ctx.userId,
          contact_id: typeof item?.contact_id === 'string' ? item.contact_id : null,
          conversation_id: typeof item?.conversation_id === 'string' ? item.conversation_id : null,
          ...candidate,
          score: Number.isFinite(Number(item?.score)) ? Number(item.score) : evalResult.score,
          score_reasons: evalResult.reasons,
          assigned_to: typeof item?.assigned_to === 'string' && item.assigned_to ? item.assigned_to : null,
          ai_generated: false,
        })
        .select('*')
        .single();
      if (error) throw error;
      created.push(data);
    }

    if (created.length === 0) {
      return NextResponse.json({ error: 'Lead name is required' }, { status: 400 });
    }

    await recordAuditLog(db, {
      accountId: ctx.account.id,
      actorUserId: ctx.userId,
      actorRole: ctx.role,
      action: created.length > 1 ? 'leads.imported' : 'lead.created',
      entityType: 'lead',
      entityId: created.length === 1 ? String((created[0] as { id: string }).id) : null,
      summary:
        created.length > 1
          ? `Imported ${created.length} leads`
          : `Created lead "${(created[0] as { name: string }).name}"`,
    });

    return NextResponse.json(
      created.length === 1 ? { data: created[0] } : { data: created, count: created.length },
      { status: 201 },
    );
  } catch (err) {
    return toErrorResponse(err);
  }
}
