"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/hooks/use-auth";
import { useTotalUnread } from "@/hooks/use-total-unread";
import { useUnreadNotifications } from "@/hooks/use-unread-notifications";
import { useTranslations } from "next-intl";
import {
  Bell,
  Bot,
  Crown,
  GitBranch,
  Globe,
  LayoutDashboard,
  LogOut,
  MessageSquare,
  Plug,
  Radio,
  Settings,
  Shield,
  Sparkles,
  Target,
  User,
  UserCog,
  Users,
  Workflow,
  X,
  Zap,
  type LucideIcon,
} from "lucide-react";
import type { AccountRole } from "@/lib/auth/roles";

const ROLE_CHIP: Record<
  AccountRole,
  { icon: typeof Crown; labelKey: string; className: string }
> = {
  owner: {
    icon: Crown,
    labelKey: "roleOwner",
    className: "border-amber-400/40 bg-amber-500/15 text-amber-200",
  },
  admin: {
    icon: Shield,
    labelKey: "roleAdmin",
    className: "border-emerald-400/40 bg-emerald-500/15 text-emerald-200",
  },
  agent: {
    icon: UserCog,
    labelKey: "roleAgent",
    className: "border-white/25 bg-white/10 text-white/90",
  },
  viewer: {
    icon: User,
    labelKey: "roleViewer",
    className: "border-white/20 bg-white/5 text-white/70",
  },
};

interface NavItem {
  href: string;
  labelKey: string;
  icon: LucideIcon;
  beta?: boolean;
}

const WORKSPACE_NAV: NavItem[] = [
  { href: "/", labelKey: "dashboard", icon: LayoutDashboard },
  { href: "/inbox", labelKey: "inbox", icon: MessageSquare },
  { href: "/contacts", labelKey: "contacts", icon: Users },
  { href: "/leads", labelKey: "leads", icon: Target },
  { href: "/pipelines", labelKey: "pipelines", icon: GitBranch },
  { href: "/notifications", labelKey: "notifications", icon: Bell },
];

const CHANNELS_NAV: NavItem[] = [
  { href: "/channels", labelKey: "channels", icon: Plug },
  { href: "/broadcasts", labelKey: "broadcasts", icon: Radio },
  { href: "/content-studio", labelKey: "contentStudio", icon: Sparkles },
  { href: "/widget", labelKey: "widget", icon: Globe },
];

const AUTOMATION_NAV: NavItem[] = [
  { href: "/automations", labelKey: "automations", icon: Zap },
  { href: "/flows", labelKey: "flows", icon: Workflow, beta: true },
  { href: "/agents", labelKey: "aiAgents", icon: Bot },
];

interface SidebarProps {
  open?: boolean;
  desktopOpen?: boolean;
  onClose?: () => void;
}

