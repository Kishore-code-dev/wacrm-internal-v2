# Security Summary

**Reviewed Files**: 32
**Issues Resolved**: 13

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Tenant Governance Privilege Escalation | `src/app/api/platform/route.ts`, `src/lib/mysql/schema.ts`, `src/lib/auth/super-admin.ts` | 15, 64, 59 | Any company workspace admin could modify their own `platform_tenants` plan limits or clear suspension status via `/api/platform` or `/api/db`, and tenant lookups used the wrong column. | High | Fixed | Locked `platform_tenants` to read-only via the client data API, added server-side `PLATFORM_ADMIN_EMAILS` / bootstrap Super Admin verification (`isPlatformSuperAdmin`), restricted `POST` and `PATCH` on `/api/platform` to Platform Super Admins only, and synchronized quota status checks across `platform_tenants` and `saas_subscriptions`. |
| Vulnerable Framework Dependencies | `package.json` | 48 | Next.js and its lint package were running an outdated release carrying nine published framework vulnerabilities. | High | Fixed | Upgraded `next` and `eslint-config-next` to `16.5.0`, clearing all framework advisories. |
| Client Credential & Ciphertext Leakage | `src/lib/mysql/query-engine.ts` | 108 | Browser requests via `/api/db` returned raw encrypted channel tokens, AI provider keys, webhook signing secrets, and API key hashes inside JSON rows. | High | Fixed | Added `CLIENT_REDACTED_FIELDS` and `CLIENT_FORBIDDEN_WRITE_FIELDS` enforcement when handling browser-scoped requests (`clientApi: true`), masking tokens and nulling ciphertexts/hashes on read while rejecting client overwrites of secret fields. |
| Cross-Origin Cookie Requests (CSRF) | `src/lib/security/origin.ts`, `src/proxy.ts`, `src/app/api/db/route.ts` | 65, 41, 30 | State-changing routes authenticated by ambient `wacrm_session` cookies accepted cross-origin `POST`, `PATCH`, and `DELETE` requests from external websites. | High | Fixed | Added `verifySameOriginMutation` checks to request middleware (`src/proxy.ts`) and sensitive API handlers, rejecting cross-site cookie mutations (`Origin`, `Referer`, and `Sec-Fetch-Site: cross-site`) while exempting signed webhooks and public chat widgets. |
| Cross-Tenant Storage Overwrite & Script Execution | `src/lib/mysql/storage.ts`, `src/lib/mysql/storage-headers.ts`, `src/app/api/storage/[...path]/route.ts` | 63, 40, 43 | Upserting media in shared buckets could overwrite another company's file at the same path, and uploaded HTML or SVG files were served inline in the browser. | High | Fixed | Verified owning `account_id` before allowing `upsert` overwrites (`403` on mismatch), blocked `viewer` uploads, and forced `Content-Disposition: attachment`, `X-Content-Type-Options: nosniff`, and sandboxed CSP headers for HTML, SVG, XML, and script assets. |
| Missing Authorization in Internal RPCs | `src/lib/mysql/rpcs.ts` | 117, 466 | Browser sessions could invoke internal worker RPCs (`record_webhook_failure`), bump conversations outside their company (`bump_conversation_on_inbound`), mutate flow graphs or add foreign contacts into broadcasts, and execute write RPCs with a read-only `viewer` role. | High | Fixed | Restricted `record_webhook_failure` to internal server workers, added strict `account_id` ownership checks to flow, conversation, and broadcast recipient queries, and rejected `viewer` sessions across all mutating RPCs. |
| Horizontal Profile & Presence Overwrite | `src/lib/mysql/query-engine.ts` | 1090, 1215, 1294 | Client `POST`, `PATCH`, and `DELETE` calls against `profiles` or `member_presence` could target another teammate's `user_id` within the workspace. | Medium | Fixed | Overwrote query filters and write payloads with `scope.userId` for `profiles` and `member_presence`, and prevented client updates to `account_id` or role columns. |
| Suspended Tenant Execution Bypass | `src/lib/saas/quotas.ts`, `src/app/api/db/route.ts`, `src/app/api/whatsapp/send/route.ts`, `src/app/api/whatsapp/broadcast/route.ts` | 30, 58, 37, 79 | Suspended company accounts could continue sending outbound messages, uploading files, or mutating workspace records via `/api/db` and messaging routes. | High | Fixed | Added `assertTenantNotSuspended(accountId)` checks across database mutations, storage uploads/deletes, workspace seeding, API key calls, WhatsApp sends, and broadcasts (`403`), plus immediate suspension enforcement during quota lookups. |
| Unauthenticated Website Widget Tenant Lookup | `src/lib/widget/config.ts`, `src/app/api/widget/message/route.ts` | 57, 25 | Anonymous callers could look up arbitrary companies by supplying `?accountId=` without a `widgetKey`, and public chat messages lacked per-IP throttling and suspension enforcement. | Medium | Fixed | Removed the unauthenticated `accountId` lookup path (requiring a valid per-company `widgetKey`), raised lookup pagination to 500 channels, and added per-IP rate limiting (`30/min`) and tenant suspension checks on inbound widget messages. |
| Unscoped Relational Record Hydration | `src/lib/mysql/query-engine.ts` | 280 | Joined relational subqueries could hydrate referenced rows without re-applying workspace `account_id` scoping. | Medium | Fixed | Propagated `scope` into `fetchByIdsMap` and `enrichMysqlRows` so joined records obey the caller's tenant boundary. |
| Active Dummy Emulator Route Guard | `src/app/api/dummy-supabase/route.ts` | 6 | The offline dummy datastore endpoint remained reachable even when live Cloud SQL mode was active. | Medium | Fixed | Blocked `/api/dummy-supabase` with HTTP `403` whenever `isDummySupabaseEnv()` is false. |
| Server Secret Configuration Follow-Up | `.env.example` | 1 | Dedicated `PLATFORM_ADMIN_EMAILS`, `SESSION_SECRET`, and `ENCRYPTION_KEY` values should be explicitly pinned per environment in deployment Secrets before onboarding production companies. | Medium | Needs Follow-Up | Declared `PLATFORM_ADMIN_EMAILS=` in `.env.example` and ensured a zero-config first-owner bootstrap fallback for local previews; pin dedicated values in Settings -> Secrets before going live. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Tenant SQL Parameterization | `src/lib/mysql/query-engine.ts` | Queries build parameterized `?` placeholders against an explicit table/column schema allowlist (`MYSQL_TABLE_SCHEMAS`), blocking arbitrary SQL fragments and unallowlisted identifiers. |
| Password & Token Cryptography | `src/lib/auth/token.ts`, `src/lib/whatsapp/encryption.ts` | Passwords use random-salt `scryptSync` with timing-safe comparison; session cookies use HMAC-SHA256 tokens validated against per-user `token_version`; channel/AI secrets use AES-256-GCM. |
| Public Webhook Authenticity | `src/app/api/whatsapp/webhook/route.ts`, `src/app/api/billing/webhook/route.ts` | Inbound Meta and Stripe webhooks validate HMAC/Stripe signatures using timing-safe comparisons before processing events. |
| Server-Side Role Enforcement | `src/lib/auth/account.ts` | Server API handlers resolve the caller's workspace membership from the verified session (`requireRole`) rather than client-supplied headers or profile role fields. |

