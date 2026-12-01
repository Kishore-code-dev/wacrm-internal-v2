# WACRM Tenant Isolation

## Status
Initial baseline - tenant isolation is a core migration requirement; not yet enforced in .NET backend.

## Current State (Next.js/TS)
- MySQL schema includes `account_id`/tenant-like columns in many tables.
- Current TS backend has mixed mock/real DB behavior and dev fallback auth; tenant isolation is not systematically audited.
- `src/lib/db/mysql.ts` was recently moved to real MySQL adapter, but application-level isolation guarantees remain incomplete.

## Target Requirements
- Every tenant-owned record includes tenant relationship (`TenantId`/`account_id` mapping during migration).
- Tenant resolved from authenticated identity and authorized request context only; never trust frontend-supplied tenant ID.
- EF Core global query filters as defense-in-depth, not sole protection.
- Tenant-aware authorization in Application services and endpoint policies.
- Tenant-aware background jobs, webhooks, file access, SignalR groups, audit, analytics, AI context.
- Composite indexes/unique constraints for tenant-scoped queries.
- Automated cross-tenant access tests for all important operations.

## Migration Plan
1. Map existing `accounts`/`account_id` model to .NET tenant model.
2. Introduce `ITenantContext` + middleware resolving tenant from auth token/session.
3. Add EF Core base configuration for tenant entities and query filters.
4. Add repository/service guardrails requiring tenant scope.
5. Add integration/security tests for cross-tenant read/write/delete/execute.