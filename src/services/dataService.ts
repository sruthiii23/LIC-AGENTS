import { getSupabaseClient, isSupabaseConfigured } from '../lib/supabase';
import type {
  ActivityType,
  AppSnapshot,
  AuthSessionUser,
  Lead,
  LeadInput,
  MeetingStatus,
  StageTransitionInput,
  UserRole,
} from '../types/domain';
import { normalizeMobile } from '../utils/validation';
import { createDemoSnapshot } from './demoSeed';

const DEMO_STORE_KEY = 'leadtrack_demo_db_v1';
const DEMO_SESSION_KEY = 'leadtrack_demo_session_v1';

function uid(prefix: string): string {
  const rand = typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  return `${prefix}-${rand.slice(0, 12)}`;
}

function nowIso(): string {
  return new Date().toISOString();
}

export function loadDemoSnapshot(): AppSnapshot {
  try {
    const raw = localStorage.getItem(DEMO_STORE_KEY);
    if (raw) {
      return JSON.parse(raw) as AppSnapshot;
    }
  } catch {
    // Fallback to fresh seed if corrupted
  }
  const seeded = createDemoSnapshot();
  saveDemoSnapshot(seeded);
  return seeded;
}

export function saveDemoSnapshot(snapshot: AppSnapshot): void {
  localStorage.setItem(DEMO_STORE_KEY, JSON.stringify(snapshot));
}

export function resetDemoDatabase(): AppSnapshot {
  const seeded = createDemoSnapshot();
  saveDemoSnapshot(seeded);
  return seeded;
}

export function getSavedDemoSessionUserId(): string | null {
  try {
    return localStorage.getItem(DEMO_SESSION_KEY);
  } catch {
    return null;
  }
}

export function saveDemoSessionUserId(userId: string | null): void {
  if (userId) localStorage.setItem(DEMO_SESSION_KEY, userId);
  else localStorage.removeItem(DEMO_SESSION_KEY);
}

export function buildSessionUser(snapshot: AppSnapshot, profileId: string): AuthSessionUser | null {
  const profile = snapshot.profiles.find((p) => p.id === profileId);
  if (!profile) return null;
  const doRecord = snapshot.development_officers.find((d) => d.profile_id === profile.id) ?? null;
  const agentRecord = snapshot.agents.find((a) => a.profile_id === profile.id) ?? null;
  return { profile, doRecord, agentRecord };
}

function assertRole(session: AuthSessionUser, allowed: UserRole[]): void {
  if (!session.profile.is_active) {
    throw new Error('Your account has been deactivated. Contact Master Admin.');
  }
  if (!allowed.includes(session.profile.role)) {
    throw new Error('Permission denied for this operation.');
  }
}

/**
 * Fetches full authorized snapshot either from Supabase (RLS enforced server-side)
 * or from the local browser demo store (filtered identically by role rules).
 */
export async function fetchAuthorizedSnapshot(session: AuthSessionUser): Promise<AppSnapshot> {
  const sb = getSupabaseClient();
  if (isSupabaseConfigured && sb) {
    const [
      profiles,
      dos,
      agents,
      products,
      sources,
      stages,
      leads,
      stageHistory,
      activities,
      followUps,
      meetings,
      targets,
      auditLogs,
      notifications,
    ] = await Promise.all([
      sb.from('profiles').select('*'),
      sb.from('development_officers').select('*'),
      sb.from('agents').select('*'),
      sb.from('products').select('*').order('name'),
      sb.from('lead_sources').select('*').order('name'),
      sb.from('lead_stages').select('*').order('sort_order'),
      sb.from('leads').select('*').order('created_at', { ascending: false }),
      sb.from('lead_stage_history').select('*').order('changed_at', { ascending: false }),
      sb.from('lead_activities').select('*').order('created_at', { ascending: false }),
      sb.from('follow_ups').select('*').order('scheduled_at', { ascending: true }),
      sb.from('meetings').select('*').order('proposed_at', { ascending: false }),
      sb.from('monthly_targets').select('*'),
      session.profile.role === 'master_admin'
        ? sb.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(200)
        : Promise.resolve({ data: [], error: null }),
      sb.from('notifications').select('*').order('created_at', { ascending: false }).limit(100),
    ]);

    const firstError = [
      profiles.error, dos.error, agents.error, products.error, sources.error, stages.error,
      leads.error, stageHistory.error, activities.error, followUps.error, meetings.error,
      targets.error, auditLogs.error, notifications.error,
    ].find(Boolean);
    if (firstError) throw new Error(firstError.message);

    return {
      profiles: (profiles.data ?? []) as AppSnapshot['profiles'],
      development_officers: (dos.data ?? []) as AppSnapshot['development_officers'],
      agents: (agents.data ?? []) as AppSnapshot['agents'],
      products: (products.data ?? []) as AppSnapshot['products'],
      lead_sources: (sources.data ?? []) as AppSnapshot['lead_sources'],
      lead_stages: (stages.data ?? []) as AppSnapshot['lead_stages'],
      leads: (leads.data ?? []).map((l) => ({
        ...l,
        expected_annual_premium: Number(l.expected_annual_premium),
        actual_annual_premium: l.actual_annual_premium !== null ? Number(l.actual_annual_premium) : null,
      })) as AppSnapshot['leads'],
      lead_stage_history: (stageHistory.data ?? []) as AppSnapshot['lead_stage_history'],
      lead_activities: (activities.data ?? []) as AppSnapshot['lead_activities'],
      follow_ups: (followUps.data ?? []) as AppSnapshot['follow_ups'],
      meetings: (meetings.data ?? []) as AppSnapshot['meetings'],
      monthly_targets: (targets.data ?? []).map((t) => ({
        ...t,
        premium_target: Number(t.premium_target),
      })) as AppSnapshot['monthly_targets'],
      audit_logs: (auditLogs.data ?? []) as AppSnapshot['audit_logs'],
      notifications: (notifications.data ?? []) as AppSnapshot['notifications'],
    };
  }

  // Demo mode: apply strict row-level isolation equivalent to RLS policies
  const db = loadDemoSnapshot();
  const role = session.profile.role;
  const doId = session.doRecord?.id;
  const agentId = session.agentRecord?.id;

  const visibleLeads = db.leads.filter((l) => {
    if (role === 'master_admin') return true;
    if (role === 'do') return l.do_id === doId;
    return l.agent_id === agentId;
  });
  const visibleLeadIds = new Set(visibleLeads.map((l) => l.id));

  const visibleAgents = db.agents.filter((a) => {
    if (role === 'master_admin') return true;
    if (role === 'do') return a.do_id === doId;
    return a.id === agentId;
  });
  const visibleDOs = db.development_officers.filter((d) => {
    if (role === 'master_admin') return true;
    if (role === 'do') return d.id === doId;
    return d.id === session.agentRecord?.do_id;
  });

  const allowedProfileIds = new Set<string>([session.profile.id]);
  if (role === 'master_admin') {
    db.profiles.forEach((p) => allowedProfileIds.add(p.id));
  } else if (role === 'do') {
    visibleAgents.forEach((a) => allowedProfileIds.add(a.profile_id));
  } else {
    visibleDOs.forEach((d) => allowedProfileIds.add(d.profile_id));
  }

  return {
    profiles: db.profiles.filter((p) => allowedProfileIds.has(p.id)),
    development_officers: visibleDOs,
    agents: visibleAgents,
    products: db.products,
    lead_sources: db.lead_sources,
    lead_stages: [...db.lead_stages].sort((a, b) => a.sort_order - b.sort_order),
    leads: [...visibleLeads].sort((a, b) => b.created_at.localeCompare(a.created_at)),
    lead_stage_history: db.lead_stage_history
      .filter((h) => visibleLeadIds.has(h.lead_id))
      .sort((a, b) => b.changed_at.localeCompare(a.changed_at)),
    lead_activities: db.lead_activities
      .filter((a) => visibleLeadIds.has(a.lead_id))
      .sort((a, b) => b.created_at.localeCompare(a.created_at)),
    follow_ups: db.follow_ups
      .filter((f) => role === 'master_admin' || (role === 'do' ? f.do_id === doId : f.agent_id === agentId))
      .sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at)),
    meetings: db.meetings
      .filter((m) => role === 'master_admin' || (role === 'do' ? m.do_id === doId : m.agent_id === agentId))
      .sort((a, b) => b.proposed_at.localeCompare(a.proposed_at)),
    monthly_targets: db.monthly_targets.filter(
      (t) => role === 'master_admin' || (role === 'do' ? t.do_id === doId : t.agent_id === agentId),
    ),
    audit_logs: role === 'master_admin' ? [...db.audit_logs].sort((a, b) => b.created_at.localeCompare(a.created_at)) : [],
    notifications: db.notifications
      .filter((n) => n.user_id === session.profile.id)
      .sort((a, b) => b.created_at.localeCompare(a.created_at)),
  };
}

