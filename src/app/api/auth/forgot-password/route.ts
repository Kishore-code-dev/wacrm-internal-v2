import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import type { RowDataPacket } from 'mysql2/promise';
import { getSqlDialect } from '@/lib/sql/config';
import { ensureMysqlSchema, getMysqlPool } from '@/lib/mysql/pool';
import { checkRateLimit, getClientIp, rateLimitResponse } from '@/lib/rate-limit';

export async function POST(request: Request) {
  if (getSqlDialect() !== 'mysql') {
    return NextResponse.json({ error: 'Password reset is only enabled in MySQL mode.' }, { status: 400 });
  }

  const ip = getClientIp(request);
  const limit = checkRateLimit(`auth:forgot:${ip}`, { limit: 10, windowMs: 60_000 });
  if (!limit.success) return rateLimitResponse(limit);

  const body = (await request.json().catch(() => null)) as { email?: unknown } | null;
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (!email) {
    return NextResponse.json({ error: 'Email is required.' }, { status: 400 });
  }

  await ensureMysqlSchema();
  const pool = getMysqlPool();
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT id, email FROM auth_users WHERE email = ? LIMIT 1`,
    [email],
  );

  if (rows.length > 0) {
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const now = new Date();
    const expiresDt = new Date(now.getTime() + 60 * 60 * 1000).toISOString().slice(0, 23).replace('T', ' ');
    const nowDt = now.toISOString().slice(0, 23).replace('T', ' ');

    await pool.query(
      `INSERT INTO auth_password_resets (token_hash, user_id, expires_at, created_at)
       VALUES (?, ?, ?, ?)`,
      [tokenHash, String(rows[0].id), expiresDt, nowDt],
    );

    const origin =
      process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/+$/, '') ||
      new URL(request.url).origin;
    const resetLink = `${origin}/reset-password?token=${encodeURIComponent(rawToken)}`;

    const resendKey = process.env.RESEND_API_KEY?.trim();
    const fromAddr = process.env.EMAIL_FROM?.trim() || 'WACRM <no-reply@wacrm.local>';
    if (resendKey) {
      await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: fromAddr,
          to: [email],
          subject: 'Reset your WACRM password',
          html: `<p>Click the link below to reset your password (expires in 1 hour):</p><p><a href="${resetLink}">Reset Password</a></p>`,
        }),
      }).catch((err) => {
        console.error('[forgot-password] Resend email error:', err);
      });
    } else if (process.env.NODE_ENV !== 'production') {
      console.info(`[forgot-password] Reset link for ${email}: ${resetLink}`);
    }
  }

  return NextResponse.json({
    ok: true,
    message: 'If an account matches that email, password reset instructions have been sent.',
  });
}
