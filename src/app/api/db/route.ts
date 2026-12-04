import { NextResponse } from 'next/server';
import { isSqlEnabled } from '@/lib/sql/config';
import { getMysqlSession } from '@/lib/auth/session';
import { handleMysqlSupabaseRequest } from '@/lib/mysql/query-engine';
import { PUBLIC_RPCS, type MysqlAuthScope } from '@/lib/mysql/rpcs';
import { verifySameOriginMutation } from '@/lib/security/origin';
import { assertTenantNotSuspended, TenantSuspendedError } from '@/lib/saas/quotas';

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

  const originCheck = verifySameOriginMutation(request);
  if (!originCheck.ok) {
    return NextResponse.json({ message: originCheck.reason }, { status: 403 });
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
  const method = (payload.method || 'GET').toUpperCase();
  let scope: MysqlAuthScope;

  if (session) {
    if (method !== 'GET' && method !== 'HEAD') {
      try {
        await assertTenantNotSuspended(session.accountId);
      } catch (err) {
        if (err instanceof TenantSuspendedError) {
          return NextResponse.json(
            { message: err.message, code: '42501' },
            { status: 403 },
          );
        }
        throw err;
      }
    }
    scope = {
      kind: 'user',
      userId: session.userId,
      accountId: session.accountId,
      role: session.role,
      clientApi: true,
    };
  } else {
    const rpcName = extractRpcName(payload.url);
    if (rpcName && PUBLIC_RPCS.has(rpcName)) {
      scope = { kind: 'public' };
    } else {
      return NextResponse.json({ message: 'Authentication required' }, { status: 401 });
    }
  }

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