export async function createLead(session: AuthSessionUser, input: LeadInput): Promise<Lead> {
  assertRole(session, ['master_admin', 'do', 'agent']);
  const mobile = normalizeMobile(input.primary_mobile);
  const altMobile = input.alt_mobile ? normalizeMobile(input.alt_mobile) : null;

  const sb = getSupabaseClient();
  if (isSupabaseConfigured && sb) {
    const { data: agentRow, error: agErr } = await sb
      .from('agents')
      .select('id, do_id, profile_id')
      .eq('id', input.agent_id)
      .single();
    if (agErr || !agentRow) throw new Error('Assigned agent not found.');

    const leadCode = `LT-${Math.floor(1000 + Math.random() * 9000)}`;
    const { data, error } = await sb
      .from('leads')
      .insert({
        lead_code: leadCode,
        customer_name: input.customer_name.trim(),
        primary_mobile: mobile,
        alt_mobile: altMobile,
        email: input.email?.trim() || null,
        area: input.area.trim(),
        occupation: input.occupation?.trim() || null,
        source_id: input.source_id,
        product_id: input.product_id,
        stage_id: input.stage_id,
        do_id: agentRow.do_id,
        agent_id: agentRow.id,
        expected_annual_premium: Number(input.expected_annual_premium) || 0,
        notes: input.notes?.trim() || null,
        next_follow_up_at: input.next_follow_up_at || null,
        created_by: session.profile.id,
        updated_by: session.profile.id,
      })
      .select('*')
      .single();

    if (error) {
      if (error.code === '23505') {
        throw new Error('Duplicate mobile number: a lead with this number already exists in this DO team.');
      }
      throw new Error(error.message);
    }

    await sb.from('lead_activities').insert({
      lead_id: data.id,
      activity_type: 'lead_created',
      description: `Lead created for ${data.customer_name}.`,
      acting_user_id: session.profile.id,
      metadata: { lead_code: data.lead_code },
    });

    if (input.next_follow_up_at) {
      await sb.from('follow_ups').insert({
        lead_id: data.id,
        agent_id: agentRow.id,
        do_id: agentRow.do_id,
        scheduled_at: input.next_follow_up_at,
        status: 'pending',
        notes: 'Initial follow-up scheduled on lead creation',
        created_by: session.profile.id,
      });
    }

    return data as Lead;
  }

  const db = loadDemoSnapshot();
  const agent = db.agents.find((a) => a.id === input.agent_id && a.is_active);
  if (!agent) throw new Error('Assigned agent not found or inactive.');

  if (session.profile.role === 'agent' && agent.id !== session.agentRecord?.id) {
    throw new Error('Agents can only create leads assigned to themselves.');
  }
  if (session.profile.role === 'do' && agent.do_id !== session.doRecord?.id) {
    throw new Error('DO can only assign leads to agents within their own team.');
  }

  // Team-scoped duplicate mobile check
  const dup = db.leads.find(
    (l) => !l.is_archived && l.do_id === agent.do_id && l.primary_mobile === mobile,
  );
  if (dup) {
    throw new Error(
      `Duplicate mobile number: ${mobile} already exists in this DO team (${dup.lead_code} – ${dup.customer_name}).`,
    );
  }

  const ts = nowIso();
  const nextNum = 1001 + db.leads.length;
  const lead: Lead = {
    id: uid('ld'),
    lead_code: `LT-${nextNum}`,
    customer_name: input.customer_name.trim(),
    primary_mobile: mobile,
    alt_mobile: altMobile,
    email: input.email?.trim() || null,
    area: input.area.trim(),
    occupation: input.occupation?.trim() || null,
    source_id: input.source_id,
    product_id: input.product_id,
    stage_id: input.stage_id,
    do_id: agent.do_id,
    agent_id: agent.id,
    expected_annual_premium: Math.max(0, Number(input.expected_annual_premium) || 0),
    actual_annual_premium: null,
    policy_confirmed: false,
    policy_issue_date: null,
    lost_reason: null,
    notes: input.notes?.trim() || null,
    next_follow_up_at: input.next_follow_up_at || null,
    last_activity_at: ts,
    is_archived: false,
    created_by: session.profile.id,
    updated_by: session.profile.id,
    created_at: ts,
    updated_at: ts,
  };

  db.leads.unshift(lead);
  db.lead_stage_history.unshift({
    id: uid('sh'),
    lead_id: lead.id,
    from_stage_id: null,
    to_stage_id: lead.stage_id,
    changed_by: session.profile.id,
    notes: 'Lead created',
    reopen_reason: null,
    changed_at: ts,
  });
  db.lead_activities.unshift({
    id: uid('act'),
    lead_id: lead.id,
    activity_type: 'lead_created',
    description: `Lead ${lead.lead_code} created for ${lead.customer_name}.`,
    acting_user_id: session.profile.id,
    metadata: { lead_code: lead.lead_code },
    created_at: ts,
  });

  if (input.next_follow_up_at) {
    db.follow_ups.unshift({
      id: uid('fu'),
      lead_id: lead.id,
      agent_id: agent.id,
      do_id: agent.do_id,
      scheduled_at: input.next_follow_up_at,
      status: 'pending',
      notes: 'Initial follow-up scheduled on lead creation',
      outcome_notes: null,
      completed_at: null,
      created_by: session.profile.id,
      created_at: ts,
      updated_at: ts,
    });
  }

  if (agent.profile_id !== session.profile.id) {
    db.notifications.unshift({
      id: uid('ntf'),
      user_id: agent.profile_id,
      type: 'lead_assigned',
      title: 'New Lead Assigned',
      message: `${lead.customer_name} (${lead.lead_code}) has been assigned to you.`,
      entity_type: 'lead',
      entity_id: lead.id,
      is_read: false,
      created_at: ts,
    });
  }

  db.audit_logs.unshift({
    id: uid('aud'),
    actor_id: session.profile.id,
    actor_role: session.profile.role,
    action: 'lead_created',
    entity_type: 'lead',
    entity_id: lead.id,
    old_values: null,
    new_values: { lead_code: lead.lead_code, customer_name: lead.customer_name },
    created_at: ts,
  });

  saveDemoSnapshot(db);
  return lead;
}

