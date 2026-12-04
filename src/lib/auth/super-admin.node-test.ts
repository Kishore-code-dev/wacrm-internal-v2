import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluateSuperAdminStatus, parsePlatformAdminEmails } from './super-admin';

test('parsePlatformAdminEmails trims, lowercases, and ignores empties', () => {
  const set = parsePlatformAdminEmails(' Admin@Acme.com , , ops@company.io ');
  assert.deepEqual([...set], ['admin@acme.com', 'ops@company.io']);
});

test('configured PLATFORM_ADMIN_EMAILS strictly gates Super Admin privileges', () => {
  assert.equal(
    evaluateSuperAdminStatus({
      userId: 'u-first',
      email: 'tenant1@company-a.com',
      configuredEmailsRaw: 'super@platform.io',
      earliestUserId: 'u-first',
      earliestEmail: 'tenant1@company-a.com',
    }),
    false,
  );
  assert.equal(
    evaluateSuperAdminStatus({
      userId: 'u-second',
      email: 'Super@Platform.io',
      configuredEmailsRaw: 'super@platform.io',
      earliestUserId: 'u-first',
      earliestEmail: 'tenant1@company-a.com',
    }),
    true,
  );
});

test('zero-config preview fallback grants Super Admin only to the earliest registered user', () => {
  assert.equal(
    evaluateSuperAdminStatus({
      userId: 'u-first',
      email: 'owner@platform.local',
      configuredEmailsRaw: '',
      earliestUserId: 'u-first',
      earliestEmail: 'owner@platform.local',
    }),
    true,
  );
  assert.equal(
    evaluateSuperAdminStatus({
      userId: 'u-tenant-2',
      email: 'ceo@othercompany.com',
      configuredEmailsRaw: '',
      earliestUserId: 'u-first',
      earliestEmail: 'owner@platform.local',
    }),
    false,
  );
});
