-- ============================================================
-- Business Operating Platform Schema Extensions (Migration 065)
-- Adds Leads, Lead Discovery Jobs, Scoring Rules, Tasks,
-- Customer Segments, Marketing Strategies, Campaign lifecycle fields,
-- AI Recommendations, AI Workforce Task History, Audit Logs,
-- and Platform Tenant Quotas.
-- ============================================================

alter table if exists public.contacts
  add column if not exists owner_user_id uuid,
  add column if not exists lifecycle_stage text default 'lead',
  add column if not exists archived_at timestamptz;

alter table if exists public.campaigns
  add column if not exists objective text,
  add column if not exists audience_segment_id text,
  add column if not exists audience_count integer default 0,
  add column if not exists content_text text,
  add column if not exists approval_status text default 'not_requested',
  add column if not exists approved_by uuid,
  add column if not exists approved_at timestamptz,
  add column if not exists qualified_enquiries integer default 0,
  add column if not exists conversions integer default 0,
  add column if not exists attributed_revenue numeric default 0,
  add column if not exists start_date timestamptz,
  add column if not exists end_date timestamptz;

create table if not exists public.leads (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  user_id uuid,
  contact_id uuid references public.contacts(id) on delete set null,
  conversation_id uuid references public.conversations(id) on delete set null,
  deal_id uuid references public.deals(id) on delete set null,
  name text not null,
  company text,
  role_title text,
  email text,
  phone text,
  industry text,
  location text,
  source text not null default 'manual',
  stage text not null default 'new',
  score integer not null default 0,
  score_reasons jsonb not null default '[]'::jsonb,
  qualification_summary text,
  assigned_to uuid,
  discovery_job_id uuid,
  notes text,
  tags jsonb not null default '[]'::jsonb,
  ai_generated boolean not null default false,
  last_contacted_at timestamptz,
  converted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.lead_discovery_jobs (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  created_by uuid,
  name text not null,
  industry text,
  company_size text,
  location text,
  keywords jsonb not null default '[]'::jsonb,
  source_provider text not null default 'external_b2b_enrichment',
  status text not null default 'paused',
  discovered_count integer not null default 0,
  qualified_count integer not null default 0,
  provider_configured boolean not null default false,
  notice text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.lead_scoring_rules (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  name text not null,
  field text not null,
  operator text not null,
  match_value text not null default '',
  points integer not null default 10,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  title text not null,
  description text,
  status text not null default 'open',
  priority text not null default 'medium',
  due_at timestamptz,
  snoozed_until timestamptz,
  completed_at timestamptz,
  assigned_to uuid,
  created_by uuid,
  escalated boolean not null default false,
  escalated_at timestamptz,
  contact_id uuid references public.contacts(id) on delete set null,
  lead_id uuid references public.leads(id) on delete set null,
  deal_id uuid references public.deals(id) on delete set null,
  conversation_id uuid references public.conversations(id) on delete set null,
  campaign_id uuid,
  ai_followup_draft text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.segments (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  name text not null,
  description text,
  criteria jsonb not null default '{}'::jsonb,
  contact_count integer not null default 0,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.marketing_strategies (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  title text not null,
  objective text not null,
  target_audience text not null,
  channels jsonb not null default '[]'::jsonb,
  summary text not null,
  action_plan jsonb not null default '[]'::jsonb,
  ai_generated boolean not null default true,
  status text not null default 'draft',
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.ai_recommendations (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  title text not null,
  category text not null,
  summary text not null,
  rationale text not null,
  suggested_action_type text not null,
  suggested_payload jsonb not null default '{}'::jsonb,
  impact_label text,
  status text not null default 'pending',
  ai_generated boolean not null default true,
  acted_by uuid,
  acted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.ai_workforce_tasks (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  user_id uuid,
  prompt text not null,
  intent text not null,
  action_plan jsonb not null default '[]'::jsonb,
  executed_tools jsonb not null default '[]'::jsonb,
  result_summary text not null,
  status text not null default 'completed',
  ai_generated boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  actor_user_id uuid,
  actor_role text,
  action text not null,
  entity_type text not null,
  entity_id text,
  summary text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.platform_tenants (
  id uuid primary key references public.accounts(id) on delete cascade,
  name text not null,
  plan text not null default 'Growth AI',
  status text not null default 'active',
  monthly_ai_token_limit integer not null default 500000,
  monthly_broadcast_limit integer not null default 5000,
  seat_limit integer not null default 15,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.leads enable row level security;
alter table public.lead_discovery_jobs enable row level security;
alter table public.lead_scoring_rules enable row level security;
alter table public.tasks enable row level security;
alter table public.segments enable row level security;
alter table public.marketing_strategies enable row level security;
alter table public.ai_recommendations enable row level security;
alter table public.ai_workforce_tasks enable row level security;
alter table public.audit_logs enable row level security;
alter table public.platform_tenants enable row level security;

create policy "Account members read leads" on public.leads
  for select using (public.is_account_member(account_id, 'viewer'));
create policy "Agents write leads" on public.leads
  for all using (public.is_account_member(account_id, 'agent'));

create policy "Account members read tasks" on public.tasks
  for select using (public.is_account_member(account_id, 'viewer'));
create policy "Agents write tasks" on public.tasks
  for all using (public.is_account_member(account_id, 'agent'));

create policy "Admins manage platform tenants" on public.platform_tenants
  for all using (public.is_account_member(id, 'admin'));
