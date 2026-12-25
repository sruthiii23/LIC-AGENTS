import { describe, expect, it } from 'vitest';
import { createDemoSnapshot } from '../services/demoSeed';
import { buildCsv, escapeCsvCell } from '../utils/csv';
import { computeLeadPriority, getFollowUpCategory, isStaleLead } from '../utils/leadRules';
import { calculateAchievementPct, calculateConversionRate, calculateRemaining } from '../utils/metrics';
import { canAccessLead, canIssueOrReopen, canManageCatalog, canReassignLeads } from '../utils/rbac';
import { validateLeadForm, validateLoginForm, validateTargetValues } from '../utils/validation';

describe('LeadTrack Validation Rules', () => {
  it('accepts valid lead inputs', () => {
    const res = validateLeadForm({
      customer_name: 'Rahul Nair',
      primary_mobile: '9876543210',
      email: 'rahul@example.com',
      area: 'Powai',
      source_id: 'src-1',
      product_id: 'prod-1',
      stage_id: 'stg-1',
      agent_id: 'ag-1',
      expected_annual_premium: '45000',
    });
    expect(res.valid).toBe(true);
    expect(Object.keys(res.errors)).toHaveLength(0);
  });

  it('rejects empty name, invalid mobile, bad email, negative premium', () => {
    const res = validateLeadForm({
      customer_name: ' ',
      primary_mobile: '12345',
      email: 'not-an-email',
      area: '',
      source_id: '',
      product_id: '',
      stage_id: '',
      agent_id: '',
      expected_annual_premium: '-500',
    });
    expect(res.valid).toBe(false);
    expect(res.errors.customer_name).toBeDefined();
    expect(res.errors.primary_mobile).toBeDefined();
    expect(res.errors.email).toBeDefined();
    expect(res.errors.expected_annual_premium).toBeDefined();
  });

  it('validates login and target inputs', () => {
    expect(validateLoginForm('bad', '123').valid).toBe(false);
    expect(validateLoginForm('admin@leadtrack.demo', 'LeadTrack@123').valid).toBe(true);
    expect(validateTargetValues({ leads_target: -1, meetings_target: 0, policies_target: 0, premium_target: 0 }).valid).toBe(false);
    expect(validateTargetValues({ leads_target: 5, meetings_target: 2, policies_target: 1, premium_target: 50000 }).valid).toBe(true);
  });
});

describe('LeadTrack Metrics & Zero-Target Safety', () => {
  it('handles zero targets without NaN or Infinity', () => {
    expect(calculateAchievementPct(50000, 0)).toBe(0);
    expect(calculateAchievementPct(0, 0)).toBe(0);
    expect(Number.isFinite(calculateAchievementPct(10, 0))).toBe(true);
    expect(calculateConversionRate(2, 0)).toBe(0);
    expect(calculateRemaining(30, 20)).toBe(0);
    expect(calculateRemaining(30, 50)).toBe(20);
  });

  it('computes accurate achievement and conversion percentages', () => {
    expect(calculateAchievementPct(75000, 150000)).toBe(50);
    expect(calculateConversionRate(3, 12)).toBe(25);
  });
});

describe('LeadTrack CSV Security & RFC-4180 Escaping', () => {
  it('escapes commas, quotes, and neutralizes formula injection', () => {
    expect(escapeCsvCell('Hello, "World"')).toBe('"Hello, ""World"""');
    expect(escapeCsvCell('=SUM(A1:A2)')).toBe("'=SUM(A1:A2)");
    const csv = buildCsv(['Name', 'Amount'], [['A, B', 100]]);
    expect(csv).toContain('"A, B",100');
  });
});

describe('LeadTrack Stale Lead & Smart Priority Rules', () => {
  it('flags active leads inactive >=14 days as stale, never terminal leads', () => {
    const db = createDemoSnapshot();
    const stageMap = new Map(db.lead_stages.map((s) => [s.id, s]));
    const staleLead = db.leads.find((l) => l.id === 'ld-4')!; // Contacted, 19d inactive
    const issuedLead = db.leads.find((l) => l.id === 'ld-13')!; // Policy Issued, 35d inactive
    const lostLead = db.leads.find((l) => l.id === 'ld-8')!; // Lost, 21d inactive

    expect(isStaleLead(staleLead, stageMap.get(staleLead.stage_id))).toBe(true);
    expect(isStaleLead(issuedLead, stageMap.get(issuedLead.stage_id))).toBe(false);
    expect(isStaleLead(lostLead, stageMap.get(lostLead.stage_id))).toBe(false);
  });

  it('classifies overdue follow-up lead as High priority with transparent reason', () => {
    const db = createDemoSnapshot();
    const stageMap = new Map(db.lead_stages.map((s) => [s.id, s]));
    const lead = db.leads.find((l) => l.id === 'ld-4')!;
    const priority = computeLeadPriority(lead, stageMap.get(lead.stage_id), db.follow_ups, db.meetings);
    expect(priority.level).toBe('High');
    expect(priority.reasons.length).toBeGreaterThan(0);
  });

  it('categorizes follow-ups accurately', () => {
    const db = createDemoSnapshot();
    const overdue = db.follow_ups.find((f) => f.id === 'fu-3')!;
    const today = db.follow_ups.find((f) => f.id === 'fu-1')!;
    const completed = db.follow_ups.find((f) => f.id === 'fu-7')!;
    expect(getFollowUpCategory(overdue)).toBe('overdue');
    expect(getFollowUpCategory(today)).toBe('today');
    expect(getFollowUpCategory(completed)).toBe('completed');
  });
});

describe('LeadTrack Role Isolation (RBAC)', () => {
  it('enforces Master Admin, DO team, and Agent isolation strictly', () => {
    const db = createDemoSnapshot();
    const admin = {
      profile: db.profiles.find((p) => p.id === 'p-admin')!,
      doRecord: null,
      agentRecord: null,
    };
    const doNorth = {
      profile: db.profiles.find((p) => p.id === 'p-do-1')!,
      doRecord: db.development_officers.find((d) => d.id === 'do-1')!,
      agentRecord: null,
    };
    const agentNorth = {
      profile: db.profiles.find((p) => p.id === 'p-ag-1')!,
      doRecord: null,
      agentRecord: db.agents.find((a) => a.id === 'ag-1')!,
    };

    const northLeadAg1 = db.leads.find((l) => l.id === 'ld-1')!;
    const northLeadAg2 = db.leads.find((l) => l.id === 'ld-5')!;
    const southLeadAg3 = db.leads.find((l) => l.id === 'ld-9')!;

    expect(canAccessLead(admin, southLeadAg3)).toBe(true);
    expect(canAccessLead(doNorth, northLeadAg1)).toBe(true);
    expect(canAccessLead(doNorth, northLeadAg2)).toBe(true);
    expect(canAccessLead(doNorth, southLeadAg3)).toBe(false);

    expect(canAccessLead(agentNorth, northLeadAg1)).toBe(true);
    expect(canAccessLead(agentNorth, northLeadAg2)).toBe(false);
    expect(canAccessLead(agentNorth, southLeadAg3)).toBe(false);

    expect(canManageCatalog('master_admin')).toBe(true);
    expect(canManageCatalog('do')).toBe(false);
    expect(canIssueOrReopen('agent')).toBe(false);
    expect(canIssueOrReopen('do')).toBe(true);
    expect(canReassignLeads('agent')).toBe(false);
    expect(canReassignLeads('do')).toBe(true);
  });
});
