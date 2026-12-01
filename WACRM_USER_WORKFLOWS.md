# WACRM — Complete End-to-End Business Workflows

## Workflow A — Lead to Customer
1. **Capture / Discovery**: Lead enters via `/leads` (`Add Lead`, CSV Import, Discovery job, or Inbound message intent).
2. **Validation & Qualification**: Staff or AI runs `AI Qualify` (`POST /api/leads/[id]/qualify`), producing score, qualification breakdown, and stage transition (`new -> qualified`).
3. **Assignment & Outreach**: Lead is assigned to an employee (`Assign Owner`), generating a notification and follow-up task (`/tasks`).
4. **Conversion**: Staff clicks `Convert to Contact & Deal` (`POST /api/leads/[id]/convert`), creating/linking a `contacts` record and opening an opportunity in `/pipelines` while preserving history.
5. **Closing**: Sales moves the deal across stages in `/pipelines` to `Closed Won` or `Closed Lost`, updating `/reports` revenue and conversion rates.

## Workflow B — New WhatsApp / Meta Enquiry
1. **Inbound Message**: Customer messages via WhatsApp, Instagram, Facebook, or Website Widget (`/api/whatsapp/webhook`, `/api/channels/*/webhook`, `/api/widget/message`).
2. **Contact & Thread Resolution**: System resolves/creates `contacts` and `conversations`.
3. **Intent Analysis**: AI analyzes intent & buying signals (`lead_signals`), surfacing the conversation in `/inbox` and `/priorities`.
4. **Lead & Task Creation**: Agent replies from `/inbox` (or AI auto-replies) and creates a Lead + Follow-Up Task directly from the thread/contact sidebar.

## Workflow C — Marketing Campaign
1. **Strategy**: Owner/Marketing Exec opens `/marketing` → **Marketing Strategy** → `Generate Strategy` (grounded in workspace products, contacts, and historical campaign metrics).
2. **Campaign Creation**: Click `Create Campaign from Strategy` → select target Segment/Tags → generate copy via Content Studio / AI.
3. **Governance**: Marketing Exec clicks `Submit for Approval`; Owner/Admin clicks `Approve` in `/marketing` or `/priorities`.
4. **Execution & Measurement**: Campaign launches or triggers a `/broadcasts/new` send; `/marketing` and `/reports` track delivery metrics separately from qualified enquiries and deal conversions.

## Workflow D — Customer Follow-Up
1. **Detection**: AI or rule identifies overdue or neglected high-intent contacts/deals and surfaces them in `/priorities` and `/tasks`.
2. **Preparation**: Staff clicks `Generate Follow-Up Message` in `/tasks` or Contact Drawer.
3. **Execution**: Staff reviews/edits the AI draft and clicks `Send Approved Message` (via `/api/whatsapp/send`, blocked with clear guidance if channel disconnected).
4. **Closure**: Task is marked `completed` and timeline records the interaction.

## Workflow E — Business Improvement (AI Workforce Loop)
1. **Diagnosis**: Owner clicks `Generate Business Insights` on `/` or `/reports` (`POST /api/ai/workforce/insights`).
2. **Review**: Recommendations appear in `/agents` → **Recommendations** and `/` Command Center with supporting metrics and approval requirement.
3. **Execution**: Owner clicks `Approve & Apply` (`POST /api/ai/recommendations/[id]/action`), which creates real follow-up tasks, lead assignments, or draft campaigns and logs the execution in `ai_workforce_tasks` and `audit_logs`.
