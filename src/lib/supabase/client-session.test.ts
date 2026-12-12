import { afterEach, describe, it, vi } from 'vitest';
import assert from 'node:assert/strict';
import {
  fetchBrowserSessionPayload,
  invalidateBrowserSessionCache,
  seedBrowserSessionCache,
} from './client';
import { serializeSessionForClient, type MysqlSessionContext } from '@/lib/auth/session';

const originalFetch = globalThis.fetch;

afterEach(() => {
  invalidateBrowserSessionCache();
  globalThis.fetch = originalFetch;
});

describe('browser session caching and deduplication', () => {
  it('returns SSR seeded payload with zero fetch calls and refreshes when invalidated', async () => {
    const fetchMock = vi.fn();
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    seedBrowserSessionCache({
      authenticated: true,
      isSuperAdmin: false,
      user: { id: 'u1', email: 'a@example.com' },
      profile: null,
      account: { id: 'a1', name: 'Workspace', default_currency: 'INR' },
    });

    const first = await fetchBrowserSessionPayload();
    assert.equal(first.authenticated, true);
    assert.equal(first.user?.id, 'u1');
    assert.equal(fetchMock.mock.calls.length, 0);

    invalidateBrowserSessionCache();
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          authenticated: true,
          isSuperAdmin: true,
          user: { id: 'u1', email: 'a@example.com' },
          profile: null,
          account: { id: 'a1', name: 'Workspace', default_currency: 'INR' },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    );

    const refreshed = await fetchBrowserSessionPayload();
    assert.equal(refreshed.isSuperAdmin, true);
    assert.equal(fetchMock.mock.calls.length, 1);
  });

  it('deduplicates concurrent /api/auth/session calls into a single network request', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          authenticated: true,
          isSuperAdmin: false,
          user: { id: 'u2', email: 'b@example.com' },
          profile: null,
          account: null,
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const results = await Promise.all(
      Array.from({ length: 12 }, () => fetchBrowserSessionPayload()),
    );
    assert.equal(fetchMock.mock.calls.length, 1);
    for (const r of results) {
      assert.equal(r.user?.id, 'u2');
    }

    // forceRefresh triggers a fresh fetch bypassing TTL cache
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          authenticated: false,
          isSuperAdmin: false,
          user: null,
          profile: null,
          account: null,
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    );
    const forced = await fetchBrowserSessionPayload({ forceRefresh: true });
    assert.equal(forced.authenticated, false);
    assert.equal(fetchMock.mock.calls.length, 2);
  });
});

describe('serializeSessionForClient', () => {
  it('handles null session safely', () => {
    const res = serializeSessionForClient(null);
    assert.deepEqual(res, {
      authenticated: false,
      isSuperAdmin: false,
      user: null,
      profile: null,
      account: null,
    });
  });

  it('maps MysqlSessionContext cleanly without exposing internal subscription/token metadata', () => {
    const ctx: MysqlSessionContext = {
      userId: 'usr-1',
      username: 'alice',
      hasLocalPassword: true,
      email: 'alice@example.com',
      fullName: 'Alice',
      accountId: 'acc-1',
      accountName: 'Acme India',
      defaultCurrency: 'INR',
      role: 'owner',
      isSuperAdmin: true,
      profile: {
        id: 'prof-1',
        user_id: 'usr-1',
        full_name: 'Alice',
        email: 'alice@example.com',
        avatar_url: null,
        role: 'owner',
        beta_features: ['flows'],
        account_id: 'acc-1',
        account_role: 'owner',
      },
      subscription: null,
    };

    const res = serializeSessionForClient(ctx);
    assert.equal(res.authenticated, true);
    assert.equal(res.isSuperAdmin, true);
    assert.equal(res.user?.id, 'usr-1');
    assert.equal(res.account?.default_currency, 'INR');
    assert.equal('subscription' in res, false);
  });
});
