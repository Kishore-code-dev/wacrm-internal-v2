import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import type Stripe from 'stripe';
import {
  ensureSqlSchema,
  getSqlDialect,
  getSqlPool,
  sqlBool,
  sqlDatetime,
  type SqlRow,
} from '@/lib/sql/driver';
import { getPlanIdByStripePriceId, getSaasPlan, isPlanId } from '@/lib/saas/plans';
import { getStripeClient } from '@/lib/saas/stripe';
import { invalidateMysqlSessionCacheByAccount } from '@/lib/auth/session';
import { invalidateTenantStatusCache } from '@/lib/saas/quotas';

function toSqlDt(secOrDate: number | Date | null | undefined): Date | string | null {
  if (!secOrDate) return null;
  const d = typeof secOrDate === 'number' ? new Date(secOrDate * 1000) : secOrDate;
  if (Number.isNaN(d.getTime())) return null;
  return sqlDatetime(d);
}

function mapTenantStatus(stripeStatus: string): string {
  switch (stripeStatus) {
    case 'active':
      return 'active';
    case 'trialing':
      return 'trial';
    case 'past_due':
    case 'unpaid':
      return 'past_due';
    case 'canceled':
    case 'incomplete_expired':
      return 'canceled';
    default:
      return 'active';
  }
}

async function resolveAccountIdFromStripe(opts: {
  accountId?: string | null;
  customerId?: string | null;
  subscriptionId?: string | null;
}): Promise<string | null> {
  if (opts.accountId) return opts.accountId;
  const pool = getSqlPool();
  if (opts.subscriptionId) {
    const [r] = await pool.query<SqlRow>(
      `SELECT account_id FROM saas_subscriptions WHERE stripe_subscription_id = ? LIMIT 1`,
      [opts.subscriptionId],
    );
    if (r[0]?.account_id) return String(r[0].account_id);
  }
  if (opts.customerId) {
    const [r] = await pool.query<SqlRow>(
      `SELECT account_id FROM saas_subscriptions WHERE stripe_customer_id = ? LIMIT 1`,
      [opts.customerId],
    );
    if (r[0]?.account_id) return String(r[0].account_id);
  }
  return null;
}

async function syncWorkspaceSubscription(args: {
  accountId: string;
  planId: string;
  status: string;
  customerId?: string | null;
  subscriptionId?: string | null;
  currentPeriodEnd?: Date | string | null;
  trialEndsAt?: Date | string | null;
  cancelAtPeriodEnd?: boolean;
}) {
  const plan = getSaasPlan(args.planId);
  const pool = getSqlPool();
  const dialect = getSqlDialect();
  const nowDt = sqlDatetime();

  const upsertParams = [
    crypto.randomUUID(),
    args.accountId,
    plan.id,
    args.status,
    args.customerId ?? null,
    args.subscriptionId ?? null,
    args.currentPeriodEnd ?? null,
    args.trialEndsAt ?? null,
    sqlBool(Boolean(args.cancelAtPeriodEnd)),
    nowDt,
    nowDt,
  ];

  if (dialect === 'postgres') {
    await pool.query(
      `INSERT INTO saas_subscriptions
       (id, account_id, plan_id, status, stripe_customer_id, stripe_subscription_id, current_period_end, trial_ends_at, cancel_at_period_end, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (account_id) DO UPDATE SET
         plan_id = EXCLUDED.plan_id,
         status = EXCLUDED.status,
         stripe_customer_id = COALESCE(EXCLUDED.stripe_customer_id, saas_subscriptions.stripe_customer_id),
         stripe_subscription_id = COALESCE(EXCLUDED.stripe_subscription_id, saas_subscriptions.stripe_subscription_id),
         current_period_end = COALESCE(EXCLUDED.current_period_end, saas_subscriptions.current_period_end),
         trial_ends_at = COALESCE(EXCLUDED.trial_ends_at, saas_subscriptions.trial_ends_at),
         cancel_at_period_end = EXCLUDED.cancel_at_period_end,
         updated_at = EXCLUDED.updated_at`,
      upsertParams,
    );
  } else {
    await pool.query(
      `INSERT INTO saas_subscriptions
       (id, account_id, plan_id, status, stripe_customer_id, stripe_subscription_id, current_period_end, trial_ends_at, cancel_at_period_end, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         plan_id = VALUES(plan_id),
         status = VALUES(status),
         stripe_customer_id = COALESCE(VALUES(stripe_customer_id), stripe_customer_id),
         stripe_subscription_id = COALESCE(VALUES(stripe_subscription_id), stripe_subscription_id),
         current_period_end = COALESCE(VALUES(current_period_end), current_period_end),
         trial_ends_at = COALESCE(VALUES(trial_ends_at), trial_ends_at),
         cancel_at_period_end = VALUES(cancel_at_period_end),
         updated_at = VALUES(updated_at)`,
      upsertParams,
    );
  }

  await pool.query(
    `UPDATE platform_tenants
     SET plan = ?,
         status = ?,
         seat_limit = ?,
         monthly_broadcast_limit = ?,
         monthly_ai_token_limit = ?,
         trial_ends_at = COALESCE(?, trial_ends_at),
         updated_at = ?
     WHERE account_id = ?`,
    [
      plan.id,
      mapTenantStatus(args.status),
      plan.seatLimit,
      plan.monthlyBroadcastLimit,
      plan.monthlyAiTokenLimit,
      args.trialEndsAt ?? null,
      nowDt,
      args.accountId,
    ],
  );
  invalidateTenantStatusCache(args.accountId);
  invalidateMysqlSessionCacheByAccount(args.accountId);
}

