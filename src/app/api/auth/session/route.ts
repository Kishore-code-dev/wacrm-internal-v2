import { NextResponse } from 'next/server';
import { getSqlDialect, isSqlEnabled } from '@/lib/sql/config';
import { getMysqlSession } from '@/lib/auth/session';
import { isDummySupabaseEnv } from '@/lib/supabase/dummy-fetch';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  if (isSqlEnabled()) {
    const mode = getSqlDialect() === 'postgres' ? 'cloudsql' : 'mysql';
    try {
      const session = await getMysqlSession(request);
      if (!session) {
        return NextResponse.json({
          mode,
          authenticated: false,
          isSuperAdmin: false,
          user: null,
          profile: null,
          account: null,
          subscription: null,
        });
      }
      return NextResponse.json({
        mode,
        authenticated: true,
        isSuperAdmin: session.isSuperAdmin,
        user: {
          id: session.userId,
          email: session.email,
          user_metadata: {
            full_name: session.fullName,
            avatar_url: session.profile.avatar_url,
            username: session.username ?? null,
            has_local_password: Boolean(session.hasLocalPassword),
          },
        },
        profile: session.profile,
        account: {
          id: session.accountId,
          name: session.accountName,
          default_currency: session.defaultCurrency,
        },
        subscription: session.subscription,
      });
    } catch (err) {
      console.error('[GET /api/auth/session] SQL session check failed:', err);
      return NextResponse.json(
        {
          mode,
          authenticated: false,
          isSuperAdmin: false,
          user: null,
          profile: null,
          account: null,
          subscription: null,
        },
        { status: 500 },
      );
    }
  }

  if (isDummySupabaseEnv()) {
    return NextResponse.json({
      mode: 'local-demo',
      authenticated: true,
      isSuperAdmin: true,
    });
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return NextResponse.json({
    mode: 'supabase',
    authenticated: Boolean(user),
    user,
  });
}
