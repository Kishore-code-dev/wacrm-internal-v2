import { NextResponse } from 'next/server';
import { eq, and } from 'drizzle-orm';
import { db } from '@/db/index';
import { accountMembers, profiles, users } from '@/db/schema';
import {
  ensureSqlSchema,
  getSqlDialect,
  getSqlPool,
  isSqlEnabled,
  sqlDatetime,
} from '@/lib/sql/driver';
import {
  getMysqlSession,
  hashPassword,
} from '@/lib/auth/session';

export async function PATCH(request: Request) {
  if (!isSqlEnabled()) {
    return NextResponse.json({ error: 'SQL auth is not enabled' }, { status: 400 });
  }

  const session = await getMysqlSession(request);
  if (!session) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }

  const body = (await request.json().catch(() => null)) as {
    password?: unknown;
    fullName?: unknown;
  } | null;

  const dialect = getSqlDialect();

  if (dialect === 'postgres') {
    if (typeof body?.fullName === 'string' && body.fullName.trim()) {
      const cleanName = body.fullName.trim();
      const now = new Date();
      await db
        .update(users)
        .set({ fullName: cleanName })
        .where(eq(users.uid, session.userId));
      await db
        .update(profiles)
        .set({ full_name: cleanName, updated_at: now })
        .where(eq(profiles.user_id, session.userId));
      await db
        .update(accountMembers)
        .set({ full_name: cleanName, updated_at: now })
        .where(
          and(
            eq(accountMembers.user_id, session.userId),
            eq(accountMembers.account_id, session.accountId),
          ),
        );
    }

    return NextResponse.json({
      user: { id: session.userId, email: session.email },
    });
  }

  await ensureSqlSchema();
  const pool = getSqlPool();
  const nowDt = sqlDatetime();

  if (typeof body?.password === 'string') {
    if (body.password.length < 6) {
      return NextResponse.json({ error: 'Password must be at least 6 characters.' }, { status: 400 });
    }
    const newHash = hashPassword(body.password);
    await pool.query(
      `UPDATE auth_users SET password_hash = ?, updated_at = ? WHERE id = ?`,
      [newHash, nowDt, session.userId],
    );
  }

  if (typeof body?.fullName === 'string' && body.fullName.trim()) {
    const cleanName = body.fullName.trim();
    await pool.query(
      `UPDATE auth_users SET full_name = ?, updated_at = ? WHERE id = ?`,
      [cleanName, nowDt, session.userId],
    );
    await pool.query(
      `UPDATE profiles SET full_name = ?, updated_at = ? WHERE user_id = ?`,
      [cleanName, nowDt, session.userId],
    );
    await pool.query(
      `UPDATE account_members SET full_name = ?, updated_at = ? WHERE user_id = ? AND account_id = ?`,
      [cleanName, nowDt, session.userId, session.accountId],
    );
  }

  return NextResponse.json({
    user: { id: session.userId, email: session.email },
  });
}
