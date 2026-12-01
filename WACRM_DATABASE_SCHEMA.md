# WACRM Database Schema

## Status
Initial baseline. Existing MySQL schema lives in `mysql_schema/001_core_tables.sql`; .NET/EF Core mappings not yet implemented.

## Existing Tables (current)
accounts, profiles, sessions, contacts, conversations, messages, whatsapp_config, channel_connections, ai_configs, ai_usage_log, ai_response_cache, lead_signals, content_assets, pipelines, stages, deals, broadcasts, broadcast_recipients, tags, contact_tags, templates, automations, flows, flow_runs, member_presence, notifications, api_keys, webhook_endpoints.

## Target Domains (per master architecture)
Identity, Tenancy, Business, CRM, Leads, Conversations, Marketing, Sales, Tasks, Integrations, AI, Automation, Governance, SaaS.

## Migration Rules
- No destructive drops in ordinary migrations.
- Additive, reversible migrations where practical.
- Preserve existing data and IDs; map `account_id` to tenant model.
- Add tenant-aware indexes, FKs, unique constraints.
- Use InnoDB, utf8mb4, UTC timestamps, decimal for money.
- JSON only for genuinely flexible provider payloads/versioned config.