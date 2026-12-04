import crypto from 'node:crypto';
import {
  ensureSqlSchema,
  getSqlDialect,
  getSqlPool,
  sqlDatetime,
  type SqlRow,
} from '@/lib/sql/driver';
import { buildMysqlPublicUrl } from './public-url';

export { buildMysqlPublicUrl };
export const MAX_MEDIA_BYTES = 16 * 1024 * 1024;

const BUCKET_RE = /^[a-z0-9][a-z0-9_-]{0,62}$/i;

export function sanitizeBucketName(bucket: string): string | null {
  const trimmed = bucket.trim();
  if (!BUCKET_RE.test(trimmed)) return null;
  return trimmed;
}

export function sanitizeStoragePath(rawPath: string): string | null {
  const normalized = rawPath.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
  if (!normalized || normalized.length > 500 || normalized.includes('\0')) {
    return null;
  }
  const parts = normalized.split('/');
  for (const part of parts) {
    if (!part || part === '.' || part === '..') return null;
  }
  return parts.join('/');
}

export async function saveMysqlMedia(args: {
  accountId: string;
  bucket: string;
  path: string;
  mimeType?: string | null;
  bytes: Buffer;
  upsert?: boolean;
}): Promise<{ id: string; bucket: string; path: string; sizeBytes: number }> {
  const cleanBucket = sanitizeBucketName(args.bucket);
  const cleanPath = sanitizeStoragePath(args.path);
  if (!cleanBucket || !cleanPath) {
    throw new Error('Invalid storage bucket or path');
  }
  if (args.bytes.byteLength > MAX_MEDIA_BYTES) {
    throw new Error('File exceeds 16 MB storage limit');
  }

  await ensureSqlSchema();
  const pool = getSqlPool();
  const dialect = getSqlDialect();
  const id = crypto.randomUUID();
  const mimeType = args.mimeType?.trim() || 'application/octet-stream';
  const nowDt = sqlDatetime();

  if (args.upsert) {
    const [existing] = await pool.query<SqlRow>(
      `SELECT id, account_id FROM stored_media WHERE bucket = ? AND path = ? LIMIT 1`,
      [cleanBucket, cleanPath],
    );
    if (existing.length > 0 && String(existing[0].account_id) !== args.accountId) {
      throw new Error('Forbidden: storage path belongs to another workspace');
    }

    if (dialect === 'postgres') {
      await pool.query(
        `INSERT INTO stored_media (id, account_id, bucket, path, mime_type, data, size_bytes, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (bucket, path) DO UPDATE SET
           mime_type = EXCLUDED.mime_type,
           data = EXCLUDED.data,
           size_bytes = EXCLUDED.size_bytes
         WHERE stored_media.account_id = EXCLUDED.account_id`,
        [id, args.accountId, cleanBucket, cleanPath, mimeType, args.bytes, args.bytes.byteLength, nowDt],
      );
    } else if (existing.length > 0) {
      await pool.query(
        `UPDATE stored_media
         SET mime_type = ?, data = ?, size_bytes = ?
         WHERE bucket = ? AND path = ? AND account_id = ?`,
        [mimeType, args.bytes, args.bytes.byteLength, cleanBucket, cleanPath, args.accountId],
      );
    } else {
      await pool.query(
        `INSERT INTO stored_media (id, account_id, bucket, path, mime_type, data, size_bytes, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, args.accountId, cleanBucket, cleanPath, mimeType, args.bytes, args.bytes.byteLength, nowDt],
      );
    }
  } else {
    const [existing] = await pool.query<SqlRow>(
      `SELECT id FROM stored_media WHERE bucket = ? AND path = ? LIMIT 1`,
      [cleanBucket, cleanPath],
    );
    if (existing.length > 0) {
      throw new Error('The resource already exists');
    }
    await pool.query(
      `INSERT INTO stored_media (id, account_id, bucket, path, mime_type, data, size_bytes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, args.accountId, cleanBucket, cleanPath, mimeType, args.bytes, args.bytes.byteLength, nowDt],
    );
  }

  return {
    id,
    bucket: cleanBucket,
    path: cleanPath,
    sizeBytes: args.bytes.byteLength,
  };
}

export async function getMysqlMedia(args: {
  bucket: string;
  path: string;
}): Promise<{ mimeType: string; data: Buffer; sizeBytes: number } | null> {
  const cleanBucket = sanitizeBucketName(args.bucket);
  const cleanPath = sanitizeStoragePath(args.path);
  if (!cleanBucket || !cleanPath) return null;

  await ensureSqlSchema();
  const pool = getSqlPool();
  const [rows] = await pool.query<SqlRow>(
    `SELECT mime_type, data, size_bytes FROM stored_media WHERE bucket = ? AND path = ? LIMIT 1`,
    [cleanBucket, cleanPath],
  );
  if (rows.length === 0) return null;

  const row = rows[0];
  const data = Buffer.isBuffer(row.data)
    ? row.data
    : Buffer.from(row.data as Uint8Array);

  return {
    mimeType: typeof row.mime_type === 'string' && row.mime_type ? row.mime_type : 'application/octet-stream',
    data,
    sizeBytes: Number(row.size_bytes ?? data.byteLength),
  };
}

export async function deleteMysqlMedia(args: {
  accountId: string;
  bucket: string;
  paths: string[];
}): Promise<string[]> {
  const cleanBucket = sanitizeBucketName(args.bucket);
  if (!cleanBucket || args.paths.length === 0) return [];

  const cleanPaths = args.paths
    .map((p) => sanitizeStoragePath(p))
    .filter((p): p is string => Boolean(p));
  if (cleanPaths.length === 0) return [];

  await ensureSqlSchema();
  const pool = getSqlPool();
  const placeholders = cleanPaths.map(() => '?').join(', ');
  await pool.query(
    `DELETE FROM stored_media WHERE account_id = ? AND bucket = ? AND path IN (${placeholders})`,
    [args.accountId, cleanBucket, ...cleanPaths],
  );
  return cleanPaths;
}
