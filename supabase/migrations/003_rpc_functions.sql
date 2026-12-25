-- LeadTrack Migration 003: Atomic Transactional RPC Functions
-- Secures stage transitions, terminal stage locking/reopening,
-- policy issuance confirmation, and lead reassignment.

create or replace function public.transition_lead_stage(
  p_lead_id uuid,
  p_to_stage_id uuid,
  p_notes text default null,
  p_actual_premium numeric default null,
  p_policy_issue_date date default null,
  p_lost_reason text default null,
  p_reopen_reason text default null
)
returns public.leads
language plpgsql
security definer
set search_path = public
as $$
declare
  v_lead public.leads%rowtype;
  v_from_stage public.lead_stages%rowtype;
  v_to_stage public.lead_stages%rowtype;
  v_role text;
  v_uid uuid;
begin
  v_uid := auth.uid();
  v_role := public.current_user_role();
  if v_uid is null or v_role is null then
    raise exception 'Unauthorized or deactivated account.';
  end if;

  select * into v_lead from public.leads where id = p_lead_id for update;
  if not found then
    raise exception 'Lead not found.';
  end if;

  -- Authorization check matching RLS
  if v_role = 'agent' and v_lead.agent_id <> public.current_agent_id() then
    raise exception 'Forbidden: agent cannot transition another agent''s lead.';
  end if;
  if v_role = 'do' and v_lead.do_id <> public.current_do_id() then
    raise exception 'Forbidden: DO cannot transition another team''s lead.';
  end if;

  select * into v_from_stage from public.lead_stages where id = v_lead.stage_id;
  select * into v_to_stage from public.lead_stages where id = p_to_stage_id and is_active = true;
  if not found then
    raise exception 'Target stage is invalid or inactive.';
  end if;

  if v_from_stage.id = v_to_stage.id then
    raise exception 'Lead is already in the selected stage.';
  end if;

  -- Terminal stage reopen protection
  if v_from_stage.is_terminal and not v_to_stage.is_terminal then
    if v_role = 'agent' then
      raise exception 'Only a Development Officer or Master Admin can reopen a terminal lead.';
    end if;
    if p_reopen_reason is null or char_length(trim(p_reopen_reason)) < 5 then
      raise exception 'A reopen reason (at least 5 characters) is required to reopen a terminal lead.';
    end if;
  end if;

  -- Policy Issued validation
  if v_to_stage.terminal_outcome = 'won' then
    if v_role = 'agent' then
      raise exception 'Only a Development Officer or Master Admin can confirm Policy Issued.';
    end if;
    if p_actual_premium is null or p_actual_premium <= 0 then
      raise exception 'A valid positive actual annual premium is required for Policy Issued.';
    end if;
    if p_policy_issue_date is null then
      raise exception 'Policy issue date is required for Policy Issued.';
    end if;
  end if;

  -- Lost reason validation
  if v_to_stage.terminal_outcome = 'lost' then
    if p_lost_reason is null or char_length(trim(p_lost_reason)) < 3 then
      raise exception 'A reason is required when marking a lead as Lost.';
    end if;
  end if;

  update public.leads
  set
    stage_id = v_to_stage.id,
    policy_confirmed = case when v_to_stage.terminal_outcome = 'won' then true
                            when v_from_stage.is_terminal and not v_to_stage.is_terminal then false
                            else policy_confirmed end,
    actual_annual_premium = case when v_to_stage.terminal_outcome = 'won' then p_actual_premium
                                 when v_from_stage.is_terminal and not v_to_stage.is_terminal then null
                                 else actual_annual_premium end,
    policy_issue_date = case when v_to_stage.terminal_outcome = 'won' then p_policy_issue_date
                             when v_from_stage.is_terminal and not v_to_stage.is_terminal then null
                             else policy_issue_date end,
    lost_reason = case when v_to_stage.terminal_outcome = 'lost' then trim(p_lost_reason)
                       when v_from_stage.is_terminal and not v_to_stage.is_terminal then null
                       else lost_reason end,
    last_activity_at = now(),
    updated_by = v_uid
  where id = p_lead_id
  returning * into v_lead;

  insert into public.lead_stage_history (
    lead_id, from_stage_id, to_stage_id, changed_by, notes, reopen_reason
  ) values (
    p_lead_id, v_from_stage.id, v_to_stage.id, v_uid, nullif(trim(coalesce(p_notes, '')), ''),
    nullif(trim(coalesce(p_reopen_reason, '')), '')
  );

  insert into public.lead_activities (
    lead_id, activity_type, description, acting_user_id, metadata
  ) values (
    p_lead_id,
    case
      when v_to_stage.terminal_outcome = 'won' then 'policy_issued'
      when v_to_stage.terminal_outcome = 'lost' then 'lead_marked_lost'
      when v_from_stage.is_terminal and not v_to_stage.is_terminal then 'lead_reopened'
      else 'stage_changed'
    end,
    format('Stage changed from %s to %s%s',
      v_from_stage.name,
      v_to_stage.name,
      case when p_notes is not null and trim(p_notes) <> '' then ' — ' || trim(p_notes) else '' end
    ),
    v_uid,
    jsonb_build_object(
      'from_stage', v_from_stage.name,
      'to_stage', v_to_stage.name,
      'actual_premium', p_actual_premium,
      'lost_reason', p_lost_reason,
      'reopen_reason', p_reopen_reason
    )
  );

  insert into public.audit_logs (
    actor_id, actor_role, action, entity_type, entity_id, old_values, new_values
  ) values (
    v_uid, v_role, 'stage_transition', 'lead', p_lead_id,
    jsonb_build_object('stage', v_from_stage.name),
    jsonb_build_object('stage', v_to_stage.name, 'actual_premium', p_actual_premium)
  );

  return v_lead;
