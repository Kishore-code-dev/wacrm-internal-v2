const TRANSIENT_CODES = new Set([
  'ECONNRESET',
  'EPIPE',
  'ETIMEDOUT',
  'ECONNREFUSED',
  'ENOTFOUND',
  'EAI_AGAIN',
  '57P01', // admin_shutdown
  '57P02', // crash_shutdown
  '57P03', // cannot_connect_now (starting up / waking from scale-to-zero)
  '08000', // connection_exception
  '08001', // sqlclient_unable_to_establish_sqlconnection
  '08003', // connection_does_not_exist
  '08004', // sqlserver_rejected_establishment_of_sqlconnection
  '08006', // connection_failure
  'PROTOCOL_CONNECTION_LOST',
  'ER_CON_COUNT_ERROR',
]);

const TRANSIENT_MESSAGE_PATTERNS = [
  /connection terminated/i,
  /terminating connection/i,
  /timeout exceeded when trying to connect/i,
  /client has encountered a connection error/i,
  /database system is starting up/i,
  /server closed the connection unexpectedly/i,
  /socket hang up/i,
  /econnreset/i,
  /etimedout/i,
  /cannot_connect_now/i,
];

function extractErrorChain(err: unknown): Array<{ code?: string; message?: string }> {
  const chain: Array<{ code?: string; message?: string }> = [];
  let current: unknown = err;
  const seen = new Set<unknown>();
  while (current && typeof current === 'object' && !seen.has(current)) {
    seen.add(current);
    const obj = current as { code?: unknown; errno?: unknown; message?: unknown; cause?: unknown };
    chain.push({
      code:
        typeof obj.code === 'string'
          ? obj.code
          : typeof obj.errno === 'string'
            ? obj.errno
            : undefined,
      message: typeof obj.message === 'string' ? obj.message : undefined,
    });
    current = obj.cause;
  }
  return chain;
}

export function isTransientSqlError(err: unknown): boolean {
  if (!err) return false;
  if (typeof err === 'string') {
    return TRANSIENT_MESSAGE_PATTERNS.some((re) => re.test(err));
  }
  const chain = extractErrorChain(err);
  for (const item of chain) {
    if (item.code && TRANSIENT_CODES.has(item.code)) {
      return true;
    }
    if (item.message && TRANSIENT_MESSAGE_PATTERNS.some((re) => re.test(item.message!))) {
      return true;
    }
  }
  return false;
}

export async function withSqlRetry<T>(
  operation: () => Promise<T>,
  options?: {
    maxAttempts?: number;
    baseDelayMs?: number;
  },
): Promise<T> {
  const maxAttempts = Math.max(1, options?.maxAttempts ?? 3);
  const baseDelayMs = Math.max(0, options?.baseDelayMs ?? 200);
  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await operation();
    } catch (err) {
      lastError = err;
      if (attempt >= maxAttempts || !isTransientSqlError(err)) {
        throw err;
      }
      const delayMs = baseDelayMs * Math.pow(2, attempt - 1);
      if (delayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }
  }

  throw lastError;
}
