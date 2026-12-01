# WACRM Integration Architecture

## Status
Initial baseline. Existing TS integrations exist; .NET provider abstractions not yet implemented.

## Principles
- Provider interfaces in Application/Integrations; provider-specific implementations isolated.
- Secure credential storage (encrypted at rest), tenant-scoped config.
- Signature verification, idempotency, retries with backoff, error mapping, health status.
- Never fabricate successful external calls.

## Planned Adapters
- **Meta/WhatsApp**: Embedded Signup, WABA/phone mapping, templates, messages, webhooks, status tracking.
- **Instagram/Facebook**: authorized Meta APIs/permissions only.
- **AI providers**: configurable local/cloud providers behind common interface; no mandatory paid API for core CRM.
- **Email/Payments/Lead providers/Ads**: abstractions with webhook verification and idempotency.