end;
$$;

create or replace function public.reassign_lead(
  p_lead_id uuid,
  p_new_agent_id uuid,
  p_reason text default null
)
returns public.leads
language plpgsql
security definer
set search_path = public
as $$
declare
  v_lead public.leads%rowtype;
  v_new_agent public.agents%rowtype;
  v_old_agent_id uuid;
  v_role text;
  v_uid uuid;
begin
  v_uid := auth.uid();
  v_role := public.current_user_role();
  if v_role not in ('master_admin', 'do') then
    raise exception 'Forbidden: only Master Admin or DO may reassign leads.';
  end if;

  select * into v_lead from public.leads where id = p_lead_id for update;
  if not found then raise exception 'Lead not found.'; end if;

  select * into v_new_agent from public.agents where id = p_new_agent_id and is_active = true;
  if not found then raise exception 'Target agent not found or inactive.'; end if;

  if v_role = 'do' then
    if v_lead.do_id <> public.current_do_id() or v_new_agent.do_id <> public.current_do_id() then
      raise exception 'Forbidden: DO may only reassign leads within their own team.';
    end if;
  end if;

  v_old_agent_id := v_lead.agent_id;

  update public.leads
  set
    agent_id = v_new_agent.id,
    do_id = v_new_agent.do_id,
    last_activity_at = now(),
    updated_by = v_uid
  where id = p_lead_id
  returning * into v_lead;

  insert into public.lead_activities (
    lead_id, activity_type, description, acting_user_id, metadata
  ) values (
    p_lead_id,
    'lead_reassigned',
    format('Lead reassigned to agent %s%s',
      v_new_agent.agent_code,
      case when p_reason is not null and trim(p_reason) <> '' then ' — ' || trim(p_reason) else '' end
    ),
    v_uid,
    jsonb_build_object('from_agent_id', v_old_agent_id, 'to_agent_id', v_new_agent.id)
  );

  insert into public.notifications (user_id, type, title, message, entity_type, entity_id)
  values (
    v_new_agent.profile_id,
    'lead_assigned',
    'Lead Assigned to You',
    format('Lead %s (%s) has been assigned to you.', v_lead.lead_code, v_lead.customer_name),
    'lead',
    v_lead.id
  );

  insert into public.audit_logs (
    actor_id, actor_role, action, entity_type, entity_id, old_values, new_values
  ) values (
    v_uid, v_role, 'lead_reassigned', 'lead', p_lead_id,
    jsonb_build_object('agent_id', v_old_agent_id),
    jsonb_build_object('agent_id', v_new_agent.id, 'do_id', v_new_agent.do_id)
  );

  return v_lead;
end;
$$;
