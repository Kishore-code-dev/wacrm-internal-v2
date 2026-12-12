"use client";

import Image from "next/image";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import glassBackdrop from "@/assets/images/wacrm_glass_backdrop_1796023478404.jpg";
import { AuthProvider, useAuth } from "@/hooks/use-auth";
import type { BrowserSessionPayload } from "@/lib/auth/client-session-types";
import { Sidebar } from "@/components/layout/sidebar";
import { Header } from "@/components/layout/header";
import { AccountAccessAlert } from "@/components/layout/account-access-alert";
import { PresenceHeartbeat } from "@/components/presence/presence-heartbeat";
import { BrowserNotificationsListener } from "@/components/notifications/browser-notifications-listener";

function DashboardShellInner({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const router = useRouter();
  const t = useTranslations("DashboardShell");

  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(true);
  const closeMobileSidebar = useCallback(() => setMobileSidebarOpen(false), []);

  const handleToggleSidebar = useCallback(() => {
    if (typeof window !== "undefined" && window.innerWidth >= 1024) {
      setDesktopSidebarOpen((prev) => !prev);
    } else {
      setMobileSidebarOpen((prev) => !prev);
    }
  }, []);

  useEffect(() => {
    if (!loading && !user) {
      router.push("/login");
    }
  }, [user, loading, router]);

  if (loading) {
    return (
      <div className="relative flex h-screen items-center justify-center bg-[#090d16] text-white in-data-[mode=light]:bg-background in-data-[mode=light]:text-foreground">
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-emerald-400 border-t-transparent" />
          <p className="text-sm text-white/75 in-data-[mode=light]:text-muted-foreground">{t("loading")}</p>
        </div>
      </div>
    );
  }

  if (!user) return null;

  return (
    <div className="relative flex h-screen overflow-hidden font-sans text-foreground">
      {/* Fallback atmospheric mesh gradient matching / */}
      <div
        aria-hidden="true"
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(circle at 20% 20%, rgba(16, 185, 129, 0.28), transparent 45%), radial-gradient(circle at 80% 25%, rgba(245, 158, 11, 0.25), transparent 45%), linear-gradient(135deg, #090d16 0%, #0f172a 55%, #111827 100%)",
        }}
      />
      {/* Fluted refractive glass backdrop matching / */}
      <Image
        src={glassBackdrop}
        alt=""
        fill
        sizes="100vw"
        quality={60}
        placeholder="blur"
        priority
        referrerPolicy="no-referrer"
        className="object-cover object-center"
      />
      <div aria-hidden="true" className="absolute inset-0 bg-black/40 in-data-[mode=light]:bg-white/75" />

      <PresenceHeartbeat />
      <BrowserNotificationsListener />

      <div className="relative z-10 flex h-full w-full gap-4 p-3 sm:gap-5 sm:p-5 lg:gap-6 lg:p-6">
        <Sidebar
          open={mobileSidebarOpen}
          desktopOpen={desktopSidebarOpen}
          onClose={closeMobileSidebar}
        />
        <div className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-3xl border border-white/20 bg-white/[0.07] shadow-2xl backdrop-blur-xl in-data-[mode=light]:border-black/10 in-data-[mode=light]:bg-white/70">
          <Header
            onToggleSidebar={handleToggleSidebar}
            sidebarOpen={desktopSidebarOpen}
          />
          <main className="min-w-0 flex-1 overflow-x-hidden overflow-y-auto p-4 sm:p-6">
            <AccountAccessAlert />
            {children}
          </main>
        </div>
      </div>
    </div>
  );
}

export function DashboardShell({
  children,
  sqlMode,
  initialSession,
}: {
  children: React.ReactNode;
  sqlMode?: boolean;
  initialSession?: BrowserSessionPayload | null;
}) {
  return (
    <AuthProvider initialSqlMode={sqlMode} initialSession={initialSession}>
      <DashboardShellInner>{children}</DashboardShellInner>
    </AuthProvider>
  );
}
