"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { useAuth } from "@/hooks/use-auth";
import { useUnreadNotifications } from "@/hooks/use-unread-notifications";
import { createClient } from "@/lib/supabase/client";
import {
  INBOX_UNREAD_REFRESH_EVENT,
  getNotificationPermission,
  writeBrowserNotifyPref,
} from "@/lib/notifications/browser-notify";
import { GlobalSearchTrigger } from "@/components/layout/global-search";
import { ModeToggle } from "@/components/layout/mode-toggle";
import { ACCOUNT_ROLES } from "@/lib/auth/roles";
import {
  Bell,
  BellRing,
  CheckCheck,
  Flame,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageCircle,
  Settings as SettingsIcon,
  Shield,
  User,
} from "lucide-react";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

interface HeaderRecentNotification {
  id: string;
  title: string;
  body?: string | null;
  read_at?: string | null;
  conversation_id?: string | null;
  contact_id?: string | null;
  created_at?: string;
}

const pageTitles: Record<string, string> = {
  "/dashboard": "dashboard",
  "/priorities": "priorities",
  "/inbox": "inbox",
  "/channels": "channels",
  "/widget": "widget",
  "/notifications": "notifications",
  "/contacts": "contacts",
  "/companies": "companies",
  "/leads": "leads",
  "/pipelines": "pipelines",
  "/requirements": "requirements",
  "/recovery": "recovery",
  "/products": "products",
  "/after-sales": "afterSales",
  "/tasks": "tasks",
  "/marketing": "marketing",
  "/broadcasts": "broadcasts",
  "/content-studio": "contentStudio",
  "/automations": "automations",
  "/flows": "flows",
  "/agents": "aiAgents",
  "/reports": "reports",
  "/platform": "platform",
  "/settings": "settings",
};

function getPageTitleKey(pathname: string): string {
  if (pageTitles[pathname]) return pageTitles[pathname];
  const match = Object.entries(pageTitles).find(([path]) =>
    pathname.startsWith(path),
  );
  return match ? match[1] : "dashboard";
}

interface HeaderProps {
  onOpenSidebar?: () => void;
  onToggleSidebar?: () => void;
  sidebarOpen?: boolean;
}

