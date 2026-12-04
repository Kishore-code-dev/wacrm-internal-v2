import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import type { RowDataPacket } from 'mysql2/promise';
import { getSqlDialect } from '@/lib/sql/config';
import { ensureMysqlSchema, getMysqlPool } from '@/lib/mysql/pool';
import {
  buildSessionCookieHeader,
  hashPassword,
  provisionMysqlWorkspaceForUser,
  signSessionToken,
} from '@/lib/auth/session';
import { checkRateLimit, getClientIp, rateLimitResponse } from '@/lib/rate-limit';

export async function POST(request: Request) {
  if (getSqlDialect() !== 'mysql') {
    return NextResponse.json({ error: 'Email signup is only enabled in MySQL mode.' }, { status: 400 });
  }

  const ip = getClientIp(request);
  const limit = checkRateLimit(`auth:signup:${ip}`, { limit: 15, windowMs: 60_000 });
  if (!limit.success) return rateLimitResponse(limit);

  const body = (await request.json().catch(() => null)) as {
    email?: unknown;
    password?: unknown;
    fullName?: unknown;
    workspaceName?: unknown;
  } | null;

  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body?.password === 'string' ? body.password : '';
  const fullName = typeof body?.fullName === 'string' ? body.fullName.trim() : '';
  const workspaceName = typeof body?.workspaceName === 'string' ? body.workspaceName.trim() : '';

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ error: 'Please enter a valid email address.' }, { status: 400 });
  }
  if (password.length < 6) {
    return NextResponse.json({ error: 'Password must be at least 6 characters.' }, { status: 400 });
  }

  await ensureMysqlSchema();
  const pool = getMysqlPool();
  const [existing] = await pool.query<RowDataPacket[]>(
    `SELECT id FROM auth_users WHERE email = ? LIMIT 1`,
    [email],
  );
  if (existing.length > 0) {
    return NextResponse.json(
      { error: 'An account with this email already exists.' },
      { status: 409 },
    );
  }

  const userId = crypto.randomUUID();
  const nowDt = new Date().toISOString().slice(0, 23).replace('T', ' ');
  const passwordHash = hashPassword(password);
  const displayName = fullName || email.split('@')[0] || 'Workspace Owner';

  await pool.query(
    `INSERT INTO auth_users (id, email, password_hash, full_name, email_verified, token_version, created_at, updated_at)
     VALUES (?, ?, ?, ?, 1, 1, ?, ?)`,
    [userId, email, passwordHash, displayName, nowDt, nowDt],
  );

  const provisioned = await provisionMysqlWorkspaceForUser({
    userId,
    email,
    fullName: displayName,
    workspaceName: workspaceName || `${displayName}'s Workspace`,
  });

  const token = signSessionToken(userId, email, 1);
  const res = NextResponse.json(
    {
      user: { id: userId, email, full_name: displayName },
      accountId: provisioned.accountId,
      accountName: provisioned.accountName,
    },
    { status: 201 },
  );
  res.headers.set('Set-Cookie', buildSessionCookieHeader(token, request));
  return res;
}
