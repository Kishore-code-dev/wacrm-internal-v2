import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isTransientPresenceError,
  nextPresenceBackoffMs,
  shouldSendPresenceBeat,
} from './presence-heartbeat';

test('shouldSendPresenceBeat allows initial beat and respects backoff window', () => {
  assert.equal(
    shouldSendPresenceBeat({
      now: 10_000,
      lastBeatAt: 0,
      lastStatus: null,
      nextStatus: 'online',
      backoffUntil: 0,
    }),
    true,
  );

  assert.equal(
    shouldSendPresenceBeat({
      now: 25_000,
      lastBeatAt: 10_000,
      lastStatus: 'online',
      nextStatus: 'online',
      backoffUntil: 40_000,
    }),
    false,
  );
});

test('shouldSendPresenceBeat throttles focus/visibility bursts while allowing status flips after cooldown', () => {
  assert.equal(
    shouldSendPresenceBeat({
      now: 12_000,
      lastBeatAt: 10_000,
      lastStatus: 'online',
      nextStatus: 'online',
      backoffUntil: 0,
    }),
    false,
  );

  assert.equal(
    shouldSendPresenceBeat({
      now: 16_000,
      lastBeatAt: 10_000,
      lastStatus: 'away',
      nextStatus: 'online',
      backoffUntil: 0,
    }),
    true,
  );

  assert.equal(
    shouldSendPresenceBeat({
      now: 31_000,
      lastBeatAt: 10_000,
      lastStatus: 'online',
      nextStatus: 'online',
      backoffUntil: 0,
    }),
    true,
  );
});

test('nextPresenceBackoffMs scales exponentially up to 5 minutes', () => {
  assert.equal(nextPresenceBackoffMs(1), 60_000);
  assert.equal(nextPresenceBackoffMs(2), 120_000);
  assert.equal(nextPresenceBackoffMs(3), 300_000);
  assert.equal(nextPresenceBackoffMs(5), 300_000);
});

test('isTransientPresenceError classifies rate limits and network timeouts', () => {
  assert.equal(isTransientPresenceError('Rate exceeded.'), true);
  assert.equal(isTransientPresenceError('HTTP 429 Too Many Requests'), true);
  assert.equal(isTransientPresenceError('Failed to fetch'), true);
  assert.equal(isTransientPresenceError('Unknown RPC touch_presence'), false);
});
