import test from 'node:test';
import assert from 'node:assert/strict';
import { resolvePublicMediaUrl } from './meta-social';

test('resolvePublicMediaUrl passes through public HTTPS URLs and detects video extensions', () => {
  const img = resolvePublicMediaUrl('https://cdn.example.com/launch/banner.jpg');
  assert.equal(img.url, 'https://cdn.example.com/launch/banner.jpg');
  assert.equal(img.isVideo, false);

  const vid = resolvePublicMediaUrl('https://cdn.example.com/reels/promo.mp4?v=1');
  assert.equal(vid.url, 'https://cdn.example.com/reels/promo.mp4?v=1');
  assert.equal(vid.isVideo, true);
});

test('resolvePublicMediaUrl resolves relative /api/storage paths using siteBaseUrl', () => {
  const prev = process.env.NEXT_PUBLIC_SITE_URL;
  delete process.env.NEXT_PUBLIC_SITE_URL;

  try {
    const resolved = resolvePublicMediaUrl(
      '/api/storage/chat-media/account-1/social/banner.png',
      'https://ais-dev-3to36x3dwlcbfgo4l6dhmw-72492747877.asia-southeast1.run.app/',
    );
    assert.equal(
      resolved.url,
      'https://ais-dev-3to36x3dwlcbfgo4l6dhmw-72492747877.asia-southeast1.run.app/api/storage/chat-media/account-1/social/banner.png',
    );
    assert.equal(resolved.isVideo, false);

    const missingBase = resolvePublicMediaUrl('/api/storage/chat-media/account-1/social/banner.png');
    assert.equal(missingBase.url, null);
    assert.match(missingBase.reason || '', /NEXT_PUBLIC_SITE_URL/);
  } finally {
    if (prev !== undefined) process.env.NEXT_PUBLIC_SITE_URL = prev;
    else delete process.env.NEXT_PUBLIC_SITE_URL;
  }
});

test('resolvePublicMediaUrl rejects non-public data: URIs with a clear message', () => {
  const res = resolvePublicMediaUrl('data:image/png;base64,iVBORw0KGgo=');
  assert.equal(res.url, null);
  assert.equal(res.isVideo, false);
  assert.match(res.reason || '', /publicly reachable HTTPS/i);
});
