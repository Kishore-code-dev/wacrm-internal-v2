import { NextResponse } from 'next/server';
import { eq, or } from 'drizzle-orm';
import type { RowDataPacket } from 'mysql2/promise';
import { db } from '@/db/index';
import { authUsers, profiles } from '@/db/schema';
import { getOrCreateUser } from '@/db/users';
import { getSqlDialect } from '@/lib/sql/config';
import { ensureMysqlSchema, getMysqlPool } from '@/lib/mysql/pool';
import {
  buildSessionCookieHeader,
  provisionMysqlWorkspaceForUser,
  signSessionToken,
  verifyPassword,
} from '@/lib/auth/session';
import { normalizeIdentifier, resolveSessionTtl } from '@/lib/auth/credentials';
import { checkRateLimit, getClientIp, rateLimitResponse } from '@/lib/rate-limit';

export async function POST(request: Request) {
  const dialect = getSqlDialect();
  if (!dialect) {
    return NextResponse.json({ error: 'SQL authentication is not enabled.' }, { status: 400 });
  }

  const ip = getClientIp(request);
  const limit = checkRateLimit(`auth:login:${ip}`, { limit: 25, windowMs: 60_000 });
  if (!limit.success) return rateLimitResponse(limit);

  const body = (await request.json().catch(() => null)) as {
    identifier?: unknown;
    email?: unknown;
    username?: unknown;
    password?: unknown;
    remember?: unknown;
  } | null;

  const identifier = normalizeIdentifier(body?.identifier ?? body?.email ?? body?.username);
  const password = typeof body?.password === 'string' ? body.password : '';
  const ttlSeconds = resolveSessionTtl(body?.remember);

  if (!identifier || !password) {
    return NextResponse.json(
      { error: 'Username or email and password are required.' },
      { status: 400 },
    );
  }

  if (dialect === 'postgres') {
    const rows = await db
      .select({
        id: authUsers.id,
        username: authUsers.username,
        email: authUsers.email,
        password_hash: authUsers.password_hash,
        full_name: authUsers.full_name,
        token_version: authUsers.token_version,
      })
      .from(authUsers)
      .where(or(eq(authUsers.email, identifier), eq(authUsers.username, identifier)))
      .limit(1);

    if (rows.length === 0 || !verifyPassword(password, rows[0].password_hash)) {
      return NextResponse.json(
        { error: 'Invalid username, email, or password.' },
        { status: 401 },
      );
    }

    const user = rows[0];
    const displayName = user.full_name || user.username || user.email.split('@')[0] || 'Workspace Owner';
    await getOrCreateUser(user.id, user.email, displayName);

    const existingProfiles = await db
      .select({ accountId: profiles.account_id })
      .from(profiles)
      .where(eq(profiles.user_id, user.id))
      .limit(1);

    if (!existingProfiles[0]?.accountId) {
      await provisionMysqlWorkspaceForUser({
        userId: user.id,
        email: user.email,
        fullName: displayName,
      });
    }

    const token = signSessionToken(
      user.id,
      user.email,
      Number(user.token_version ?? 1),
      ttlSeconds,
    );

    const res = NextResponse.json({
      user: {
        id: user.id,
        username: user.username ?? null,
        email: user.email,
        full_name: user.full_name ?? null,
      },
    });
    res.headers.set('Set-Cookie', buildSessionCookieHeader(token, request, ttlSeconds));
    return res;
  }

  await ensureMysqlSchema();
  const pool = getMysqlPool();
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT id, username, email, password_hash, full_name, token_version
     FROM auth_users
     WHERE email = ? OR username = ?
     LIMIT 1`,
    [identifier, identifier],
  );

  if (rows.length === 0 || !verifyPassword(password, String(rows[0].password_hash))) {
    return NextResponse.json(
      { error: 'Invalid username, email, or password.' },
      { status: 401 },
    );
  }

  const user = rows[0];
  const token = signSessionToken(
    String(user.id),
    String(user.email),
    Number(user.token_version ?? 1),
    ttlSeconds,
  );

  const res = NextResponse.json({
    user: {
      id: String(user.id),
      username: user.username ? String(user.username) : null,
      email: String(user.email),
      full_name: user.full_name ? String(user.full_name) : null,
    },
  });
  res.headers.set('Set-Cookie', buildSessionCookieHeader(token, request, ttlSeconds));
  return res;
}