## PoC Verification

### Platform Super Admin Privilege Escalation
#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Role & Ownership Enforcement |
| Impact | High |
| Affected File | `src/app/api/platform/route.ts:288`, `src/lib/mysql/schema.ts` |
| Test Scenario | A regular company admin (from a secondary domain company workspace) sends `PATCH /api/platform` with `{"status":"active","seat_limit":500}` or attempts `POST /api/db` modifying `platform_tenants`. |

#### How It Was Fixed
Added `PLATFORM_ADMIN_EMAILS` allowlist plus first-owner bootstrap resolution in `src/lib/auth/super-admin.ts`, marked `platform_tenants.clientWritable = false`, and enforced `isSuperAdmin === true` on `POST` and `PATCH` in `/api/platform`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Company B's workspace admin sends `PATCH /api/platform` with `{"status":"active","seat_limit":500}` | Request passes `verifySameOriginMutation` and enters `PATCH` (`src/app/api/platform/route.ts:498`) |
| 2 | `resolveCallerIsSuperAdmin(ctx, request)` inspects `session.isSuperAdmin` (`src/app/api/platform/route.ts:505`) | Returns `false` because Company B admin is not in `PLATFORM_ADMIN_EMAILS` / earliest owner |
| 3 | Guard at `src/app/api/platform/route.ts:506` throws `ForbiddenError`, mapped by `toErrorResponse` | **Handled Safely** (HTTP `403`, quota and suspension state untouched) |

