# WACRM Omnichannel CRM & AI Business Workforce — Implementation Status

_Last updated: 2026-12-01_

## Phase 1 & 2 Audit Summary

### Verified Working Modules
- **Dashboard Overview (`/`, `/dashboard`)**: Dark frosted glassmorphic 3-column workspace (`crm-dashboard.tsx`), KPIs, live activity feed, pipeline breakdown, quick actions (Send Message, New Deal, Ask AI), SLA settings.
- **Unified Omnichannel Inbox (`/inbox`)**: WhatsApp Business, Instagram Direct, Facebook Messenger, and Website Widget conversations with channel badges, adaptive composer policy, interactive messages, templates, notes, tags, lead/deal/task creation.
- **Contacts (`/contacts`)**: Search, channel badges, duplicate detection & merge modal, slide-out `ContactDetailView`.
- **Leads & Pipeline (`/leads`, `/pipelines`)**: Lead ingestion, omnichannel enquiries, scoring rules, discovery jobs, Kanban/list deal pipeline.
- **Tasks & Priorities (`/tasks`, `/priorities`)**: Operational tasks, overdue tracking, ranked daily execution queue (`/api/priorities`).
- **Marketing, Broadcasts, Channels, Widget (`/marketing`, `/broadcasts`, `/content-studio`, `/channels`, `/widget`)**: Campaigns with approval gating, WhatsApp broadcasts, Meta channel status/eligibility, live widget preview.
- **Automations, Flows, AI Workforce (`/automations`, `/flows`, `/agents`)**: Automation builder & logs, visual flow builder, AI Workforce grounded actions & recommendations.
- **Reports & Platform Admin (`/reports`, `/platform`, `/settings`)**: Cross-channel KPIs, team workload, tenant governance, member RBAC.

### Gaps & Deficiencies Identified for Resolution
1. **Companies Module Missing**: `Contact.company` is a plain string with no multi-contact accounts, hierarchy, roles/designations, decision-maker flags, contracts, or relationship health.
2. **Customer Intent Memory & Requirements Missing**: No persistent requirement lifecycle tracking, provenance distinction (`Customer explicitly stated` vs `AI extracted` vs `Employee verified` vs `System inferred` vs `Uncertain`), or edit audit history.
3. **Products & Live Inventory Visibility Missing**: No product catalogue (`SKU`, `stock_qty`, `reserved_qty`, `available_qty`, supplier, pricing) or live inventory revalidation prior to customer commitment.
4. **Opportunity Recovery & Matching Engine Missing**: No automatic matching when unavailable products restock or prices change, no match-type distinction (`Exact` vs `Partial` vs `Alternative`), and no approve -> reply -> convert workflow.
5. **Customer Success & After-Sales Missing**: No purchases, warranties, maintenance schedules, complaints, installation tasks, renewals, or CSAT/retention tracking.
6. **Reliability & Edge-Case Hardening**: Inbox fast-switch message fetches need sequence/cancellation protection (`createRequestTracker` + abort), centralized typed API client (`apiClient`), RBAC permission enforcement across new and existing routes, AI edit/retry/report-incorrect feedback controls, and duplicate lead-conversion guards.

## Module Status Matrix

| Module / Capability | Route(s) & API(s) | Status | Verification |
|---|---|---|---|
| Shared Typed API Client & Request Tracker | `/src/lib/api/client.ts` | Planned -> Implementing | Unit tests (`node:test`) |
| Pure Requirement & Inventory Matcher | `/src/lib/requirements/matcher.ts` | Planned -> Implementing | Property/state/fuzz tests |
| Companies Management | `/companies`, `/api/companies*` | Planned -> Implementing | Unit + Playwright |
| Products & Live Inventory | `/products`, `/api/products*` | Planned -> Implementing | Unit + Playwright |
| Customer Intent Memory & Requirements | `/requirements`, `/api/requirements*` | Planned -> Implementing | Unit + Playwright |
| Opportunity Recovery Dashboard | `/recovery`, `/api/recovery*` | Planned -> Implementing | Unit + Playwright (TV restock flow) |
| Customer Success & After-Sales | `/after-sales`, `/api/after-sales*` | Planned -> Implementing | Unit + Playwright |
| Inbox Race-Safety & Context Sidebar | `/inbox` | Planned -> Upgrading | Playwright rapid-switch & approval flow |
| Dashboard, Priorities, Reports, AI Feedback | `/`, `/priorities`, `/reports`, `/agents` | Planned -> Upgrading | Typecheck + Lint + Playwright |
| Extreme Automated Test Suite (A–I) | `/src/lib/__tests__/wacrm-extreme.test.ts` | Planned -> Implementing | `npx tsx --test` |
