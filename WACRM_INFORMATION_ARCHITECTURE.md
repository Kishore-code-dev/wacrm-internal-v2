# WACRM — Complete Information Architecture

## 1. Navigation Topology (Sidebar Groups)

### Command Center
- **Dashboard (`/`)** — Business Overview (KPIs linking to filtered pages, pipeline & broadcast progress, omnichannel stack status, quick actions, AI summary, recent activity).
- **Today's Priorities (`/priorities`)** — Unified operational queue: new enquiries, high-priority leads, overdue follow-ups, unassigned leads, pending approvals, campaign issues.

### CRM & Revenue
- **Inbox (`/inbox`)** — Unified omnichannel inbox (WhatsApp, Instagram, Facebook, Website Widget) with AI thread banner, templates, quick replies, and contact context sidebar.
- **Contacts (`/contacts`)** — Searchable, filterable, sortable, paginated contact directory, segments, tags, bulk actions, CSV import/export, and Contact Detail Drawer.
- **Leads (`/leads`)** — Lead Overview, Lead Database (lifecycle stages), Lead Discovery, Qualification & Intent Signals, Scoring Rules, and Lead Detail Drawer.
- **Pipelines (`/pipelines`)** — Sales Overview, Kanban Sales Pipeline, Opportunities Table, Pipeline Analytics, and Opportunity Detail Drawer.
- **Follow-Ups & Tasks (`/tasks`)** — My Tasks, Team Tasks, Overdue Follow-Ups, Follow-Up Calendar, and AI follow-up drafting.

### Marketing & Channels
- **Marketing Hub (`/marketing`)** — Marketing Overview, AI Marketing Strategy, Campaign Planner (draft → approval → schedule → launch → measure), Campaign Calendar.
- **Broadcasts (`/broadcasts`)** — Template broadcast campaigns, 4-step wizard (`/broadcasts/new`), and delivery funnel (`/broadcasts/[id]`).
- **Content Studio (`/content-studio`)** — AI copy, campaign packs, graphics, and AI token/cost governance.
- **Channels (`/channels`)** — WhatsApp, Instagram Business DM, Facebook Messenger connections, webhook verification, and inbound simulator.
- **Website Widget (`/widget`)** — Floating AI + WhatsApp chat widget builder, live preview, and embed snippet.

### Automation & AI Workforce
- **AI Workforce (`/agents`)** — AI Workforce Overview, AI Business Assistant (tool-calling operations), AI Recommendations (approve/apply/dismiss), Task Execution & History, Playground, Configuration, Knowledge, Usage.
- **Automations (`/automations`)** — Trigger-condition-action workflow builder (`/automations/new`, `/automations/[id]/edit`, `/automations/[id]/logs`).
- **Flows (`/flows`)** — Visual conversational flow builder (`/flows/[id]`, `/flows/[id]/runs`).

### Intelligence & Governance
- **Reports (`/reports`)** — Business Performance, Lead Analytics, Marketing Analytics, Sales Analytics, Employee Performance, Automation Analytics, CSV export, and AI Insights.
- **Notifications (`/notifications`)** — Assignment, approval, and priority alerts.
- **Settings (`/settings`)** — Grouped settings rail (Overview, Profile, Security, Appearance, WhatsApp, Templates, Quick Replies, Inbox, Fields & Tags, Deals & Currency, Team Members, API Keys).
- **Platform Admin (`/platform`)** — Owner/Platform Admin workspace: Tenant & Plan Governance, Integration Health, Usage Quotas, and Global Audit Logs.

## 2. Global Navigation Utilities
- **Global Command Search (`⌘K` / Header Search)** — Cross-entity authorized search across Contacts, Leads, Conversations, Campaigns, Opportunities, and Tasks (`/api/search`), navigating directly to the matching record.
- **Role-Aware Sidebar** — Filters administrative items (`/platform`, Settings admin panels) by `accountRole` while enforcing identical checks on backend API routes.
