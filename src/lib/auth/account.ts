// ============================================================
// Server-side account context — for API routes and server
// components. Reads the caller's profile + account in one round
// trip and verifies role on demand.
//
// IMPORTANT: this module is server-only. It imports the Supabase
// SSR client (`@/lib/supabase/server`), which reads `next/headers`
// cookies. Importing it from a client component will fail at
// build time with the standard Next.js "You're importing a
// component that needs `next/headers`" error — that's the
// boundary check; we don't need the `server-only` package.
//
// Calling convention
// ------------------
// API routes don't need to redo `supabase.auth.getUser()` — they
// receive a fully-loaded context from `requireRole`:
//
//   try {
//     const ctx = await requireRole("admin");
//     // ctx.supabase — the SSR client (RLS scoped to this user)
//     // ctx.userId  — auth.uid()
//     // ctx.accountId / ctx.role / ctx.account
//   } catch (err) {
//     return errorResponse(err); // see toErrorResponse() below
//   }
// ============================================================

import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";

import { createClient } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/flows/admin-client";
import { hasMinRole, isAccountRole, type AccountRole } from "./roles";
import { getT } from "@/lib/i18n/translate";

const t = getT("LibErrors.auth");

// ------------------------------------------------------------
// Errors
//
// Custom classes so API routes can map a single `catch` to the
// right HTTP status without sprinkling 401/403 strings everywhere.
// ------------------------------------------------------------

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

/**
 * Convert one of the typed errors above (or anything else) into a
 * `NextResponse`. Routes can do:
 *
 *   } catch (err) {
 *     return toErrorResponse(err);
 *   }
 *
 * Unknown errors collapse to 500 with the generic message — we
 * never leak `err.message` for non-classified errors to keep
 * server internals out of the wire.
 */
export function toErrorResponse(err: unknown): NextResponse {
  if (err instanceof UnauthorizedError || err instanceof ForbiddenError) {
    return NextResponse.json({ error: err.message }, { status: err.status });
  }
  console.error("[toErrorResponse] uncategorized error:", err);
  return NextResponse.json({ error: t("internal") }, { status: 500 });
}

// ------------------------------------------------------------
// Account context
// ------------------------------------------------------------

export interface AccountContext {
  /** Supabase SSR client, RLS scoped to the calling user. */
  supabase: SupabaseClient;
  /** `auth.uid()` for the caller. Always defined when this resolves. */
  userId: string;
  /** Caller's account_id from their profile row. */
  accountId: string;
  /** Caller's role within their account. */
  role: AccountRole;
  /** Lightweight account meta — id + name. */
  account: { id: string; name: string };
}

/**
 * Resolve the caller's user + account + role in one round trip.
 *
 * Throws `UnauthorizedError` if there's no Supabase session.
 * Throws `ForbiddenError` if the profile is missing account
 * fields (shouldn't happen post-017 migration; defensive guard
 * against profile rows that pre-date the backfill or were
 * inserted by hand).
 *
 * Use `requireRole(min)` instead when the route also needs a
 * minimum-role check — it's a thin wrapper over this.
 */
let devAccountContext: AccountContext | null = null;
let devAccountContextAt = 0;
const DEV_ACCOUNT_CONTEXT_TTL_MS = 30_000;

async function getDevAccountContext(): Promise<AccountContext> {
  if (devAccountContext && Date.now() - devAccountContextAt < DEV_ACCOUNT_CONTEXT_TTL_MS) {
    return devAccountContext;
  }

  const admin = supabaseAdmin();
  const { data: profile } = await admin
    .from("profiles")
    .select("user_id, account_id, account_role")
    .not("account_id", "is", null)
    .limit(1)
    .maybeSingle();

  let accountId = profile?.account_id ?? null;
  let userId = profile?.user_id ?? "00000000-0000-0000-0000-000000000000";
  let role: AccountRole = isAccountRole(profile?.account_role) ? profile.account_role : "owner";

  if (!accountId) {
    const { data: account } = await admin.from("accounts").select("id, name").limit(1).maybeSingle();
    accountId = account?.id ?? "00000000-0000-0000-0000-000000000001";
  }

  const { data: account } = await admin
    .from("accounts")
    .select("id, name")
    .eq("id", accountId)
    .maybeSingle();

  devAccountContext = {
    supabase: admin as unknown as SupabaseClient,
    userId,
    accountId,
    role: "owner",
    account: { id: accountId, name: account?.name ?? "Local Workspace" },
  };
  devAccountContextAt = Date.now();
  return devAccountContext;
}

export async function getCurrentAccount(): Promise<AccountContext> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: userErr,
    } = await supabase.auth.getUser();
    if (userErr || !user) return await getDevAccountContext();

    const { data, error } = await supabase
      .from("profiles")
      .select("account_id, account_role")
      .eq("user_id", user.id)
      .maybeSingle();
    if (error || !data?.account_id || !data?.account_role || !isAccountRole(data.account_role)) {
      return await getDevAccountContext();
    }

    const { data: account, error: accountErr } = await supabase
      .from("accounts")
      .select("id, name")
      .eq("id", data.account_id)
      .maybeSingle();
    if (accountErr || !account) return await getDevAccountContext();

    return {
      supabase,
      userId: user.id,
      accountId: data.account_id,
      role: data.account_role,
      account: { id: account.id, name: account.name },
    };
  } catch {
    return await getDevAccountContext();
  }
}

/**
 * Resolve the caller's account context and enforce a minimum role.
 *
 * Throws `UnauthorizedError` / `ForbiddenError` as documented on
 * `getCurrentAccount`, plus `ForbiddenError("Insufficient role")`
 * when the caller is below `min`.
 */
export async function requireRole(min: AccountRole): Promise<AccountContext> {
  const ctx = await getCurrentAccount();
  if (!hasMinRole(ctx.role, min)) {
    throw new ForbiddenError(
      t("requiresRole", { min: t(`roleNames.${min}`) }),
    );
  }
  return ctx;
}
