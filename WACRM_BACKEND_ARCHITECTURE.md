# WACRM Backend Architecture

## Status
Initial Phase 1/2 baseline - .NET 10 modular monolith scaffold created; migration from existing Next.js/TS backend in progress.

## Target
- **Runtime**: ASP.NET Core Web API on .NET 10 LTS
- **Data**: MySQL 8+, Entity Framework Core (Pomelo provider baseline)
- **Background processing**: .NET `BackgroundService` + MySQL-backed durable jobs/outbox (planned)
- **Realtime**: ASP.NET Core SignalR (planned)
- **Frontend**: Existing Next.js frontend preserved; backend must maintain contract compatibility during migration

## Solution Layout (adapted)
```text
backend/
  WACRM.slnx
  src/
    WACRM.Api/            HTTP API, middleware, authz, OpenAPI, SignalR endpoints
    WACRM.Application/    Use cases, commands/queries, workflows, authorization checks
    WACRM.Domain/         Entities, value objects, domain rules/events
    WACRM.Infrastructure/ External adapters, crypto, notifications, provider implementations
    WACRM.Persistence/    EF Core DbContext, mappings, migrations, repositories/queries
    WACRM.Workers/        Background jobs, outbox/webhook/campaign processors
    WACRM.Integrations/   Provider abstractions/clients (Meta, AI, email, payments, leads)
    WACRM.Contracts/      DTOs, API contracts, integration contracts
  tests/
    WACRM.UnitTests/
    WACRM.IntegrationTests/
    WACRM.SecurityTests/
    WACRM.ArchitectureTests/
```

## Current Implementation
- Solution scaffold builds on .NET 10.
- `WACRM.Api`: problem details, OpenAPI, dev CORS, `/api/health`, `/health` (DbContext health check).
- `WACRM.Persistence`: `WacrmDbContext`, DI registration, MySQL connection string config.
- `WACRM.Domain`: `BaseEntity`, `TenantEntity` primitives.

## Migration Strategy
- **Strangler pattern**: keep existing Next.js API running; add .NET endpoints behind compatible contracts; migrate domain slices incrementally.
- **No destructive data migration**: additive EF migrations, table mapping, backup/restore verification.
- **Frontend contract first**: inventory existing `/api/*` calls and preserve request/response/auth behavior.

## Immediate Gaps
- No identity/RBAC/tenant resolution middleware.
- No EF Core entity mappings/migrations for existing schema.
- No compatibility controllers for existing frontend routes.
- No durable job/outbox/webhook idempotency.
- No provider integrations or AI orchestration in .NET.