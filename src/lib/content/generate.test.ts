import { test } from 'vitest';
import assert from 'node:assert/strict';
import { buildMarketingVisualSvgDataUri, wrapSvgLines } from './generate';

test('wrapSvgLines splits long headlines into bounded multi-line chunks', () => {
  const lines = wrapSvgLines(
    'Spring Flash Sale Across WhatsApp Instagram and Facebook CRM Automation',
    22,
    3,
  );
  assert.ok(lines.length >= 2 && lines.length <= 3);
  for (const line of lines) {
    assert.ok(line.length <= 22, `line too long: ${line}`);
  }
});

test('buildMarketingVisualSvgDataUri escapes XML entities and includes tspan lines', () => {
  const uri = buildMarketingVisualSvgDataUri({
    headline: '50% Off <VIP> & Fast Setup Across Channels',
    subheadline: 'Convert website & social inquiries directly on WhatsApp',
    badgeText: 'SPRING & SALE',
    ctaText: 'Book Demo',
    accentHex: '#16a34a',
    layoutVariant: 'square',
  });
  assert.ok(uri.startsWith('data:image/svg+xml;utf8,'));
  const decoded = decodeURIComponent(uri.replace('data:image/svg+xml;utf8,', ''));
  assert.ok(decoded.includes('&lt;VIP&gt;'));
  assert.ok(decoded.includes('&amp;'));
  assert.ok(decoded.includes('<tspan'));
  assert.ok(decoded.includes('#16a34a'));
});