export async function POST(request: Request) {
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  if (!webhookSecret) {
    return NextResponse.json(
      { error: 'STRIPE_WEBHOOK_SECRET is not configured' },
      { status: 500 },
    );
  }

  const signature = request.headers.get('stripe-signature');
  if (!signature) {
    return NextResponse.json({ error: 'Missing stripe-signature header' }, { status: 400 });
  }

  const rawBody = await request.text();
  let event: Stripe.Event;
  try {
    const stripe = getStripeClient();
    event = stripe.webhooks.constructEvent(rawBody, signature, webhookSecret);
  } catch (err) {
    console.error('[Stripe Webhook] Signature verification failed:', err);
    return NextResponse.json({ error: 'Invalid Stripe webhook signature' }, { status: 400 });
  }

  await ensureSqlSchema();

  switch (event.type) {
    case 'checkout.session.completed': {
      const session = event.data.object as Stripe.Checkout.Session;
      const customerId =
        typeof session.customer === 'string' ? session.customer : session.customer?.id ?? null;
      const subscriptionId =
        typeof session.subscription === 'string'
          ? session.subscription
          : session.subscription?.id ?? null;
      const accountId = await resolveAccountIdFromStripe({
        accountId: session.metadata?.account_id ?? session.client_reference_id,
        customerId,
        subscriptionId,
      });
      if (accountId) {
        const planId = isPlanId(session.metadata?.plan_id)
          ? session.metadata.plan_id
          : 'starter';
        await syncWorkspaceSubscription({
          accountId,
          planId,
          status: 'active',
          customerId,
          subscriptionId,
        });
      }
      break;
    }

    case 'customer.subscription.created':
    case 'customer.subscription.updated':
    case 'customer.subscription.deleted': {
      const sub = event.data.object as Stripe.Subscription & {
        current_period_end?: number;
      };
      const customerId =
        typeof sub.customer === 'string' ? sub.customer : sub.customer?.id ?? null;
      const accountId = await resolveAccountIdFromStripe({
        accountId: sub.metadata?.account_id,
        customerId,
        subscriptionId: sub.id,
      });
      if (accountId) {
        const priceId = sub.items?.data?.[0]?.price?.id ?? null;
        const planId =
          getPlanIdByStripePriceId(priceId) ??
          (isPlanId(sub.metadata?.plan_id) ? sub.metadata.plan_id : 'starter');
        const periodEndSec =
          sub.current_period_end ?? sub.items?.data?.[0]?.current_period_end;
        await syncWorkspaceSubscription({
          accountId,
          planId,
          status: event.type === 'customer.subscription.deleted' ? 'canceled' : sub.status,
          customerId,
          subscriptionId: sub.id,
          currentPeriodEnd: toSqlDt(periodEndSec),
          trialEndsAt: toSqlDt(sub.trial_end),
          cancelAtPeriodEnd: Boolean(sub.cancel_at_period_end),
        });
      }
      break;
    }

    case 'invoice.payment_failed': {
      const invoice = event.data.object as Stripe.Invoice & {
        subscription?: string | { id: string } | null;
      };
      const customerId =
        typeof invoice.customer === 'string' ? invoice.customer : invoice.customer?.id ?? null;
      const subscriptionId =
        typeof invoice.subscription === 'string'
          ? invoice.subscription
          : invoice.subscription?.id ?? null;
      const accountId = await resolveAccountIdFromStripe({ customerId, subscriptionId });
      if (accountId) {
        const pool = getSqlPool();
        const nowDt = sqlDatetime();
        await pool.query(
          `UPDATE saas_subscriptions SET status = 'past_due', updated_at = ? WHERE account_id = ?`,
          [nowDt, accountId],
        );
        await pool.query(
          `UPDATE platform_tenants SET status = 'past_due', updated_at = ? WHERE account_id = ?`,
          [nowDt, accountId],
        );
        invalidateTenantStatusCache(accountId);
        invalidateMysqlSessionCacheByAccount(accountId);
      }
      break;
    }
  }

  return NextResponse.json({ received: true });
}
