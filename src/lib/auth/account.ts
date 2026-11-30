// ============================================================
// Server-side account context — MySQL version (no Supabase)
// ============================================================

import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getMySQLClient, isAccountMember, getAccountContext } from "@/lib/db/mysql";
import { hasMinRole, isAccountRole, type AccountRole } from "./roles";
import { getT } from "@/lib/i18n/translate";
import crypto from "crypto";

const t = getT("LibErrors.auth");

// ------------------------------------------------------------
// Errors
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
  /** MySQL client for database operations. */
  db: ReturnType<typeof getMySQLClient>;
  /** Supabase-compatible client (alias for db). */
  supabase: ReturnType<typeof getMySQLClient>;
  /** User ID from JWT token. */
  userId: string;
  /** Caller's account_id from their profile row. */
  accountId: string;
  /** Caller's role within their account. */
  role: AccountRole;
  /** Lightweight account meta — id + name. */
  account: { id: string; name: string };
}

// JWT secret for signing tokens
function getJwtSecret(): string {
  return process.env.JWT_SECRET || process.env.ENCRYPTION_KEY || 'dev-secret-change-in-production';
}

// Hash token for storage
function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

// Verify JWT token and return userId
async function verifyToken(token: string): Promise<string | null> {
  try {
    const secret = getJwtSecret();
    const [headerB64, payloadB64, signatureB64] = token.split('.');
    if (!headerB64 || !payloadB64 || !signatureB64) return null;
    
    // Verify signature
    const expectedSignature = crypto
      .createHmac('sha256', secret)
      .update(`${headerB64}.${payloadB64}`)
      .digest('base64url');
    
    if (signatureB64 !== expectedSignature) return null;
    
    // Decode payload
    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString());
    
    // Check expiration
    if (payload.exp && payload.exp * 1000 < Date.now()) return null;
    
    return payload.sub || payload.userId || null;
  } catch {
    return null;
  }
}

// Create JWT token
export function createToken(userId: string, expiresInMs: number = 7 * 24 * 60 * 60 * 1000): string {
  const secret = getJwtSecret();
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const payload = Buffer.from(JSON.stringify({ 
    sub: userId, 
    iat: now, 
    exp: now + Math.floor(expiresInMs / 1000) 
  })).toString('base64url');
  
  const signature = crypto
    .createHmac('sha256', secret)
    .update(`${header}.${payload}`)
    .digest('base64url');
  
  return `${header}.${payload}.${signature}`;
}

// Dev fallback context (for local testing without auth)
let devAccountContext: AccountContext | null = null;
let devAccountContextAt = 0;
const DEV_ACCOUNT_CONTEXT_TTL_MS = 30_000;

async function getDevAccountContext(): Promise<AccountContext> {
  if (devAccountContext && Date.now() - devAccountContextAt < DEV_ACCOUNT_CONTEXT_TTL_MS) {
    return devAccountContext;
  }

  const db = getMySQLClient();
  
  // In mock mode, query the mock data directly
  const result = await db.from('accounts').select('id, name').limit(1).execute();
  const accounts = result.data || [];
  
  const accountId = accounts[0]?.id || '00000000-0000-0000-0000-000000000001';
  const accountName = accounts[0]?.name || 'Local Workspace';
  const userId = '00000000-0000-0000-0000-000000000000';

  devAccountContext = {
    db,
    supabase: db,
    userId,
    accountId,
    role: 'owner',
    account: { id: accountId, name: accountName },
  };
  devAccountContextAt = Date.now();
  return devAccountContext;
}

// Main function to get current account from request
export async function getCurrentAccount(): Promise<AccountContext> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('auth_token')?.value;
    
    if (!token) {
      return await getDevAccountContext();
    }
    
    const userId = await verifyToken(token);
    if (!userId) {
      return await getDevAccountContext();
    }
    
    const db = getMySQLClient();
    const context = await getAccountContext(db._pool, userId);
    
    if (!context) {
      return await getDevAccountContext();
    }
    
    return {
      db,
      supabase: db,
      userId,
      accountId: context.accountId,
      role: context.role,
      account: { id: context.accountId, name: context.accountName },
    };
  } catch {
    return await getDevAccountContext();
  }
}

// Require minimum role
export async function requireRole(min: AccountRole): Promise<AccountContext> {
  const ctx = await getCurrentAccount();
  if (!hasMinRole(ctx.role, min)) {
    throw new ForbiddenError(
      t("requiresRole", { min: t(`roleNames.${min}`) }),
    );
  }
  return ctx;
}

// Helper for API routes to get user from token in Authorization header
export async function getUserFromAuthHeader(authHeader: string | null): Promise<string | null> {
  if (!authHeader?.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7);
  return verifyToken(token);
}