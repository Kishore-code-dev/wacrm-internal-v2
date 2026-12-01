export type ApiErrorCode =
  | 'unauthorized'
  | 'forbidden'
  | 'not_found'
  | 'validation_error'
  | 'conflict'
  | 'rate_limited'
  | 'timeout'
  | 'network_error'
  | 'aborted'
  | 'server_error'
  | 'unknown';

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: ApiErrorCode;
  readonly details?: unknown;
  readonly isRetryable: boolean;

  constructor(opts: {
    message: string;
    status: number;
    code: ApiErrorCode;
    details?: unknown;
    isRetryable?: boolean;
  }) {
    super(opts.message);
    this.name = 'ApiClientError';
    this.status = opts.status;
    this.code = opts.code;
    this.details = opts.details;
    this.isRetryable = Boolean(opts.isRetryable);
  }
}

export function mapHttpStatusToErrorCode(status: number): ApiErrorCode {
  if (status === 401) return 'unauthorized';
  if (status === 403) return 'forbidden';
  if (status === 404) return 'not_found';
  if (status === 409) return 'conflict';
  if (status === 400 || status === 422) return 'validation_error';
  if (status === 429) return 'rate_limited';
  if (status >= 500) return 'server_error';
  return 'unknown';
}

export function normalizeApiError(err: unknown): ApiClientError {
  if (err instanceof ApiClientError) return err;
  if (err instanceof DOMException && err.name === 'AbortError') {
    return new ApiClientError({
      message: 'Request cancelled',
      status: 0,
      code: 'aborted',
      isRetryable: false,
    });
  }
  if (err instanceof Error) {
    if (err.message.toLowerCase().includes('timeout')) {
      return new ApiClientError({
        message: 'Request timed out. Please retry.',
        status: 408,
        code: 'timeout',
        isRetryable: true,
      });
    }
    return new ApiClientError({
      message: err.message || 'Unexpected network error',
      status: 0,
      code: 'network_error',
      isRetryable: true,
    });
  }
  return new ApiClientError({
    message: 'Unexpected error communicating with server',
    status: 0,
    code: 'unknown',
    isRetryable: false,
  });
}

export interface ApiRequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  headers?: Record<string, string>;
  signal?: AbortSignal;
  timeoutMs?: number;
  retries?: number;
  cache?: RequestCache;
}

const DEFAULT_TIMEOUT_MS = 12_000;

export async function apiRequest<T = unknown>(
  url: string,
  options: ApiRequestOptions = {},
): Promise<T> {
  const method = options.method ?? 'GET';
  const maxRetries = options.retries ?? (method === 'GET' ? 2 : 0);
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  let attempt = 0;
  let lastErr: ApiClientError | null = null;

  while (attempt <= maxRetries) {
    if (options.signal?.aborted) {
      throw new ApiClientError({
        message: 'Request cancelled',
        status: 0,
        code: 'aborted',
        isRetryable: false,
      });
    }

    const controller = new AbortController();
    const onExternalAbort = () => controller.abort();
    options.signal?.addEventListener('abort', onExternalAbort, { once: true });

    let timedOut = false;
    const timeoutId = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);

    try {
      const init: RequestInit = {
        method,
        signal: controller.signal,
        cache: options.cache ?? (method === 'GET' ? 'no-store' : undefined),
        headers: {
          ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
          ...(options.headers ?? {}),
        },
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      };

      const res = await fetch(url, init);
      const text = await res.text();
      let parsed: Record<string, unknown> = {};
      if (text) {
        try {
          parsed = JSON.parse(text) as Record<string, unknown>;
        } catch {
          parsed = { raw: text };
        }
      }

      if (!res.ok) {
        const code = mapHttpStatusToErrorCode(res.status);
        const msg =
          typeof parsed.error === 'string' && parsed.error
            ? parsed.error
            : code === 'unauthorized'
              ? 'Session expired or not signed in.'
              : code === 'forbidden'
                ? 'Permission denied for your workspace role.'
                : `Request failed (${res.status})`;

        const apiErr = new ApiClientError({
          message: msg,
          status: res.status,
          code,
          details: parsed,
          isRetryable: res.status >= 500 || res.status === 429,
        });

        if (apiErr.isRetryable && attempt < maxRetries && method === 'GET') {
          lastErr = apiErr;
          attempt += 1;
          await new Promise((r) => setTimeout(r, 150 * attempt));
          continue;
        }
        throw apiErr;
      }

      return parsed as T;
    } catch (err) {
      if (err instanceof ApiClientError) {
        throw err;
      }
      if (timedOut) {
        lastErr = new ApiClientError({
          message: 'Request timed out. Please retry.',
          status: 408,
          code: 'timeout',
          isRetryable: true,
        });
      } else if (options.signal?.aborted) {
        throw new ApiClientError({
          message: 'Request cancelled',
          status: 0,
          code: 'aborted',
          isRetryable: false,
        });
      } else {
        lastErr = normalizeApiError(err);
      }

      if (lastErr.isRetryable && attempt < maxRetries && method === 'GET') {
        attempt += 1;
        await new Promise((r) => setTimeout(r, 150 * attempt));
        continue;
      }
      throw lastErr;
    } finally {
      clearTimeout(timeoutId);
      options.signal?.removeEventListener('abort', onExternalAbort);
    }
  }

  throw lastErr ?? normalizeApiError(new Error('Request failed'));
}

export const apiClient = {
  get: <T = unknown>(url: string, opts?: Omit<ApiRequestOptions, 'method' | 'body'>) =>
    apiRequest<T>(url, { ...opts, method: 'GET' }),
  post: <T = unknown>(url: string, body?: unknown, opts?: Omit<ApiRequestOptions, 'method' | 'body'>) =>
    apiRequest<T>(url, { ...opts, method: 'POST', body }),
  patch: <T = unknown>(url: string, body?: unknown, opts?: Omit<ApiRequestOptions, 'method' | 'body'>) =>
    apiRequest<T>(url, { ...opts, method: 'PATCH', body }),
  delete: <T = unknown>(url: string, opts?: Omit<ApiRequestOptions, 'method'>) =>
    apiRequest<T>(url, { ...opts, method: 'DELETE' }),
};

/**
 * Race-condition guard for rapid selection changes (e.g., Inbox thread switching).
 * Ensures stale responses from earlier selections never overwrite newer state.
 */
export interface RequestTracker {
  next: () => { token: number; signal: AbortSignal };
  isCurrent: (token: number) => boolean;
  cancel: () => void;
}

export function createRequestTracker(): RequestTracker {
  let seq = 0;
  let activeController: AbortController | null = null;

  return {
    next() {
      seq += 1;
      activeController?.abort();
      activeController = new AbortController();
      return { token: seq, signal: activeController.signal };
    },
    isCurrent(token: number) {
      return token === seq;
    },
    cancel() {
      seq += 1;
      activeController?.abort();
      activeController = null;
    },
  };
}
