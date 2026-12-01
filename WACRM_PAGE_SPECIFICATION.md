# WACRM — Page Specifications

## 1. Business Overview (`/`)
- **Purpose**: Single-screen executive pulse of the business with direct drill-downs.
- **Target User**: Owner, Admin, Manager, Staff (scoped metrics).
- **Information Displayed**: Clickable KPIs (Open Conversations, Contacts, Qualified Leads, Overdue Tasks, Pipeline Value, Reply SLA), Today's Priorities snapshot, Recent Contacts table/list, Pipeline & Campaign Progress, Omnichannel Stack status, Quick Actions, AI Workforce status, Recent Activity.
- **Filters & Actions**: Date range (`24h/7d/30d/90d`), Search, Channel filter, Export CSV, Add Contact, Send Message, New Deal, Ask AI Agent, Generate Business Insights, Edit SLA & Goals.
- **Empty / Error States**: Skeleton loaders, zero-state CTA to connect channels or add contacts.
- **Permissions**: Viewer (read), Agent+ (create contact/deal/send), Admin+ (SLA & goals).

## 2. Today's Priorities (`/priorities`)
- **Purpose**: Answer "What should my team do next?" in priority order.
- **Sections**: Category tabs (All, New Enquiries, High-Priority Leads, Overdue Follow-Ups, Unassigned Leads, Pending Approvals, Campaign Issues).
- **Actions**: Open Record, Assign, Follow Up, Complete, Snooze, Escalate, Approve, Reject.
- **Permissions**: Agent+ (assign/complete/snooze/follow up), Admin+ (approve/reject).

## 3. Contacts (`/contacts`) & Contact Detail Drawer
- **Purpose**: Complete customer relationship directory and 360° profile.
- **Table Columns**: Selection checkbox, Name, Phone/Channel, Email, Company, Segment/Tags, Owner, Lead Status, Created/Last Activity, Actions.
- **Controls**: Search, Tag/Channel/Owner/Archived filters, Sort, Pagination, Bulk bar (Add Tag, Assign Owner, Create Segment, Archive/Delete, Export CSV).
- **Contact Detail Drawer Sections**: Overview, Editable Contact & Company Info, Tags, Assigned Owner, Conversations, Related Leads & Opportunities, Notes, Follow-Up Tasks, Activity Timeline, AI Customer Copilot (`Summarize`, `Interest & Buying Signals`, `Recommend Next Action`, `Draft Follow-Up`).

## 4. Leads (`/leads`) & Lead Detail Drawer
- **Purpose**: End-to-end lead discovery, qualification, scoring, and conversion.
- **Tabs**:
  - *Lead Overview*: Lifecycle funnel counts (clickable into filtered database) and conversion rate.
  - *Lead Database*: Stage/Source/Owner/Search filters, Add Lead, Import CSV, AI Qualify, Assign, Convert to Contact/Opportunity, Mark Won/Lost.
  - *Lead Discovery*: ICP criteria form (industry, location, category, size, source), job controls (`Start`, `Pause`, `Resume`, `Cancel`, `Import`, `Deduplicate`, `Export`), transparent integration status when external enrichment provider is unconfigured.
  - *Intent Signals*: Real-time AI conversation buying signals with Re-analyze and Convert to Lead.
  - *Scoring Rules*: Configurable rules with active toggle and point weights.
- **Lead Detail Drawer**: Profile, Source, Qualification Breakdown & Score Explanation, Notes, Tasks, Timeline, AI Actions (`Analyze`, `Qualify`, `Find Missing Info`, `Recommend Approach`, `Generate First Message`).

## 5. Unified Inbox (`/inbox`)
- **Purpose**: Omnichannel customer conversation workspace.
- **Filters**: All, Unread, Assigned to Me, Unassigned, Open, Closed, Channel, Tags.
- **Thread Actions**: Reply (respecting Meta window/connection state), Attach Media, Templates, Quick Replies, Internal Notes/AI Handoff, Assign/Reassign, Close/Reopen, Create Lead, Create Follow-Up, AI Draft/Translate/Intent Analysis.

## 6. Digital Marketing Hub (`/marketing`)
- **Purpose**: Strategy-to-execution marketing operations.
- **Tabs**:
  - *Overview*: Active/Scheduled/Draft/Completed campaign counts, messaging vs conversion metrics.
  - *Marketing Strategy*: Objectives, audiences, recommended channels, campaign ideas (`Generate Strategy`, `Edit`, `Save`, `Create Campaign`).
  - *Campaign Planner*: Create/Edit campaign, select audience/segment, AI content generation, Approval workflow (`Submit for Approval`, `Approve`, `Launch`, `Pause`, `Resume`, `Cancel`), Campaign Details drawer.
  - *Campaign Calendar*: Chronological schedule grid of planned and active campaigns.

## 7. Sales Pipeline (`/pipelines`) & Opportunity Detail Drawer
- **Purpose**: Revenue stage tracking and conversion.
- **Views**: Kanban Board + Opportunities Table toggle + Pipeline Analytics summary.
- **Opportunity Drawer**: Customer link, value, stage history, expected close date, notes, tasks, AI Next-Step Recommendation (explicitly labeled as guidance), Mark Won/Lost.

## 8. Follow-Ups & Tasks (`/tasks`)
- **Purpose**: Zero missed customer follow-ups.
- **Tabs**: My Tasks, Team Tasks, Overdue, Calendar.
- **Actions**: Create Task, Edit, Assign, Reschedule, Complete, Snooze, Cancel, Escalate, AI Generate Follow-Up Message, Send via WhatsApp/Channel.

## 9. AI Workforce Command Center (`/agents`)
- **Purpose**: Govern, instruct, and audit the digital AI team.
- **Tabs**: Overview, AI Business Assistant (executes real CRM tool calls), AI Recommendations (Explain, Approve, Reject, Apply, Dismiss), Task Execution History, Playground, Configuration, Knowledge, Usage.

## 10. Reports (`/reports`) & Platform Admin (`/platform`)
- **Reports**: Date range (`7d/30d/90d`), Period comparison, Business, Lead, Marketing, Sales, Employee, and Automation Analytics, CSV Export, AI Insights.
- **Platform Admin**: Tenant subscription/plan tier, usage quotas vs limits, integration health, global audit logs (strictly Owner/Admin).