### Cross-Origin Cookie Request (CSRF) Against Workspace Data
#### Summary
| Field | Value |
|---|---|
| Issue Type | Cross-Site Request Forgery |
| Impact | High |
| Affected File | `src/proxy.ts:41`, `src/app/api/db/route.ts:30`, `src/lib/security/origin.ts:65` |
| Test Scenario | A malicious page at `https://evil.example` submits a credentialed `POST /api/db` or `PATCH /api/platform` carrying the user's `wacrm_session` cookie and header `Origin: https://evil.example`. |

#### How It Was Fixed
Implemented `verifySameOriginMutation` in `src/lib/security/origin.ts` and wired it into `src/proxy.ts` as well as sensitive API route handlers (`db`, `platform`, `storage`, `account`, `whatsapp/send`, `whatsapp/broadcast`, `whatsapp/config`, `ai/config`, `auth/user`, `workspace/seed-sample`).

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Browser sends `POST /api/db` with `Cookie: wacrm_session=...` and `Origin: https://evil.example` | Enters middleware at `src/proxy.ts:40` and handler at `src/app/api/db/route.ts:30` |
| 2 | `evaluateMutationOrigin` detects `hasSessionCookie === true` and extracts `originHost = "evil.example"` (`src/lib/security/origin.ts:90`) | `allowedHosts.has("evil.example")` evaluates to `false` |
| 3 | Returns `{ ok: false, reason: 'Cross-origin request Origin mismatch' }` (`src/lib/security/origin.ts:93`) | **Handled Safely** (HTTP `403`, database mutation never runs) |

### Client-Side Secret Redaction on Workspace Queries
#### Summary
| Field | Value |
|---|---|
| Issue Type | Sensitive Data Exposure |
| Impact | High |
| Affected File | `src/lib/mysql/query-engine.ts:108`, `src/app/api/db/route.ts:74` |
| Test Scenario | Authenticated browser client queries `POST /api/db` for `ai_configs?select=*` and `whatsapp_config?select=*` to extract raw encrypted tokens and API keys. |

#### How It Was Fixed
Marked `/api/db` scopes with `clientApi: true` while leaving internal server routes unflagged, and applied `sanitizeReadRowForScope` across query normalization so secret fields are masked or nulled before JSON serialization.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Request arrives at `src/app/api/db/route.ts:69` and sets `scope.clientApi = true` | Passed to `handleMysqlSupabaseRequest` |
| 2 | Each returned database record passes through `normalizeReadRow` -> `sanitizeReadRowForScope` (`src/lib/mysql/query-engine.ts:152`) | Enters redaction loop against `CLIENT_REDACTED_FIELDS` |
| 3 | `api_key`, `embeddings_api_key`, `cheap_api_key`, `fallback_api_key` become `null`; `access_token` / `verify_token` become `'__configured__'` (`src/lib/mysql/query-engine.ts:166`) | **Handled Safely** (no ciphertext or key material leaves the server) |

### Stored Cross-Tenant Media Overwrite & Inline XSS Rendering
#### Summary
| Field | Value |
|---|---|
| Issue Type | Cross-Tenant Write & Stored Active Content Execution |
| Impact | High |
| Affected File | `src/lib/mysql/storage.ts:58`, `src/lib/mysql/storage-headers.ts:40`, `src/app/api/storage/[...path]/route.ts:43` |
| Test Scenario | Tenant B sends `POST /api/storage/attachments/shared.html` with `x-upsert: true` and HTML payload `<script>alert(document.domain)</script>`, targeting Tenant A's existing object path, followed by `GET /api/storage/attachments/shared.html`. |

