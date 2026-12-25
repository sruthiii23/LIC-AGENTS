import type {
  Agent,
  AuthSessionUser,
  DevelopmentOfficer,
  FollowUp,
  Lead,
  Meeting,
  MonthlyTarget,
  UserRole,
} from '../types/domain';

export function getRoleLabel(role: UserRole): string {
  switch (role) {
    case 'master_admin':
      return 'Master Admin';
    case 'do':
      return 'Development Officer';
    case 'agent':
      return 'Agent';
  }
}

export function canAccessLead(session: AuthSessionUser, lead: Lead): boolean {
  if (!session.profile.is_active) return false;
  if (session.profile.role === 'master_admin') return true;
  if (session.profile.role === 'do') {
    return Boolean(session.doRecord && lead.do_id === session.doRecord.id);
  }
  return Boolean(session.agentRecord && lead.agent_id === session.agentRecord.id);
}

export function canAccessAgent(session: AuthSessionUser, agent: Agent): boolean {
  if (!session.profile.is_active) return false;
  if (session.profile.role === 'master_admin') return true;
  if (session.profile.role === 'do') {
    return Boolean(session.doRecord && agent.do_id === session.doRecord.id);
  }
  return Boolean(session.agentRecord && agent.id === session.agentRecord.id);
}

export function canAccessDO(session: AuthSessionUser, doRec: DevelopmentOfficer): boolean {
  if (!session.profile.is_active) return false;
  if (session.profile.role === 'master_admin') return true;
  if (session.profile.role === 'do') {
    return Boolean(session.doRecord && doRec.id === session.doRecord.id);
  }
  return Boolean(session.agentRecord && doRec.id === session.agentRecord.do_id);
}

export function canAccessFollowUp(session: AuthSessionUser, f: FollowUp): boolean {
  if (!session.profile.is_active) return false;
  if (session.profile.role === 'master_admin') return true;
  if (session.profile.role === 'do') {
    return Boolean(session.doRecord && f.do_id === session.doRecord.id);
  }
  return Boolean(session.agentRecord && f.agent_id === session.agentRecord.id);
}

export function canAccessMeeting(session: AuthSessionUser, m: Meeting): boolean {
  if (!session.profile.is_active) return false;
  if (session.profile.role === 'master_admin') return true;
  if (session.profile.role === 'do') {
    return Boolean(session.doRecord && m.do_id === session.doRecord.id);
  }
  return Boolean(session.agentRecord && m.agent_id === session.agentRecord.id);
}

export function canAccessTarget(session: AuthSessionUser, t: MonthlyTarget): boolean {
  if (!session.profile.is_active) return false;
  if (session.profile.role === 'master_admin') return true;
  if (session.profile.role === 'do') {
    return Boolean(session.doRecord && t.do_id === session.doRecord.id);
  }
  return Boolean(session.agentRecord && t.agent_id === session.agentRecord.id);
}

export function canManageCatalog(role: UserRole): boolean {
  return role === 'master_admin';
}

export function canManageDOs(role: UserRole): boolean {
  return role === 'master_admin';
}

export function canManageAgents(role: UserRole): boolean {
  return role === 'master_admin' || role === 'do';
}

export function canReassignLeads(role: UserRole): boolean {
  return role === 'master_admin' || role === 'do';
}

export function canIssueOrReopen(role: UserRole): boolean {
  return role === 'master_admin' || role === 'do';
}

export function canManageTargets(role: UserRole): boolean {
  return role === 'master_admin' || role === 'do';
}

export function canDecideMeetings(role: UserRole): boolean {
  return role === 'master_admin' || role === 'do';
}

export function canViewAuditLogs(role: UserRole): boolean {
  return role === 'master_admin';
}
