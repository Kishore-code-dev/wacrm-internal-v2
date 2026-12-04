"use client";

import { useEffect, useRef } from "react";

import { createClient } from "@/lib/supabase/client";
import { isDummySupabaseEnv } from "@/lib/supabase/dummy-fetch";
import { useAuth } from "@/hooks/use-auth";
import { HEARTBEAT_MS, IDLE_AFTER_MS, type StoredPresence } from "@/lib/presence";
import {
  PRESENCE_INITIAL_DELAY_MS,
  isTransientPresenceError,
  nextPresenceBackoffMs,
  shouldSendPresenceBeat,
} from "@/lib/presence-heartbeat";

/**
 * PresenceHeartbeat — headless. Mount ONCE per signed-in dashboard tab
 * (in the dashboard shell, below the auth gate). Reports this tab's
 * presence to the `member_presence` table via the `touch_presence` RPC
 * roughly every HEARTBEAT_MS.
 *
 * The client only ever reports 'online' or 'away':
 *   - 'away'   when the tab is hidden, or no user input for IDLE_AFTER_MS
 *   - 'online' otherwise
 * It keeps heartbeating while away (so the row stays fresh, i.e. not
 * offline). When the tab closes the beats simply stop and viewers derive
 * 'offline' from staleness — no unreliable unload write needed.
 */
export function PresenceHeartbeat() {
  const { accountId } = useAuth();

  // 0 = "never recorded"; set on mount so we don't read the clock during
  // render (impure). Until the effect runs the tab counts as active.
  const lastActivityRef = useRef<number>(0);

  useEffect(() => {
    // Hold off until the account is known. Beating during the brief
    // window on a fresh signup — authed but profile/account row not yet
    // created — would make touch_presence raise "No account for caller"
    // and log a spurious error. The effect re-runs once accountId lands.
    if (!accountId) return;
    if (isDummySupabaseEnv()) return;

    const supabase = createClient();
    let cancelled = false;
    let inFlight = false;
    let lastBeatAt = 0;
    let lastStatus: StoredPresence | null = null;
    let backoffUntil = 0;
    let consecutiveFailures = 0;
    let loggedPersistentFailure = false;
    lastActivityRef.current = Date.now();

    const markActive = () => {
      lastActivityRef.current = Date.now();
    };

    const currentStatus = (): StoredPresence => {
      if (typeof document !== "undefined" && document.hidden) return "away";
      if (Date.now() - lastActivityRef.current > IDLE_AFTER_MS) return "away";
      return "online";
    };

    const beat = async () => {
      if (cancelled || inFlight) return;
      const now = Date.now();
      const nextStatus = currentStatus();
      if (
        !shouldSendPresenceBeat({
          now,
          lastBeatAt,
          lastStatus,
          nextStatus,
          backoffUntil,
        })
      ) {
        return;
      }

      inFlight = true;
      lastBeatAt = now;
      try {
        const { error } = await supabase.rpc("touch_presence", {
          p_status: nextStatus,
        });
        if (cancelled) return;

        if (!error) {
          lastStatus = nextStatus;
          consecutiveFailures = 0;
          backoffUntil = 0;
          return;
        }

        consecutiveFailures += 1;
        backoffUntil = Date.now() + nextPresenceBackoffMs(consecutiveFailures);

        if (isTransientPresenceError(error.message)) {
          return;
        }

        if (!loggedPersistentFailure) {
          loggedPersistentFailure = true;
          console.warn("[PresenceHeartbeat] touch_presence skipped:", error.message);
        }
      } catch (err) {
        if (cancelled) return;
        consecutiveFailures += 1;
        backoffUntil = Date.now() + nextPresenceBackoffMs(consecutiveFailures);
        const msg = err instanceof Error ? err.message : String(err);
        if (!isTransientPresenceError(msg) && !loggedPersistentFailure) {
          loggedPersistentFailure = true;
          console.warn("[PresenceHeartbeat] touch_presence skipped:", msg);
        }
      } finally {
        inFlight = false;
      }
    };

    // Activity listeners. `passive` so we never block scroll/input.
    const activityEvents: (keyof DocumentEventMap)[] = [
      "mousemove",
      "keydown",
      "pointerdown",
      "scroll",
    ];
    activityEvents.forEach((e) =>
      document.addEventListener(e, markActive, { passive: true }),
    );

    const onReturn = () => {
      if (!document.hidden) markActive();
      void beat();
    };
    document.addEventListener("visibilitychange", onReturn);
    window.addEventListener("focus", onReturn);

    // Offset initial beat slightly so it does not collide with initial
    // dashboard query bursts on mount.
    const initialTimer = setTimeout(() => void beat(), PRESENCE_INITIAL_DELAY_MS);
    const interval = setInterval(() => void beat(), HEARTBEAT_MS);

    return () => {
      cancelled = true;
      clearTimeout(initialTimer);
      clearInterval(interval);
      activityEvents.forEach((e) =>
        document.removeEventListener(e, markActive),
      );
      document.removeEventListener("visibilitychange", onReturn);
      window.removeEventListener("focus", onReturn);
    };
  }, [accountId]);

  return null;
}