export async function updateLead(
  session: AuthSessionUser,
  leadId: string,
  patch: Partial<Omit<LeadInput, 'stage_id' | 'agent_id'>>,
): Promise<Lead> {
  assertRole(session, ['master_admin', 'do', 'agent']);
  const sb = getSupabaseClient();
  if (isSupabaseConfigured && sb) {
    const updatePayload: Record<string, unknown> = {
      updated_by: session.profile.id,
      last_activity_at: nowIso(),
    };
    if (patch.customer_name !== undefined) updatePayload.customer_name = patch.customer_name.trim();
    if (patch.primary_mobile !== undefined) updatePayload.primary_mobile = normalizeMobile(patch.primary_mobile);
    if (patch.alt_mobile !== undefined) updatePayload.alt_mobile = patch.alt_mobile ? normalizeMobile(patch.alt_mobile) : null;
    if (patch.email !== undefined) updatePayload.email = patch.email.trim() || null;
    if (patch.area !== undefined) updatePayload.area = patch.area.trim();
    if (patch.occupation !== undefined) updatePayload.occupation = patch.occupation.trim() || null;
    if (patch.source_id !== undefined) updatePayload.source_id = patch.source_id;
    if (patch.product_id !== undefined) updatePayload.product_id = patch.product_id;
    if (patch.expected_annual_premium !== undefined) updatePayload.expected_annual_premium = Math.max(0, Number(patch.expected_annual_premium));
    if (patch.notes !== undefined) updatePayload.notes = patch.notes.trim() || null;
    if (patch.next_follow_up_at !== undefined) updatePayload.next_follow_up_at = patch.next_follow_up_at || null;

    const { data, error } = await sb.from('leads').update(updatePayload).eq('id', leadId).select('*').single();
    if (error) {
      if (error.code === '23505') throw new Error('Duplicate mobile number in this DO team.');
      throw new Error(error.message);
    }
    await sb.from('lead_activities').insert({
      lead_id: leadId,
      activity_type: 'lead_updated',
      description: 'Lead details updated.',
      acting_user_id: session.profile.id,
      metadata: {},
    });
    return data as Lead;
  }

  const db = loadDemoSnapshot();
  const lead = db.leads.find((l) => l.id === leadId);
  if (!lead) throw new Error('Lead not found.');
  if (session.profile.role === 'do' && lead.do_id !== session.doRecord?.id) throw new Error('Permission denied.');
  if (session.profile.role === 'agent' && lead.agent_id !== session.agentRecord?.id) throw new Error('Permission denied.');

  if (patch.primary_mobile !== undefined) {
    const mobile = normalizeMobile(patch.primary_mobile);
    const dup = db.leads.find(
      (l) => !l.is_archived && l.id !== leadId && l.do_id === lead.do_id && l.primary_mobile === mobile,
    );
    if (dup) throw new Error(`Duplicate mobile number: already assigned to ${dup.customer_name}.`);
    lead.primary_mobile = mobile;
  }

  if (patch.customer_name !== undefined) lead.customer_name = patch.customer_name.trim();
  if (patch.alt_mobile !== undefined) lead.alt_mobile = patch.alt_mobile ? normalizeMobile(patch.alt_mobile) : null;
  if (patch.email !== undefined) lead.email = patch.email.trim() || null;
  if (patch.area !== undefined) lead.area = patch.area.trim();
  if (patch.occupation !== undefined) lead.occupation = patch.occupation.trim() || null;
  if (patch.source_id !== undefined) lead.source_id = patch.source_id;
  if (patch.product_id !== undefined) lead.product_id = patch.product_id;
  if (patch.expected_annual_premium !== undefined) lead.expected_annual_premium = Math.max(0, Number(patch.expected_annual_premium));
  if (patch.notes !== undefined) lead.notes = patch.notes.trim() || null;
  if (patch.next_follow_up_at !== undefined) lead.next_follow_up_at = patch.next_follow_up_at || null;

  const ts = nowIso();
  lead.updated_by = session.profile.id;
  lead.updated_at = ts;
  lead.last_activity_at = ts;

  db.lead_activities.unshift({
    id: uid('act'),
    lead_id: lead.id,
    activity_type: 'lead_updated',
    description: 'Lead details updated.',
    acting_user_id: session.profile.id,
    metadata: {},
    created_at: ts,
  });

  saveDemoSnapshot(db);
  return lead;
}

