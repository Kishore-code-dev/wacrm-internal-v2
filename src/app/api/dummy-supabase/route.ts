import { NextResponse } from 'next/server';
import { handleDummySupabaseRequest } from '@/lib/supabase/dummy-store';

export async function POST(request: Request) {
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
