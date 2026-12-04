import assert from 'node:assert/strict';
import test from 'node:test';
import { buildStorageResponseHeaders } from './storage-headers';

test('serves safe raster images inline with nosniff and sandbox CSP', () => {
  const headers = buildStorageResponseHeaders('avatars/photo.png', 'image/png', 1024);
  assert.equal(headers['Content-Type'], 'image/png');
  assert.match(headers['Content-Disposition'], /^inline;/);
  assert.equal(headers['X-Content-Type-Options'], 'nosniff');
  assert.equal(headers['Content-Security-Policy'], "default-src 'none'; sandbox");
});

test('downgrades HTML uploads to attachment octet-stream', () => {
  const headers = buildStorageResponseHeaders('docs/payload.html', 'text/html; charset=utf-8', 512);
  assert.equal(headers['Content-Type'], 'application/octet-stream');
  assert.match(headers['Content-Disposition'], /^attachment;/);
  assert.equal(headers['X-Content-Type-Options'], 'nosniff');
  assert.equal(headers['Content-Security-Policy'], "default-src 'none'; sandbox");
});

test('downgrades SVG uploads with active extension or SVG MIME to attachment octet-stream', () => {
  const h1 = buildStorageResponseHeaders('uploads/logo.svg', 'image/svg+xml', 300);
  const h2 = buildStorageResponseHeaders('uploads/disguised.svg', 'image/png', 300);
  assert.equal(h1['Content-Type'], 'application/octet-stream');
  assert.match(h1['Content-Disposition'], /^attachment;/);
  assert.equal(h2['Content-Type'], 'application/octet-stream');
  assert.match(h2['Content-Disposition'], /^attachment;/);
});
