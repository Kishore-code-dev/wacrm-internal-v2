import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import {
  computeProductAvailability,
  matchRequirementsToProduct,
} from '@/lib/requirements/matcher';
import { recordAuditLog } from '@/lib/audit';
import type { CustomerRequirement, Product, RecoveryOpportunity } from '@/types';

export async function GET(request: Request) {
  try {
    const ctx = await requireRole('viewer');
    const url = new URL(request.url);
    const status = url.searchParams.get('status') || 'all';
    const matchType = url.searchParams.get('match_type') || 'all';
    const search = (url.searchParams.get('search') ?? '').trim().toLowerCase();
    const rawDays = Number(url.searchParams.get('days'));
    const cutoffMs = Number.isFinite(rawDays) && rawDays > 0 ? Date.now() - rawDays * 86_400_000 : null;

    const db = supabaseAdmin();
    const { data, error } = await db
      .from('recovery_opportunities')
      .select('*, contact:contacts(*), requirement:customer_requirements(*), product:products(*)')
      .eq('account_id', ctx.account.id)
      .order('updated_at', { ascending: false });

    if (error) throw error;

    const allRows = ((data ?? []) as RecoveryOpportunity[]).filter((r) => {
      if (cutoffMs === null) return true;
      const ms = Date.parse(r.updated_at || r.created_at || '');
      return Number.isFinite(ms) && ms >= cutoffMs;
    });

    let rows = allRows;
    // Re-attach live product availability counts for real-time accuracy
    rows = rows.map((opp) => {
      if (!opp.product) return opp;
      const liveAvail = computeProductAvailability(opp.product);
      return {
        ...opp,
        inventory_available_qty: liveAvail.availableQty,
      };
    });

    if (status !== 'all') {
      rows = rows.filter((r) => r.status === status);
    }
    if (matchType !== 'all') {
      rows = rows.filter((r) => r.match_type === matchType);
    }
    if (search) {
      rows = rows.filter((r) => {
        const hay = `${r.match_reason} ${r.contact?.name ?? ''} ${r.product?.name ?? ''} ${r.requirement?.title ?? ''}`.toLowerCase();
        return hay.includes(search);
      });
    }

    const summary = {
      total: allRows.length,
      ready: allRows.filter((o) => o.status === 'ready_to_contact' || o.status === 'pending_verification').length,
      approved: allRows.filter((o) => o.status === 'approved').length,
      contacted: allRows.filter((o) => o.status === 'contacted').length,
      converted: allRows.filter((o) => o.status === 'converted').length,
      recoverableValueUsd: allRows
        .filter((o) => !['converted', 'rejected', 'lost', 'expired'].includes(o.status))
        .reduce((s, o) => s + Number(o.estimated_value_usd ?? 0), 0),
      recoveredValueUsd: allRows
        .filter((o) => o.status === 'converted')
        .reduce((s, o) => s + Number(o.estimated_value_usd ?? 0), 0),
    };

    return NextResponse.json({ data: rows, summary });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST() {
  try {
    const ctx = await requireRole('agent');
    const db = supabaseAdmin();
    const now = new Date().toISOString();

    const [productsRes, reqsRes, oppsRes] = await Promise.all([
      db.from('products').select('*').eq('account_id', ctx.account.id),
      db
        .from('customer_requirements')
        .select('*, contact:contacts(*)')
        .eq('account_id', ctx.account.id),
      db.from('recovery_opportunities').select('*').eq('account_id', ctx.account.id),
    ]);

    const products = (productsRes.data ?? []) as Product[];
    const requirements = (reqsRes.data ?? []) as CustomerRequirement[];
    let existingOpps = (oppsRes.data ?? []) as RecoveryOpportunity[];
    const createdAll: RecoveryOpportunity[] = [];

    for (const prod of products) {
      const avail = computeProductAvailability(prod);
      if (avail.availableQty <= 0) continue;

      const batch = matchRequirementsToProduct({
        product: prod,
        requirements,
        existingOpportunities: existingOpps,
        triggerEvent: 'manual_revalidation',
        nowIso: now,
      });

      if (batch.length > 0) {
        const { data: inserted } = await db
          .from('recovery_opportunities')
          .insert(batch)
          .select('*, contact:contacts(*), requirement:customer_requirements(*), product:products(*)');
        const added = (inserted ?? []) as RecoveryOpportunity[];
        createdAll.push(...added);
        existingOpps = [...existingOpps, ...added];

        for (const opp of added) {
          await db
            .from('customer_requirements')
            .update({ status: 'matching_opportunity_found' })
            .eq('id', opp.requirement_id)
            .eq('account_id', ctx.account.id);
        }
      }
    }

    await recordAuditLog(db, {
      accountId: ctx.account.id,
      actorUserId: ctx.userId,
      actorRole: ctx.role,
      action: 'recovery.revalidated',
      entityType: 'recovery_opportunity',
      summary: `Revalidated inventory against open requirements; surfaced ${createdAll.length} new recovery opportunit${createdAll.length === 1 ? 'y' : 'ies'}.`,
    });

    return NextResponse.json({
      createdCount: createdAll.length,
      data: createdAll,
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