export async function archiveLead(session: AuthSessionUser, leadId: string): Promise<void> {
  assertRole(session, ['master_admin', 'do']);
  const sb = getSupabaseClient();
  if (isSupabaseConfigured && sb) {
    const { error } = await sb.from('leads').update({ is_archived: true, updated_by: session.profile.id }).eq('id', leadId);
    if (error) throw new Error(error.message);
    return;
  }
  const db = loadDemoSnapshot();
  const lead = db.leads.find((l) => l.id === leadId);
  if (!lead) throw new Error('Lead not found.');
  if (session.profile.role === 'do' && lead.do_id !== session.doRecord?.id) throw new Error('Permission denied.');
  lead.is_archived = true;
  lead.updated_at = nowIso();
  lead.updated_by = session.profile.id;
  db.audit_logs.unshift({
    id: uid('aud'),
    actor_id: session.profile.id,
    actor_role: session.profile.role,
    action: 'lead_archived',
    entity_type: 'lead',
    entity_id: lead.id,
    old_values: { is_archived: false },
    new_values: { is_archived: true },
    created_at: nowIso(),
  });
  saveDemoSnapshot(db);
}

export async function transitionLeadStage(
  session: AuthSessionUser,
  input: StageTransitionInput,
): Promise<Lead> {
  assertRole(session, ['master_admin', 'do', 'agent']);
  const sb = getSupabaseClient();
  if (isSupabaseConfigured && sb) {
    const { data, error } = await sb.rpc('transition_lead_stage', {
      p_lead_id: input.lead_id,
      p_to_stage_id: input.to_stage_id,
      p_notes: input.notes ?? null,
      p_actual_premium: input.actual_annual_premium ?? null,
      p_policy_issue_date: input.policy_issue_date ?? null,
      p_lost_reason: input.lost_reason ?? null,
      p_reopen_reason: input.reopen_reason ?? null,
    });
    if (error) throw new Error(error.message);
    return data as Lead;
  }

  const db = loadDemoSnapshot();
  const lead = db.leads.find((l) => l.id === input.lead_id);
  if (!lead) throw new Error('Lead not found.');
  if (session.profile.role === 'agent' && lead.agent_id !== session.agentRecord?.id) {
    throw new Error('Forbidden: cannot transition another agent lead.');
  }
  if (session.profile.role === 'do' && lead.do_id !== session.doRecord?.id) {
    throw new Error('Forbidden: cannot transition another team lead.');
  }

  const fromStage = db.lead_stages.find((s) => s.id === lead.stage_id);
  const toStage = db.lead_stages.find((s) => s.id === input.to_stage_id && s.is_active);
  if (!fromStage || !toStage) throw new Error('Invalid stage selection.');
  if (fromStage.id === toStage.id) throw new Error('Lead is already in this stage.');

  if (fromStage.is_terminal && !toStage.is_terminal) {
    if (session.profile.role === 'agent') {
      throw new Error('Only a Development Officer or Master Admin can reopen a terminal lead.');
    }
    if (!input.reopen_reason || input.reopen_reason.trim().length < 5) {
      throw new Error('Provide a reopen reason (at least 5 characters).');
    }
  }

  if (toStage.terminal_outcome === 'won') {
    if (session.profile.role === 'agent') {
      throw new Error('Only a Development Officer or Master Admin can confirm Policy Issued.');
    }
    if (!input.actual_annual_premium || input.actual_annual_premium <= 0) {
      throw new Error('Enter a valid positive actual annual premium.');
    }
    if (!input.policy_issue_date) {
      throw new Error('Policy issue date is required.');
    }
    lead.policy_confirmed = true;
    lead.actual_annual_premium = input.actual_annual_premium;
    lead.policy_issue_date = input.policy_issue_date;
    lead.lost_reason = null;
  } else if (toStage.terminal_outcome === 'lost') {
    if (!input.lost_reason || input.lost_reason.trim().length < 3) {
      throw new Error('Enter a reason for marking this lead as Lost.');
    }
    lead.lost_reason = input.lost_reason.trim();
    lead.policy_confirmed = false;
  } else if (fromStage.is_terminal && !toStage.is_terminal) {
    lead.policy_confirmed = false;
    lead.actual_annual_premium = null;
    lead.policy_issue_date = null;
    lead.lost_reason = null;
  }

  const ts = nowIso();
  lead.stage_id = toStage.id;
  lead.last_activity_at = ts;
  lead.updated_by = session.profile.id;
  lead.updated_at = ts;

  db.lead_stage_history.unshift({
    id: uid('sh'),
    lead_id: lead.id,
    from_stage_id: fromStage.id,
    to_stage_id: toStage.id,
    changed_by: session.profile.id,
    notes: input.notes?.trim() || null,
    reopen_reason: input.reopen_reason?.trim() || null,
    changed_at: ts,
  });

  const activityType: ActivityType =
    toStage.terminal_outcome === 'won'
      ? 'policy_issued'
      : toStage.terminal_outcome === 'lost'
        ? 'lead_marked_lost'
        : fromStage.is_terminal
          ? 'lead_reopened'
          : 'stage_changed';

  db.lead_activities.unshift({
    id: uid('act'),
    lead_id: lead.id,
    activity_type: activityType,
    description: `Stage changed from ${fromStage.name} to ${toStage.name}${input.notes ? ` — ${input.notes.trim()}` : ''}`,
    acting_user_id: session.profile.id,
    metadata: {
      from_stage: fromStage.name,
      to_stage: toStage.name,
      actual_premium: input.actual_annual_premium ?? null,
      lost_reason: input.lost_reason ?? null,
      reopen_reason: input.reopen_reason ?? null,
    },
    created_at: ts,
  });

  db.audit_logs.unshift({
    id: uid('aud'),
    actor_id: session.profile.id,
    actor_role: session.profile.role,
    action: 'stage_transition',
    entity_type: 'lead',
    entity_id: lead.id,
    old_values: { stage: fromStage.name },
    new_values: { stage: toStage.name, actual_premium: lead.actual_annual_premium },
    created_at: ts,
  });

  if (toStage.terminal_outcome === 'won') {
    const agent = db.agents.find((a) => a.id === lead.agent_id);
    if (agent) {
      db.notifications.unshift({
        id: uid('ntf'),
        user_id: agent.profile_id,
        type: 'target_milestone',
        title: 'Policy Issued Confirmed!',
        message: `${lead.customer_name} policy confirmed at ₹${lead.actual_annual_premium?.toLocaleString('en-IN')}.`,
        entity_type: 'lead',
        entity_id: lead.id,
        is_read: false,
        created_at: ts,
      });
    }
  }

  saveDemoSnapshot(db);
  return lead;
}

