import { NextResponse } from 'next/server';
import { isSqlEnabled } from '@/lib/sql/config';
import { getMysqlSession } from '@/lib/auth/session';
import { handleMysqlSupabaseRequest } from '@/lib/mysql/query-engine';
import { PUBLIC_RPCS, type MysqlAuthScope } from '@/lib/mysql/rpcs';

export const dynamic = 'force-dynamic';

function extractRpcName(rawUrl: string): string | null {
  try {
    const u = new URL(rawUrl, 'https://sql.local');
    const idx = u.pathname.indexOf('/rest/v1/rpc/');
    if (idx === -1) return null;
    return u.pathname.slice(idx + '/rest/v1/rpc/'.length).replace(/\/+$/, '') || null;
  } catch {
    return null;
  }
}

export async function POST(request: Request) {
  if (!isSqlEnabled()) {
    return NextResponse.json(
      { error: 'SQL database provider is not enabled' },
      { status: 400 },
    );
  }

  let payload: {
    url?: string;
    method?: string;
    headers?: Record<string, string>;
    body?: unknown;
  };
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400 });
  }

  if (!payload?.url || typeof payload.url !== 'string') {
    return NextResponse.json({ error: 'Missing target request url' }, { status: 400 });
  }

  const session = await getMysqlSession(request);
  let scope: MysqlAuthScope;

  if (session) {
    scope = {
      kind: 'user',
      userId: session.userId,
      accountId: session.accountId,
      role: session.role,
    };
  } else {
    const rpcName = extractRpcName(payload.url);
    if (rpcName && PUBLIC_RPCS.has(rpcName)) {
      scope = { kind: 'public' };
    } else {
      return NextResponse.json({ message: 'Authentication required' }, { status: 401 });
    }
  }

  const method = (payload.method || 'GET').toUpperCase();
  const res = await handleMysqlSupabaseRequest(
    {
      url: payload.url,
      method,
      headers: payload.headers ?? {},
      body: payload.body,
    },
    scope,
  );

  if (method === 'HEAD') {
    return new NextResponse(null, { status: res.status, headers: res.headers });
  }

  return NextResponse.json(res.body, {
    status: res.status,
    headers: res.headers,
  });
}
