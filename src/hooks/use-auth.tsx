"use client";

import {
  createContext,
  useContext,
  useCallback,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import type { User } from "@supabase/supabase-js";
import { DEFAULT_CURRENCY } from "@/lib/currency";
import {
  canEditSettings as canEditSettingsFor,
  canManageMembers as canManageMembersFor,
  canSendMessages as canSendMessagesFor,
  isAccountRole,
  type AccountRole,
} from "@/lib/auth/roles";

interface Profile {
  id: string;
  full_name: string | null;
  email: string;
  avatar_url: string | null;
  role: string | null;
  /**
   * Opted-in beta feature keys for this account. No current feature
   * reads this — Flows was the last user and went to soft-GA in PR
   * #134 — but the column survives for future beta gates.
   */
  beta_features: string[];
  account_id: string | null;
  account_role: AccountRole | null;
}

interface AccountSummary {
  id: string;
  name: string;
  /** Default deal currency (ISO-4217). NOT NULL DEFAULT 'USD' in the
   *  DB (migration 021); narrowed to DEFAULT_CURRENCY when absent. */
  default_currency: string;
}

/**
 * Whether we managed to establish what this user may do.
 *
 * `unlinked` and `error` are the states worth surfacing: every RLS
 * policy checks `is_account_member(account_id, …)` and every `useCan`
 * gate returns false without a role, so in both the app silently
 * becomes read-only — the whole UI renders, and nothing saves. That is
 * indistinguishable from a bug unless we say so (issue #471).
 */
export type AccountStatus =
  /** Profile row still in flight. */
  | "loading"
  /** Account + role resolved; normal operation. */
  | "ready"
  /** Signed in, but no profile row / no account / no role on it. */
  | "unlinked"
  /** The profile lookup itself failed after retrying. */
  | "error";

interface AuthContextValue {
  user: User | null;
  profile: Profile | null;
  /**
   * Session-level loading. Flips to false as soon as we know whether
   * a user is signed in, *without* waiting for the profile row. Use
   * this for chrome (sidebar / header) that can render with just the
   * user object.
   */
  loading: boolean;
  /**
   * Profile-row loading. Stays true until `fetchProfile` settles
   * (success, missing row, or error). Code that branches on
   * `profile.beta_features` MUST gate on this — otherwise it sees the
   * `{ loading: false, profile: null }` window during initial load
   * and may take the "not opted in" branch incorrectly.
   */
  profileLoading: boolean;
  signOut: () => Promise<void>;
  /** Re-fetch the current user's profile row — call after a save from
   *  the settings form so header/sidebar reflect the change without a
   *  full page reload. */
  refreshProfile: () => Promise<void>;

  // ----------------------------------------------------------
  // Account-scoped context (added by the account-sharing series)
  //
  // All of these are nullable until `profileLoading` is false.
  // After the profile resolves they're guaranteed to be set,
  // because migration 017 made `account_id` / `account_role`
  // NOT NULL on `profiles`.
  // ----------------------------------------------------------

  /**
   * Outcome of resolving this user's account + role. Anything other
   * than `ready` means writes will be rejected — render
   * `<AccountAccessAlert />` (already mounted in the dashboard shell)
   * rather than letting the user discover it one failed save at a time.
   */
  accountStatus: AccountStatus;
  /** Underlying message when `accountStatus` is 'error' / 'unlinked'. */
  accountStatusDetail: string | null;
  /** Account id the current user belongs to. Null while loading. */
  accountId: string | null;
  /** Role within that account. Null while loading. */
  accountRole: AccountRole | null;
  /** Lightweight account meta — id + name + default_currency. Null while loading. */
  account: AccountSummary | null;
  /** Account default deal currency. Falls back to DEFAULT_CURRENCY
   *  while loading or when no account is resolved, so callers can use
   *  it unconditionally. */
  defaultCurrency: string;
  /** True if `accountRole === 'owner'`. */
  isOwner: boolean;
  /** True if `accountRole === 'admin'` (does NOT include owner — use canManageMembers for "admin or above"). */
  isAdmin: boolean;
  /** True if `accountRole === 'agent'`. */
  isAgent: boolean;
  /** True if `accountRole === 'viewer'`. */
  isViewer: boolean;
  /** True if the caller can manage members (admin+). */
  canManageMembers: boolean;
  /** True if the caller can edit account-wide settings (admin+). */
  canEditSettings: boolean;
  /** True if the caller can send messages and edit operational data (agent+). */
  canSendMessages: boolean;
  /** True if the caller can approve campaigns and AI recommendations (admin+). */
  canApproveWorkflows: boolean;
  /** True if the caller can access Platform Admin governance (admin+). */
  canAccessPlatformAdmin: boolean;
  /** Local demo mode only: switch active persona role for testing RBAC. */
  setDemoRole: (role: AccountRole) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const MOCK_USER = { id: '00000000-0000-0000-0000-000000000000', email: 'local@localhost' } as unknown as User;
const MOCK_PROFILE: Profile = {
  id: '00000000-0000-0000-0000-000000000010',
  full_name: 'Local User',
  email: 'local@localhost',
  avatar_url: null,
  role: 'owner',
  beta_features: [],
  account_id: '00000000-0000-0000-0000-000000000001',
  account_role: 'owner',
};
const MOCK_ACCOUNT: AccountSummary = { id: '00000000-0000-0000-0000-000000000001', name: 'Local Workspace', default_currency: DEFAULT_CURRENCY };

function readBrowserDemoRole(): AccountRole {
  if (typeof document === 'undefined') return 'owner';
  const match = document.cookie.match(/(?:^|;\s*)wacrm_demo_role=([^;]+)/);
  const raw = match?.[1] ? decodeURIComponent(match[1]) : null;
  return isAccountRole(raw) ? raw : 'owner';
}

function buildValueForRole(
  role: AccountRole,
  setDemoRole: (r: AccountRole) => void,
  profileLoading = false,
): AuthContextValue {
  return {
    user: MOCK_USER,
    profile: { ...MOCK_PROFILE, role, account_role: role },
    loading: false,
    profileLoading,
    signOut: async () => { window.location.href = '/'; },
    refreshProfile: async () => {},
    accountStatus: 'ready',
    accountStatusDetail: null,
    accountId: MOCK_ACCOUNT.id,
    accountRole: role,
    account: MOCK_ACCOUNT,
    defaultCurrency: DEFAULT_CURRENCY,
    isOwner: role === 'owner',
    isAdmin: role === 'admin',
    isAgent: role === 'agent',
    isViewer: role === 'viewer',
    canManageMembers: canManageMembersFor(role),
    canEditSettings: canEditSettingsFor(role),
    canSendMessages: canSendMessagesFor(role),
    canApproveWorkflows: canEditSettingsFor(role),
    canAccessPlatformAdmin: canEditSettingsFor(role),
    setDemoRole,
  };
}

const DEFAULT_FALLBACK_VALUE = buildValueForRole('owner', () => {}, false);

const demoRoleListeners = new Set<() => void>();

function subscribeDemoRole(cb: () => void) {
  demoRoleListeners.add(cb);
  return () => {
    demoRoleListeners.delete(cb);
  };
}

function getClientDemoRole(): AccountRole {
  return readBrowserDemoRole();
}

function getServerDemoRole(): AccountRole {
  return 'owner';
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const demoRole = useSyncExternalStore(
    subscribeDemoRole,
    getClientDemoRole,
    getServerDemoRole,
  );

  const setDemoRole = useCallback((nextRole: AccountRole) => {
    if (typeof document !== 'undefined') {
      document.cookie = `wacrm_demo_role=${encodeURIComponent(nextRole)}; path=/; max-age=86400; SameSite=Lax`;
    }
    demoRoleListeners.forEach((cb) => cb());
  }, []);

  const value = useMemo(
    () => buildValueForRole(demoRole, setDemoRole, false),
    [demoRole, setDemoRole],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  return ctx ?? DEFAULT_FALLBACK_VALUE;
}