export async function reassignLead(
  session: AuthSessionUser,
  leadId: string,
  newAgentId: string,
  reason?: string,
): Promise<Lead> {
  assertRole(session, ['master_admin', 'do']);
  const sb = getSupabaseClient();
  if (isSupabaseConfigured && sb) {
    const { data, error } = await sb.rpc('reassign_lead', {
      p_lead_id: leadId,
      p_new_agent_id: newAgentId,
      p_reason: reason ?? null,
    });
    if (error) throw new Error(error.message);
    return data as Lead;
  }

  const db = loadDemoSnapshot();
  const lead = db.leads.find((l) => l.id === leadId);
  const newAgent = db.agents.find((a) => a.id === newAgentId && a.is_active);
  if (!lead || !newAgent) throw new Error('Lead or target agent not found.');
  if (session.profile.role === 'do' && (lead.do_id !== session.doRecord?.id || newAgent.do_id !== session.doRecord?.id)) {
    throw new Error('DO can only reassign leads within their own team.');
  }

  const oldAgentId = lead.agent_id;
  const ts = nowIso();
  lead.agent_id = newAgent.id;
  lead.do_id = newAgent.do_id;
  lead.last_activity_at = ts;
  lead.updated_by = session.profile.id;
  lead.updated_at = ts;

  const newProfile = db.profiles.find((p) => p.id === newAgent.profile_id);
  db.lead_activities.unshift({
    id: uid('act'),
    lead_id: lead.id,
    activity_type: 'lead_reassigned',
    description: `Lead reassigned to ${newProfile?.full_name ?? newAgent.agent_code}${reason ? ` — ${reason}` : ''}`,
    acting_user_id: session.profile.id,
    metadata: { from_agent_id: oldAgentId, to_agent_id: newAgent.id },
    created_at: ts,
  });

  db.notifications.unshift({
    id: uid('ntf'),
    user_id: newAgent.profile_id,
    type: 'lead_assigned',
    title: 'Lead Assigned to You',
    message: `${lead.lead_code} (${lead.customer_name}) has been reassigned to you.`,
    entity_type: 'lead',
    entity_id: lead.id,
    is_read: false,
    created_at: ts,
  });

  db.audit_logs.unshift({
    id: uid('aud'),
    actor_id: session.profile.id,
    actor_role: session.profile.role,
    action: 'lead_reassigned',
    entity_type: 'lead',
    entity_id: lead.id,
    old_values: { agent_id: oldAgentId },
    new_values: { agent_id: newAgent.id, do_id: newAgent.do_id },
    created_at: ts,
  });

  saveDemoSnapshot(db);
  return lead;
}

export async function recordActivity(
  session: AuthSessionUser,
  leadId: string,
  activityType: ActivityType,
  description: string,
): Promise<void> {
  assertRole(session, ['master_admin', 'do', 'agent']);
  const ts = nowIso();
  const sb = getSupabaseClient();
  if (isSupabaseConfigured && sb) {
    const { error } = await sb.from('lead_activities').insert({
      lead_id: leadId,
      activity_type: activityType,
      description: description.trim(),
      acting_user_id: session.profile.id,
      metadata: {},
    });
    if (error) throw new Error(error.message);
    await sb.from('leads').update({ last_activity_at: ts, updated_by: session.profile.id }).eq('id', leadId);
    return;
  }

  const db = loadDemoSnapshot();
  const lead = db.leads.find((l) => l.id === leadId);
  if (!lead) throw new Error('Lead not found.');
  lead.last_activity_at = ts;
  lead.updated_at = ts;
  db.lead_activities.unshift({
    id: uid('act'),
    lead_id: leadId,
    activity_type: activityType,
    description: description.trim(),
    acting_user_id: session.profile.id,
    metadata: {},
    created_at: ts,
  });
  saveDemoSnapshot(db);
}

export async function createFollowUp(
  session: AuthSessionUser,
  leadId: string,
  scheduledAt: string,
  notes: string,
): Promise<void> {
  assertRole(session, ['master_admin', 'do', 'agent']);
  const ts = nowIso();
  const sb = getSupabaseClient();
  if (isSupabaseConfigured && sb) {
    const { data: leadRow, error: lErr } = await sb.from('leads').select('agent_id, do_id').eq('id', leadId).single();
    if (lErr || !leadRow) throw new Error('Lead not found.');
    const { error } = await sb.from('follow_ups').insert({
      lead_id: leadId,
      agent_id: leadRow.agent_id,
      do_id: leadRow.do_id,
      scheduled_at: scheduledAt,
      status: 'pending',
      notes: notes.trim() || null,
      created_by: session.profile.id,
    });
    if (error) throw new Error(error.message);
    await sb.from('leads').update({ next_follow_up_at: scheduledAt, updated_by: session.profile.id }).eq('id', leadId);
    return;
  }

  const db = loadDemoSnapshot();
  const lead = db.leads.find((l) => l.id === leadId);
  if (!lead) throw new Error('Lead not found.');
  db.follow_ups.unshift({
    id: uid('fu'),
    lead_id: lead.id,
    agent_id: lead.agent_id,
    do_id: lead.do_id,
    scheduled_at: scheduledAt,
    status: 'pending',
    notes: notes.trim() || null,
    outcome_notes: null,
    completed_at: null,
    created_by: session.profile.id,
    created_at: ts,
    updated_at: ts,
  });
  lead.next_follow_up_at = scheduledAt;
  lead.updated_at = ts;
  saveDemoSnapshot(db);
}

