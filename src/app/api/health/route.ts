import { NextResponse } from 'next/server';
import { getSqlDialect, isSqlEnabled, testSqlConnection } from '@/lib/sql/driver';
import { isDummySupabaseEnv } from '@/lib/supabase/dummy-fetch';
import { isStripeConfigured } from '@/lib/saas/stripe';

export const dynamic = 'force-dynamic';

export async function GET() {
  if (isSqlEnabled()) {
    const check = await testSqlConnection();
    const dialect = getSqlDialect();
    const mode = dialect === 'postgres' ? 'cloudsql' : 'mysql';
    return NextResponse.json(
      {
        status: check.ok ? 'ok' : 'degraded',
        mode,
        database: {
          dialect,
          connected: check.ok,
          latencyMs: check.latencyMs,
          ...(check.error ? { error: check.error } : {}),
        },
        stripeConfigured: isStripeConfigured(),
      },
      { status: check.ok ? 200 : 503 },
    );
  }

  return NextResponse.json({
    status: 'ok',
    mode: isDummySupabaseEnv() ? 'local-demo' : 'supabase',
    stripeConfigured: isStripeConfigured(),
  });
}
