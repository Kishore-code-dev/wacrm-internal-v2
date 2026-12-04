import { NextResponse } from 'next/server';
import type { RowDataPacket } from 'mysql2/promise';
import { getSqlDialect } from '@/lib/sql/config';
import { ensureMysqlSchema, getMysqlPool } from '@/lib/mysql/pool';
import {
  buildSessionCookieHeader,
  signSessionToken,
  verifyPassword,
} from '@/lib/auth/session';
import { checkRateLimit, getClientIp, rateLimitResponse } from '@/lib/rate-limit';

export async function POST(request: Request) {
  if (getSqlDialect() !== 'mysql') {
    return NextResponse.json({ error: 'Password login is only enabled in MySQL mode.' }, { status: 400 });
  }

  const ip = getClientIp(request);
  const limit = checkRateLimit(`auth:login:${ip}`, { limit: 25, windowMs: 60_000 });
  if (!limit.success) return rateLimitResponse(limit);

  const body = (await request.json().catch(() => null)) as {
    email?: unknown;
    password?: unknown;
  } | null;

  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body?.password === 'string' ? body.password : '';

  if (!email || !password) {
    return NextResponse.json({ error: 'Email and password are required.' }, { status: 400 });
  }

  await ensureMysqlSchema();
  const pool = getMysqlPool();
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT id, email, password_hash, full_name, token_version FROM auth_users WHERE email = ? LIMIT 1`,
    [email],
  );

  if (rows.length === 0 || !verifyPassword(password, String(rows[0].password_hash))) {
    return NextResponse.json({ error: 'Invalid email or password.' }, { status: 401 });
  }

  const user = rows[0];
  const token = signSessionToken(
    String(user.id),
    String(user.email),
    Number(user.token_version ?? 1),
  );

  const res = NextResponse.json({
    user: {
      id: String(user.id),
      email: String(user.email),
      full_name: user.full_name ? String(user.full_name) : null,
    },
  });
  res.headers.set('Set-Cookie', buildSessionCookieHeader(token, request));
  return res;
}
