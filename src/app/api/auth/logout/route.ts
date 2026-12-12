import { NextResponse } from 'next/server';
import { eq, sql } from 'drizzle-orm';
import { db } from '@/db/index';
import { authUsers } from '@/db/schema';
import { adminAuth } from '@/lib/firebase-admin';
import { getSqlDialect, getSqlPool, isSqlEnabled } from '@/lib/sql/driver';
import {
  buildClearSessionCookieHeader,
  getMysqlSession,
  invalidateMysqlSessionCache,
} from '@/lib/auth/session';

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { scope?: unknown } | null;

  if (isSqlEnabled()) {
    try {
      const session = await getMysqlSession(request);
      if (session) {
        invalidateMysqlSessionCache(session.userId);
        if (body?.scope === 'global') {
          if (getSqlDialect() === 'postgres') {
            await db
              .update(authUsers)
              .set({
                token_version: sql`${authUsers.token_version} + 1`,
                updated_at: new Date(),
              })
              .where(eq(authUsers.id, session.userId))
              .catch(() => {});
            await adminAuth.revokeRefreshTokens(session.userId).catch(() => {});
          } else {
            const pool = getSqlPool();
            await pool.query(
              `UPDATE auth_users SET token_version = token_version + 1 WHERE id = ?`,
              [session.userId],
            );
          }
        }
      }
    } catch {
      // Clear cookie regardless
    }
  }

  const res = NextResponse.json({ ok: true });
  res.headers.set('Set-Cookie', buildClearSessionCookieHeader(request));
  return res;
}
