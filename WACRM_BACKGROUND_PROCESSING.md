# WACRM Background Processing

## Status
Initial baseline. .NET Worker project scaffolded; durable job/outbox system not implemented.

## Target
- MySQL-backed durable jobs with claim/lease/retry/backoff/stale recovery.
- Outbox pattern for reliable business events.
- BackgroundService workers for webhooks, campaigns, follow-ups, workflows, AI tasks.
- No in-memory-only critical work queue.
- Idempotent handlers; safe concurrency; graceful shutdown.