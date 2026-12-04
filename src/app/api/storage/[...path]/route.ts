import { NextResponse } from 'next/server';
import { isSqlEnabled } from '@/lib/sql/config';
import { getMysqlSession } from '@/lib/auth/session';
import {
  buildMysqlPublicUrl,
  deleteMysqlMedia,
  getMysqlMedia,
  MAX_MEDIA_BYTES,
  sanitizeBucketName,
  sanitizeStoragePath,
  saveMysqlMedia,
} from '@/lib/mysql/storage';

export const dynamic = 'force-dynamic';

type RouteContext = {
  params: Promise<{ path: string[] }>;
};

export async function GET(_request: Request, context: RouteContext) {
  if (!isSqlEnabled()) {
    return NextResponse.json({ error: 'Storage endpoint only active in SQL mode' }, { status: 404 });
  }

  const { path: segments } = await context.params;
  if (!segments || segments.length < 2) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  const bucket = decodeURIComponent(segments[0]);
  const objectPath = segments.slice(1).map((s) => decodeURIComponent(s)).join('/');
  const media = await getMysqlMedia({ bucket, path: objectPath });

  if (!media) {
    return NextResponse.json({ error: 'Media not found' }, { status: 404 });
  }

  return new NextResponse(new Uint8Array(media.data), {
    status: 200,
    headers: {
      'Content-Type': media.mimeType,
      'Content-Length': String(media.sizeBytes),
      'Cache-Control': 'public, max-age=31536000, immutable',
    },
  });
}

export async function POST(request: Request, context: RouteContext) {
  if (!isSqlEnabled()) {
    return NextResponse.json({ error: 'SQL mode is not enabled' }, { status: 400 });
  }

  const session = await getMysqlSession(request);
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { path: segments } = await context.params;
  if (!segments || segments.length < 1) {
    return NextResponse.json({ error: 'Missing bucket or path' }, { status: 400 });
  }

  const rawBucket = decodeURIComponent(segments[0]);
  const bucket = sanitizeBucketName(rawBucket);
  if (!bucket) {
    return NextResponse.json({ error: 'Invalid bucket name' }, { status: 400 });
  }

  const upsertHeader =
    request.headers.get('x-upsert')?.toLowerCase() === 'true' ||
    new URL(request.url).searchParams.get('upsert') === 'true';

  const contentTypeHeader = request.headers.get('content-type') || '';
  let objectPath = segments.slice(1).map((s) => decodeURIComponent(s)).join('/');
  let mimeType = contentTypeHeader.split(';')[0].trim() || 'application/octet-stream';
  let bytes: Buffer;
  let upsert = upsertHeader;

  if (contentTypeHeader.includes('multipart/form-data')) {
    const form = await request.formData();
    const file = form.get('file');
    if (!(file instanceof Blob)) {
      return NextResponse.json({ error: 'Missing file in form data' }, { status: 400 });
    }
    const formPath = form.get('path');
    if (!objectPath && typeof formPath === 'string') {
      objectPath = formPath;
    }
    if (form.get('upsert') === 'true') upsert = true;
    mimeType = file.type || 'application/octet-stream';
    bytes = Buffer.from(await file.arrayBuffer());
  } else {
    bytes = Buffer.from(await request.arrayBuffer());
  }

  if (bytes.byteLength > MAX_MEDIA_BYTES) {
    return NextResponse.json({ error: 'File exceeds 16 MB limit' }, { status: 413 });
  }

  const cleanPath = sanitizeStoragePath(objectPath);
  if (!cleanPath) {
    return NextResponse.json({ error: 'Invalid object path' }, { status: 400 });
  }

  try {
    const saved = await saveMysqlMedia({
      accountId: session.accountId,
      bucket,
      path: cleanPath,
      mimeType,
      bytes,
      upsert,
    });
    return NextResponse.json({
      Key: `${saved.bucket}/${saved.path}`,
      Id: saved.id,
      path: saved.path,
      publicUrl: buildMysqlPublicUrl(saved.bucket, saved.path),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Upload failed';
    const status = msg.includes('already exists') ? 409 : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}

export async function DELETE(request: Request, context: RouteContext) {
  if (!isSqlEnabled()) {
    return NextResponse.json({ error: 'SQL mode is not enabled' }, { status: 400 });
  }

  const session = await getMysqlSession(request);
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { path: segments } = await context.params;
  if (!segments || segments.length < 1) {
    return NextResponse.json({ error: 'Missing bucket' }, { status: 400 });
  }

  const bucket = sanitizeBucketName(decodeURIComponent(segments[0]));
  if (!bucket) {
    return NextResponse.json({ error: 'Invalid bucket name' }, { status: 400 });
  }

  const urlPath = segments.slice(1).map((s) => decodeURIComponent(s)).join('/');
  const body = (await request.json().catch(() => null)) as {
    paths?: unknown;
    prefixes?: unknown;
  } | null;

  let targetPaths: string[] = [];
  if (Array.isArray(body?.paths)) {
    targetPaths = body.paths.filter((p): p is string => typeof p === 'string');
  } else if (Array.isArray(body?.prefixes)) {
    targetPaths = body.prefixes.filter((p): p is string => typeof p === 'string');
  } else if (urlPath) {
    targetPaths = [urlPath];
  }

  const deleted = await deleteMysqlMedia({
    accountId: session.accountId,
    bucket,
    paths: targetPaths,
  });

  return NextResponse.json({
    data: deleted.map((name) => ({ name })),
    error: null,
  });
}
