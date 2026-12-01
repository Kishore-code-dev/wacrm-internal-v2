# WACRM Backend Implementation Roadmap

## Phase 1 - Repository and Architecture Assessment (In Progress)
- [x] Inspect repo, current Next.js/TS backend, MySQL schema, frontend API usage.
- [x] Identify environment blocker: .NET SDK missing; installed .NET 10.0.404.
- [x] Scaffold .NET 10 modular monolith solution (`backend/`).
- [ ] Complete API contract inventory for existing frontend `/api/*` routes.
- [ ] Produce migration map: existing MySQL tables/routes -> .NET domains/endpoints.

## Phase 2 - .NET Foundation (In Progress)
- [x] Solution/project scaffolding, references, build verification.
- [x] Basic API baseline: problem details, OpenAPI, dev CORS, health checks.
- [x] EF Core/Pomelo MySQL persistence baseline and DbContext.
- [ ] Config hardening, correlation IDs, structured logging, API versioning.
- [ ] Compatibility endpoint shell for existing frontend contracts.

## Phase 3 - Identity and Multi-Tenancy
- [ ] Tenant model mapping from `accounts`.
- [ ] AuthN/AuthZ, JWT/session strategy compatible with frontend transition.
- [ ] RBAC permissions model and policy enforcement.
- [ ] Tenant resolution middleware + EF query filters + tests.

## Phase 4 - Database and Domain Foundation
- [ ] EF Core mappings for existing core tables.
- [ ] Additive migrations and data-preservation strategy.
- [ ] Audit/concurrency/soft-delete patterns.

## Phase 5+ - Domain Migration Slices
- CRM core, leads, Meta/WhatsApp, marketing/campaigns, sales/follow-up, jobs/workflows, AI orchestration, analytics, billing, security hardening.
- Each slice requires contract parity tests, tenant-isolation tests, and build/test evidence before cutover.