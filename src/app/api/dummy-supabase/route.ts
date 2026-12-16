import { NextResponse } from 'next/server';
import { isDummySupabaseEnv } from '@/lib/supabase/dummy-fetch';
import { ensureDummyDiskPersistence } from '@/lib/supabase/dummy-disk';
import { handleDummySupabaseRequest } from '@/lib/supabase/dummy-store';

export async function POST(request: Request) {
  if (!isDummySupabaseEnv()) {
    return NextResponse.json({ error: 'Demo store endpoint is disabled in live database mode' }, { status: 403 });
  }
  ensureDummyDiskPersistence();
  const payload = await request.json().catch(() => null);
  if (!payload || typeof payload.url !== 'string') {
    return NextResponse.json({ error: 'Invalid dummy request payload' }, { status: 400 });
  }

  const res = handleDummySupabaseRequest({
    url: payload.url,
    method: typeof payload.method === 'string' ? payload.method : 'GET',
    headers:
      payload.headers && typeof payload.headers === 'object'
        ? (payload.headers as Record<string, string>)
        : {},
    body: payload.body,
  });

  if ((payload.method || 'GET').toUpperCase() === 'HEAD') {
    return new NextResponse(null, { status: res.status, headers: res.headers });
  }

  return NextResponse.json(res.body, {
    status: res.status,
    headers: res.headers,
  });
}
