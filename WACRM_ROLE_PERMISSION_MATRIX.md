# WACRM — Role & Permission Matrix

All permissions derive from `src/lib/auth/roles.ts` (`owner > admin > agent > viewer`) and are enforced on **both** navigation/UI gates (`useCan`) and server-side API route guards (`requireRole` / `getCurrentAccount`).

| Capability / Operation | SaaS Platform Admin (`owner` + Platform) | Business Owner (`owner`) | Tenant Admin (`admin`) | Business Staff (`agent`) | Manager / Observer (`viewer`) |
|---|---|---|---|---|---|
| View Dashboard, Priorities, Reports | Yes | Yes | Yes | Yes | Yes |
| Global Search (authorized records) | Yes | Yes | Yes | Yes | Yes |
| View Contacts, Leads, Inbox, Tasks, Pipelines | Yes | Yes | Yes | Yes | Yes |
| Create / Edit Contacts, Leads, Deals, Tasks | Yes | Yes | Yes | Yes | No (403) |
| Send Messages & Templates | Yes | Yes | Yes | Yes | No (403) |
| Run AI Copilot / Qualify / Assistant | Yes | Yes | Yes | Yes | No (403) |
| Create Draft Campaigns & Strategies | Yes | Yes | Yes | Yes | No (403) |
| Approve / Launch Campaigns | Yes | Yes | Yes | No (403) | No (403) |
| Approve / Apply AI Workforce Recommendations | Yes | Yes | Yes | No (403) | No (403) |
| Configure Channels, AI Providers, Scoring Rules, API Keys | Yes | Yes | Yes | No (403) | No (403) |
| Manage Team Members & Roles | Yes | Yes | Yes | No (403) | No (403) |
| Platform Governance, Plans, Quotas, Audit Logs | Yes | Yes | Read Audit Logs | No (403) | No (403) |
| Transfer Ownership / Delete Workspace | Yes | Yes | No (403) | No (403) | No (403) |

### Backend Enforcement Standard
- Every mutating endpoint calls `await requireRole('agent' | 'admin' | 'owner')` and scopes all queries by `ctx.account.id`.
- Admin/Platform endpoints (`/api/platform`, `/api/ai/recommendations/[id]/action` approve/apply, `/api/channels/campaigns/[id]` approve/launch) explicitly enforce `requireRole('admin')` or `requireRole('owner')`.
- Frontend UI disables or hides restricted actions with clear permission tooltips (`GatedButton`) and handles `403` responses gracefully.
