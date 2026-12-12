import { describe, it, expect, vi } from 'vitest';
import { isTransientSqlError, withSqlRetry } from './retry';

describe('isTransientSqlError', () => {
  it('detects transient pg codes directly and nested in Drizzle cause', () => {
    expect(isTransientSqlError({ code: '57P03', message: 'cannot connect' })).toBe(true);
    expect(isTransientSqlError({ code: 'ECONNRESET', message: 'reset' })).toBe(true);
    expect(
      isTransientSqlError(
        Object.assign(new Error('Failed query: select "users"."uid" ...'), {
          cause: Object.assign(new Error('Connection terminated unexpectedly'), {
            code: 'ECONNRESET',
          }),
        }),
      ),
    ).toBe(true);
  });

  it('does not classify syntax or schema errors as transient', () => {
    expect(
      isTransientSqlError(
        Object.assign(new Error('Failed query: select ...'), {
          cause: Object.assign(new Error('column "foo" does not exist'), { code: '42703' }),
        }),
      ),
    ).toBe(false);
    expect(isTransientSqlError(new Error('duplicate key value violates unique constraint'))).toBe(
      false,
    );
  });
});

describe('withSqlRetry', () => {
  it('retries transient failures and succeeds when a fresh connection recovers', async () => {
    let calls = 0;
    const op = vi.fn(async () => {
      calls += 1;
      if (calls < 3) {
        throw Object.assign(new Error('Failed query: select ...'), {
          cause: new Error('Connection terminated unexpectedly'),
        });
      }
      return 'ok';
    });

    const result = await withSqlRetry(op, { maxAttempts: 3, baseDelayMs: 1 });
    expect(result).toBe('ok');
    expect(op).toHaveBeenCalledTimes(3);
  });

  it('fails immediately on non-transient errors without extra retries', async () => {
    const op = vi.fn(async () => {
      throw Object.assign(new Error('Failed query'), {
        cause: Object.assign(new Error('syntax error'), { code: '42601' }),
      });
    });

    await expect(withSqlRetry(op, { maxAttempts: 3, baseDelayMs: 1 })).rejects.toThrow(
      'Failed query',
    );
    expect(op).toHaveBeenCalledTimes(1);
  });
});
