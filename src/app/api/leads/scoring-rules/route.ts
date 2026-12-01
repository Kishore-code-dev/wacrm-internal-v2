import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import { evaluateLeadScore } from '@/lib/workforce/scoring';
import { recordAuditLog } from '@/lib/audit';
import type { Lead, LeadScoringRule } from '@/types';

export async function GET() {
  try {
    const ctx = await requireRole('viewer');
    const { data, error } = await supabaseAdmin()
      .from('lead_scoring_rules')
      .select('*')
      .eq('account_id', ctx.account.id)
      .order('created_at', { ascending: true });
    if (error) throw error;
    return NextResponse.json({ data: data ?? [] });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(request: Request) {
  try {
    const ctx = await requireRole('admin');
    const body = await request.json().catch(() => null);
    const db = supabaseAdmin();

    if (body?.action === 'recalculate_all') {
      const [{ data: rules }, { data: leads }] = await Promise.all([
        db.from('lead_scoring_rules').select('*').eq('account_id', ctx.account.id),
        db.from('leads').select('*').eq('account_id', ctx.account.id),
      ]);
      const ruleList = (rules ?? []) as LeadScoringRule[];
      const leadList = (leads ?? []) as Lead[];
      for (const lead of leadList) {
        const res = evaluateLeadScore(lead, ruleList);
        await db
          .from('leads')
          .update({ score: res.score, score_reasons: res.reasons })
          .eq('id', lead.id)
          .eq('account_id', ctx.account.id);
      }
      await recordAuditLog(db, {
        accountId: ctx.account.id,
        actorUserId: ctx.userId,
        actorRole: ctx.role,
        action: 'lead_scoring.recalculated',
        entityType: 'lead_scoring_rule',
        summary: `Recalculated scores for ${leadList.length} leads`,
      });
      return NextResponse.json({ updatedCount: leadList.length });
    }

    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    const field = typeof body?.field === 'string' ? body.field.trim() : '';
    const operator =
      body?.operator === 'contains' ||
      body?.operator === 'equals' ||
      body?.operator === 'gte' ||
      body?.operator === 'exists'
        ? body.operator
        : 'exists';
    const points = Number(body?.points ?? 15);
    if (!name || !field || !Number.isFinite(points)) {
      return NextResponse.json({ error: 'Rule name, field, and points are required' }, { status: 400 });
    }

    const { data, error } = await db
      .from('lead_scoring_rules')
      .insert({
        account_id: ctx.account.id,
        name,
        field,
        operator,
        match_value: typeof body?.match_value === 'string' ? body.match_value.trim() : '',
        points,
        is_active: body?.is_active !== false,
      })
      .select('*')
      .single();
    if (error) throw error;

    return NextResponse.json({ data }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function PATCH(request: Request) {
  try {
    const ctx = await requireRole('admin');
    const body = await request.json().catch(() => null);
    const id = typeof body?.id === 'string' ? body.id : '';
    if (!id) return NextResponse.json({ error: 'Rule id is required' }, { status: 400 });

    const patch: Record<string, unknown> = {};
    if (typeof body.is_active === 'boolean') patch.is_active = body.is_active;
    if (Number.isFinite(Number(body.points))) patch.points = Number(body.points);
    if (typeof body.name === 'string' && body.name.trim()) patch.name = body.name.trim();

    const { data, error } = await supabaseAdmin()
      .from('lead_scoring_rules')
      .update(patch)
      .eq('id', id)
      .eq('account_id', ctx.account.id)
      .select('*')
      .maybeSingle();
    if (error) throw error;
    return NextResponse.json({ data });
  } catch (err) {
    return toErrorResponse(err);
  }
}
