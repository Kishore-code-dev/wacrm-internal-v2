import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SESSION_TTL_SECONDS,
  REMEMBER_SESSION_TTL_SECONDS,
  isValidEmail,
  normalizeIdentifier,
  normalizeUsername,
  resolveSessionTtl,
  resolveSignupEmail,
} from './credentials';

describe('auth/credentials', () => {
  it('normalizeIdentifier trims whitespace and lowercases input', () => {
    expect(normalizeIdentifier('  Alex.Morgan  ')).toBe('alex.morgan');
    expect(normalizeIdentifier('  TEAM@WACRM.IO ')).toBe('team@wacrm.io');
    expect(normalizeIdentifier(null)).toBe('');
  });

  it('isValidEmail validates standard email addresses', () => {
    expect(isValidEmail('founder@acme.io')).toBe(true);
    expect(isValidEmail('not-an-email')).toBe(false);
    expect(isValidEmail('bad@domain')).toBe(false);
  });

  it('normalizeUsername accepts empty/null and valid 3-32 char handles', () => {
    expect(normalizeUsername(undefined)).toEqual({ ok: true, value: null });
    expect(normalizeUsername('')).toEqual({ ok: true, value: null });
    expect(normalizeUsername('  Karan_01.dev ')).toEqual({
      ok: true,
      value: 'karan_01.dev',
    });
  });

  it('normalizeUsername rejects invalid characters, @ symbols, and short names', () => {
    expect(normalizeUsername('ab').ok).toBe(false);
    expect(normalizeUsername('has space').ok).toBe(false);
    expect(normalizeUsername('user@domain.com').ok).toBe(false);
    expect(normalizeUsername(123).ok).toBe(false);
  });

  it('resolveSignupEmail prefers explicit email and falls back to username synthetic email', () => {
    expect(resolveSignupEmail('  Founder@Acme.io ', 'founder')).toEqual({
      ok: true,
      email: 'founder@acme.io',
    });
    expect(resolveSignupEmail('', 'founder')).toEqual({
      ok: true,
      email: 'founder@users.wacrm.local',
    });
    expect(resolveSignupEmail('invalid-email', 'founder').ok).toBe(false);
    expect(resolveSignupEmail('', null).ok).toBe(false);
  });

  it('resolveSessionTtl switches between default 7d and remember 30d', () => {
    expect(resolveSessionTtl(false)).toBe(DEFAULT_SESSION_TTL_SECONDS);
    expect(resolveSessionTtl(undefined)).toBe(DEFAULT_SESSION_TTL_SECONDS);
    expect(resolveSessionTtl(true)).toBe(REMEMBER_SESSION_TTL_SECONDS);
  });
});
