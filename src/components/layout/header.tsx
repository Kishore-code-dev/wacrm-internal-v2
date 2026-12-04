"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useAuth } from "@/hooks/use-auth";
import { useUnreadNotifications } from "@/hooks/use-unread-notifications";
import { GlobalSearchTrigger } from "@/components/layout/global-search";
import { ModeToggle } from "@/components/layout/mode-toggle";
import { ACCOUNT_ROLES } from "@/lib/auth/roles";
import {
  Bell,
  Flame,
  LayoutDashboard,
  LogOut,
  Menu,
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
  const { profile, accountRole, isLocalDemo, setDemoRole, signOut } = useAuth();
  const unreadNotifications = useUnreadNotifications();
  const titleKey = getPageTitleKey(pathname);
  const pageTitle = pathname.startsWith("/billing")
    ? "Billing & Plan"
    : t(titleKey as string);
  const handleMenuClick = onToggleSidebar ?? onOpenSidebar;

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

        <Link
          href="/notifications"
          aria-label={t("notifications")}
          className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-white/20 bg-white/10 text-white/90 transition-colors hover:bg-white/20 in-data-[mode=light]:border-black/10 in-data-[mode=light]:bg-black/5 in-data-[mode=light]:text-foreground in-data-[mode=light]:hover:bg-black/10"
        >
          <Bell className="h-4 w-4" />
          {unreadNotifications > 0 && (
            <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-emerald-500 px-1 text-[10px] font-bold text-slate-950">
              {unreadNotifications > 9 ? "9+" : unreadNotifications}
            </span>
          )}
        </Link>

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
