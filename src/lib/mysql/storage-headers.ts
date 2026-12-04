import path from 'node:path';

const SAFE_INLINE_MEDIA_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'audio/mpeg',
  'audio/mp4',
  'audio/ogg',
  'audio/webm',
  'audio/wav',
  'video/mp4',
  'video/webm',
]);

const DANGEROUS_EXTENSIONS = new Set([
  '.html',
  '.htm',
  '.xhtml',
  '.svg',
  '.xml',
  '.js',
  '.mjs',
  '.cjs',
  '.shtml',
]);

function normalizeMimeType(rawMime: string | null | undefined): string {
  const base = (rawMime || '').split(';')[0].trim().toLowerCase();
  return base || 'application/octet-stream';
}

function sanitizeFilename(storagePath: string): string {
  const base = path.posix.basename(storagePath || 'file').replace(/["\\\r\n]/g, '_');
  return base || 'file';
}

export function buildStorageResponseHeaders(
  storagePath: string,
  mimeType: string,
  sizeBytes: number,
): Record<string, string> {
  const cleanMime = normalizeMimeType(mimeType);
  const ext = path.posix.extname(storagePath).toLowerCase();
  const safeName = sanitizeFilename(storagePath);

  const allowInline =
    SAFE_INLINE_MEDIA_TYPES.has(cleanMime) && !DANGEROUS_EXTENSIONS.has(ext);

  const responseContentType = allowInline
    ? cleanMime
    : cleanMime === 'application/pdf' && !DANGEROUS_EXTENSIONS.has(ext)
      ? 'application/pdf'
      : 'application/octet-stream';

  const disposition = allowInline
    ? `inline; filename="${safeName}"`
    : `attachment; filename="${safeName}"`;

  return {
    'Content-Type': responseContentType,
    'Content-Length': String(sizeBytes),
    'Content-Disposition': disposition,
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; sandbox",
    'Cache-Control': 'public, max-age=31536000, immutable',
  };
}
