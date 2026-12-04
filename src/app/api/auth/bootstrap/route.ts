import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { count } from 'drizzle-orm';
import { db } from '@/db/index';
import { authUsers } from '@/db/schema';
import { getOrCreateUser } from '@/db/users';
import { getSqlDialect, getSqlPool, ensureSqlSchema } from '@/lib/sql/driver';
import {
  buildSessionCookieHeader,
  hashPassword,
  provisionMysqlWorkspaceForUser,
  signSessionToken,
} from '@/lib/auth/session';
import { countAuthUsers, getBootstrapStatus } from '@/lib/auth/bootstrap-status';
import { normalizeUsername, resolveSignupEmail } from '@/lib/auth/credentials';
import { seedStarterCrmData } from '@/lib/crm-dashboard/seed-starter';
import { checkRateLimit, getClientIp, rateLimitResponse } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

export async function GET() {
  const status = await getBootstrapStatus();
  return NextResponse.json({
    enabled: status.enabled,
    needsSetup: status.needsSetup,
  });
}

export async function POST(request: Request) {
  const dialect = getSqlDialect();
  if (!dialect) {
    return NextResponse.json({ error: 'Database setup is not enabled.' }, { status: 400 });
  }

  const ip = getClientIp(request);
  const limit = checkRateLimit(`auth:bootstrap:${ip}`, { limit: 10, windowMs: 60_000 });
  if (!limit.success) return rateLimitResponse(limit);

  const existingCount = await countAuthUsers();
  if (existingCount > 0) {
    return NextResponse.json(
      { error: 'Workspace owner is already configured. Please sign in.' },
      { status: 409 },
    );
  }

  const body = (await request.json().catch(() => null)) as {
    username?: unknown;
    email?: unknown;
    password?: unknown;
    fullName?: unknown;
    workspaceName?: unknown;
    includeSampleData?: unknown;
  } | null;

  const usernameCheck = normalizeUsername(body?.username);
  if (!usernameCheck.ok) {
    return NextResponse.json({ error: usernameCheck.error }, { status: 400 });
  }
  const username = usernameCheck.value;
  if (!username && !(typeof body?.email === 'string' && body.email.trim())) {
    return NextResponse.json(
      { error: 'Enter a username or email address.' },
      { status: 400 },
    );
  }

  const emailCheck = resolveSignupEmail(body?.email, username);
  if (!emailCheck.ok) {
    return NextResponse.json({ error: emailCheck.error }, { status: 400 });
  }
  const email = emailCheck.email;

  const password = typeof body?.password === 'string' ? body.password : '';
  if (password.length < 6) {
    return NextResponse.json(
      { error: 'Password must be at least 6 characters.' },
      { status: 400 },
    );
  }

  const fullName = typeof body?.fullName === 'string' ? body.fullName.trim() : '';
  const workspaceName = typeof body?.workspaceName === 'string' ? body.workspaceName.trim() : '';
  const displayName = fullName || username || email.split('@')[0] || 'Workspace Owner';
  const includeSampleData = body?.includeSampleData !== false;

  const userId = crypto.randomUUID();
  const passwordHash = hashPassword(password);
  const now = new Date();

  if (dialect === 'postgres') {
    const claimed = await db.transaction(async (tx) => {
      const [{ value: insideCount }] = await tx.select({ value: count() }).from(authUsers);
      if (Number(insideCount ?? 0) > 0) {
        return false;
      }
      await tx.insert(authUsers).values({
        id: userId,
        username,
        email,
        password_hash: passwordHash,
        full_name: displayName,
        email_verified: true,
        token_version: 1,
        created_at: now,
        updated_at: now,
      });
      return true;
    });

    if (!claimed) {
      return NextResponse.json(
        { error: 'Workspace owner is already configured. Please sign in.' },
        { status: 409 },
      );
    }

    await getOrCreateUser(userId, email, displayName);

    const provisioned = await provisionMysqlWorkspaceForUser({
      userId,
      email,
      fullName: displayName,
      workspaceName: workspaceName || `${displayName}'s Workspace`,
    });

    if (includeSampleData) {
      await seedStarterCrmData({ accountId: provisioned.accountId, userId }).catch((err) => {
        console.warn('[POST /api/auth/bootstrap] Starter data seed skipped:', err);
      });
    }

    const token = signSessionToken(userId, email, 1);
    const res = NextResponse.json(
      {
        user: { id: userId, username, email, full_name: displayName },
        accountId: provisioned.accountId,
        accountName: provisioned.accountName,
      },
      { status: 201 },
    );
    res.headers.set('Set-Cookie', buildSessionCookieHeader(token, request));
    return res;
  }

  await ensureSqlSchema();
  const pool = getSqlPool();
  const nowDt = now.toISOString().slice(0, 23).replace('T', ' ');
  const checkAfter = await countAuthUsers();
  if (checkAfter > 0) {
    return NextResponse.json(
      { error: 'Workspace owner is already configured. Please sign in.' },
      { status: 409 },
    );
  }

  await pool.query(
    `INSERT INTO auth_users (id, username, email, password_hash, full_name, email_verified, token_version, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 1, 1, ?, ?)`,
    [userId, username, email, passwordHash, displayName, nowDt, nowDt],
  );

  const provisioned = await provisionMysqlWorkspaceForUser({
    userId,
    email,
    fullName: displayName,
    workspaceName: workspaceName || `${displayName}'s Workspace`,
  });

  if (includeSampleData) {
    await seedStarterCrmData({ accountId: provisioned.accountId, userId }).catch(() => {});
  }

  const token = signSessionToken(userId, email, 1);
  const res = NextResponse.json(
    {
      user: { id: userId, username, email, full_name: displayName },
      accountId: provisioned.accountId,
      accountName: provisioned.accountName,
    },
    { status: 201 },
  );
  res.headers.set('Set-Cookie', buildSessionCookieHeader(token, request));
  return res;
}
