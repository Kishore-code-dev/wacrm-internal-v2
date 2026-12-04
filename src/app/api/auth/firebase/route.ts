import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/db/index';
import { accounts, profiles } from '@/db/schema';
import { getOrCreateUser } from '@/db/users';
import { adminAuth } from '@/lib/firebase-admin';
import { getSqlDialect } from '@/lib/sql/config';
import {
  buildSessionCookieHeader,
  provisionMysqlWorkspaceForUser,
  signSessionToken,
} from '@/lib/auth/session';
import { checkRateLimit, getClientIp, rateLimitResponse } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  if (getSqlDialect() !== 'postgres') {
    return NextResponse.json(
      { error: 'Cloud SQL Firebase authentication is not enabled.' },
      { status: 400 },
    );
  }

  const ip = getClientIp(request);
  const limit = checkRateLimit(`auth:firebase:${ip}`, { limit: 30, windowMs: 60_000 });
  if (!limit.success) return rateLimitResponse(limit);

  const body = (await request.json().catch(() => null)) as {
    idToken?: unknown;
    workspaceName?: unknown;
  } | null;

  const idToken = typeof body?.idToken === 'string' ? body.idToken.trim() : '';
  const workspaceName =
    typeof body?.workspaceName === 'string' ? body.workspaceName.trim() : undefined;

  if (!idToken) {
    return NextResponse.json({ error: 'Missing Firebase ID token.' }, { status: 400 });
  }

  let decoded;
  try {
    decoded = await adminAuth.verifyIdToken(idToken);
  } catch (err) {
    console.error('[POST /api/auth/firebase] Token verification failed:', err);
    return NextResponse.json({ error: 'Invalid or expired sign-in token.' }, { status: 401 });
  }

  const uid = decoded.uid;
  const email = (decoded.email || '').trim().toLowerCase();
  if (!email) {
    return NextResponse.json(
      { error: 'Google account did not provide an email address.' },
      { status: 400 },
    );
  }

  const fullName =
    (typeof decoded.name === 'string' && decoded.name.trim()) ||
    email.split('@')[0] ||
    'Workspace Owner';
  const avatarUrl = typeof decoded.picture === 'string' ? decoded.picture : null;

  try {
    await getOrCreateUser(uid, email, fullName);

    const existingProfiles = await db
      .select({
        id: profiles.id,
        accountId: profiles.account_id,
        avatarUrl: profiles.avatar_url,
      })
      .from(profiles)
      .where(eq(profiles.user_id, uid))
      .limit(1);

    let accountId = existingProfiles[0]?.accountId ?? null;
    let accountName = 'My Workspace';

    if (!accountId) {
      const provisioned = await provisionMysqlWorkspaceForUser({
        userId: uid,
        email,
        fullName,
        workspaceName,
        avatarUrl,
      });
      accountId = provisioned.accountId;
      accountName = provisioned.accountName;
    } else {
      const accountRows = await db
        .select({ name: accounts.name })
        .from(accounts)
        .where(eq(accounts.id, accountId))
        .limit(1);
      if (accountRows[0]?.name) {
        accountName = accountRows[0].name;
      }
      if (avatarUrl && !existingProfiles[0]?.avatarUrl) {
        await db
          .update(profiles)
          .set({ avatar_url: avatarUrl, updated_at: new Date() })
          .where(eq(profiles.id, existingProfiles[0].id));
      }
    }

    const token = signSessionToken(uid, email, 1);
    const res = NextResponse.json({
      user: {
        id: uid,
        email,
        full_name: fullName,
        avatar_url: avatarUrl,
      },
      accountId,
      accountName,
    });
    res.headers.set('Set-Cookie', buildSessionCookieHeader(token, request));
    return res;
  } catch (err) {
    console.error('[POST /api/auth/firebase] Provisioning failed:', err);
    return NextResponse.json(
      { error: 'Unable to complete sign-in. Please try again.' },
      { status: 500 },
    );
  }
}
