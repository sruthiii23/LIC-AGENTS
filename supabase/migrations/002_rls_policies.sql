-- LeadTrack Migration 002: Row Level Security (RLS) & Authorization Helpers
-- Enforces strict database-level isolation across Master Admin, DO, and Agent.
-- Frontend route guards are secondary; PostgreSQL enforces every rule.

-- =========================================================================
-- Helper Functions (SECURITY DEFINER with safe search_path)
-- =========================================================================
create or replace function public.current_user_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role from public.profiles
  where id = auth.uid() and is_active = true;
$$;

create or replace function public.is_active_user()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists(
    select 1 from public.profiles
    where id = auth.uid() and is_active = true
  );
$$;

create or replace function public.current_do_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select id from public.development_officers
  where profile_id = auth.uid() and is_active = true;
$$;

create or replace function public.current_agent_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select id from public.agents
  where profile_id = auth.uid() and is_active = true;
$$;

create or replace function public.current_agent_do_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select do_id from public.agents
  where profile_id = auth.uid() and is_active = true;
$$;

-- =========================================================================
-- Enable RLS on ALL 14 tables
-- =========================================================================
alter table public.profiles enable row level security;
alter table public.development_officers enable row level security;
alter table public.agents enable row level security;
alter table public.products enable row level security;
alter table public.lead_sources enable row level security;
alter table public.lead_stages enable row level security;
alter table public.leads enable row level security;
alter table public.lead_stage_history enable row level security;
alter table public.lead_activities enable row level security;
alter table public.follow_ups enable row level security;
alter table public.meetings enable row level security;
alter table public.monthly_targets enable row level security;
alter table public.audit_logs enable row level security;
alter table public.notifications enable row level security;

-- =========================================================================
-- 1. profiles policies
-- =========================================================================
create policy profiles_select on public.profiles
  for select using (
    public.is_active_user() and (
      id = auth.uid()
      or public.current_user_role() = 'master_admin'
      or (public.current_user_role() = 'do' and id in (
            select profile_id from public.agents where do_id = public.current_do_id()
         ))
      or (public.current_user_role() = 'agent' and id in (
            select profile_id from public.development_officers where id = public.current_agent_do_id()
         ))
    )
  );

-- Prevent users from self-elevating role or bypassing Master Admin
create policy profiles_update_self on public.profiles
  for update using (public.is_active_user() and id = auth.uid())
  with check (
    id = auth.uid()
    and role = (select role from public.profiles where id = auth.uid())
    and is_active = (select is_active from public.profiles where id = auth.uid())
  );

create policy profiles_manage_admin on public.profiles
  for all using (public.current_user_role() = 'master_admin')
  with check (public.current_user_role() = 'master_admin');

-- =========================================================================
-- 2. development_officers policies
-- =========================================================================
create policy dos_select on public.development_officers
  for select using (
    public.is_active_user() and (
      public.current_user_role() = 'master_admin'
      or profile_id = auth.uid()
      or id = public.current_agent_do_id()
    )
  );

create policy dos_admin_write on public.development_officers
  for all using (public.current_user_role() = 'master_admin')
  with check (public.current_user_role() = 'master_admin');

-- =========================================================================
-- 3. agents policies
-- =========================================================================
create policy agents_select on public.agents
  for select using (
    public.is_active_user() and (
      public.current_user_role() = 'master_admin'
      or (public.current_user_role() = 'do' and do_id = public.current_do_id())
      or profile_id = auth.uid()
    )
  );

create policy agents_insert on public.agents
  for insert with check (
    public.current_user_role() = 'master_admin'
    or (public.current_user_role() = 'do' and do_id = public.current_do_id())
  );

create policy agents_update on public.agents
  for update using (
    public.current_user_role() = 'master_admin'
    or (public.current_user_role() = 'do' and do_id = public.current_do_id())
  )
  with check (
    public.current_user_role() = 'master_admin'
    or (public.current_user_role() = 'do' and do_id = public.current_do_id())
  );

-- =========================================================================
-- 4, 5, 6. Master catalog tables (products, lead_sources, lead_stages)
-- =========================================================================
create policy products_select on public.products for select using (public.is_active_user());
create policy products_admin on public.products for all
  using (public.current_user_role() = 'master_admin')
  with check (public.current_user_role() = 'master_admin');

create policy sources_select on public.lead_sources for select using (public.is_active_user());
create policy sources_admin on public.lead_sources for all
  using (public.current_user_role() = 'master_admin')
  with check (public.current_user_role() = 'master_admin');

create policy stages_select on public.lead_stages for select using (public.is_active_user());
create policy stages_admin on public.lead_stages for all
  using (public.current_user_role() = 'master_admin')
  with check (public.current_user_role() = 'master_admin');

-- =========================================================================
-- 7. leads policies (strict team & agent isolation)
-- =========================================================================
create policy leads_select on public.leads
  for select using (
    public.is_active_user() and (
      public.current_user_role() = 'master_admin'
      or (public.current_user_role() = 'do' and do_id = public.current_do_id())
      or (public.current_user_role() = 'agent' and agent_id = public.current_agent_id())
    )
  );

create policy leads_insert on public.leads
  for insert with check (
    public.is_active_user() and (
      public.current_user_role() = 'master_admin'
      or (public.current_user_role() = 'do' and do_id = public.current_do_id())
      or (public.current_user_role() = 'agent'
          and agent_id = public.current_agent_id()
          and do_id = public.current_agent_do_id())
    )
  );

