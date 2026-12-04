import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { eq, or } from 'drizzle-orm';
import type { RowDataPacket } from 'mysql2/promise';
import { db } from '@/db/index';
import { authPasswordResets, authUsers } from '@/db/schema';
import { getSqlDialect } from '@/lib/sql/config';
import { ensureMysqlSchema, getMysqlPool } from '@/lib/mysql/pool';
import { normalizeIdentifier } from '@/lib/auth/credentials';
import { checkRateLimit, getClientIp, rateLimitResponse } from '@/lib/rate-limit';

export async function POST(request: Request) {
  const dialect = getSqlDialect();
  if (!dialect) {
    return NextResponse.json({ error: 'Password reset is not enabled.' }, { status: 400 });
  }

  const ip = getClientIp(request);
  const limit = checkRateLimit(`auth:forgot:${ip}`, { limit: 10, windowMs: 60_000 });
  if (!limit.success) return rateLimitResponse(limit);

  const body = (await request.json().catch(() => null)) as { email?: unknown; identifier?: unknown } | null;
  const identifier = normalizeIdentifier(body?.identifier ?? body?.email);
  if (!identifier) {
    return NextResponse.json({ error: 'Email or username is required.' }, { status: 400 });
  }

  let matchedUser: { id: string; email: string } | null = null;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 60 * 60 * 1000);
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');

  if (dialect === 'postgres') {
    const rows = await db
      .select({ id: authUsers.id, email: authUsers.email })
      .from(authUsers)
      .where(or(eq(authUsers.email, identifier), eq(authUsers.username, identifier)))
      .limit(1);

    if (rows.length > 0) {
      matchedUser = rows[0];
      await db.insert(authPasswordResets).values({
        token_hash: tokenHash,
        user_id: matchedUser.id,
        expires_at: expiresAt,
        created_at: now,
      });
    }
  } else {
    await ensureMysqlSchema();
    const pool = getMysqlPool();
    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT id, email FROM auth_users WHERE email = ? OR username = ? LIMIT 1`,
      [identifier, identifier],
    );

    if (rows.length > 0) {
      matchedUser = { id: String(rows[0].id), email: String(rows[0].email) };
      const expiresDt = expiresAt.toISOString().slice(0, 23).replace('T', ' ');
      const nowDt = now.toISOString().slice(0, 23).replace('T', ' ');
      await pool.query(
        `INSERT INTO auth_password_resets (token_hash, user_id, expires_at, created_at)
         VALUES (?, ?, ?, ?)`,
        [tokenHash, matchedUser.id, expiresDt, nowDt],
      );
    }
  }

  if (matchedUser) {
    const origin =
      process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/+$/, '') ||
      new URL(request.url).origin;
    const resetLink = `${origin}/reset-password?token=${encodeURIComponent(rawToken)}`;

    const resendKey = process.env.RESEND_API_KEY?.trim();
    const fromAddr = process.env.EMAIL_FROM?.trim() || 'WACRM <no-reply@wacrm.local>';
    if (resendKey && !matchedUser.email.endsWith('@users.wacrm.local')) {
      await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: fromAddr,
          to: [matchedUser.email],
          subject: 'Reset your WACRM password',
          html: `<p>Click the link below to reset your password (expires in 1 hour):</p><p><a href="${resetLink}">Reset Password</a></p>`,
        }),
      }).catch((err) => {
        console.error('[forgot-password] Resend email error:', err);
      });
    } else if (process.env.NODE_ENV !== 'production') {
      console.info(`[forgot-password] Reset link for ${matchedUser.email}: ${resetLink}`);
    }
  }

  return NextResponse.json({
    ok: true,
    message: 'If an account matches that email or username, password reset instructions have been sent.',
  });
}
