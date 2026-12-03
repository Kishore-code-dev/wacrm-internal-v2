import { test } from 'vitest';
import assert from 'node:assert/strict';
import { deriveDefaultWidgetKey, normalizeWidgetConfig } from './config';

test('deriveDefaultWidgetKey produces deterministic workspace-scoped wk_ tokens', () => {
  const a1 = deriveDefaultWidgetKey('tenant-alpha');
  const a2 = deriveDefaultWidgetKey('tenant-alpha');
  const b1 = deriveDefaultWidgetKey('tenant-beta');
  assert.ok(a1.startsWith('wk_'));
  assert.equal(a1, a2);
  assert.notEqual(a1, b1);
});

test('normalizeWidgetConfig sanitizes invalid accent colors and empty fields', () => {
  const cfg = normalizeWidgetConfig({
    brandName: '  Acme CRM  ',
    accentColor: 'javascript:alert(1)',
    quickReplies: ['  Pricing  ', '', 'Demo'],
  });
  assert.equal(cfg.brandName, 'Acme CRM');
  assert.match(cfg.accentColor, /^#[0-9a-fA-F]{6}$/);
  assert.deepEqual(cfg.quickReplies, ['Pricing', 'Demo']);
});
