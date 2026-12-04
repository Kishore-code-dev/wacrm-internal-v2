import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluateMutationOrigin } from './origin';

test('allows safe methods regardless of Origin', () => {
  const res = evaluateMutationOrigin({
    method: 'GET',
    hasSessionCookie: true,
    hasBearerAuth: false,
    originHeader: 'https://evil.example',
    refererHeader: null,
    secFetchSite: 'cross-site',
    hostHeader: 'app.crm.local',
    forwardedHostHeader: null,
    requestUrl: 'https://app.crm.local/api/platform',
  });
  assert.equal(res.ok, true);
});

test('allows same-origin browser mutation using forwarded Cloud Run host', () => {
  const res = evaluateMutationOrigin({
    method: 'POST',
    hasSessionCookie: true,
    hasBearerAuth: false,
    originHeader: 'https://preview-abc.run.app',
    refererHeader: 'https://preview-abc.run.app/platform',
    secFetchSite: 'same-origin',
    hostHeader: 'localhost:3000',
    forwardedHostHeader: 'preview-abc.run.app',
    requestUrl: 'http://localhost:3000/api/db',
  });
  assert.equal(res.ok, true);
});

test('blocks cross-origin POST with session cookie from attacker origin', () => {
  const res = evaluateMutationOrigin({
    method: 'POST',
    hasSessionCookie: true,
    hasBearerAuth: false,
    originHeader: 'https://evil-attacker.example',
    refererHeader: 'https://evil-attacker.example/csrf.html',
    secFetchSite: 'cross-site',
    hostHeader: 'app.crm.local',
    forwardedHostHeader: null,
    requestUrl: 'https://app.crm.local/api/db',
  });
  assert.equal(res.ok, false);
});

test('blocks Referer-only cross-origin POST when Origin is stripped', () => {
  const res = evaluateMutationOrigin({
    method: 'PATCH',
    hasSessionCookie: true,
    hasBearerAuth: false,
    originHeader: null,
    refererHeader: 'https://attacker.site/form',
    secFetchSite: 'cross-site',
    hostHeader: 'app.crm.local',
    forwardedHostHeader: null,
    requestUrl: 'https://app.crm.local/api/platform',
  });
  assert.equal(res.ok, false);
});

test('does not block Bearer token API requests', () => {
  const res = evaluateMutationOrigin({
    method: 'POST',
    hasSessionCookie: true,
    hasBearerAuth: true,
    originHeader: 'https://partner.example',
    refererHeader: null,
    secFetchSite: 'cross-site',
    hostHeader: 'app.crm.local',
    forwardedHostHeader: null,
    requestUrl: 'https://app.crm.local/api/v1/messages',
  });
  assert.equal(res.ok, true);
});
