import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { eq, or } from 'drizzle-orm';
import type { RowDataPacket } from 'mysql2/promise';
import { db } from '@/db/index';
import { authUsers } from '@/db/schema';
import { getOrCreateUser } from '@/db/users';
import { getSqlDialect } from '@/lib/sql/config';
import { ensureMysqlSchema, getMysqlPool } from '@/lib/mysql/pool';
import {
  buildSessionCookieHeader,
  hashPassword,
  provisionMysqlWorkspaceForUser,
  signSessionToken,
} from '@/lib/auth/session';
import { normalizeUsername, resolveSignupEmail } from '@/lib/auth/credentials';
import { seedStarterCrmData } from '@/lib/crm-dashboard/seed-starter';
import { checkRateLimit, getClientIp, rateLimitResponse } from '@/lib/rate-limit';

export async function POST(request: Request) {
  const dialect = getSqlDialect();
  if (!dialect) {
    return NextResponse.json({ error: 'SQL signup is not enabled.' }, { status: 400 });
  }

  const ip = getClientIp(request);
  const limit = checkRateLimit(`auth:signup:${ip}`, { limit: 15, windowMs: 60_000 });
  if (!limit.success) return rateLimitResponse(limit);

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

  const emailCheck = resolveSignupEmail(body?.email, username);
  if (!emailCheck.ok) {
    return NextResponse.json({ error: emailCheck.error }, { status: 400 });
  }
  const email = emailCheck.email;

  const password = typeof body?.password === 'string' ? body.password : '';
  const fullName = typeof body?.fullName === 'string' ? body.fullName.trim() : '';
  const workspaceName = typeof body?.workspaceName === 'string' ? body.workspaceName.trim() : '';

  if (password.length < 6) {
    return NextResponse.json(
      { error: 'Password must be at least 6 characters.' },
      { status: 400 },
    );
  }

  const userId = crypto.randomUUID();
  const passwordHash = hashPassword(password);
  const displayName = fullName || username || email.split('@')[0] || 'Workspace Owner';

  if (dialect === 'postgres') {
    const conflictWhere = username
      ? or(eq(authUsers.email, email), eq(authUsers.username, username))
      : eq(authUsers.email, email);

    const existing = await db
      .select({
        id: authUsers.id,
        email: authUsers.email,
        username: authUsers.username,
      })
      .from(authUsers)
      .where(conflictWhere)
      .limit(1);

    if (existing.length > 0) {
      const conflictMsg =
        username && existing[0].username === username
          ? 'This username is already taken.'
          : 'An account with this email already exists.';
      return NextResponse.json({ error: conflictMsg }, { status: 409 });
    }

    const now = new Date();
    await db.insert(authUsers).values({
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

    await getOrCreateUser(userId, email, displayName);

    const provisioned = await provisionMysqlWorkspaceForUser({
      userId,
      email,
      fullName: displayName,
      workspaceName: workspaceName || `${displayName}'s Workspace`,
    });

    if (body?.includeSampleData === true) {
      await seedStarterCrmData({ accountId: provisioned.accountId, userId }).catch((err) => {
        console.warn('[POST /api/auth/signup] Starter data seed skipped:', err);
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

  await ensureMysqlSchema();
  const pool = getMysqlPool();
  const [existing] = await pool.query<RowDataPacket[]>(
    username
      ? `SELECT id, email, username FROM auth_users WHERE email = ? OR username = ? LIMIT 1`
      : `SELECT id, email, username FROM auth_users WHERE email = ? LIMIT 1`,
    username ? [email, username] : [email],
  );
  if (existing.length > 0) {
    const conflictMsg =
      username && String(existing[0].username || '').toLowerCase() === username
        ? 'This username is already taken.'
        : 'An account with this email already exists.';
    return NextResponse.json({ error: conflictMsg }, { status: 409 });
  }

  const nowDt = new Date().toISOString().slice(0, 23).replace('T', ' ');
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

  if (body?.includeSampleData === true) {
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
