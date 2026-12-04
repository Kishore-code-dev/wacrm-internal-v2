"use client";

import {
  createContext,
  useContext,
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import type { User } from "@supabase/supabase-js";
import { DEFAULT_CURRENCY } from "@/lib/currency";
import { isCloudSqlBrowserMode, isSqlBrowserMode } from "@/lib/supabase/dummy-fetch";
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
  beta_features: string[];
  account_id: string | null;
  account_role: AccountRole | null;
}

interface AccountSummary {
  id: string;
  name: string;
  default_currency: string;
}

export type AccountStatus =
  | "loading"
  | "ready"
  | "unlinked"
  | "error";

interface AuthContextValue {
  user: User | null;
  profile: Profile | null;
  loading: boolean;
  profileLoading: boolean;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  accountStatus: AccountStatus;
  accountStatusDetail: string | null;
  accountId: string | null;
  accountRole: AccountRole | null;
  account: AccountSummary | null;
  defaultCurrency: string;
  isOwner: boolean;
  isAdmin: boolean;
  isAgent: boolean;
  isViewer: boolean;
  canManageMembers: boolean;
  canEditSettings: boolean;
  canSendMessages: boolean;
  canApproveWorkflows: boolean;
  canAccessPlatformAdmin: boolean;
  isSuperAdmin: boolean;
  isLocalDemo: boolean;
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
    isSuperAdmin: canEditSettingsFor(role),
    isLocalDemo: true,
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

function MysqlAuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [account, setAccount] = useState<AccountSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [profileLoading, setProfileLoading] = useState(true);
  const [accountStatus, setAccountStatus] = useState<AccountStatus>("loading");
  const [accountStatusDetail, setAccountStatusDetail] = useState<string | null>(null);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);

  const applySessionPayload = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/session', {
        credentials: 'include',
        cache: 'no-store',
      });
      if (!res.ok) {
        setUser(null);
        setProfile(null);
        setAccount(null);
        setIsSuperAdmin(false);
        setAccountStatus("error");
        setAccountStatusDetail("Unable to load workspace session");
        return;
      }
      const data = (await res.json()) as {
        authenticated?: boolean;
        isSuperAdmin?: boolean;
        user?: { id: string; email: string; user_metadata?: Record<string, unknown> } | null;
        profile?: Profile | null;
        account?: AccountSummary | null;
      };
      if (!data.authenticated || !data.user) {
        setUser(null);
        setProfile(null);
        setAccount(null);
        setIsSuperAdmin(false);
        setAccountStatus("unlinked");
        setAccountStatusDetail(null);
        return;
      }
      setUser(data.user as unknown as User);
      setProfile(data.profile ?? null);
      setAccount(data.account ?? null);
      setIsSuperAdmin(Boolean(data.isSuperAdmin));
      if (data.profile?.account_id && data.account?.id) {
        setAccountStatus("ready");
        setAccountStatusDetail(null);
      } else {
        setAccountStatus("unlinked");
        setAccountStatusDetail("Profile is not linked to a workspace account");
      }
    } catch (err) {
      setIsSuperAdmin(false);
      setAccountStatus("error");
      setAccountStatusDetail(err instanceof Error ? err.message : "Failed to load session");
    } finally {
      setLoading(false);
      setProfileLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/auth/session', {
      credentials: 'include',
      cache: 'no-store',
    })
      .then(async (res) => {
        if (cancelled) return;
        if (!res.ok) {
          setUser(null);
          setProfile(null);
          setAccount(null);
          setIsSuperAdmin(false);
          setAccountStatus("error");
          setAccountStatusDetail("Unable to load workspace session");
          return;
        }
        const data = (await res.json()) as {
          authenticated?: boolean;
          isSuperAdmin?: boolean;
          user?: { id: string; email: string; user_metadata?: Record<string, unknown> } | null;
          profile?: Profile | null;
          account?: AccountSummary | null;
        };
        if (cancelled) return;
        if (!data.authenticated || !data.user) {
          setUser(null);
          setProfile(null);
          setAccount(null);
          setIsSuperAdmin(false);
          setAccountStatus("unlinked");
          setAccountStatusDetail(null);
          return;
        }
        setUser(data.user as unknown as User);
        setProfile(data.profile ?? null);
        setAccount(data.account ?? null);
        setIsSuperAdmin(Boolean(data.isSuperAdmin));
        if (data.profile?.account_id && data.account?.id) {
          setAccountStatus("ready");
          setAccountStatusDetail(null);
        } else {
          setAccountStatus("unlinked");
          setAccountStatusDetail("Profile is not linked to a workspace account");
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setIsSuperAdmin(false);
        setAccountStatus("error");
        setAccountStatusDetail(err instanceof Error ? err.message : "Failed to load session");
      })
      .finally(() => {
        if (cancelled) return;
        setLoading(false);
        setProfileLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const signOut = useCallback(async () => {
    if (isCloudSqlBrowserMode()) {
      try {
        const [{ signOut: firebaseSignOut }, { auth }] = await Promise.all([
          import("firebase/auth"),
          import("@/lib/firebase"),
        ]);
        await firebaseSignOut(auth);
      } catch {
        // Proceed with server session clear
      }
    }
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
    window.location.href = '/login';
  }, []);

  const refreshProfile = useCallback(async () => {
    setProfileLoading(true);
    await applySessionPayload();
  }, [applySessionPayload]);

  const accountRole = profile?.account_role ?? null;

  const value = useMemo<AuthContextValue>(() => ({
    user,
    profile,
    loading,
    profileLoading,
    signOut,
    refreshProfile,
    accountStatus,
    accountStatusDetail,
    accountId: account?.id ?? profile?.account_id ?? null,
    accountRole,
    account,
    defaultCurrency: account?.default_currency || DEFAULT_CURRENCY,
    isOwner: accountRole === 'owner',
    isAdmin: accountRole === 'admin',
    isAgent: accountRole === 'agent',
    isViewer: accountRole === 'viewer',
    canManageMembers: accountRole ? canManageMembersFor(accountRole) : false,
    canEditSettings: accountRole ? canEditSettingsFor(accountRole) : false,
    canSendMessages: accountRole ? canSendMessagesFor(accountRole) : false,
    canApproveWorkflows: accountRole ? canEditSettingsFor(accountRole) : false,
    canAccessPlatformAdmin: accountRole ? canEditSettingsFor(accountRole) : false,
    isSuperAdmin,
    isLocalDemo: false,
    setDemoRole: () => {},
  }), [
    user,
    profile,
    loading,
    profileLoading,
    signOut,
    refreshProfile,
    accountStatus,
    accountStatusDetail,
    account,
    accountRole,
    isSuperAdmin,
  ]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

const subscribeNoop = () => () => {};
const getServerSqlMode = () => false;

export function AuthProvider({
  children,
  initialSqlMode,
}: {
  children: ReactNode;
  initialSqlMode?: boolean;
}) {
  const detectedSqlMode = useSyncExternalStore(
    subscribeNoop,
    isSqlBrowserMode,
    getServerSqlMode,
  );
  const sqlMode = initialSqlMode ?? detectedSqlMode;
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

  const demoValue = useMemo(
    () => buildValueForRole(demoRole, setDemoRole, false),
    [demoRole, setDemoRole],
  );

  if (sqlMode) {
    return <MysqlAuthProvider>{children}</MysqlAuthProvider>;
  }

  return <AuthContext.Provider value={demoValue}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  return ctx ?? DEFAULT_FALLBACK_VALUE;
}