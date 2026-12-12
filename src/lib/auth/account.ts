import { cookies } from "next/headers";
import { NextResponse, type NextResponse as NextResponseType } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";

import { createClient } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/flows/admin-client";
import { isDummySupabaseEnv } from "@/lib/supabase/dummy-fetch";
import { DUMMY_ACCOUNT_ID, DUMMY_USER_ID } from "@/lib/supabase/dummy-store";
import { hasMinRole, isAccountRole, type AccountRole } from "./roles";
import { getT } from "@/lib/i18n/translate";
import { AiError } from "@/lib/ai/types";
import { isSqlEnabled } from "@/lib/sql/config";
import { getMysqlSession } from "@/lib/auth/session";
import { QuotaExceededError, TenantSuspendedError } from "@/lib/saas/quotas";

const t = getT("LibErrors.auth");

export class UnauthorizedError extends Error {
  readonly status = 401 as const;
  constructor(message = t("unauthorized")) {
    super(message);
    this.name = "UnauthorizedError";
  }
}

export class ForbiddenError extends Error {
  readonly status = 403 as const;
  constructor(message = t("forbidden")) {
    super(message);
    this.name = "ForbiddenError";
  }
}

export function toErrorResponse(err: unknown): NextResponseType {
  if (err instanceof UnauthorizedError || err instanceof ForbiddenError) {
    return NextResponse.json({ error: err.message }, { status: err.status });
  }
  if (err instanceof TenantSuspendedError) {
    return NextResponse.json({ error: err.message, code: err.code }, { status: 403 });
  }
  if (err instanceof QuotaExceededError) {
    return NextResponse.json({ error: err.message, code: err.code }, { status: 402 });
  }
  if (err instanceof AiError) {
    return NextResponse.json(
      { error: err.message, code: err.code },
      { status: err.status },
    );
  }
  console.error("[toErrorResponse] uncategorized error:", err);
  return NextResponse.json({ error: t("internal") }, { status: 500 });
}

export interface AccountContext {
  supabase: SupabaseClient;
  userId: string;
  accountId: string;
  role: AccountRole;
  account: { id: string; name: string };
}

let devAccountContext: AccountContext | null = null;
let devAccountContextAt = 0;
const DEV_ACCOUNT_CONTEXT_TTL_MS = 30_000;

async function readDemoRoleCookie(): Promise<AccountRole | null> {
  try {
    const store = await cookies();
    const raw = store.get("wacrm_demo_role")?.value;
    return isAccountRole(raw) ? raw : null;
  } catch {
    return null;
  }
}

async function getDevAccountContext(): Promise<AccountContext> {
  const demoRole = await readDemoRoleCookie();
  if (
    devAccountContext &&
    Date.now() - devAccountContextAt < DEV_ACCOUNT_CONTEXT_TTL_MS
  ) {
    return demoRole ? { ...devAccountContext, role: demoRole } : devAccountContext;
  }

  const admin = supabaseAdmin();
  const { data: profile } = await admin
    .from("profiles")
    .select("user_id, account_id, account_role")
    .not("account_id", "is", null)
    .limit(1)
    .maybeSingle();

  let accountId = (profile?.account_id as string | null) ?? null;
  const userId = (profile?.user_id as string | null) ?? DUMMY_USER_ID;
  const role: AccountRole = isAccountRole(profile?.account_role)
    ? profile.account_role
    : "owner";

  if (!accountId) {
    const { data: firstAccount } = await admin
      .from("accounts")
      .select("id, name")
      .limit(1)
      .maybeSingle();
    accountId = (firstAccount?.id as string | null) ?? DUMMY_ACCOUNT_ID;
  }

  const { data: account } = await admin
    .from("accounts")
    .select("id, name")
    .eq("id", accountId)
    .maybeSingle();

  devAccountContext = {
    supabase: admin,
    userId,
    accountId,
    role,
    account: {
      id: accountId,
      name: (account?.name as string | null) ?? "Local Workspace",
    },
  };
  devAccountContextAt = Date.now();
  return demoRole ? { ...devAccountContext, role: demoRole } : devAccountContext;
}

export async function getCurrentAccount(): Promise<AccountContext> {
  if (isSqlEnabled()) {
    const session = await getMysqlSession();
    if (!session) {
      throw new UnauthorizedError();
    }
    const supabase = await createClient(session);
    return {
      supabase,
      userId: session.userId,
      accountId: session.accountId,
      role: session.role,
      account: { id: session.accountId, name: session.accountName },
    };
  }

  if (isDummySupabaseEnv()) {
    return getDevAccountContext();
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: userErr,
  } = await supabase.auth.getUser();
  if (userErr || !user) {
    throw new UnauthorizedError();
  }

  const { data, error } = await supabase
    .from("profiles")
    .select("account_id, account_role")
    .eq("user_id", user.id)
    .maybeSingle();
  if (error) {
    throw new ForbiddenError("Could not load account context");
  }
  if (
    !data?.account_id ||
    !data?.account_role ||
    !isAccountRole(data.account_role)
  ) {
    throw new ForbiddenError("Profile is not linked to an account");
  }

  const { data: account, error: accountErr } = await supabase
    .from("accounts")
    .select("id, name")
    .eq("id", data.account_id)
    .maybeSingle();
  if (accountErr) {
    throw new ForbiddenError("Could not load account context");
  }
  if (!account) {
    throw new ForbiddenError("Profile is not linked to an account");
  }

  return {
    supabase,
    userId: user.id,
    accountId: data.account_id,
    role: data.account_role,
    account: { id: account.id, name: account.name },
  };
}

export async function requireRole(min: AccountRole): Promise<AccountContext> {
  const ctx = await getCurrentAccount();
  if (!hasMinRole(ctx.role, min)) {
    throw new ForbiddenError(
      t("requiresRole", { min: t(`roleNames.${min}`) }),
    );
  }
  return ctx;
}
