import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import type { RowDataPacket } from 'mysql2/promise';
import { db } from '@/db/index';
import { authPasswordResets, authUsers } from '@/db/schema';
import { getSqlDialect } from '@/lib/sql/config';
import { ensureMysqlSchema, getMysqlPool } from '@/lib/mysql/pool';
import {
  buildSessionCookieHeader,
  hashPassword,
  invalidateMysqlSessionCache,
  signSessionToken,
} from '@/lib/auth/session';
import { checkRateLimit, getClientIp, rateLimitResponse } from '@/lib/rate-limit';

export async function POST(request: Request) {
  const dialect = getSqlDialect();
  if (!dialect) {
    return NextResponse.json({ error: 'Password reset is not enabled.' }, { status: 400 });
  }

  const ip = getClientIp(request);
  const limit = checkRateLimit(`auth:reset:${ip}`, { limit: 15, windowMs: 60_000 });
  if (!limit.success) return rateLimitResponse(limit);

  const body = (await request.json().catch(() => null)) as {
    token?: unknown;
    password?: unknown;
  } | null;

  const token = typeof body?.token === 'string' ? body.token.trim() : '';
  const password = typeof body?.password === 'string' ? body.password : '';

  if (!token) {
    return NextResponse.json({ error: 'Reset token is missing.' }, { status: 400 });
  }
  if (password.length < 6) {
    return NextResponse.json({ error: 'Password must be at least 6 characters.' }, { status: 400 });
  }

  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');

  if (dialect === 'postgres') {
    const rows = await db
      .select({
        user_id: authPasswordResets.user_id,
        expires_at: authPasswordResets.expires_at,
        used_at: authPasswordResets.used_at,
        email: authUsers.email,
        token_version: authUsers.token_version,
      })
      .from(authPasswordResets)
      .innerJoin(authUsers, eq(authUsers.id, authPasswordResets.user_id))
      .where(eq(authPasswordResets.token_hash, tokenHash))
      .limit(1);

    if (rows.length === 0) {
      return NextResponse.json({ error: 'Reset link is invalid.' }, { status: 400 });
    }
    const rec = rows[0];
    if (rec.used_at) {
      return NextResponse.json({ error: 'Reset link has already been used.' }, { status: 400 });
    }
    if (rec.expires_at.getTime() <= Date.now()) {
      return NextResponse.json({ error: 'Reset link has expired.' }, { status: 400 });
    }

    const nextVersion = Number(rec.token_version ?? 1) + 1;
    const now = new Date();
    const newHash = hashPassword(password);

    await db
      .update(authUsers)
      .set({
        password_hash: newHash,
        token_version: nextVersion,
        updated_at: now,
      })
      .where(eq(authUsers.id, rec.user_id));

    await db
      .update(authPasswordResets)
      .set({ used_at: now })
      .where(eq(authPasswordResets.token_hash, tokenHash));

    invalidateMysqlSessionCache(rec.user_id);
    const sessionJwt = signSessionToken(rec.user_id, rec.email, nextVersion);
    const res = NextResponse.json({ ok: true });
    res.headers.set('Set-Cookie', buildSessionCookieHeader(sessionJwt, request));
    return res;
  }

  await ensureMysqlSchema();
  const pool = getMysqlPool();

  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT r.user_id, r.expires_at, r.used_at, u.email, u.token_version
     FROM auth_password_resets r
     JOIN auth_users u ON u.id = r.user_id
     WHERE r.token_hash = ?
     LIMIT 1`,
    [tokenHash],
  );

  if (rows.length === 0) {
    return NextResponse.json({ error: 'Reset link is invalid.' }, { status: 400 });
  }
  const rec = rows[0];
  if (rec.used_at) {
    return NextResponse.json({ error: 'Reset link has already been used.' }, { status: 400 });
  }
  const expiresAt = new Date(rec.expires_at);
  if (Number.isFinite(expiresAt.getTime()) && expiresAt.getTime() <= Date.now()) {
    return NextResponse.json({ error: 'Reset link has expired.' }, { status: 400 });
  }

  const nextVersion = Number(rec.token_version ?? 1) + 1;
  const nowDt = new Date().toISOString().slice(0, 23).replace('T', ' ');
  const newHash = hashPassword(password);

  await pool.query(
    `UPDATE auth_users SET password_hash = ?, token_version = ?, updated_at = ? WHERE id = ?`,
    [newHash, nextVersion, nowDt, String(rec.user_id)],
  );
  await pool.query(
    `UPDATE auth_password_resets SET used_at = ? WHERE token_hash = ?`,
    [nowDt, tokenHash],
  );

  invalidateMysqlSessionCache(String(rec.user_id));
  const sessionJwt = signSessionToken(String(rec.user_id), String(rec.email), nextVersion);
  const res = NextResponse.json({ ok: true });
  res.headers.set('Set-Cookie', buildSessionCookieHeader(sessionJwt, request));
  return res;
}