export async function updateFollowUp(
  session: AuthSessionUser,
  followUpId: string,
  patch: { status?: 'pending' | 'completed' | 'cancelled'; scheduled_at?: string; notes?: string; outcome_notes?: string },
): Promise<void> {
  assertRole(session, ['master_admin', 'do', 'agent']);
  const ts = nowIso();
  const sb = getSupabaseClient();
  if (isSupabaseConfigured && sb) {
    const updatePayload: Record<string, unknown> = { ...patch };
    if (patch.status === 'completed') updatePayload.completed_at = ts;
    const { error } = await sb.from('follow_ups').update(updatePayload).eq('id', followUpId);
    if (error) throw new Error(error.message);
    return;
  }

  const db = loadDemoSnapshot();
  const fu = db.follow_ups.find((f) => f.id === followUpId);
  if (!fu) throw new Error('Follow-up not found.');
  if (patch.status) fu.status = patch.status;
  if (patch.scheduled_at) fu.scheduled_at = patch.scheduled_at;
  if (patch.notes !== undefined) fu.notes = patch.notes;
  if (patch.outcome_notes !== undefined) fu.outcome_notes = patch.outcome_notes;
  fu.updated_at = ts;

  const lead = db.leads.find((l) => l.id === fu.lead_id);
  if (patch.status === 'completed') {
    fu.completed_at = ts;
    if (lead) {
      lead.last_activity_at = ts;
      db.lead_activities.unshift({
        id: uid('act'),
        lead_id: lead.id,
        activity_type: 'follow_up_completed',
        description: `Follow-up completed${patch.outcome_notes ? `: ${patch.outcome_notes}` : '.'}`,
        acting_user_id: session.profile.id,
        metadata: {},
        created_at: ts,
      });
    }
  }
  saveDemoSnapshot(db);
}

export async function createMeeting(
  session: AuthSessionUser,
  input: {
    lead_id?: string | null;
    agent_id: string;
    requested_with_role: 'do' | 'master_admin';
    purpose: string;
    description?: string;
    meeting_type: 'in_person' | 'phone' | 'video';
    proposed_at: string;
    notes?: string;
  },
): Promise<void> {
  assertRole(session, ['master_admin', 'do', 'agent']);
  const ts = nowIso();
  const sb = getSupabaseClient();
  if (isSupabaseConfigured && sb) {
    const { data: ag } = await sb.from('agents').select('id, do_id').eq('id', input.agent_id).single();
    if (!ag) throw new Error('Agent not found.');
    const { error } = await sb.from('meetings').insert({
      lead_id: input.lead_id || null,
      agent_id: ag.id,
      do_id: ag.do_id,
      requested_with_role: input.requested_with_role,
      purpose: input.purpose.trim(),
      description: input.description?.trim() || null,
      meeting_type: input.meeting_type,
      proposed_at: input.proposed_at,
      status: 'pending',
      notes: input.notes?.trim() || null,
      created_by: session.profile.id,
      updated_by: session.profile.id,
    });
    if (error) throw new Error(error.message);
    return;
  }

  const db = loadDemoSnapshot();
  const agent = db.agents.find((a) => a.id === input.agent_id);
  if (!agent) throw new Error('Agent not found.');
  const meeting = {
    id: uid('mt'),
    lead_id: input.lead_id || null,
    agent_id: agent.id,
    do_id: agent.do_id,
    requested_with_role: input.requested_with_role,
    requested_with_profile_id:
      input.requested_with_role === 'master_admin'
        ? db.profiles.find((p) => p.role === 'master_admin')?.id ?? null
        : db.development_officers.find((d) => d.id === agent.do_id)?.profile_id ?? null,
    purpose: input.purpose.trim(),
    description: input.description?.trim() || null,
    meeting_type: input.meeting_type,
    proposed_at: input.proposed_at,
    status: 'pending' as MeetingStatus,
    notes: input.notes?.trim() || null,
    decline_reason: null,
    outcome: null,
    created_by: session.profile.id,
    updated_by: session.profile.id,
    created_at: ts,
    updated_at: ts,
  };
  db.meetings.unshift(meeting);

  if (meeting.lead_id) {
    const lead = db.leads.find((l) => l.id === meeting.lead_id);
    if (lead) {
      lead.last_activity_at = ts;
      db.lead_activities.unshift({
        id: uid('act'),
        lead_id: lead.id,
        activity_type: 'meeting_requested',
        description: `Meeting requested: ${meeting.purpose}.`,
        acting_user_id: session.profile.id,
        metadata: { meeting_id: meeting.id },
        created_at: ts,
      });
    }
  }

  if (meeting.requested_with_profile_id) {
    db.notifications.unshift({
      id: uid('ntf'),
      user_id: meeting.requested_with_profile_id,
      type: 'meeting_decision',
      title: 'New Meeting Request',
      message: `${meeting.purpose} (${new Date(meeting.proposed_at).toLocaleDateString('en-IN')}).`,
      entity_type: 'meeting',
      entity_id: meeting.id,
      is_read: false,
      created_at: ts,
    });
  }

  saveDemoSnapshot(db);
}

export async function updateMeetingStatus(
  session: AuthSessionUser,
  meetingId: string,
  patch: {
    status: MeetingStatus;
    proposed_at?: string;
    decline_reason?: string;
    outcome?: string;
    notes?: string;
  },
): Promise<void> {
  assertRole(session, ['master_admin', 'do', 'agent']);
  const ts = nowIso();
  if (session.profile.role === 'agent' && patch.status !== 'cancelled') {
    throw new Error('Only DO or Master Admin can approve, reschedule, decline, or complete meetings.');
  }

  const sb = getSupabaseClient();
  if (isSupabaseConfigured && sb) {
    const { error } = await sb
      .from('meetings')
      .update({
        status: patch.status,
        proposed_at: patch.proposed_at,
        decline_reason: patch.decline_reason ?? null,
        outcome: patch.outcome ?? null,
        notes: patch.notes ?? null,
        updated_by: session.profile.id,
      })
      .eq('id', meetingId);
    if (error) throw new Error(error.message);
    return;
  }

  const db = loadDemoSnapshot();
  const meeting = db.meetings.find((m) => m.id === meetingId);
  if (!meeting) throw new Error('Meeting not found.');
  if (session.profile.role === 'do' && meeting.do_id !== session.doRecord?.id) {
    throw new Error('Permission denied.');
  }

  meeting.status = patch.status;
  if (patch.proposed_at) meeting.proposed_at = patch.proposed_at;
  if (patch.decline_reason !== undefined) meeting.decline_reason = patch.decline_reason;
  if (patch.outcome !== undefined) meeting.outcome = patch.outcome;
  if (patch.notes !== undefined) meeting.notes = patch.notes;
  meeting.updated_by = session.profile.id;
  meeting.updated_at = ts;

  if (patch.status === 'completed' && meeting.lead_id) {
    const lead = db.leads.find((l) => l.id === meeting.lead_id);
    if (lead) {
      lead.last_activity_at = ts;
      db.lead_activities.unshift({
        id: uid('act'),
        lead_id: lead.id,
        activity_type: 'meeting_completed',
        description: `Meeting completed: ${patch.outcome || meeting.purpose}`,
        acting_user_id: session.profile.id,
        metadata: { meeting_id: meeting.id },
        created_at: ts,
      });
    }
  }

  const agent = db.agents.find((a) => a.id === meeting.agent_id);
  if (agent && agent.profile_id !== session.profile.id) {
    db.notifications.unshift({
      id: uid('ntf'),
      user_id: agent.profile_id,
      type: 'meeting_decision',
      title: `Meeting ${patch.status.charAt(0).toUpperCase() + patch.status.slice(1)}`,
      message: `${meeting.purpose}${patch.decline_reason ? ` — Reason: ${patch.decline_reason}` : ''}`,
      entity_type: 'meeting',
      entity_id: meeting.id,
      is_read: false,
      created_at: ts,
    });
  }

  db.audit_logs.unshift({
    id: uid('aud'),
    actor_id: session.profile.id,
    actor_role: session.profile.role,
    action: `meeting_${patch.status}`,
    entity_type: 'meeting',
    entity_id: meeting.id,
    old_values: null,
    new_values: { status: patch.status, outcome: patch.outcome ?? null },
    created_at: ts,
  });

  saveDemoSnapshot(db);
}

