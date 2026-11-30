"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  useMemo,
  type ReactNode,
} from "react";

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
  user: { id: string; email: string } | null;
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
}

const AuthContext = createContext<AuthContextValue | null>(null);

const DEFAULT_CURRENCY = "USD";

const MOCK_VALUE: AuthContextValue = {
  user: { id: '00000000-0000-0000-0000-000000000000', email: 'local@localhost' },
  profile: {
    id: '00000000-0000-0000-0000-000000000010',
    full_name: 'Local User',
    email: 'local@localhost',
    avatar_url: null,
    role: 'owner',
    beta_features: [],
    account_id: '00000000-0000-0000-0000-000000000001',
    account_role: 'owner',
  },
  loading: false,
  profileLoading: false,
  signOut: async () => { window.location.href = '/login'; },
  refreshProfile: async () => {},
  accountStatus: 'ready',
  accountStatusDetail: null,
  accountId: '00000000-0000-0000-0000-000000000001',
  accountRole: 'owner',
  account: { id: '00000000-0000-0000-0000-000000000001', name: 'Local Workspace', default_currency: DEFAULT_CURRENCY },
  defaultCurrency: DEFAULT_CURRENCY,
  isOwner: true,
  isAdmin: false,
  isAgent: false,
  isViewer: false,
  canManageMembers: true,
  canEditSettings: true,
  canSendMessages: true,
};

async function fetchProfile(): Promise<AuthContextValue> {
  try {
    const res = await fetch('/api/auth/me', { credentials: 'include' });
    if (!res.ok) throw new Error('Not authenticated');
    return res.json();
  } catch {
    // Return mock for development
    return MOCK_VALUE;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [value, setValue] = useState<AuthContextValue>(MOCK_VALUE);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    let cancelled = false;

    fetchProfile().then(data => {
      if (!cancelled) setValue(data);
    });

    return () => { cancelled = true; };
  }, []);

  const refreshProfile = useCallback(async () => {
    const data = await fetchProfile();
    setValue(data);
  }, []);

  const signOut = useCallback(async () => {
    await fetch('/api/auth/signout', { method: 'POST', credentials: 'include' });
    setValue({ ...MOCK_VALUE, loading: false });
    window.location.href = '/login';
  }, []);

  if (!mounted) {
    return <AuthContext.Provider value={MOCK_VALUE}>{children}</AuthContext.Provider>;
  }

  return (
    <AuthContext.Provider value={{ ...value, signOut, refreshProfile }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  return ctx ?? MOCK_VALUE;
}

// Role types (matching server)
export type AccountRole = 'owner' | 'admin' | 'agent' | 'viewer';

export function canEditSettings(role: AccountRole | null) {
  return role === 'owner' || role === 'admin';
}

export function canManageMembers(role: AccountRole | null) {
  return role === 'owner' || role === 'admin';
}

export function canSendMessages(role: AccountRole | null) {
  return role === 'owner' || role === 'admin' || role === 'agent';
}

export function isAccountRole(role: string | null): role is AccountRole {
  return ['owner', 'admin', 'agent', 'viewer'].includes(role ?? '');
}

export function hasMinRole(role: AccountRole | null, min: AccountRole): boolean {
  if (!role) return false;
  const hierarchy: Record<AccountRole, number> = { viewer: 1, agent: 2, admin: 3, owner: 4 };
  return hierarchy[role] >= hierarchy[min];
}