import { NextResponse } from 'next/server';
import { getMysqlSession } from '@/lib/auth/session';
import { hasMinRole } from '@/lib/auth/roles';
import { seedStarterCrmData } from '@/lib/crm-dashboard/seed-starter';
import { isSqlEnabled } from '@/lib/sql/config';
import { verifySameOriginMutation } from '@/lib/security/origin';
import { assertTenantNotSuspended, TenantSuspendedError } from '@/lib/saas/quotas';

export async function POST(request: Request) {
  const originCheck = verifySameOriginMutation(request);
  if (!originCheck.ok) {
    return NextResponse.json({ error: originCheck.reason }, { status: 403 });
  }

  if (!isSqlEnabled()) {
    return NextResponse.json(
      { error: 'Sample seeding is only supported when Cloud SQL/SQL mode is active.' },
      { status: 400 },
    );
  }

  const session = await getMysqlSession(request);
  if (!session) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }
  if (!hasMinRole(session.role, 'admin')) {
    return NextResponse.json({ error: 'Admin role required.' }, { status: 403 });
  }

  try {
    await assertTenantNotSuspended(session.accountId);
  } catch (err) {
    if (err instanceof TenantSuspendedError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: 403 });
    }
    throw err;
  }

  const result = await seedStarterCrmData({
    accountId: session.accountId,
    userId: session.userId,
  });

  if (!result.seeded) {
    return NextResponse.json(
      { ok: true, seeded: false, message: result.reason ?? 'Workspace already has data.' },
      { status: 200 },
    );
  }

  return NextResponse.json({ ok: true, seeded: true }, { status: 201 });
}
