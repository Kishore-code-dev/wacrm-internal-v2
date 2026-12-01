# WACRM — Product Vision: An Intelligent Business Workforce

## 1. Product Philosophy
WACRM transforms from a multi-channel messaging CRM into an **AI-powered Business Operating Platform** that performs the coordinated work of a real business team across five interconnected pillars:

1. **Understand the Business** — Real-time command center metrics, prioritized daily action queues, AI business diagnostics, and period-over-period intelligence.
2. **Find & Manage Customers** — Structured lead generation, qualification, enrichment, lifecycle tracking, unified contact profiles, segmentation, and omnichannel history.
3. **Execute Marketing & Sales Activities** — AI-assisted marketing strategy, campaign planning with approval gates, multi-channel broadcasts, content studio, and structured sales opportunity pipelines.
4. **Automate Repetitive Operations** — Trigger-condition-action workflows, visual conversational flows, AI auto-replies, and supervised AI workforce task execution.
5. **Measure & Improve Performance** — Attribution from campaign and lead source through pipeline stage to won revenue, plus employee workload and audit accountability.

## 2. Target User Experiences

### A. SaaS Platform Administrator
Operates the multi-tenant WACRM platform: tenant oversight, subscription plans and quotas, global integration health, platform-level AI governance, and cross-workspace audit logs.

### B. Business Owner / Tenant Administrator
Operates their company through WACRM: business command center, lead and sales oversight, marketing strategy and campaign approvals, AI workforce supervision, team role governance, channel connections, and performance analytics.

### C. Business Staff (Role-Scoped Execution)
Operates assigned daily work with backend-enforced permissions:
- **CRM Executive / Agent**: Inbox conversations, contact lifecycle, notes, and assigned follow-ups.
- **Lead Executive**: Lead database, discovery jobs, qualification, and assignment.
- **Marketing Executive**: Marketing strategy drafts, campaign planning, content assets, and broadcasts.
- **Sales Executive**: Pipeline deals, stage progression, quotations/estimates, and customer follow-ups.
- **Manager / Viewer**: Team performance monitoring, priority oversight, and read-only reporting.

## 3. Core Architectural Principles
- **Connected Workflows, Not Silos**: Every lead, contact, conversation, task, campaign, and opportunity shares persistent IDs and timeline history.
- **Supervised Intelligence**: AI conclusions (lead scores, buying signals, forecasts, recommendations) are explicitly marked as `AI-Generated` and separated from verified CRM facts. State-changing AI actions follow approval and RBAC policies.
- **Graceful Degradation**: Disconnected channels (WhatsApp/Meta) or missing third-party discovery/AI keys never break manual CRM operations; the UI clearly explains what integration is required.
- **Template Continuity**: All enhancements extend the existing WACRM dark-first glassmorphic design language (`Figtree`, frosted glass cards, Tailwind CSS v4 tokens, `lucide-react` icons, and `shadcn`/`base-ui` primitives).
