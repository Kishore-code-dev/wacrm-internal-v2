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

const SUPER_ADMIN_CACHE_TTL_MS = 60_000;

interface EarliestAdminEntry {
  userId: string | null;
  email: string | null;
  expiresAt: number;
}

const gSuperAdmin = globalThis as unknown as {
  __wacrmEarliestAdminCache?: EarliestAdminEntry | null;
  __wacrmEarliestAdminInFlight?: Promise<{ userId: string | null; email: string | null }> | null;
};

export function invalidateSuperAdminCache(): void {
  gSuperAdmin.__wacrmEarliestAdminCache = null;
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

  const cacheEnabled = process.env.VITEST !== 'true';
  const cached = cacheEnabled ? gSuperAdmin.__wacrmEarliestAdminCache : null;
  if (cached && cached.expiresAt > Date.now()) {
    return evaluateSuperAdminStatus({
      userId: session.userId,
      email: session.email,
      earliestUserId: cached.userId,
      earliestEmail: cached.email,
    });
  }

  const loadEarliest = async (): Promise<{ userId: string | null; email: string | null }> => {
    await ensureSqlSchema();
    const pool = getSqlPool();
    const dialect = getSqlDialect();

    const [authRows] = await pool.query<SqlRow>(
      `SELECT id, email FROM auth_users ORDER BY created_at ASC, id ASC LIMIT 1`,
    );
    if (authRows.length > 0) {
      return {
        userId: String(authRows[0].id),
        email: String(authRows[0].email ?? ''),
      };
    }

    if (dialect === 'postgres') {
      const [acctRows] = await pool.query<SqlRow>(
        `SELECT owner_user_id FROM accounts WHERE owner_user_id IS NOT NULL ORDER BY created_at ASC, id ASC LIMIT 1`,
      );
      if (acctRows.length > 0) {
        return {
          userId: String(acctRows[0].owner_user_id),
          email: null,
        };
      }
    }

    return { userId: null, email: null };
  };

  let earliest: { userId: string | null; email: string | null };
  if (cacheEnabled) {
    if (!gSuperAdmin.__wacrmEarliestAdminInFlight) {
      gSuperAdmin.__wacrmEarliestAdminInFlight = loadEarliest().finally(() => {
        gSuperAdmin.__wacrmEarliestAdminInFlight = null;
      });
    }
    earliest = await gSuperAdmin.__wacrmEarliestAdminInFlight;
    if (earliest.userId || earliest.email) {
      gSuperAdmin.__wacrmEarliestAdminCache = {
        ...earliest,
        expiresAt: Date.now() + SUPER_ADMIN_CACHE_TTL_MS,
      };
    }
  } else {
    earliest = await loadEarliest();
  }

  return evaluateSuperAdminStatus({
    userId: session.userId,
    email: session.email,
    earliestUserId: earliest.userId,
    earliestEmail: earliest.email,
  });
}