export function Sidebar({ open = false, desktopOpen = true, onClose }: SidebarProps) {
  const t = useTranslations("Sidebar");
  const pathname = usePathname();
  const { profile, profileLoading, account, accountRole, signOut } = useAuth();
  const totalUnread = useTotalUnread();
  const unreadNotifications = useUnreadNotifications();

  const workspaceSubtitle =
    !profileLoading && account?.name ? account.name : "WACRM Workspace";

  useEffect(() => {
    onClose?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  function renderNavGroup(title: string, items: NavItem[]) {
    return (
      <div className="space-y-0.5">
        <p className="px-2 text-[10.5px] font-medium tracking-wide text-white/55">
          {title}
        </p>
        <div className="space-y-0.5">
          {items.map((item) => {
            const Icon = item.icon;
            const isActive =
              item.href === "/"
                ? pathname === "/" || pathname === "/dashboard"
                : pathname === item.href || pathname.startsWith(`${item.href}/`);

            const showUnread = item.href === "/inbox" && totalUnread > 0 && !isActive;
            const showNotificationBadge =
              item.href === "/notifications" && unreadNotifications > 0;

            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onClose}
                className={cn(
                  "flex h-8 lg:h-7 w-full items-center justify-between rounded-xl px-2.5 text-[13px] font-medium transition-all duration-150",
                  isActive
                    ? "border border-white/30 bg-white/20 text-white shadow-sm"
                    : "border border-transparent text-white/80 hover:bg-white/10 hover:text-white",
                )}
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate whitespace-nowrap">
                    {t(item.labelKey as string)}
                  </span>
                </span>
                <span className="ml-2 flex shrink-0 items-center gap-1">
                  {item.beta && (
                    <span
                      aria-label={t("beta")}
                      className="rounded-full border border-amber-400/40 bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-amber-200"
                    >
                      {t("beta")}
                    </span>
                  )}
                  {showUnread && (
                    <span
                      aria-label={t("unreadConversations", { count: totalUnread })}
                      className="rounded-full bg-emerald-500/25 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-200 tabular-nums"
                    >
                      {totalUnread}
                    </span>
                  )}
                  {showNotificationBadge && (
                    <span
                      aria-label={t("unreadNotifications", { count: unreadNotifications })}
                      className="flex h-5 min-w-5 items-center justify-center rounded-full bg-emerald-500/30 px-1.5 text-[10px] font-semibold text-emerald-100 tabular-nums"
                    >
                      {unreadNotifications > 9 ? "9+" : unreadNotifications}
                    </span>
                  )}
                </span>
              </Link>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <>
      <button
        type="button"
        aria-label={t("closeMenu")}
        onClick={onClose}
        className={cn(
          "fixed inset-0 z-40 bg-black/60 backdrop-blur-sm transition-opacity lg:hidden",
          open
            ? "pointer-events-auto opacity-100"
            : "pointer-events-none opacity-0",
        )}
      />

      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex h-full w-72 flex-col gap-1.5 overflow-y-auto border-r border-white/20 bg-slate-950/90 p-4 text-white backdrop-blur-2xl [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
          "transition-transform duration-200 ease-out will-change-transform",
          open ? "translate-x-0" : "-translate-x-full",
          desktopOpen
            ? "lg:static lg:z-10 lg:h-auto lg:max-h-[calc(100vh-3rem)] lg:w-60 xl:w-64 lg:shrink-0 lg:translate-x-0 lg:rounded-3xl lg:border lg:border-white/20 lg:bg-white/10 lg:p-3 xl:p-3.5 lg:backdrop-blur-xl lg:transition-none"
            : "lg:hidden",
        )}
        aria-label={t("primaryNav")}
      >
        <div className="flex items-center justify-between lg:justify-center">
          <Link href="/" className="min-w-0 lg:text-center" onClick={onClose}>
            <span className="block text-lg font-bold tracking-tight text-white">
              WACRM
            </span>
            <span className="block truncate text-[11px] text-white/70">
              {workspaceSubtitle}
            </span>
          </Link>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("closeMenu")}
            className="flex h-9 w-9 items-center justify-center rounded-xl text-white/80 hover:bg-white/10 hover:text-white lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-1.5 overflow-y-auto pr-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {renderNavGroup("Workspace", WORKSPACE_NAV)}
          {renderNavGroup("Channels", CHANNELS_NAV)}
          {renderNavGroup("Automation & AI", AUTOMATION_NAV)}
        </nav>

        <div className="mt-auto space-y-1 border-t border-white/15 pt-2">
          {accountRole ? (
            (() => {
              const meta = ROLE_CHIP[accountRole];
              const RoleIcon = meta.icon;
              return (
                <div className="flex items-center justify-between gap-2 px-2 text-xs text-white/75">
                  <span className="truncate font-medium">
                    {profile?.full_name ?? t("defaultUser")}
                  </span>
                  <span
                    className={cn(
                      "inline-flex shrink-0 items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wider",
                      meta.className,
                    )}
                  >
                    <RoleIcon className="size-3" />
                    {t(meta.labelKey as string)}
                  </span>
                </div>
              );
            })()
          ) : null}

          <div className="rounded-2xl border border-emerald-400/30 bg-gradient-to-br from-emerald-500/20 to-teal-500/15 p-2">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-white">
                <Plug className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
                Channels Live
              </span>
              <span className="text-[11px] font-semibold text-emerald-200">
                WA · IG · FB
              </span>
            </div>
            <Link
              href="/channels"
              onClick={onClose}
              className="mt-1.5 flex h-7 w-full items-center justify-center rounded-xl border border-white/25 bg-white/20 text-xs font-semibold text-white transition-all duration-150 hover:bg-white/30"
            >
              Manage Channels
            </Link>
          </div>

          <div className="space-y-0.5">
            <Link
              href="/settings"
              onClick={onClose}
              className={cn(
                "flex h-8 lg:h-7 w-full items-center rounded-xl px-2.5 text-[13px] font-medium transition-colors",
                pathname.startsWith("/settings")
                  ? "border border-white/30 bg-white/20 text-white"
                  : "text-white/80 hover:bg-white/10 hover:text-white",
              )}
            >
              <Settings className="mr-2.5 h-4 w-4 shrink-0" />
              <span className="truncate">{t("settings")}</span>
            </Link>
            <button
              type="button"
              onClick={() => void signOut()}
              className="flex h-8 lg:h-7 w-full items-center rounded-xl px-2.5 text-[13px] font-medium text-white/80 transition-colors hover:bg-white/10 hover:text-white"
            >
              <LogOut className="mr-2.5 h-4 w-4 shrink-0" />
              <span className="truncate">
                {profile?.full_name
                  ? `${t("menuSignOut")} (${profile.full_name})`
                  : t("menuSignOut")}
              </span>
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}
