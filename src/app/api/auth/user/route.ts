import { NextResponse } from 'next/server';
import { and, eq, ne } from 'drizzle-orm';
import { db } from '@/db/index';
import { accountMembers, authUsers, profiles, users } from '@/db/schema';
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
  invalidateMysqlSessionCache,
} from '@/lib/auth/session';
import { normalizeUsername } from '@/lib/auth/credentials';
import { verifySameOriginMutation } from '@/lib/security/origin';

export async function PATCH(request: Request) {
  const originCheck = verifySameOriginMutation(request);
  if (!originCheck.ok) {
    return NextResponse.json({ error: originCheck.reason }, { status: 403 });
  }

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
    username?: unknown;
  } | null;

  const dialect = getSqlDialect();

  if (dialect === 'postgres') {
    const now = new Date();

    if (body?.username !== undefined) {
      const check = normalizeUsername(body.username);
      if (!check.ok) {
        return NextResponse.json({ error: check.error }, { status: 400 });
      }
      if (check.value) {
        const conflict = await db
          .select({ id: authUsers.id })
          .from(authUsers)
          .where(and(eq(authUsers.username, check.value), ne(authUsers.id, session.userId)))
          .limit(1);
        if (conflict.length > 0) {
          return NextResponse.json({ error: 'This username is already taken.' }, { status: 409 });
        }
        await db
          .update(authUsers)
          .set({ username: check.value, updated_at: now })
          .where(eq(authUsers.id, session.userId));
      }
    }

    if (typeof body?.password === 'string') {
      if (body.password.length < 6) {
        return NextResponse.json({ error: 'Password must be at least 6 characters.' }, { status: 400 });
      }
      const newHash = hashPassword(body.password);
      const existingAuth = await db
        .select({ id: authUsers.id })
        .from(authUsers)
        .where(eq(authUsers.id, session.userId))
        .limit(1);

      if (existingAuth.length > 0) {
        await db
          .update(authUsers)
          .set({ password_hash: newHash, updated_at: now })
          .where(eq(authUsers.id, session.userId));
      } else {
        await db.insert(authUsers).values({
          id: session.userId,
          email: session.email,
          password_hash: newHash,
          full_name: session.fullName,
          email_verified: true,
          token_version: 1,
          created_at: now,
          updated_at: now,
        });
      }
    }

    if (typeof body?.fullName === 'string' && body.fullName.trim()) {
      const cleanName = body.fullName.trim();
      await db
        .update(users)
        .set({ fullName: cleanName })
        .where(eq(users.uid, session.userId));
      await db
        .update(authUsers)
        .set({ full_name: cleanName, updated_at: now })
        .where(eq(authUsers.id, session.userId));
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

    invalidateMysqlSessionCache(session.userId);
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

  invalidateMysqlSessionCache(session.userId);
  return NextResponse.json({
    user: { id: session.userId, email: session.email },
  });
}
