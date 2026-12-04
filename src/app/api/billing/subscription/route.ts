import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { SAAS_PLANS, getStripePriceId } from '@/lib/saas/plans';
import { getWorkspaceQuotaUsage } from '@/lib/saas/quotas';
import { isStripeConfigured } from '@/lib/saas/stripe';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const ctx = await requireRole('viewer');
    const snapshot = await getWorkspaceQuotaUsage(ctx.accountId);

    return NextResponse.json({
      account: ctx.account,
      role: ctx.role,
      stripeConfigured: isStripeConfigured(),
      snapshot,
      plans: SAAS_PLANS.map((plan) => ({
        ...plan,
        priceConfigured: Boolean(getStripePriceId(plan.id)),
      })),
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