export async function upsertMonthlyTarget(
  session: AuthSessionUser,
  input: {
    agent_id: string;
    month: number;
    year: number;
    leads_target: number;
    meetings_target: number;
    policies_target: number;
    premium_target: number;
  },
): Promise<void> {
  assertRole(session, ['master_admin', 'do']);
  const ts = nowIso();
  const sb = getSupabaseClient();
  if (isSupabaseConfigured && sb) {
    const { data: ag } = await sb.from('agents').select('id, do_id').eq('id', input.agent_id).single();
    if (!ag) throw new Error('Agent not found.');
    const { error } = await sb.from('monthly_targets').upsert(
      {
        agent_id: ag.id,
        do_id: ag.do_id,
        month: input.month,
        year: input.year,
        leads_target: Math.max(0, Math.floor(input.leads_target)),
        meetings_target: Math.max(0, Math.floor(input.meetings_target)),
        policies_target: Math.max(0, Math.floor(input.policies_target)),
        premium_target: Math.max(0, Number(input.premium_target)),
        created_by: session.profile.id,
        updated_by: session.profile.id,
      },
      { onConflict: 'agent_id,month,year' },
    );
    if (error) throw new Error(error.message);
    return;
  }

  const db = loadDemoSnapshot();
  const agent = db.agents.find((a) => a.id === input.agent_id);
  if (!agent) throw new Error('Agent not found.');
  if (session.profile.role === 'do' && agent.do_id !== session.doRecord?.id) {
    throw new Error('DO can only manage targets for own team agents.');
  }

  const existing = db.monthly_targets.find(
    (t) => t.agent_id === agent.id && t.month === input.month && t.year === input.year,
  );
  if (existing) {
    const oldVals = {
      leads_target: existing.leads_target,
      meetings_target: existing.meetings_target,
      policies_target: existing.policies_target,
      premium_target: existing.premium_target,
    };
    existing.leads_target = Math.max(0, Math.floor(input.leads_target));
    existing.meetings_target = Math.max(0, Math.floor(input.meetings_target));
    existing.policies_target = Math.max(0, Math.floor(input.policies_target));
    existing.premium_target = Math.max(0, Number(input.premium_target));
    existing.updated_by = session.profile.id;
    existing.updated_at = ts;
    db.audit_logs.unshift({
      id: uid('aud'),
      actor_id: session.profile.id,
      actor_role: session.profile.role,
      action: 'target_updated',
      entity_type: 'monthly_target',
      entity_id: existing.id,
      old_values: oldVals,
      new_values: input,
      created_at: ts,
    });
  } else {
    db.monthly_targets.push({
      id: uid('tg'),
      agent_id: agent.id,
      do_id: agent.do_id,
      month: input.month,
      year: input.year,
      leads_target: Math.max(0, Math.floor(input.leads_target)),
      meetings_target: Math.max(0, Math.floor(input.meetings_target)),
      policies_target: Math.max(0, Math.floor(input.policies_target)),
      premium_target: Math.max(0, Number(input.premium_target)),
      created_by: session.profile.id,
      updated_by: session.profile.id,
      created_at: ts,
      updated_at: ts,
    });
  }

  saveDemoSnapshot(db);
}

export async function markNotificationRead(session: AuthSessionUser, notificationId: string): Promise<void> {
  const sb = getSupabaseClient();
  if (isSupabaseConfigured && sb) {
    await sb.from('notifications').update({ is_read: true }).eq('id', notificationId).eq('user_id', session.profile.id);
    return;
  }
  const db = loadDemoSnapshot();
  const n = db.notifications.find((item) => item.id === notificationId && item.user_id === session.profile.id);
  if (n) {
    n.is_read = true;
    saveDemoSnapshot(db);
  }
}

export async function markAllNotificationsRead(session: AuthSessionUser): Promise<void> {
  const sb = getSupabaseClient();
  if (isSupabaseConfigured && sb) {
    await sb.from('notifications').update({ is_read: true }).eq('user_id', session.profile.id).eq('is_read', false);
    return;
  }
  const db = loadDemoSnapshot();
  db.notifications.forEach((n) => {
    if (n.user_id === session.profile.id) n.is_read = true;
  });
  saveDemoSnapshot(db);
}

export async function createProductOrSource(
  session: AuthSessionUser,
  kind: 'product' | 'source',
  data: { name: string; code: string; category?: string; description?: string },
): Promise<void> {
  assertRole(session, ['master_admin']);
  const ts = nowIso();
  const sb = getSupabaseClient();
  if (isSupabaseConfigured && sb) {
    if (kind === 'product') {
      const { error } = await sb.from('products').insert({
        name: data.name.trim(),
        code: data.code.trim().toUpperCase(),
        category: data.category?.trim() || 'General',
        description: data.description?.trim() || null,
      });
      if (error) throw new Error(error.message);
    } else {
      const { error } = await sb.from('lead_sources').insert({
        name: data.name.trim(),
        code: data.code.trim().toUpperCase(),
        description: data.description?.trim() || null,
      });
      if (error) throw new Error(error.message);
    }
    return;
  }

  const db = loadDemoSnapshot();
  if (kind === 'product') {
    db.products.push({
      id: uid('prod'),
      name: data.name.trim(),
      code: data.code.trim().toUpperCase(),
      category: data.category?.trim() || 'General',
      description: data.description?.trim() || null,
      is_active: true,
      created_at: ts,
      updated_at: ts,
    });
  } else {
    db.lead_sources.push({
      id: uid('src'),
      name: data.name.trim(),
      code: data.code.trim().toUpperCase(),
      description: data.description?.trim() || null,
      is_active: true,
      created_at: ts,
      updated_at: ts,
    });
  }
  db.audit_logs.unshift({
    id: uid('aud'),
    actor_id: session.profile.id,
    actor_role: session.profile.role,
    action: `${kind}_created`,
    entity_type: kind,
    entity_id: null,
    old_values: null,
    new_values: data,
    created_at: ts,
  });
  saveDemoSnapshot(db);
}

