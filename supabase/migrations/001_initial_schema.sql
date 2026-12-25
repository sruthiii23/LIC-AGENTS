-- LeadTrack Migration 001: Core Normalized Schema (14 tables)
-- Strict PostgreSQL schema for Supabase Cloud
-- Enforces UUID PKs, FKs, NOT NULL, CHECK constraints, unique constraints,
-- timestamptz timestamps, numeric(14,2) monetary values, and normalized design.

create extension if not exists "pgcrypto";

-- Helper trigger function for updated_at timestamps
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- =========================================================================
-- 1. profiles (1:1 with auth.users, single active primary application role)
-- =========================================================================
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  full_name text not null check (char_length(trim(full_name)) >= 2),
  phone text,
  role text not null check (role in ('master_admin', 'do', 'agent')),
  is_active boolean not null default true,
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_profiles_role on public.profiles(role);
create index if not exists idx_profiles_is_active on public.profiles(is_active);
create trigger trg_profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

-- =========================================================================
-- 2. development_officers
-- =========================================================================
create table if not exists public.development_officers (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null unique references public.profiles(id) on delete restrict,
  employee_code text not null unique,
  branch text not null,
  region text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_dos_profile on public.development_officers(profile_id);
create index if not exists idx_dos_active on public.development_officers(is_active);
create trigger trg_dos_updated_at before update on public.development_officers
  for each row execute function public.set_updated_at();

-- =========================================================================
-- 3. agents
-- =========================================================================
create table if not exists public.agents (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null unique references public.profiles(id) on delete restrict,
  do_id uuid not null references public.development_officers(id) on delete restrict,
  agent_code text not null unique,
  territory text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_agents_do_id on public.agents(do_id);
create index if not exists idx_agents_profile on public.agents(profile_id);
create index if not exists idx_agents_active on public.agents(is_active);
create trigger trg_agents_updated_at before update on public.agents
  for each row execute function public.set_updated_at();

-- =========================================================================
-- 4. products
-- =========================================================================
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  code text not null unique,
  category text not null,
  description text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_products_updated_at before update on public.products
  for each row execute function public.set_updated_at();

-- =========================================================================
-- 5. lead_sources
-- =========================================================================
create table if not exists public.lead_sources (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  code text not null unique,
  description text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_lead_sources_updated_at before update on public.lead_sources
  for each row execute function public.set_updated_at();

-- =========================================================================
-- 6. lead_stages
-- =========================================================================
create table if not exists public.lead_stages (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  code text not null unique,
  sort_order integer not null unique,
  is_terminal boolean not null default false,
  terminal_outcome text check (terminal_outcome in ('won', 'lost')),
  color text not null default '#2563EB',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_lead_stages_updated_at before update on public.lead_stages
  for each row execute function public.set_updated_at();

-- =========================================================================
-- 7. leads
-- Includes race-condition-safe unique index on (do_id, normalized_mobile)
-- for non-archived leads.
-- =========================================================================
create table if not exists public.leads (
  id uuid primary key default gen_random_uuid(),
  lead_code text not null unique,
  customer_name text not null check (char_length(trim(customer_name)) >= 2),
  primary_mobile text not null check (primary_mobile ~ '^[0-9]{10}$'),
  alt_mobile text check (alt_mobile is null or alt_mobile ~ '^[0-9]{10}$'),
  email text check (email is null or email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  area text not null,
  occupation text,
  source_id uuid not null references public.lead_sources(id) on delete restrict,
  product_id uuid not null references public.products(id) on delete restrict,
  stage_id uuid not null references public.lead_stages(id) on delete restrict,
  do_id uuid not null references public.development_officers(id) on delete restrict,
  agent_id uuid not null references public.agents(id) on delete restrict,
  expected_annual_premium numeric(14,2) not null default 0 check (expected_annual_premium >= 0),
  actual_annual_premium numeric(14,2) check (actual_annual_premium is null or actual_annual_premium >= 0),
  policy_confirmed boolean not null default false,
  policy_issue_date date,
  lost_reason text,
  notes text,
  next_follow_up_at timestamptz,
  last_activity_at timestamptz not null default now(),
  is_archived boolean not null default false,
  created_by uuid not null references public.profiles(id) on delete restrict,
  updated_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chk_policy_issued_fields check (
    (policy_confirmed = false) or (actual_annual_premium is not null and policy_issue_date is not null)
  )
);

-- Race-condition-safe duplicate mobile protection scoped to DO team
create unique index if not exists uq_leads_do_mobile_active
  on public.leads(do_id, primary_mobile)
  where is_archived = false;

create index if not exists idx_leads_do_id on public.leads(do_id);
create index if not exists idx_leads_agent_id on public.leads(agent_id);
create index if not exists idx_leads_stage_id on public.leads(stage_id);
create index if not exists idx_leads_source_id on public.leads(source_id);
create index if not exists idx_leads_product_id on public.leads(product_id);
create index if not exists idx_leads_last_activity on public.leads(last_activity_at);
create index if not exists idx_leads_created_at on public.leads(created_at desc);
create trigger trg_leads_updated_at before update on public.leads
  for each row execute function public.set_updated_at();

-- Ensure assigned agent always belongs to lead.do_id
create or replace function public.enforce_lead_agent_team()
returns trigger
language plpgsql
as $$
declare
  v_agent_do_id uuid;
begin
  select do_id into v_agent_do_id from public.agents where id = new.agent_id;
  if v_agent_do_id is null then
    raise exception 'Assigned agent does not exist.';
  end if;
  if v_agent_do_id <> new.do_id then
    raise exception 'Assigned agent must belong to the same Development Officer team.';
  end if;
  return new;
end;
$$;

create trigger trg_leads_agent_team before insert or update of agent_id, do_id on public.leads
  for each row execute function public.enforce_lead_agent_team();

-- =========================================================================
-- 8. lead_stage_history (append-only)
-- =========================================================================
create table if not exists public.lead_stage_history (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads(id) on delete cascade,
  from_stage_id uuid references public.lead_stages(id) on delete restrict,
  to_stage_id uuid not null references public.lead_stages(id) on delete restrict,
  changed_by uuid not null references public.profiles(id) on delete restrict,
  notes text,
  reopen_reason text,
  changed_at timestamptz not null default now()
);

create index if not exists idx_stage_history_lead on public.lead_stage_history(lead_id, changed_at desc);

-- =========================================================================
-- 9. lead_activities (append-only customer interaction timeline)
-- =========================================================================
create table if not exists public.lead_activities (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads(id) on delete cascade,
  activity_type text not null check (activity_type in (
    'lead_created',
    'lead_updated',
    'call_recorded',
    'customer_contacted',
    'visit_recorded',
    'meeting_requested',
    'meeting_completed',
    'stage_changed',
    'follow_up_completed',
    'lead_reassigned',
    'policy_issued',
    'lead_marked_lost',
    'lead_reopened'
  )),
  description text not null,
  acting_user_id uuid not null references public.profiles(id) on delete restrict,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_activities_lead on public.lead_activities(lead_id, created_at desc);
create index if not exists idx_activities_created on public.lead_activities(created_at desc);

-- =========================================================================
-- 10. follow_ups
-- =========================================================================
create table if not exists public.follow_ups (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads(id) on delete cascade,
  agent_id uuid not null references public.agents(id) on delete restrict,
  do_id uuid not null references public.development_officers(id) on delete restrict,
  scheduled_at timestamptz not null,
  status text not null default 'pending' check (status in ('pending', 'completed', 'cancelled')),
  notes text,
  outcome_notes text,
  completed_at timestamptz,
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_follow_ups_lead on public.follow_ups(lead_id);
create index if not exists idx_follow_ups_agent_status on public.follow_ups(agent_id, status, scheduled_at);
create index if not exists idx_follow_ups_do_status on public.follow_ups(do_id, status, scheduled_at);
create trigger trg_follow_ups_updated_at before update on public.follow_ups
  for each row execute function public.set_updated_at();

-- =========================================================================
-- 11. meetings
-- =========================================================================
create table if not exists public.meetings (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid references public.leads(id) on delete set null,
  agent_id uuid not null references public.agents(id) on delete restrict,
  do_id uuid not null references public.development_officers(id) on delete restrict,
  requested_with_role text not null check (requested_with_role in ('do', 'master_admin')),
  requested_with_profile_id uuid references public.profiles(id) on delete set null,
  purpose text not null,
  description text,
  meeting_type text not null check (meeting_type in ('in_person', 'phone', 'video')),
  proposed_at timestamptz not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rescheduled', 'completed', 'declined', 'cancelled')),
  notes text,
  decline_reason text,
  outcome text,
  created_by uuid not null references public.profiles(id) on delete restrict,
  updated_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_meetings_agent on public.meetings(agent_id, proposed_at desc);
create index if not exists idx_meetings_do on public.meetings(do_id, proposed_at desc);
create index if not exists idx_meetings_status on public.meetings(status);
create trigger trg_meetings_updated_at before update on public.meetings
  for each row execute function public.set_updated_at();

-- =========================================================================
-- 12. monthly_targets (unique per agent, month, year)
-- =========================================================================
create table if not exists public.monthly_targets (
  id uuid primary key default gen_random_uuid(),
  agent_id uuid not null references public.agents(id) on delete cascade,
  do_id uuid not null references public.development_officers(id) on delete restrict,
  month integer not null check (month between 1 and 12),
  year integer not null check (year between 2020 and 2100),
  leads_target integer not null default 0 check (leads_target >= 0),
  meetings_target integer not null default 0 check (meetings_target >= 0),
  policies_target integer not null default 0 check (policies_target >= 0),
  premium_target numeric(14,2) not null default 0 check (premium_target >= 0),
  created_by uuid not null references public.profiles(id) on delete restrict,
  updated_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint uq_monthly_targets_agent_period unique (agent_id, month, year)
);

create index if not exists idx_targets_period on public.monthly_targets(year, month);
create index if not exists idx_targets_do on public.monthly_targets(do_id);
create trigger trg_targets_updated_at before update on public.monthly_targets
  for each row execute function public.set_updated_at();

-- =========================================================================
-- 13. audit_logs (immutable)
-- =========================================================================
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null references public.profiles(id) on delete restrict,
  actor_role text not null check (actor_role in ('master_admin', 'do', 'agent')),
  action text not null,
  entity_type text not null,
  entity_id uuid,
  old_values jsonb,
  new_values jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_audit_logs_created on public.audit_logs(created_at desc);
create index if not exists idx_audit_logs_entity on public.audit_logs(entity_type, entity_id);

-- =========================================================================
-- 14. notifications (user-scoped)
-- =========================================================================
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  type text not null check (type in (
    'lead_assigned',
    'meeting_decision',
    'follow_up_upcoming',
    'follow_up_overdue',
    'target_milestone',
    'system'
  )),
  title text not null,
  message text not null,
  entity_type text,
  entity_id uuid,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_notifications_user_unread on public.notifications(user_id, is_read, created_at desc);
