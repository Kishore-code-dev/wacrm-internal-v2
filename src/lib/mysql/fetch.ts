import type { SupabaseClient } from '@supabase/supabase-js';
import { handleMysqlSupabaseRequest } from './query-engine';
import type { MysqlAuthScope } from './rpcs';
import {
  buildMysqlPublicUrl,
  deleteMysqlMedia,
  saveMysqlMedia,
} from './storage';

async function readBodyBytes(fileBody: unknown): Promise<Buffer> {
  if (Buffer.isBuffer(fileBody)) return fileBody;
  if (fileBody instanceof Uint8Array) return Buffer.from(fileBody);
  if (fileBody instanceof ArrayBuffer) return Buffer.from(fileBody);
  if (typeof fileBody === 'string') return Buffer.from(fileBody, 'utf8');
  if (fileBody && typeof (fileBody as Blob).arrayBuffer === 'function') {
    const ab = await (fileBody as Blob).arrayBuffer();
    return Buffer.from(ab);
  }
  throw new Error('Unsupported upload body type');
}

export function createMysqlServerFetch(scope: MysqlAuthScope): typeof fetch {
  return async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const reqUrl =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;
    const method = (
      init?.method ||
      (typeof input !== 'string' && !(input instanceof URL) ? input.method : 'GET')
    ).toUpperCase();

    const headersObj: Record<string, string> = {};
    const rawHeaders = new Headers(
      (init?.headers as HeadersInit | undefined) ||
        (typeof input !== 'string' && !(input instanceof URL) ? input.headers : undefined),
    );
    rawHeaders.forEach((value, key) => {
      headersObj[key] = value;
    });

    let body: unknown = init?.body;
    if (body instanceof Uint8Array || body instanceof ArrayBuffer) {
      body = '[binary-upload]';
    }

    const res = await handleMysqlSupabaseRequest(
      {
        url: reqUrl,
        method,
        headers: headersObj,
        body,
      },
      scope,
    );

    if (method === 'HEAD') {
      return new Response(null, { status: res.status, headers: res.headers });
    }

    return new Response(JSON.stringify(res.body), {
      status: res.status,
      headers: res.headers,
    });
  };
}

export function attachMysqlStorageAdapter(
  client: SupabaseClient,
  scope: MysqlAuthScope,
  fallbackAccountId?: string,
): void {
  const resolveAccountId = (): string | null => {
    if (scope.kind === 'user') return scope.accountId;
    if (fallbackAccountId) return fallbackAccountId;
    return null;
  };

  const storageStub = {
    from(bucket: string) {
      return {
        async upload(
          path: string,
          fileBody: unknown,
          options?: { contentType?: string; upsert?: boolean; cacheControl?: string },
        ) {
          try {
            let accountId = resolveAccountId();
            if (!accountId && scope.kind === 'admin') {
              const match = path.match(/^account-([^/]+)\//);
              accountId = match?.[1] ?? 'system';
            }
            if (!accountId) {
              return { data: null, error: { message: 'Authentication required' } };
            }
            const bytes = await readBodyBytes(fileBody);
            const saved = await saveMysqlMedia({
              accountId,
              bucket,
              path,
              mimeType:
                options?.contentType ||
                (fileBody && typeof (fileBody as Blob).type === 'string'
                  ? (fileBody as Blob).type
                  : undefined),
              bytes,
              upsert: Boolean(options?.upsert),
            });
            return {
              data: { id: saved.id, path: saved.path, fullPath: `${bucket}/${saved.path}` },
              error: null,
            };
          } catch (err) {
            return {
              data: null,
              error: { message: err instanceof Error ? err.message : 'Upload failed' },
            };
          }
        },
        getPublicUrl(path: string) {
          return {
            data: {
              publicUrl: buildMysqlPublicUrl(bucket, path),
            },
          };
        },
        async remove(paths: string[]) {
          try {
            const accountId = resolveAccountId();
            if (!accountId) {
              return { data: null, error: { message: 'Authentication required' } };
            }
            const deleted = await deleteMysqlMedia({ accountId, bucket, paths });
            return { data: deleted.map((name) => ({ name })), error: null };
          } catch (err) {
            return {
              data: null,
              error: { message: err instanceof Error ? err.message : 'Delete failed' },
            };
          }
        },
      };
    },
  };

  Object.defineProperty(client, 'storage', {
    value: storageStub,
    configurable: true,
    writable: true,
  });
}