create policy leads_update on public.leads
  for update using (
    public.is_active_user() and (
      public.current_user_role() = 'master_admin'
      or (public.current_user_role() = 'do' and do_id = public.current_do_id())
      or (public.current_user_role() = 'agent' and agent_id = public.current_agent_id())
    )
  )
  with check (
    public.is_active_user() and (
      public.current_user_role() = 'master_admin'
      or (public.current_user_role() = 'do' and do_id = public.current_do_id())
      or (public.current_user_role() = 'agent'
          and agent_id = public.current_agent_id()
          and do_id = public.current_agent_do_id())
    )
  );

-- Only Master Admin or owning DO may delete/archive; ordinary agents cannot delete leads
create policy leads_delete on public.leads
  for delete using (
    public.current_user_role() = 'master_admin'
    or (public.current_user_role() = 'do' and do_id = public.current_do_id())
  );

-- =========================================================================
-- 8 & 9. lead_stage_history & lead_activities (append-only for audit safety)
-- =========================================================================
create policy stage_history_select on public.lead_stage_history
  for select using (
    exists (
      select 1 from public.leads l where l.id = lead_id
    )
  );

create policy stage_history_insert on public.lead_stage_history
  for insert with check (
    public.is_active_user()
    and changed_by = auth.uid()
    and exists (select 1 from public.leads l where l.id = lead_id)
  );

create policy activities_select on public.lead_activities
  for select using (
    exists (
      select 1 from public.leads l where l.id = lead_id
    )
  );

create policy activities_insert on public.lead_activities
  for insert with check (
    public.is_active_user()
    and acting_user_id = auth.uid()
    and exists (select 1 from public.leads l where l.id = lead_id)
  );

-- No UPDATE or DELETE policies on lead_stage_history or lead_activities: immutable history.

-- =========================================================================
-- 10. follow_ups policies
-- =========================================================================
create policy follow_ups_select on public.follow_ups
  for select using (
    public.is_active_user() and (
      public.current_user_role() = 'master_admin'
      or (public.current_user_role() = 'do' and do_id = public.current_do_id())
      or (public.current_user_role() = 'agent' and agent_id = public.current_agent_id())
    )
  );

create policy follow_ups_insert on public.follow_ups
  for insert with check (
    public.is_active_user() and (
      public.current_user_role() = 'master_admin'
      or (public.current_user_role() = 'do' and do_id = public.current_do_id())
      or (public.current_user_role() = 'agent' and agent_id = public.current_agent_id())
    )
  );

create policy follow_ups_update on public.follow_ups
  for update using (
    public.is_active_user() and (
      public.current_user_role() = 'master_admin'
      or (public.current_user_role() = 'do' and do_id = public.current_do_id())
      or (public.current_user_role() = 'agent' and agent_id = public.current_agent_id())
    )
  );

-- =========================================================================
-- 11. meetings policies
-- =========================================================================
create policy meetings_select on public.meetings
  for select using (
    public.is_active_user() and (
      public.current_user_role() = 'master_admin'
      or (public.current_user_role() = 'do' and do_id = public.current_do_id())
      or (public.current_user_role() = 'agent' and agent_id = public.current_agent_id())
    )
  );

create policy meetings_insert on public.meetings
  for insert with check (
    public.is_active_user() and (
      public.current_user_role() = 'master_admin'
      or (public.current_user_role() = 'do' and do_id = public.current_do_id())
      or (public.current_user_role() = 'agent'
          and agent_id = public.current_agent_id()
          and do_id = public.current_agent_do_id()
          and status = 'pending')
    )
  );

create policy meetings_update on public.meetings
  for update using (
    public.is_active_user() and (
      public.current_user_role() = 'master_admin'
      or (public.current_user_role() = 'do' and do_id = public.current_do_id())
      or (public.current_user_role() = 'agent' and agent_id = public.current_agent_id() and status = 'pending')
    )
  );

-- =========================================================================
-- 12. monthly_targets policies
-- =========================================================================
create policy targets_select on public.monthly_targets
  for select using (
    public.is_active_user() and (
      public.current_user_role() = 'master_admin'
      or (public.current_user_role() = 'do' and do_id = public.current_do_id())
      or (public.current_user_role() = 'agent' and agent_id = public.current_agent_id())
    )
  );

create policy targets_write on public.monthly_targets
  for all using (
    public.current_user_role() = 'master_admin'
    or (public.current_user_role() = 'do' and do_id = public.current_do_id())
  )
  with check (
    public.current_user_role() = 'master_admin'
    or (public.current_user_role() = 'do' and do_id = public.current_do_id())
  );

-- =========================================================================
-- 13. audit_logs policies (Master Admin read-only, system insert)
-- =========================================================================
create policy audit_logs_select on public.audit_logs
  for select using (public.current_user_role() = 'master_admin');

create policy audit_logs_insert on public.audit_logs
  for insert with check (public.is_active_user() and actor_id = auth.uid());

-- =========================================================================
-- 14. notifications policies (strictly user-scoped)
-- =========================================================================
create policy notifications_select on public.notifications
  for select using (public.is_active_user() and user_id = auth.uid());

create policy notifications_update on public.notifications
  for update using (public.is_active_user() and user_id = auth.uid())
  with check (user_id = auth.uid());

create policy notifications_insert on public.notifications
  for insert with check (public.is_active_user());
