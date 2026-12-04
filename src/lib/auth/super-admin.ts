import { ensureSqlSchema, getSqlDialect, getSqlPool, isSqlEnabled, type SqlRow } from '@/lib/sql/driver';

export function parsePlatformAdminEmails(raw = process.env.PLATFORM_ADMIN_EMAILS): Set<string> {
  if (!raw) return new Set();
  return new Set(
    raw
      .split(',')
      .map((entry) => entry.trim().toLowerCase())
      .filter(Boolean),
  );
}

export function evaluateSuperAdminStatus(args: {
  userId: string;
  email: string;
  configuredEmailsRaw?: string;
  earliestUserId?: string | null;
  earliestEmail?: string | null;
}): boolean {
  const configured = parsePlatformAdminEmails(args.configuredEmailsRaw);
  const normalizedEmail = args.email.trim().toLowerCase();

  if (configured.size > 0) {
    return normalizedEmail.length > 0 && configured.has(normalizedEmail);
  }

  if (args.earliestUserId) {
    return args.earliestUserId === args.userId;
  }

  if (args.earliestEmail) {
    return normalizedEmail.length > 0 && args.earliestEmail.trim().toLowerCase() === normalizedEmail;
  }

  return false;
}

export async function isPlatformSuperAdmin(session: {
  userId: string;
  email: string;
}): Promise<boolean> {
  if (!isSqlEnabled()) {
    return true;
  }

  const configuredRaw = process.env.PLATFORM_ADMIN_EMAILS;
  if (parsePlatformAdminEmails(configuredRaw).size > 0) {
    return evaluateSuperAdminStatus({
      userId: session.userId,
      email: session.email,
      configuredEmailsRaw: configuredRaw,
    });
  }

  await ensureSqlSchema();
  const pool = getSqlPool();
  const dialect = getSqlDialect();

  const [authRows] = await pool.query<SqlRow>(
    `SELECT id, email FROM auth_users ORDER BY created_at ASC, id ASC LIMIT 1`,
  );
  if (authRows.length > 0) {
    return evaluateSuperAdminStatus({
      userId: session.userId,
      email: session.email,
      earliestUserId: String(authRows[0].id),
      earliestEmail: String(authRows[0].email ?? ''),
    });
  }

  if (dialect === 'postgres') {
    const [acctRows] = await pool.query<SqlRow>(
      `SELECT owner_user_id FROM accounts WHERE owner_user_id IS NOT NULL ORDER BY created_at ASC, id ASC LIMIT 1`,
    );
    if (acctRows.length > 0) {
      return evaluateSuperAdminStatus({
        userId: session.userId,
        email: session.email,
        earliestUserId: String(acctRows[0].owner_user_id),
      });
    }
  }

  return false;
}
