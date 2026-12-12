"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import { isDummySupabaseEnv } from "@/lib/supabase/dummy-fetch";
import type { Message } from "@/types";
import {
  DEFAULT_NOTIFICATION_LABELS,
  INBOX_UNREAD_REFRESH_EVENT,
  buildNotificationContent,
  channelDisplayLabel,
  conversationHref,
  getNotificationPermission,
  pickContactDisplayName,
  readBrowserNotifyPref,
  shouldNotifyForMessage,
  subscribeBrowserNotifyPref,
  viewedConversationFromLocation,
  type NotificationLabels,
} from "@/lib/notifications/browser-notify";

const serverSnapshot = () => false;
const POLL_INTERVAL_MS = 4_000;

export function useBrowserNotifyPref(): boolean {
  return useSyncExternalStore(
    subscribeBrowserNotifyPref,
    readBrowserNotifyPref,
    serverSnapshot,
  );
}

function playNotificationChime() {
  if (typeof window === "undefined") return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(660, now);
    osc.frequency.setValueAtTime(880, now + 0.08);
    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.28);
    osc.onended = () => {
      void ctx.close().catch(() => {});
    };
  } catch {
    // Autoplay policy or unsupported environment — ignore gracefully.
  }
}

interface LiveUpdateMessage extends Message {
  contact_name?: string | null;
}

/**
 * Global incoming-message pop-up & desktop notifier mounted in DashboardShell.
 * Works in both Cloud SQL / MySQL mode (via lightweight polling) and Supabase
 * Realtime mode. Fires interactive in-app pop-up toasts for every incoming
 * WhatsApp, Instagram DM, and Facebook Messenger message, plus OS desktop
 * notifications when browser permission is granted.
 */
