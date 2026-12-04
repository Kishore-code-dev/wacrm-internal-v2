import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import {
  ensureSqlSchema,
  getSqlDialect,
  getSqlPool,
  isSqlEnabled,
  sqlDatetime,
  type SqlRow,
} from '@/lib/sql/driver';
import { getSaasPlan, getStripePriceId, isPlanId } from '@/lib/saas/plans';
import { getStripeClient, isStripeConfigured, resolveAppOrigin } from '@/lib/saas/stripe';

export async function POST(request: Request) {
  try {
    const ctx = await requireRole('admin');
    if (!isSqlEnabled()) {
      return NextResponse.json(
        { error: 'Billing checkout requires an active SQL database.' },
        { status: 400 },
      );
    }
    if (!isStripeConfigured()) {
      return NextResponse.json(
        { error: 'Stripe is not configured yet. Set STRIPE_SECRET_KEY and price IDs in your environment.' },
        { status: 503 },
      );
    }

    const body = (await request.json().catch(() => null)) as { planId?: unknown } | null;
    if (!isPlanId(body?.planId)) {
      return NextResponse.json({ error: 'Invalid planId.' }, { status: 400 });
    }

    const plan = getSaasPlan(body.planId);
    const priceId = getStripePriceId(plan.id);
    if (!priceId) {
      return NextResponse.json(
        { error: `Missing ${plan.stripePriceEnvKey} environment variable for the ${plan.name} plan.` },
        { status: 503 },
      );
    }

    await ensureSqlSchema();
    const pool = getSqlPool();
    const stripe = getStripeClient();

    const [subRows] = await pool.query<SqlRow>(
      `SELECT stripe_customer_id FROM saas_subscriptions WHERE account_id = ? LIMIT 1`,
      [ctx.accountId],
    );
    let customerId = subRows[0]?.stripe_customer_id
      ? String(subRows[0].stripe_customer_id)
      : null;

    if (!customerId) {
      const userSql =
        getSqlDialect() === 'postgres'
          ? `SELECT email FROM users WHERE uid = ? LIMIT 1`
          : `SELECT email FROM auth_users WHERE id = ? LIMIT 1`;
      const [userRows] = await pool.query<SqlRow>(userSql, [ctx.userId]);
      const email = userRows[0]?.email ? String(userRows[0].email) : undefined;
      const customer = await stripe.customers.create({
        name: ctx.account.name,
        email,
        metadata: {
          account_id: ctx.accountId,
          user_id: ctx.userId,
        },
      });
      customerId = customer.id;
      await pool.query(
        `UPDATE saas_subscriptions SET stripe_customer_id = ?, updated_at = ? WHERE account_id = ?`,
        [customerId, sqlDatetime(), ctx.accountId],
      );
    }

    const origin = resolveAppOrigin(request);
    const session = await stripe.checkout.sessions.create({
      mode: 'subscription',
      customer: customerId,
      line_items: [{ price: priceId, quantity: 1 }],
      allow_promotion_codes: true,
      client_reference_id: ctx.accountId,
      metadata: {
        account_id: ctx.accountId,
        plan_id: plan.id,
      },
      subscription_data: {
        metadata: {
          account_id: ctx.accountId,
          plan_id: plan.id,
        },
      },
      success_url: `${origin}/billing?checkout=success`,
      cancel_url: `${origin}/billing?checkout=canceled`,
    });

    return NextResponse.json({ url: session.url });
  } catch (err) {
    return toErrorResponse(err);
  }
}
