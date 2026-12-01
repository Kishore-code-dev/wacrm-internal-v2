# WACRM API Specification

## Status
Initial baseline. Existing Next.js API routes are the current contract; .NET compatibility layer not yet implemented.

## Contract Migration Principle
- Preserve existing frontend behavior during migration.
- Map existing `/api/*` routes to ASP.NET Core controllers/minimal APIs with compatible request/response shapes.
- Version new APIs (`/api/v1/...` or explicit versioning) while keeping compatibility adapters.
- No internal EF entities exposed directly.

## Existing Route Inventory (current)
- Auth: `/api/auth/login`, `/api/auth/me`, `/api/auth/signout`
- Account: `/api/account/*` (members, invitations, api-keys, transfer-ownership)
- Channels: `/api/channels/connections`, `/api/channels/connections/verify`, webhooks for whatsapp/facebook/instagram
- WhatsApp: `/api/whatsapp/config`, `/api/whatsapp/send`, `/api/whatsapp/react`, `/api/whatsapp/broadcast*`, `/api/whatsapp/templates/*`, `/api/whatsapp/media/*`, `/api/whatsapp/webhook`, `/api/whatsapp/health`
- AI: `/api/ai/config`, `/api/ai/test`, `/api/ai/draft`, `/api/ai/autoreply/*`, `/api/ai/knowledge/*`, `/api/ai/usage`, `/api/ai/cost-*`, `/api/ai/cache/cleanup`
- Leads: `/api/leads/analyze`, `/api/leads/classify`, `/api/leads/signals`
- Content: `/api/content/assets*`, `/api/content/publish*`
- Automations/Flows: `/api/automations/*`, `/api/flows/*`
- CRM/Public v1: `/api/v1/contacts*`, `/api/v1/conversations*`, `/api/v1/messages`, `/api/v1/broadcasts*`, `/api/v1/webhooks*`, `/api/v1/me`
- Widget: `/api/widget/*`

## .NET Baseline (implemented)
- `GET /api/health` - service health
- `GET /health` - health checks (includes DbContext)

## Next
- Generate detailed request/response DTO mapping per route.
- Add auth, tenant scope, validation, problem-details, pagination/filtering conventions.