export async function toggleUserActive(
  session: AuthSessionUser,
  targetProfileId: string,
  isActive: boolean,
): Promise<void> {
  assertRole(session, ['master_admin', 'do']);
  if (targetProfileId === session.profile.id) {
    throw new Error('You cannot deactivate your own active account.');
  }
  const sb = getSupabaseClient();
  if (isSupabaseConfigured && sb) {
    const { error } = await sb.from('profiles').update({ is_active: isActive }).eq('id', targetProfileId);
    if (error) throw new Error(error.message);
    return;
  }
  const db = loadDemoSnapshot();
  const profile = db.profiles.find((p) => p.id === targetProfileId);
  if (!profile) throw new Error('User not found.');
  if (session.profile.role === 'do') {
    const agent = db.agents.find((a) => a.profile_id === targetProfileId && a.do_id === session.doRecord?.id);
    if (!agent) throw new Error('DO may only manage agents in their own team.');
    agent.is_active = isActive;
  } else {
    const doRec = db.development_officers.find((d) => d.profile_id === targetProfileId);
    if (doRec) doRec.is_active = isActive;
    const agRec = db.agents.find((a) => a.profile_id === targetProfileId);
    if (agRec) agRec.is_active = isActive;
  }
  profile.is_active = isActive;
  profile.updated_at = nowIso();
  db.audit_logs.unshift({
    id: uid('aud'),
    actor_id: session.profile.id,
    actor_role: session.profile.role,
    action: isActive ? 'user_activated' : 'user_deactivated',
    entity_type: 'profile',
    entity_id: profile.id,
    old_values: { is_active: !isActive },
    new_values: { is_active: isActive },
    created_at: nowIso(),
  });
  saveDemoSnapshot(db);
}

export async function createDemoDO(
  session: AuthSessionUser,
  input: { full_name: string; email: string; phone: string; employee_code: string; branch: string; region: string },
): Promise<void> {
  assertRole(session, ['master_admin']);
  if (isSupabaseConfigured) {
    throw new Error('In live Supabase mode, create Auth users via the Supabase Admin Edge Function or Dashboard.');
  }
  const db = loadDemoSnapshot();
  if (db.profiles.some((p) => p.email.toLowerCase() === input.email.trim().toLowerCase())) {
    throw new Error('An account with this email already exists.');
  }
  const ts = nowIso();
  const profileId = uid('p-do');
  db.profiles.push({
    id: profileId,
    email: input.email.trim().toLowerCase(),
    full_name: input.full_name.trim(),
    phone: normalizeMobile(input.phone) || null,
    role: 'do',
    is_active: true,
    avatar_url: null,
    created_at: ts,
    updated_at: ts,
  });
  db.development_officers.push({
    id: uid('do'),
    profile_id: profileId,
    employee_code: input.employee_code.trim().toUpperCase(),
    branch: input.branch.trim(),
    region: input.region.trim(),
    is_active: true,
    created_at: ts,
    updated_at: ts,
  });
  saveDemoSnapshot(db);
}

export async function createDemoAgent(
  session: AuthSessionUser,
  input: { full_name: string; email: string; phone: string; agent_code: string; territory: string; do_id: string },
): Promise<void> {
  assertRole(session, ['master_admin', 'do']);
  if (isSupabaseConfigured) {
    throw new Error('In live Supabase mode, create Auth users via the Supabase Admin Edge Function or Dashboard.');
  }
  const db = loadDemoSnapshot();
  if (session.profile.role === 'do' && input.do_id !== session.doRecord?.id) {
    throw new Error('DO can only add agents to their own team.');
  }
  if (db.profiles.some((p) => p.email.toLowerCase() === input.email.trim().toLowerCase())) {
    throw new Error('An account with this email already exists.');
  }
  const ts = nowIso();
  const profileId = uid('p-ag');
  db.profiles.push({
    id: profileId,
    email: input.email.trim().toLowerCase(),
    full_name: input.full_name.trim(),
    phone: normalizeMobile(input.phone) || null,
    role: 'agent',
    is_active: true,
    avatar_url: null,
    created_at: ts,
    updated_at: ts,
  });
  db.agents.push({
    id: uid('ag'),
    profile_id: profileId,
    do_id: input.do_id,
    agent_code: input.agent_code.trim().toUpperCase(),
    territory: input.territory.trim(),
    is_active: true,
    created_at: ts,
    updated_at: ts,
  });
  saveDemoSnapshot(db);
}

export async function updateOwnProfile(
  session: AuthSessionUser,
  patch: { full_name: string; phone: string },
): Promise<void> {
  const sb = getSupabaseClient();
  if (isSupabaseConfigured && sb) {
    const { error } = await sb
      .from('profiles')
      .update({ full_name: patch.full_name.trim(), phone: patch.phone.trim() || null })
      .eq('id', session.profile.id);
    if (error) throw new Error(error.message);
    return;
  }
  const db = loadDemoSnapshot();
  const profile = db.profiles.find((p) => p.id === session.profile.id);
  if (profile) {
    profile.full_name = patch.full_name.trim();
    profile.phone = normalizeMobile(patch.phone) || null;
    profile.updated_at = nowIso();
    saveDemoSnapshot(db);
  }
}

export async function toggleCatalogActive(
  session: AuthSessionUser,
  kind: 'product' | 'source',
  id: string,
  isActive: boolean,
): Promise<void> {
  assertRole(session, ['master_admin']);
  const sb = getSupabaseClient();
  if (isSupabaseConfigured && sb) {
    const table = kind === 'product' ? 'products' : 'lead_sources';
    const { error } = await sb.from(table).update({ is_active: isActive }).eq('id', id);
    if (error) throw new Error(error.message);
    return;
  }
  const db = loadDemoSnapshot();
  const list = kind === 'product' ? db.products : db.lead_sources;
  const item = list.find((i) => i.id === id);
  if (item) {
    item.is_active = isActive;
    item.updated_at = nowIso();
    saveDemoSnapshot(db);
  }
}