#### How It Was Fixed
Enforced existing-row `account_id` checks prior to upsert in `saveMysqlMedia`, and enforced safe download/sandbox response headers via `buildStorageResponseHeaders`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Tenant B uploads `shared.html` with `x-upsert: true` to `POST /api/storage/attachments/shared.html` | Enters `saveMysqlMedia` (`src/lib/mysql/storage.ts:58`) |
| 2 | `SELECT id, account_id FROM stored_media` sees `existing[0].account_id !== args.accountId` (`src/lib/mysql/storage.ts:63`) | Throws `Forbidden: storage path belongs to another workspace` (`403`) |
| 3 | If Tenant B uploads `.html` or `.svg` under its own new path and requests `GET /api/storage/...`, `buildStorageResponseHeaders` (`src/lib/mysql/storage-headers.ts:40`) matches active extension/MIME | Forces `Content-Type: application/octet-stream`, `Content-Disposition: attachment`, `X-Content-Type-Options: nosniff`, and `Content-Security-Policy: default-src 'none'; sandbox` -> **Handled Safely** |

### Unprivileged Viewer & Internal Worker RPC Bypass
#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Role & Scope Verification |
| Impact | High |
| Affected File | `src/lib/mysql/rpcs.ts:117`, `src/lib/mysql/rpcs.ts:466` |
| Test Scenario | A read-only `viewer` or external workspace member calls `POST /api/db` invoking `/rest/v1/rpc/record_webhook_failure` with an arbitrary `endpoint_id`, or `bump_conversation_on_inbound` with a foreign `conversation_id`. |

#### How It Was Fixed
Restricted `record_webhook_failure` strictly to internal `admin` scopes, required matching `account_id` on conversation and flow updates, verified broadcast contact ownership, and rejected `viewer` roles on mutating RPCs.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Client invokes `/rest/v1/rpc/record_webhook_failure` through `POST /api/db` | `scope.kind === 'user'` (`src/app/api/db/route.ts:70`) |
| 2 | `executeMysqlRpc` reaches `case 'record_webhook_failure'` (`src/lib/mysql/rpcs.ts:467`) | Checks `scope.kind !== 'admin'` |
| 3 | Throws `MysqlRpcError(..., '42501', 403)` (`src/lib/mysql/rpcs.ts:468`) and `bump_conversation_on_inbound` rejects `viewer` at line 137 or scopes update with `AND account_id = ?` | **Handled Safely** (foreign webhooks and conversations cannot be disrupted) |

### Suspended Workspace & Unauthenticated Widget Bypass
#### Summary
| Field | Value |
|---|---|
| Issue Type | Business Logic / Suspension Bypass & Missing Tenant Credential |
| Impact | Medium |
| Affected File | `src/lib/saas/quotas.ts:30`, `src/lib/widget/config.ts:57`, `src/app/api/widget/message/route.ts` |
| Test Scenario | An unauthenticated client requests `GET /api/widget/message?accountId=<victim_id>`, or a suspended tenant continues posting messages via `POST /api/whatsapp/send`. |

#### How It Was Fixed
Removed the `?accountId=` unauthenticated lookup fallback from `resolveWidgetTenant`, added IP rate limits to widget messages, and enforced `assertTenantNotSuspended(accountId)` in messaging routes, `/api/db`, `/api/storage`, and `requireApiKey`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Anonymous caller hits `GET /api/widget/message?accountId=<victim_id>` without `widgetKey` | `resolveWidgetTenant` skips `?accountId=` (`src/lib/widget/config.ts:58`) and returns `null` -> widget rejects with `400`/`404` |
| 2 | Suspended workspace member calls `POST /api/whatsapp/send` | Hits `assertTenantNotSuspended(accountId)` (`src/app/api/whatsapp/send/route.ts:38`) -> `status === 'suspended'` throws `TenantSuspendedError` (`src/lib/saas/quotas.ts:40`) |
| 3 | `toErrorResponse` serializes `403` JSON error | **Handled Safely** (no messages sent and no workspace data leaked) |
