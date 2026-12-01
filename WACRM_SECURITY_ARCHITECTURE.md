# WACRM Security Architecture

## Status
Initial baseline. Security hardening is mandatory before production cutover.

## Current Risks (observed)
- TS backend has dev fallback auth and weak default JWT secret fallback.
- Mock/real DB split previously caused inconsistent behavior.
- Realtime/workers/mcp had bug-hunter findings (JWT fallback, missing issuer validation, no broadcast rate limiting, SSRF/path traversal risks).
- .NET backend currently has no authN/authZ/tenant resolution.

## Target Controls
- ASP.NET Core Identity/JWT with secure key management and refresh rotation.
- Permission-based RBAC; tenant resolution from authenticated context only.
- Encrypted integration credentials at rest; no secrets in logs.
- Webhook signature verification using raw request body.
- Idempotency for webhooks/payments/critical sends.
- Rate limiting, request size limits, input validation, secure file handling.
- Tenant-aware audit logs and security events.
- Cross-tenant access tests for every important operation.