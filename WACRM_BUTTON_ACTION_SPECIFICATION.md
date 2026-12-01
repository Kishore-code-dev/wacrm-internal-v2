# WACRM — Button & Action Specification

Every interactive button maps to a deterministic state transition, permission check, and backend API/database operation.

| Module | Button Label | Placement | Permission | Backend Operation | Database Effect | Success / Failure State |
|---|---|---|---|---|---|---|
| Command Center | **Add Contact** | Dashboard Header / Contacts | `agent+` | `POST contacts` via Supabase / API | Inserts row into `contacts` + `audit_logs` | Toast + refreshes list/KPIs; inline validation error on failure |
| Command Center | **Generate Business Insights** | Dashboard / Reports | `agent+` | `POST /api/ai/workforce/insights` | Inserts `ai_recommendations` + `ai_workforce_tasks` | Renders new insight cards; surfaces API error if unavailable |
| Priorities | **Complete / Snooze / Escalate / Approve** | Priorities Queue Row | `agent+` (`admin+` for Approve) | `PATCH /api/tasks/[id]` or `POST /api/ai/recommendations/[id]/action` | Updates `tasks.status`/`due_at` or `ai_recommendations.status` + `audit_logs` | Updates queue badge & moves item; toast on error |
| Contacts | **Export CSV** | Contacts Toolbar | `viewer+` | Client CSV from authorized filtered records | None (read-only) | Downloads `.csv` + toast count |
| Contacts | **Create Segment** | Contacts Bulk / Toolbar | `agent+` | `POST /api/segments` | Inserts row into `segments` | Segment filter chip appears |
| Contacts | **Archive / Restore** | Contacts Row / Bulk / Drawer | `agent+` | `PATCH contacts` (`archived_at`) | Sets or clears `archived_at` | Filters out/restores record |
| Contact Drawer | **Summarize / Signals / Draft Follow-Up** | Contact Drawer AI Tab | `agent+` | `POST /api/ai/workforce/copilot` | Logs `ai_workforce_tasks` | Displays clearly labeled `AI-Generated` card; never overwrites verified fields |
| Leads | **Add Lead** | Leads Database Header | `agent+` | `POST /api/leads` | Inserts `leads` + `audit_logs` | Prepends lead + updates funnel counts |
| Leads | **AI Qualify** | Lead Row / Lead Drawer | `agent+` | `POST /api/leads/[id]/qualify` | Updates `leads.score`, `qualification_summary`, `stage` | Shows score breakdown + explanation |
| Leads | **Convert to Contact & Deal** | Lead Row / Lead Drawer | `agent+` | `POST /api/leads/[id]/convert` | Upserts `contacts`, inserts `deals`, marks lead `won`/`converted` | Toast with links to Contact & Pipeline |
| Leads | **Start / Pause / Cancel Discovery** | Lead Discovery Tab | `agent+` | `POST /api/leads/discovery` / `PATCH /api/leads/discovery/[id]` | Inserts/updates `lead_discovery_jobs` | Updates job status; clearly surfaces missing provider config |
| Marketing | **Generate Strategy** | Marketing Strategy Tab | `agent+` | `POST /api/marketing/strategy` | Saves `marketing_strategies` row | Populates editable strategy sections |
| Marketing | **Create / Submit / Approve / Launch Campaign** | Campaign Planner & Drawer | `agent+` (`admin+` Approve/Launch) | `POST /api/channels/campaigns`, `PATCH /api/channels/campaigns/[id]` | Updates `campaigns.status`, `approval_status` + `audit_logs` | Advances campaign lifecycle; blocks launch if audience empty |
| Pipelines | **Move Stage / Mark Won / Mark Lost** | Deal Card / Opportunity Drawer | `agent+` | `PATCH deals` + `audit_logs` | Updates `deals.stage_id`, `status`, `won_at`/`lost_at` | Updates Kanban column totals & analytics |
| Tasks | **Create / Complete / Reschedule / Snooze Task** | Tasks Page / Drawers | `agent+` | `POST /api/tasks`, `PATCH /api/tasks/[id]` | Inserts/updates `tasks` + `audit_logs` | Updates My Tasks / Overdue counts |
| Tasks | **Generate & Send Follow-Up** | Task Row / Contact Drawer | `agent+` | `POST /api/ai/workforce/copilot` + `POST /api/whatsapp/send` | Inserts `messages` if WhatsApp connected | Sends message or explains disconnected channel |
| AI Workforce | **Run Assistant Operation** | AI Business Assistant | `agent+` | `POST /api/ai/workforce/assistant` | Executes authorized tool calls + logs `ai_workforce_tasks` | Displays structured action plan + created/updated record links |
| AI Workforce | **Approve / Apply / Dismiss Recommendation** | Recommendations Tab | `admin+` (`agent+` Dismiss) | `POST /api/ai/recommendations/[id]/action` | Executes target action (task/campaign/assignment) + updates status | Toast + updates recommendation status |
| Reports | **Export Report** | Reports Header | `viewer+` | Generates CSV from active report dataset | None | Downloads `.csv` |
| Platform | **Update Plan / View Audit Logs** | Platform Admin Page | `owner` / `admin` | `PATCH /api/platform` | Updates `accounts` plan/limits + records `audit_logs` | Updates quota bars immediately |
