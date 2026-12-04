import type { StoredPresence } from './presence';

export const PRESENCE_MIN_BEAT_INTERVAL_MS = 20_000;
export const PRESENCE_STATUS_FLIP_MIN_MS = 5_000;
export const PRESENCE_INITIAL_DELAY_MS = 1_500;

export interface ShouldBeatArgs {
  now: number;
  lastBeatAt: number;
  lastStatus: StoredPresence | null;
  nextStatus: StoredPresence;
  backoffUntil: number;
  minIntervalMs?: number;
  statusFlipMinMs?: number;
}

export function shouldSendPresenceBeat({
  now,
  lastBeatAt,
  lastStatus,
  nextStatus,
  backoffUntil,
  minIntervalMs = PRESENCE_MIN_BEAT_INTERVAL_MS,
  statusFlipMinMs = PRESENCE_STATUS_FLIP_MIN_MS,
}: ShouldBeatArgs): boolean {
  if (now < backoffUntil) return false;
  if (lastBeatAt <= 0 || lastStatus === null) return true;

  const elapsed = now - lastBeatAt;
  if (lastStatus !== nextStatus) {
    return elapsed >= statusFlipMinMs;
  }
  return elapsed >= minIntervalMs;
}

export function nextPresenceBackoffMs(consecutiveFailures: number): number {
  if (consecutiveFailures <= 1) return 60_000;
  if (consecutiveFailures === 2) return 120_000;
  return 300_000;
}

export function isTransientPresenceError(message: string | null | undefined): boolean {
  if (!message) return true;
  return /rate|429|too many|exceeded|timeout|timed out|network|failed to fetch|load failed|aborted/i.test(
    message,
  );
}
