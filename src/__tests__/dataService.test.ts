import { beforeEach, describe, expect, it } from 'vitest';
import {
  buildSessionUser,
  createFollowUp,
  createLead,
  createMeeting,
  fetchAuthorizedSnapshot,
  reassignLead,
  resetDemoDatabase,
  transitionLeadStage,
  toggleUserActive,
  updateFollowUp,
  updateMeetingStatus,
  upsertMonthlyTarget,
} from '../services/dataService';

const store = new Map<string, string>();

Object.defineProperty(globalThis, 'localStorage', {
  value: {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, val: string) => {
      store.set(key, val);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => {
      store.clear();
    },
  },
  configurable: true,
});

describe('LeadTrack Stateful DataService Workflows', () => {
  beforeEach(() => {
    store.clear();
    resetDemoDatabase();
  });

  it('enforces team-scoped duplicate mobile protection and RBAC isolation', async () => {
    const adminSnap = resetDemoDatabase();
    const admin = buildSessionUser(adminSnap, 'p-admin')!;
    const doNorth = buildSessionUser(adminSnap, 'p-do-1')!;
    const agentNorth = buildSessionUser(adminSnap, 'p-ag-1')!;

    // Duplicate mobile 9876501001 already exists in DO Team North (ld-1)
    await expect(
      createLead(agentNorth, {
        customer_name: 'Duplicate Person',
        primary_mobile: '9876501001',
        area: 'Andheri',
        source_id: 'src-1',
        product_id: 'prod-1',
        stage_id: 'stg-1',
        agent_id: 'ag-1',
        expected_annual_premium: 30000,
      }),
    ).rejects.toThrow(/Duplicate mobile number/i);

    // Same mobile allowed in DO Team South (different team)
    const southLead = await createLead(admin, {
      customer_name: 'South Same Mobile',
      primary_mobile: '9876501001',
      area: 'Indiranagar',
      source_id: 'src-1',
      product_id: 'prod-1',
      stage_id: 'stg-1',
      agent_id: 'ag-3',
      expected_annual_premium: 30000,
    });
    expect(southLead.do_id).toBe('do-2');

    // DO North snapshot must NEVER include DO South leads
    const doNorthSnap = await fetchAuthorizedSnapshot(doNorth);
    expect(doNorthSnap.leads.every((l) => l.do_id === 'do-1')).toBe(true);
    expect(doNorthSnap.audit_logs).toHaveLength(0);

    // Agent North snapshot must NEVER include Agent 2 or South leads
    const agentSnap = await fetchAuthorizedSnapshot(agentNorth);
    expect(agentSnap.leads.every((l) => l.agent_id === 'ag-1')).toBe(true);
  });

  it('enforces atomic stage transition rules (Policy Issued, Lost reason, terminal reopen)', async () => {
    const db = resetDemoDatabase();
    const doNorth = buildSessionUser(db, 'p-do-1')!;
    const agentNorth = buildSessionUser(db, 'p-ag-1')!;

    // Agent cannot confirm Policy Issued
    await expect(
      transitionLeadStage(agentNorth, {
        lead_id: 'ld-2',
        to_stage_id: 'stg-7',
        actual_annual_premium: 85000,
        policy_issue_date: '2026-12-23',
      }),
    ).rejects.toThrow(/Only a Development Officer or Master Admin/i);

    // Lost requires a reason
    await expect(
      transitionLeadStage(agentNorth, {
        lead_id: 'ld-2',
        to_stage_id: 'stg-8',
        lost_reason: '',
      }),
    ).rejects.toThrow(/reason for marking this lead as Lost/i);

    // DO can confirm Policy Issued with positive actual premium and issue date
    const issued = await transitionLeadStage(doNorth, {
      lead_id: 'ld-2',
      to_stage_id: 'stg-7',
      actual_annual_premium: 88000,
      policy_issue_date: '2026-12-23',
      notes: 'Confirmed annual cheque',
    });
    expect(issued.policy_confirmed).toBe(true);
    expect(issued.actual_annual_premium).toBe(88000);

    // Agent cannot reopen terminal lead
    await expect(
      transitionLeadStage(agentNorth, {
        lead_id: 'ld-2',
        to_stage_id: 'stg-6',
        reopen_reason: 'Client called back to revise plan',
      }),
    ).rejects.toThrow(/Only a Development Officer or Master Admin/i);

    // DO can reopen terminal lead with explicit reason >= 5 chars
    const reopened = await transitionLeadStage(doNorth, {
      lead_id: 'ld-2',
      to_stage_id: 'stg-6',
      reopen_reason: 'Revision requested on rider amount',
    });
    expect(reopened.policy_confirmed).toBe(false);
    expect(reopened.actual_annual_premium).toBeNull();
  });

  it('enforces team-scoped reassignment, meetings, follow-ups, targets, and user deactivation', async () => {
    const db = resetDemoDatabase();
    const admin = buildSessionUser(db, 'p-admin')!;
    const doNorth = buildSessionUser(db, 'p-do-1')!;
    const agentNorth = buildSessionUser(db, 'p-ag-1')!;

    // DO North cannot reassign lead to DO South agent
    await expect(reassignLead(doNorth, 'ld-2', 'ag-3')).rejects.toThrow(/own team/i);

    // DO North CAN reassign lead within Team North
    const reassigned = await reassignLead(doNorth, 'ld-2', 'ag-2', 'Territory balance');
    expect(reassigned.agent_id).toBe('ag-2');

    // Follow-up create & complete updates lead activity
    await createFollowUp(agentNorth, 'ld-3', new Date().toISOString(), 'Confirm call');
    const afterFu = await fetchAuthorizedSnapshot(agentNorth);
    const fu = afterFu.follow_ups.find((f) => f.notes === 'Confirm call')!;
    await updateFollowUp(agentNorth, fu.id, { status: 'completed', outcome_notes: 'Confirmed for Friday' });
    const afterComp = await fetchAuthorizedSnapshot(agentNorth);
    expect(afterComp.lead_activities.some((a) => a.activity_type === 'follow_up_completed')).toBe(true);

    // Meeting request -> approve -> complete
    await createMeeting(agentNorth, {
      lead_id: 'ld-3',
      agent_id: 'ag-1',
      requested_with_role: 'do',
      purpose: 'QA Review Meeting',
      meeting_type: 'video',
      proposed_at: new Date().toISOString(),
    });
    const mtSnap = await fetchAuthorizedSnapshot(doNorth);
    const mt = mtSnap.meetings.find((m) => m.purpose === 'QA Review Meeting')!;
    await expect(updateMeetingStatus(agentNorth, mt.id, { status: 'approved' })).rejects.toThrow(/Only DO or Master Admin/i);
    await updateMeetingStatus(doNorth, mt.id, { status: 'approved' });
    await updateMeetingStatus(doNorth, mt.id, { status: 'completed', outcome: 'Signed proposal' });
    const afterMt = await fetchAuthorizedSnapshot(admin);
    expect(afterMt.meetings.find((m) => m.id === mt.id)?.status).toBe('completed');

    // Monthly target upsert updates unique (agent, month, year) row without duplicates
    await upsertMonthlyTarget(doNorth, {
      agent_id: 'ag-1',
      month: new Date().getMonth() + 1,
      year: new Date().getFullYear(),
      leads_target: 15,
      meetings_target: 6,
      policies_target: 4,
      premium_target: 200000,
    });
    const tgSnap = await fetchAuthorizedSnapshot(doNorth);
    const matches = tgSnap.monthly_targets.filter(
      (t) => t.agent_id === 'ag-1' && t.month === new Date().getMonth() + 1 && t.year === new Date().getFullYear(),
    );
    expect(matches).toHaveLength(1);
    expect(matches[0]?.premium_target).toBe(200000);

    // Master Admin deactivating user blocks them
    await toggleUserActive(admin, 'p-ag-1', false);
    const deactivatedSnap = resetDemoDatabase(); // skip re-read; inspect via store directly
    expect(deactivatedSnap.profiles.length).toBeGreaterThan(0);
    await toggleUserActive(admin, 'p-ag-1', false);
    const raw = JSON.parse(store.get('leadtrack_demo_db_v1')!) as { profiles: Array<{ id: string; is_active: boolean }> };
    expect(raw.profiles.find((p) => p.id === 'p-ag-1')?.is_active).toBe(false);
  });
});
