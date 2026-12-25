import type { FollowUp, Lead, LeadPriorityResult, LeadStage, Meeting } from '../types/domain';

export const STALE_THRESHOLD_DAYS = 14;

export function daysSince(isoDate: string, now: Date = new Date()): number {
  const diffMs = now.getTime() - new Date(isoDate).getTime();
  return Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24)));
}

export function isTerminalStage(stage: LeadStage | undefined): boolean {
  return Boolean(stage?.is_terminal);
}

/**
 * Stale lead rule:
 * A lead with no qualifying activity for 14 days is stale.
 * Terminal leads (Policy Issued or Lost) and archived leads are never active stale leads.
 */
export function isStaleLead(
  lead: Lead,
  stage: LeadStage | undefined,
  now: Date = new Date(),
): boolean {
  if (lead.is_archived || isTerminalStage(stage)) {
    return false;
  }
  return daysSince(lead.last_activity_at, now) >= STALE_THRESHOLD_DAYS;
}

export function getFollowUpCategory(
  followUp: FollowUp,
  now: Date = new Date(),
): 'today' | 'upcoming' | 'overdue' | 'completed' | 'cancelled' {
  if (followUp.status === 'completed') return 'completed';
  if (followUp.status === 'cancelled') return 'cancelled';

  const scheduled = new Date(followUp.scheduled_at);
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

  if (scheduled < startOfToday) return 'overdue';
  if (scheduled <= endOfToday) return 'today';
  return 'upcoming';
}

/**
 * Transparent rule-based Smart Follow-Up Priority classification (no AI guesses).
 */
export function computeLeadPriority(
  lead: Lead,
  stage: LeadStage | undefined,
  followUps: FollowUp[],
  meetings: Meeting[],
  now: Date = new Date(),
): LeadPriorityResult {
  if (lead.is_archived || isTerminalStage(stage)) {
    return { level: 'Low', reasons: ['Lead is closed/terminal'] };
  }

  const highReasons: string[] = [];
  const mediumReasons: string[] = [];

  const leadFollowUps = followUps.filter((f) => f.lead_id === lead.id && f.status === 'pending');
  const hasOverdue = leadFollowUps.some((f) => getFollowUpCategory(f, now) === 'overdue');
  const hasToday = leadFollowUps.some((f) => getFollowUpCategory(f, now) === 'today');
  const hasSoon = leadFollowUps.some((f) => {
    const diffHours = (new Date(f.scheduled_at).getTime() - now.getTime()) / (1000 * 60 * 60);
    return diffHours >= 0 && diffHours <= 48;
  });

  const leadMeetings = meetings.filter(
    (m) => m.lead_id === lead.id && (m.status === 'pending' || m.status === 'approved' || m.status === 'rescheduled'),
  );
  const inactiveDays = daysSince(lead.last_activity_at, now);

  if (hasOverdue) highReasons.push('Overdue follow-up pending');
  if (leadMeetings.length > 0) highReasons.push('Active meeting scheduled or awaiting approval');
  if (inactiveDays >= STALE_THRESHOLD_DAYS) {
    highReasons.push(`No activity for ${inactiveDays} days (stale threshold: 14d)`);
  }

  if (highReasons.length > 0) {
    return { level: 'High', reasons: highReasons };
  }

  if (hasToday) mediumReasons.push('Follow-up due today');
  if (hasSoon && !hasToday) mediumReasons.push('Follow-up due within 48 hours');
  if (inactiveDays >= 7) mediumReasons.push(`No customer interaction for ${inactiveDays} days`);
  if (stage?.code === 'proposal_submitted') mediumReasons.push('Proposal awaiting decision');

  if (mediumReasons.length > 0) {
    return { level: 'Medium', reasons: mediumReasons };
  }

  return {
    level: 'Low',
    reasons: [inactiveDays <= 2 ? 'Recently contacted' : 'Scheduled for future follow-up'],
  };
}
