export const DEFAULT_SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;
export const REMEMBER_SESSION_TTL_SECONDS = 60 * 60 * 24 * 30;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME_RE = /^[a-z0-9._-]{3,32}$/;

export function normalizeIdentifier(raw: unknown): string {
  return typeof raw === 'string' ? raw.trim().toLowerCase() : '';
}

export function isValidEmail(email: string): boolean {
  return EMAIL_RE.test(email);
}

export function normalizeUsername(
  raw: unknown,
): { ok: true; value: string | null } | { ok: false; error: string } {
  if (raw === undefined || raw === null || raw === '') {
    return { ok: true, value: null };
  }
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Username must be text.' };
  }
  const clean = raw.trim().toLowerCase();
  if (!clean) {
    return { ok: true, value: null };
  }
  if (clean.includes('@')) {
    return { ok: false, error: 'Username cannot contain @.' };
  }
  if (!USERNAME_RE.test(clean)) {
    return {
      ok: false,
      error: 'Username must be 3–32 characters using letters, numbers, dots, hyphens, or underscores.',
    };
  }
  return { ok: true, value: clean };
}

export function resolveSignupEmail(
  emailRaw: unknown,
  username: string | null,
): { ok: true; email: string } | { ok: false; error: string } {
  const cleanEmail = typeof emailRaw === 'string' ? emailRaw.trim().toLowerCase() : '';
  if (cleanEmail) {
    if (!isValidEmail(cleanEmail)) {
      return { ok: false, error: 'Please enter a valid email address.' };
    }
    return { ok: true, email: cleanEmail };
  }
  if (username) {
    return { ok: true, email: `${username}@users.wacrm.local` };
  }
  return { ok: false, error: 'Please enter an email address or username.' };
}

export function resolveSessionTtl(remember: unknown): number {
  return remember === true ? REMEMBER_SESSION_TTL_SECONDS : DEFAULT_SESSION_TTL_SECONDS;
}
