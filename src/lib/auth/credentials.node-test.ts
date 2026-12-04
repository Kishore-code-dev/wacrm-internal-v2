import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_SESSION_TTL_SECONDS,
  REMEMBER_SESSION_TTL_SECONDS,
  isValidEmail,
  normalizeIdentifier,
  normalizeUsername,
  resolveSessionTtl,
  resolveSignupEmail,
} from './credentials';
import { buildSessionCookieHeader, isHttpsRequest } from './token';

test('normalizeIdentifier trims whitespace and lowercases input', () => {
  assert.equal(normalizeIdentifier('  Alex.Morgan  '), 'alex.morgan');
  assert.equal(normalizeIdentifier('  TEAM@WACRM.IO '), 'team@wacrm.io');
  assert.equal(normalizeIdentifier(null), '');
});

test('isValidEmail validates standard email addresses', () => {
  assert.equal(isValidEmail('founder@acme.io'), true);
  assert.equal(isValidEmail('not-an-email'), false);
  assert.equal(isValidEmail('bad@domain'), false);
});

test('normalizeUsername accepts empty/null and valid 3-32 char handles', () => {
  assert.deepEqual(normalizeUsername(undefined), { ok: true, value: null });
  assert.deepEqual(normalizeUsername(''), { ok: true, value: null });
  assert.deepEqual(normalizeUsername('  Karan_01.dev '), {
    ok: true,
    value: 'karan_01.dev',
  });
});

test('normalizeUsername rejects invalid characters, @ symbols, and short names', () => {
  assert.equal(normalizeUsername('ab').ok, false);
  assert.equal(normalizeUsername('has space').ok, false);
  assert.equal(normalizeUsername('user@domain.com').ok, false);
  assert.equal(normalizeUsername(123).ok, false);
});

test('resolveSignupEmail prefers explicit email and falls back to username synthetic email', () => {
  assert.deepEqual(resolveSignupEmail('  Founder@Acme.io ', 'founder'), {
    ok: true,
    email: 'founder@acme.io',
  });
  assert.deepEqual(resolveSignupEmail('', 'founder'), {
    ok: true,
    email: 'founder@users.wacrm.local',
  });
  assert.equal(resolveSignupEmail('invalid-email', 'founder').ok, false);
  assert.equal(resolveSignupEmail('', null).ok, false);
});

test('resolveSessionTtl switches between default 7d and remember 30d', () => {
  assert.equal(resolveSessionTtl(false), DEFAULT_SESSION_TTL_SECONDS);
  assert.equal(resolveSessionTtl(undefined), DEFAULT_SESSION_TTL_SECONDS);
  assert.equal(resolveSessionTtl(true), REMEMBER_SESSION_TTL_SECONDS);
});

test('isHttpsRequest and buildSessionCookieHeader emit Partitioned SameSite=None cookies for HTTPS proxies', () => {
  const proxiedReq = new Request('http://localhost:3000/api/auth/bootstrap', {
    headers: { origin: 'https://ais-dev.example.run.app' },
  });
  assert.equal(isHttpsRequest(proxiedReq), true);
  const cookie = buildSessionCookieHeader('tok123', proxiedReq);
  assert.match(cookie, /HttpOnly; Secure; SameSite=None; Partitioned/);

  const localHttpReq = new Request('http://localhost:3000/api/auth/login');
  assert.equal(isHttpsRequest(localHttpReq), false);
  const localCookie = buildSessionCookieHeader('tok123', localHttpReq);
  assert.match(localCookie, /HttpOnly; SameSite=Lax/);
});
