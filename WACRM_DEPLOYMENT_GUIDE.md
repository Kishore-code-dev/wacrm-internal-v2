# WACRM Deployment Guide

## Status
Initial baseline for .NET migration.

## Current Local Dev
- Frontend/TS app: `npm run dev -- --webpack --port 1008` (existing).
- MySQL 8 local: database `wacrm`, schema in `mysql_schema/001_core_tables.sql`.
- .NET backend scaffold: `cd backend && dotnet build WACRM.slnx`.

## .NET Backend (baseline)
- Configure `ConnectionStrings:DefaultConnection` via env/user-secrets/appsettings.Development.json (gitignored).
- Run: `dotnet run --project backend/src/WACRM.Api/WACRM.Api.csproj`
- Health: `GET /api/health`, `GET /health`

## Production Considerations (planned)
- HTTPS, secret management, encrypted integration credentials.
- MySQL backups/restoration tests, migration rollback strategy.
- Worker deployment, monitoring, webhook public endpoints, rate limits.