export function useBrowserNotifications(): void {
  const desktopEnabled = useBrowserNotifyPref();
  const router = useRouter();
  const t = useTranslations("Settings.browserNotifications.labels");

  const labelsRef = useRef<NotificationLabels>(DEFAULT_NOTIFICATION_LABELS);
  useEffect(() => {
    labelsRef.current = {
      fallbackTitle: t("fallbackTitle"),
      image: t("image"),
      audio: t("audio"),
      video: t("video"),
      document: t("document"),
      location: t("location"),
      template: t("template"),
    };
  });

  const desktopEnabledRef = useRef(desktopEnabled);
  useEffect(() => {
    desktopEnabledRef.current = desktopEnabled;
  }, [desktopEnabled]);

  const seenRef = useRef<Map<string, number>>(new Map());
  const cursorRef = useRef<string>(new Date().toISOString());
  const baseTitleRef = useRef<string | null>(null);

  useEffect(() => {
    const supabase = createClient();
    let cancelled = false;

    const updateTabTitleBadge = (unreadCount: number) => {
      if (typeof document === "undefined") return;
      if (!baseTitleRef.current) {
        baseTitleRef.current = document.title.replace(/^\(\d+\)\s*/, "") || "WACRM";
      }
      const base = baseTitleRef.current;
      document.title = unreadCount > 0 ? `(${unreadCount}) ${base}` : base;
    };

    const showAlert = (
      msg: LiveUpdateMessage,
      resolvedContactName?: string | null,
    ) => {
      const { title, body } = buildNotificationContent(
        msg,
        resolvedContactName,
        labelsRef.current,
      );
      const channelLabel = channelDisplayLabel(msg.channel);
      const href = conversationHref(msg.conversation_id);

      toast(`${title} · ${channelLabel}`, {
        id: `inbound-${msg.id}`,
        description: body || "New incoming message",
        duration: 8000,
        action: {
          label: "Open chat",
          onClick: () => {
            router.push(href);
          },
        },
      });

      playNotificationChime();

      if (
        (desktopEnabledRef.current || getNotificationPermission() === "granted") &&
        getNotificationPermission() === "granted"
      ) {
        try {
          const notification = new Notification(`${title} · ${channelLabel}`, {
            body,
            tag: msg.conversation_id,
            icon: "/icon",
          });
          notification.onclick = () => {
            window.focus();
            router.push(href);
            notification.close();
          };
        } catch (err) {
          console.error("[useBrowserNotifications] failed to show:", err);
        }
      }
    };

    const handleInbound = async (msg: LiveUpdateMessage) => {
      const shouldNotify = shouldNotifyForMessage(msg, {
        documentVisible: document.visibilityState === "visible",
        viewingConversationId: viewedConversationFromLocation(
          window.location.pathname,
          window.location.search,
        ),
        seen: seenRef.current,
      });
      if (!shouldNotify) return;

      let contactName = msg.contact_name ?? null;
      if (!contactName) {
        const { data } = await supabase
          .from("conversations")
          .select("contact:contacts(name, wa_username, ig_username, fb_profile_name, phone)")
          .eq("id", msg.conversation_id)
          .maybeSingle();
        if (cancelled) return;
        const contact = (data as {
          contact?: {
            name?: string | null;
            wa_username?: string | null;
            ig_username?: string | null;
            fb_profile_name?: string | null;
            phone?: string | null;
          } | null;
        } | null)?.contact;
        contactName = pickContactDisplayName(contact);
      }

      showAlert(msg, contactName);
    };

    const pollUpdates = async () => {
      if (cancelled) return;
      try {
        const res = await fetch(
          `/api/inbox/updates?since=${encodeURIComponent(cursorRef.current)}`,
          { cache: "no-store", credentials: "include" },
        );
        if (!res.ok || cancelled) return;
        const payload = (await res.json().catch(() => null)) as {
          serverNow?: string;
          unreadNotifications?: number;
          unreadConversations?: number;
          recentNotifications?: Array<Record<string, unknown>>;
          messages?: LiveUpdateMessage[];
        } | null;
        if (!payload || cancelled) return;

        if (typeof payload.unreadNotifications === "number") {
          updateTabTitleBadge(payload.unreadNotifications);
          window.dispatchEvent(
            new CustomEvent(INBOX_UNREAD_REFRESH_EVENT, {
              detail: {
                unreadNotifications: payload.unreadNotifications,
                unreadConversations: payload.unreadConversations,
                recentNotifications: payload.recentNotifications,
              },
            }),
          );
        }

        const items = Array.isArray(payload.messages) ? payload.messages : [];
        if (items.length > 0) {
          const lastTs = items[items.length - 1]?.created_at;
          if (lastTs) cursorRef.current = lastTs;
          for (const msg of items) {
            await handleInbound(msg);
          }
        } else if (payload.serverNow) {
          const serverMs = Date.parse(payload.serverNow);
          if (Number.isFinite(serverMs)) {
            cursorRef.current = new Date(serverMs - 2_000).toISOString();
          }
        }
      } catch {
        // Non-fatal network blip; retry next tick.
      }
    };

    // Initial poll immediately on mount so Bell & title reflect unread state without waiting 4s.
    void pollUpdates();

    const timer = window.setInterval(() => {
      void pollUpdates();
    }, POLL_INTERVAL_MS);

    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void pollUpdates();
      }
    };
    const onManualRefresh = (ev: Event) => {
      const detail = (ev as CustomEvent<{ unreadNotifications?: number }>).detail;
      // Only re-poll when triggered without a resolved payload (e.g. simulator or mark-read).
      if (typeof detail?.unreadNotifications !== "number") {
        void pollUpdates();
      } else {
        updateTabTitleBadge(detail.unreadNotifications);
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener(INBOX_UNREAD_REFRESH_EVENT, onManualRefresh);

    const channel = !isDummySupabaseEnv()
      ? supabase
          .channel("browser-notifications")
          .on(
            "postgres_changes",
            { event: "INSERT", schema: "public", table: "messages" },
            (payload) => {
              void handleInbound(payload.new as LiveUpdateMessage);
            },
          )
          .subscribe()
      : null;

    return () => {
      cancelled = true;
      updateTabTitleBadge(0);
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener(INBOX_UNREAD_REFRESH_EVENT, onManualRefresh);
      if (channel) {
        void supabase.removeChannel(channel);
      }
    };
  }, [router]);
}
