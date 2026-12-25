export type UserRole = 'master_admin' | 'do' | 'agent';

export type ActivityType =
  | 'lead_created'
  | 'lead_updated'
  | 'call_recorded'
  | 'customer_contacted'
  | 'visit_recorded'
  | 'meeting_requested'
  | 'meeting_completed'
  | 'stage_changed'
  | 'follow_up_completed'
  | 'lead_reassigned'
  | 'policy_issued'
  | 'lead_marked_lost'
  | 'lead_reopened';

export type FollowUpStatus = 'pending' | 'completed' | 'cancelled';

export type MeetingStatus =
  | 'pending'
  | 'approved'
  | 'rescheduled'
  | 'completed'
  | 'declined'
  | 'cancelled';

export type MeetingType = 'in_person' | 'phone' | 'video';

export type NotificationType =
  | 'lead_assigned'
  | 'meeting_decision'
  | 'follow_up_upcoming'
  | 'follow_up_overdue'
  | 'target_milestone'
  | 'system';

export type PriorityLevel = 'High' | 'Medium' | 'Low';

export interface Profile {
  id: string;
  email: string;
  full_name: string;
  phone: string | null;
  role: UserRole;
  is_active: boolean;
  avatar_url: string | null;
  created_at: string;
  updated_at: string;
}

export interface DevelopmentOfficer {
  id: string;
  profile_id: string;
  employee_code: string;
  branch: string;
  region: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Agent {
  id: string;
  profile_id: string;
  do_id: string;
  agent_code: string;
  territory: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Product {
  id: string;
  name: string;
  code: string;
  category: string;
  description: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface LeadSource {
  id: string;
  name: string;
  code: string;
  description: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface LeadStage {
  id: string;
  name: string;
  code: string;
  sort_order: number;
  is_terminal: boolean;
  terminal_outcome: 'won' | 'lost' | null;
  color: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Lead {
  id: string;
  lead_code: string;
  customer_name: string;
  primary_mobile: string;
  alt_mobile: string | null;
  email: string | null;
  area: string;
  occupation: string | null;
  source_id: string;
  product_id: string;
  stage_id: string;
  do_id: string;
  agent_id: string;
  expected_annual_premium: number;
  actual_annual_premium: number | null;
  policy_confirmed: boolean;
  policy_issue_date: string | null;
  lost_reason: string | null;
  notes: string | null;
  next_follow_up_at: string | null;
  last_activity_at: string;
  is_archived: boolean;
  created_by: string;
  updated_by: string;
  created_at: string;
  updated_at: string;
}

export interface LeadStageHistory {
  id: string;
  lead_id: string;
  from_stage_id: string | null;
  to_stage_id: string;
  changed_by: string;
  notes: string | null;
  reopen_reason: string | null;
  changed_at: string;
}

export interface LeadActivity {
  id: string;
  lead_id: string;
  activity_type: ActivityType;
  description: string;
  acting_user_id: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface FollowUp {
  id: string;
  lead_id: string;
  agent_id: string;
  do_id: string;
  scheduled_at: string;
  status: FollowUpStatus;
  notes: string | null;
  outcome_notes: string | null;
  completed_at: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface Meeting {
  id: string;
  lead_id: string | null;
  agent_id: string;
  do_id: string;
  requested_with_role: 'do' | 'master_admin';
  requested_with_profile_id: string | null;
  purpose: string;
  description: string | null;
  meeting_type: MeetingType;
  proposed_at: string;
  status: MeetingStatus;
  notes: string | null;
  decline_reason: string | null;
  outcome: string | null;
  created_by: string;
  updated_by: string;
  created_at: string;
  updated_at: string;
}

export interface MonthlyTarget {
  id: string;
  agent_id: string;
  do_id: string;
  month: number;
  year: number;
  leads_target: number;
  meetings_target: number;
  policies_target: number;
  premium_target: number;
  created_by: string;
  updated_by: string;
  created_at: string;
  updated_at: string;
}

export interface AuditLog {
  id: string;
  actor_id: string;
  actor_role: UserRole;
  action: string;
  entity_type: string;
  entity_id: string | null;
  old_values: Record<string, unknown> | null;
  new_values: Record<string, unknown> | null;
  created_at: string;
}

export interface NotificationItem {
  id: string;
  user_id: string;
  type: NotificationType;
  title: string;
  message: string;
  entity_type: string | null;
  entity_id: string | null;
  is_read: boolean;
  created_at: string;
}

export interface AppSnapshot {
  profiles: Profile[];
  development_officers: DevelopmentOfficer[];
  agents: Agent[];
  products: Product[];
  lead_sources: LeadSource[];
  lead_stages: LeadStage[];
  leads: Lead[];
  lead_stage_history: LeadStageHistory[];
  lead_activities: LeadActivity[];
  follow_ups: FollowUp[];
  meetings: Meeting[];
  monthly_targets: MonthlyTarget[];
  audit_logs: AuditLog[];
  notifications: NotificationItem[];
}

export interface AuthSessionUser {
  profile: Profile;
  doRecord: DevelopmentOfficer | null;
  agentRecord: Agent | null;
}

export interface LeadPriorityResult {
  level: PriorityLevel;
  reasons: string[];
}

export interface LeadInput {
  customer_name: string;
  primary_mobile: string;
  alt_mobile?: string;
  email?: string;
  area: string;
  occupation?: string;
  source_id: string;
  product_id: string;
  stage_id: string;
  agent_id: string;
  expected_annual_premium: number;
  notes?: string;
  next_follow_up_at?: string;
}

export interface StageTransitionInput {
  lead_id: string;
  to_stage_id: string;
  notes?: string;
  actual_annual_premium?: number;
  policy_issue_date?: string;
  lost_reason?: string;
  reopen_reason?: string;
}

export interface OfflineQueueItem {
  id: string;
  kind: 'create_activity' | 'complete_follow_up';
  payload: Record<string, unknown>;
  createdAt: string;
  idempotencyKey: string;
}
