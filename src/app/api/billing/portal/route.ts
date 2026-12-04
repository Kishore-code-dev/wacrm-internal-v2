import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import {
  ensureSqlSchema,
  getSqlPool,
  isSqlEnabled,
  type SqlRow,
} from '@/lib/sql/driver';
import { getStripeClient, isStripeConfigured, resolveAppOrigin } from '@/lib/saas/stripe';

export async function POST(request: Request) {
  try {
    const ctx = await requireRole('admin');
    if (!isSqlEnabled()) {
      return NextResponse.json(
        { error: 'Billing portal requires an active SQL database.' },
        { status: 400 },
      );
    }
    if (!isStripeConfigured()) {
      return NextResponse.json(
        { error: 'Stripe is not configured yet.' },
        { status: 503 },
      );
    }

    await ensureSqlSchema();
    const pool = getSqlPool();
    const [rows] = await pool.query<SqlRow>(
      `SELECT stripe_customer_id FROM saas_subscriptions WHERE account_id = ? LIMIT 1`,
      [ctx.accountId],
    );
    const customerId = rows[0]?.stripe_customer_id
      ? String(rows[0].stripe_customer_id)
      : null;

    if (!customerId) {
      return NextResponse.json(
        { error: 'No active Stripe billing profile exists for this workspace yet.' },
        { status: 400 },
      );
    }

    const stripe = getStripeClient();
    const origin = resolveAppOrigin(request);
    const portal = await stripe.billingPortal.sessions.create({
      customer: customerId,
      return_url: `${origin}/billing`,
    });

    return NextResponse.json({ url: portal.url });
  } catch (err) {
    return toErrorResponse(err);
  }
}
