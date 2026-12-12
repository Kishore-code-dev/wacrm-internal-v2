import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import { computeProductAvailability } from '@/lib/requirements/matcher';
import { recordAuditLog } from '@/lib/audit';
import type { Product } from '@/types';

export async function GET(request: Request) {
  try {
    const ctx = await requireRole('viewer');
    const url = new URL(request.url);
    const q = url.searchParams.get('q')?.trim().toLowerCase() ?? '';
    const status = url.searchParams.get('status')?.trim() ?? 'all';
    const category = url.searchParams.get('category')?.trim() ?? 'all';

    const db = supabaseAdmin();
    const { data, error } = await db
      .from('products')
      .select('*')
      .eq('account_id', ctx.account.id)
      .order('updated_at', { ascending: false });

    if (error) throw error;

    let products = ((data ?? []) as Product[]).map((p) => {
      const avail = computeProductAvailability(p);
      return {
        ...p,
        available_qty: avail.availableQty,
        availability_status: avail.status,
      };
    });

    if (status !== 'all') {
      products = products.filter((p) => p.availability_status === status);
    }
    if (category !== 'all') {
      products = products.filter((p) => p.category === category);
    }
    if (q) {
      products = products.filter((p) =>
        `${p.name} ${p.sku} ${p.brand ?? ''} ${p.model ?? ''} ${p.category}`.toLowerCase().includes(q),
      );
    }

    return NextResponse.json({ data: products });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(request: Request) {
  try {
    const ctx = await requireRole('agent');
    const body = await request.json().catch(() => null);
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    const sku = typeof body?.sku === 'string' ? body.sku.trim() : '';
    const category = typeof body?.category === 'string' ? body.category.trim() : 'General';
    if (!name || !sku) {
      return NextResponse.json({ error: 'Product name and SKU are required' }, { status: 400 });
    }

    const stockQty = Math.max(0, Math.floor(Number(body?.stock_qty ?? 0)));
    const reservedQty = Math.max(0, Math.min(stockQty, Math.floor(Number(body?.reserved_qty ?? 0))));
    const priceUsd = Math.max(0, Number(body?.price_usd ?? 0));
    const avail = computeProductAvailability({
      stock_qty: stockQty,
      reserved_qty: reservedQty,
      availability_status: body?.availability_status || 'in_stock',
    });

    const db = supabaseAdmin();
    const { data, error } = await db
      .from('products')
      .insert({
        account_id: ctx.account.id,
        sku,
        name,
        category,
        brand: typeof body?.brand === 'string' ? body.brand.trim() : null,
        model: typeof body?.model === 'string' ? body.model.trim() : null,
        specs: body?.specs && typeof body.specs === 'object' ? body.specs : {},
        keywords: Array.isArray(body?.keywords) ? body.keywords : [],
        price_usd: priceUsd,
        currency:
          typeof body?.currency === 'string' && body.currency.trim()
            ? body.currency.trim()
            : 'INR',
        stock_qty: stockQty,
        reserved_qty: reservedQty,
        available_qty: avail.availableQty,
        supplier_name: typeof body?.supplier_name === 'string' ? body.supplier_name.trim() : null,
        lead_time_days: Number.isFinite(Number(body?.lead_time_days)) ? Number(body.lead_time_days) : null,
        availability_status: avail.status,
        restocked_at: avail.availableQty > 0 ? new Date().toISOString() : null,
      })
      .select('*')
      .single();

    if (error) throw error;

    await recordAuditLog(db, {
      accountId: ctx.account.id,
      actorUserId: ctx.userId,
      actorRole: ctx.role,
      action: 'product.created',
      entityType: 'product',
      entityId: String(data.id),
      summary: `Created product "${name}" (${sku}) with ${stockQty} units`,
    });

    return NextResponse.json({ data }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