export function Header({
  onOpenSidebar,
  onToggleSidebar,
  sidebarOpen,
}: HeaderProps) {
  const t = useTranslations("Header");
  const pathname = usePathname();
  const router = useRouter();
  const { profile, accountId, accountRole, isLocalDemo, setDemoRole, signOut } = useAuth();
  const unreadNotifications = useUnreadNotifications();
  const [recentNotifs, setRecentNotifs] = useState<HeaderRecentNotification[]>([]);
  const [desktopPerm, setDesktopPerm] = useState<string>("default");
  const titleKey = getPageTitleKey(pathname);
  const pageTitle = pathname.startsWith("/billing")
    ? "Billing & Plan"
    : t(titleKey as string);
  const handleMenuClick = onToggleSidebar ?? onOpenSidebar;

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDesktopPerm(getNotificationPermission());
    }, 0);
    const onRefresh = (ev: Event) => {
      const detail = (
        ev as CustomEvent<{ recentNotifications?: HeaderRecentNotification[] }>
      ).detail;
      if (Array.isArray(detail?.recentNotifications)) {
        setRecentNotifs(detail.recentNotifications);
      }
    };
    window.addEventListener(INBOX_UNREAD_REFRESH_EVENT, onRefresh);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener(INBOX_UNREAD_REFRESH_EVENT, onRefresh);
    };
  }, []);

  async function handleEnableDesktopAlerts() {
    if (typeof window === "undefined" || !("Notification" in window)) {
      toast.info("Browser desktop notifications are not supported in this browser.");
      return;
    }
    const perm = await window.Notification.requestPermission();
    setDesktopPerm(perm);
    if (perm === "granted") {
      writeBrowserNotifyPref(true);
      toast.success("Desktop incoming-message alerts enabled");
    } else {
      toast.info("Browser alerts remain disabled — live in-app pop-ups will still appear.");
    }
  }

  async function handleOpenHeaderNotification(n: HeaderRecentNotification) {
    if (!n.read_at) {
      const now = new Date().toISOString();
      setRecentNotifs((prev) => prev.map((x) => (x.id === n.id ? { ...x, read_at: now } : x)));
      await createClient()
        .from("notifications")
        .update({ read: true, read_at: now })
        .eq("id", n.id)
        .is("read_at", null);
      window.dispatchEvent(new Event(INBOX_UNREAD_REFRESH_EVENT));
    }
    if (n.conversation_id) {
      router.push(`/inbox?c=${encodeURIComponent(n.conversation_id)}`);
    } else if (n.contact_id) {
      router.push(`/inbox?contactId=${encodeURIComponent(n.contact_id)}`);
    } else if (/lead|comment/i.test(n.title ?? "")) {
      router.push("/leads?tab=database");
    } else {
      router.push("/notifications");
    }
  }

  async function handleMarkAllReadFromHeader() {
    if (!accountId) return;
    const now = new Date().toISOString();
    setRecentNotifs((prev) => prev.map((x) => ({ ...x, read_at: x.read_at ?? now })));
    await createClient()
      .from("notifications")
      .update({ read: true, read_at: now })
      .eq("account_id", accountId)
      .is("read_at", null);
    window.dispatchEvent(
      new CustomEvent(INBOX_UNREAD_REFRESH_EVENT, { detail: { unreadNotifications: 0 } }),
    );
  }

  const initial =
    profile?.full_name?.charAt(0)?.toUpperCase() ??
    profile?.email?.charAt(0)?.toUpperCase() ??
    "U";

  return (
    <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-white/15 bg-white/[0.06] px-3 sm:gap-3 sm:px-4 lg:px-6 in-data-[mode=light]:border-black/10 in-data-[mode=light]:bg-white/75">
      <div className="flex min-w-0 items-center gap-2.5">
        <button
          type="button"
          onClick={handleMenuClick}
          aria-label={t("openMenu")}
          aria-expanded={sidebarOpen}
          title={t("openMenu")}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/10 text-white/90 transition-colors hover:bg-white/20 in-data-[mode=light]:border-black/10 in-data-[mode=light]:bg-black/5 in-data-[mode=light]:text-foreground in-data-[mode=light]:hover:bg-black/10"
        >
          <Menu className="h-5 w-5" />
        </button>
        <h1 className="truncate text-base font-semibold tracking-tight text-foreground sm:text-lg">
          {pageTitle}
        </h1>
      </div>

      <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
        <GlobalSearchTrigger />

        <Link
          href="/priorities"
          className="hidden h-9 items-center gap-1.5 rounded-xl border border-amber-400/30 bg-amber-500/15 px-3 text-xs font-medium text-amber-100 transition-colors hover:bg-amber-500/25 md:inline-flex in-data-[mode=light]:border-amber-600/30 in-data-[mode=light]:bg-amber-500/10 in-data-[mode=light]:text-amber-800 in-data-[mode=light]:hover:bg-amber-500/20"
        >
          <Flame className="h-3.5 w-3.5 text-amber-300 in-data-[mode=light]:text-amber-600" />
          Priorities
        </Link>

        <Link
          href="/"
          className="hidden h-9 items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3 text-xs font-medium text-white/90 transition-colors hover:bg-white/20 sm:inline-flex in-data-[mode=light]:border-black/10 in-data-[mode=light]:bg-black/5 in-data-[mode=light]:text-foreground in-data-[mode=light]:hover:bg-black/10"
        >
          <LayoutDashboard className="h-3.5 w-3.5 text-emerald-300 in-data-[mode=light]:text-emerald-600" />
          Overview
        </Link>

        <ModeToggle className="h-9 w-9 rounded-xl border border-white/20 bg-white/10 text-white/90 hover:bg-white/20 hover:text-white in-data-[mode=light]:border-black/10 in-data-[mode=light]:bg-black/5 in-data-[mode=light]:text-foreground in-data-[mode=light]:hover:bg-black/10" />

        <DropdownMenu>
          <DropdownMenuTrigger
            aria-label={
              unreadNotifications > 0
                ? `${t("notifications")} (${unreadNotifications} unread)`
                : t("notifications")
            }
            className={`relative flex h-9 w-9 items-center justify-center rounded-xl border transition-colors focus:outline-none ${
              unreadNotifications > 0
                ? "border-emerald-400/45 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25 in-data-[mode=light]:border-emerald-600/40 in-data-[mode=light]:bg-emerald-500/10 in-data-[mode=light]:text-emerald-700"
                : "border-white/20 bg-white/10 text-white/90 hover:bg-white/20 in-data-[mode=light]:border-black/10 in-data-[mode=light]:bg-black/5 in-data-[mode=light]:text-foreground in-data-[mode=light]:hover:bg-black/10"
            }`}
          >
            {unreadNotifications > 0 ? (
              <BellRing className="h-4 w-4" />
            ) : (
              <Bell className="h-4 w-4" />
            )}
            {unreadNotifications > 0 && (
              <>
                <span
                  aria-hidden="true"
                  className="absolute -right-1 -top-1 inline-flex h-4 w-4 animate-ping rounded-full bg-emerald-400/75"
                />
                <span className="absolute -right-1 -top-1 z-10 flex h-4 min-w-4 items-center justify-center rounded-full bg-emerald-500 px-1 text-[10px] font-bold text-slate-950 tabular-nums">
                  {unreadNotifications > 9 ? "9+" : unreadNotifications}
                </span>
              </>
            )}
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            sideOffset={6}
            className="w-80 border-border bg-popover text-popover-foreground"
          >
            <div className="flex items-center justify-between gap-2 px-2.5 py-2">
              <span className="text-xs font-semibold text-popover-foreground">
                {t("notifications")}
                {unreadNotifications > 0 ? ` (${unreadNotifications})` : ""}
              </span>
              {unreadNotifications > 0 && (
                <button
                  type="button"
                  onClick={() => void handleMarkAllReadFromHeader()}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-500 hover:underline"
                >
                  <CheckCheck className="size-3" />
                  Mark all read
                </button>
              )}
            </div>
            <DropdownMenuSeparator className="bg-border" />
            {recentNotifs.length === 0 ? (
              <div className="px-3 py-5 text-center text-xs text-muted-foreground">
                No recent incoming message alerts yet.
              </div>
            ) : (
              <div className="max-h-72 overflow-y-auto py-1">
                {recentNotifs.map((n) => {
                  const isUnread = !n.read_at;
                  return (
                    <DropdownMenuItem
                      key={n.id}
                      onClick={() => void handleOpenHeaderNotification(n)}
                      className="flex cursor-pointer items-start gap-2.5 px-2.5 py-2"
                    >
                      <span
                        className={`mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-md ${
                          isUnread ? "bg-emerald-500/20 text-emerald-500" : "bg-muted text-muted-foreground"
                        }`}
                      >
                        <MessageCircle className="size-3.5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-xs font-semibold">{n.title}</span>
                          {isUnread && (
                            <span className="size-1.5 shrink-0 rounded-full bg-emerald-500" />
                          )}
                        </div>
                        {n.body && (
                          <p className="truncate text-[11px] text-muted-foreground">{n.body}</p>
                        )}
                      </div>
                    </DropdownMenuItem>
                  );
                })}
              </div>
            )}
            <DropdownMenuSeparator className="bg-border" />
            {desktopPerm === "default" && (
              <>
                <DropdownMenuItem
                  onClick={() => void handleEnableDesktopAlerts()}
                  className="cursor-pointer text-xs font-medium text-emerald-500"
                >
                  <BellRing className="size-3.5" />
                  Enable browser desktop pop-ups
                </DropdownMenuItem>
                <DropdownMenuSeparator className="bg-border" />
              </>
            )}
            <DropdownMenuItem
              render={
                <Link
                  href="/notifications"
                  className="flex w-full items-center justify-between text-xs font-medium text-popover-foreground"
                />
              }
            >
              <span>View all notifications</span>
              <span aria-hidden>→</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <DropdownMenu>
          <DropdownMenuTrigger
            className="flex items-center gap-2 rounded-xl border border-white/15 bg-white/10 px-1.5 py-1 transition-colors hover:bg-white/20 focus:outline-none sm:gap-2.5 sm:pr-3 in-data-[mode=light]:border-black/10 in-data-[mode=light]:bg-black/5 in-data-[mode=light]:hover:bg-black/10"
            aria-label={t("openAccountMenu")}
          >
            <Avatar className="size-7">
              {profile?.avatar_url ? (
                <AvatarImage
                  src={profile.avatar_url}
                  alt={profile.full_name ?? t("defaultAvatar")}
                />
              ) : null}
              <AvatarFallback className="bg-emerald-500/20 text-xs font-semibold text-emerald-200 in-data-[mode=light]:text-emerald-700">
                {initial}
              </AvatarFallback>
            </Avatar>
            <span className="hidden text-xs font-medium text-foreground sm:inline">
              {profile?.full_name ?? t("defaultUser")}
            </span>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            sideOffset={6}
            className="min-w-56 border-border bg-popover text-popover-foreground"
          >
            <div className="px-2 py-1.5">
              <p className="truncate text-sm font-medium text-popover-foreground">
                {profile?.full_name ?? t("defaultUser")}
              </p>
              <p className="truncate text-xs text-muted-foreground">
                {profile?.email ?? ""} · Role: {accountRole ?? "owner"}
              </p>
            </div>
            {isLocalDemo && (
              <>
                <DropdownMenuSeparator className="bg-border" />
                <div className="px-2 py-1">
                  <p className="mb-1 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    <Shield className="h-3 w-3" /> Role Preview (Local)
                  </p>
                  <div className="grid grid-cols-2 gap-1">
                    {ACCOUNT_ROLES.map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => {
                          setDemoRole(r);
                          router.refresh();
                        }}
                        className={`rounded-lg px-2 py-1 text-left text-[11px] font-medium capitalize transition-colors ${
                          accountRole === r
                            ? "border border-primary/40 bg-primary-soft text-primary"
                            : "bg-muted/60 text-popover-foreground/80 hover:bg-muted"
                        }`}
                      >
                        {r}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}
            <DropdownMenuSeparator className="bg-border" />
            <DropdownMenuItem
              render={
                <Link
                  href="/settings?tab=profile"
                  className="text-popover-foreground focus:bg-accent focus:text-accent-foreground"
                />
              }
            >
              <User className="size-4" />
              {t("menuProfile")}
            </DropdownMenuItem>
            <DropdownMenuItem
              render={
                <Link
                  href="/settings?tab=whatsapp"
                  className="text-popover-foreground focus:bg-accent focus:text-accent-foreground"
                />
              }
            >
              <SettingsIcon className="size-4" />
              {t("menuSettings")}
            </DropdownMenuItem>
            <DropdownMenuSeparator className="bg-border" />
            <DropdownMenuItem
              onClick={signOut}
              className="text-popover-foreground focus:bg-accent focus:text-accent-foreground"
            >
              <LogOut className="size-4" />
              {t("menuSignOut")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
