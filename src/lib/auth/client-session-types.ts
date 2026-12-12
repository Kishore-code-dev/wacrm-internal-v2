import type { AccountRole } from './roles';

export interface BrowserSessionProfile {
  id: string;
  user_id?: string;
  full_name: string | null;
  email: string;
  avatar_url: string | null;
  role: string | null;
  beta_features: string[];
  account_id: string | null;
  account_role: AccountRole | null;
}

export interface BrowserSessionAccount {
  id: string;
  name: string;
  default_currency: string;
}

export interface BrowserSessionUser {
  id: string;
  email: string;
  user_metadata?: Record<string, unknown>;
}

export interface BrowserSessionPayload {
  authenticated: boolean;
  isSuperAdmin: boolean;
  user: BrowserSessionUser | null;
  profile: BrowserSessionProfile | null;
  account: BrowserSessionAccount | null;
}
