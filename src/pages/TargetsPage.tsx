import React, { useMemo, useState } from 'react';
import { Edit3, Plus } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { EmptyState, ErrorState, LoadingSkeleton } from '../components/ui/Feedback';
import { Modal } from '../components/ui/Modal';
import { useAppData } from '../contexts/AppDataContext';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { upsertMonthlyTarget } from '../services/dataService';
import {
  calculateAchievementPct,
  calculateRemaining,
  formatCurrency,
  getMonthLabel,
  isSameMonthYear,
} from '../utils/metrics';
import { canManageTargets } from '../utils/rbac';
import { validateTargetValues } from '../utils/validation';

export const TargetsPage: React.FC = () => {
  const { session } = useAuth();
  const { data, loading, error, refresh, getAgentName } = useAppData();
  const { showToast } = useToast();

  const now = new Date();
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [year, setYear] = useState(now.getFullYear());

  const [editOpen, setEditOpen] = useState(false);
  const [agentId, setAgentId] = useState('');
  const [leadsTarget, setLeadsTarget] = useState('10');
  const [meetingsTarget, setMeetingsTarget] = useState('4');
  const [policiesTarget, setPoliciesTarget] = useState('3');
  const [premiumTarget, setPremiumTarget] = useState('150000');
  const [saving, setSaving] = useState(false);
  const [formErr, setFormErr] = useState<string | null>(null);

  const canEdit = session ? canManageTargets(session.profile.role) : false;

  const rows = useMemo(() => {
    if (!data) return [];
    return data.agents.map((ag) => {
      const target = data.monthly_targets.find(
        (t) => t.agent_id === ag.id && t.month === month && t.year === year,
      );
      const actualLeads = data.leads.filter(
        (l) => !l.is_archived && l.agent_id === ag.id && isSameMonthYear(l.created_at, month, year),
      ).length;
      const actualMeetings = data.meetings.filter(
        (m) => m.agent_id === ag.id && m.status === 'completed' && isSameMonthYear(m.proposed_at, month, year),
      ).length;
      const issuedInPeriod = data.leads.filter(
        (l) => !l.is_archived && l.agent_id === ag.id && l.policy_confirmed && isSameMonthYear(l.policy_issue_date, month, year),
      );
      const actualPolicies = issuedInPeriod.length;
      const actualPremium = issuedInPeriod.reduce((sum, l) => sum + (l.actual_annual_premium ?? 0), 0);

      return {
        agent: ag,
        name: getAgentName(ag.id),
        leadsTarget: target?.leads_target ?? 0,
        meetingsTarget: target?.meetings_target ?? 0,
        policiesTarget: target?.policies_target ?? 0,
        premiumTarget: target?.premium_target ?? 0,
        actualLeads,
        actualMeetings,
        actualPolicies,
        actualPremium,
      };
    });
  }, [data, getAgentName, month, year]);

  const totals = useMemo(() => {
    return rows.reduce(
      (acc, r) => ({
        leadsT: acc.leadsT + r.leadsTarget,
        leadsA: acc.leadsA + r.actualLeads,
        meetT: acc.meetT + r.meetingsTarget,
        meetA: acc.meetA + r.actualMeetings,
        polT: acc.polT + r.policiesTarget,
        polA: acc.polA + r.actualPolicies,
        premT: acc.premT + r.premiumTarget,
        premA: acc.premA + r.actualPremium,
      }),
      { leadsT: 0, leadsA: 0, meetT: 0, meetA: 0, polT: 0, polA: 0, premT: 0, premA: 0 },
    );
  }, [rows]);

  const openEditor = (row?: (typeof rows)[number]) => {
    setFormErr(null);
    if (row) {
      setAgentId(row.agent.id);
      setLeadsTarget(String(row.leadsTarget));
      setMeetingsTarget(String(row.meetingsTarget));
      setPoliciesTarget(String(row.policiesTarget));
      setPremiumTarget(String(row.premiumTarget));
    } else {
      setAgentId(data?.agents[0]?.id ?? '');
      setLeadsTarget('10');
      setMeetingsTarget('4');
      setPoliciesTarget('3');
      setPremiumTarget('150000');
    }
    setEditOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session || !agentId) return;
    const values = {
      leads_target: Number(leadsTarget),
      meetings_target: Number(meetingsTarget),
      policies_target: Number(policiesTarget),
      premium_target: Number(premiumTarget),
    };
    const check = validateTargetValues(values);
    if (!check.valid) {
      setFormErr(Object.values(check.errors)[0] ?? 'Invalid target values.');
      return;
    }
    setFormErr(null);
    setSaving(true);
    try {
      await upsertMonthlyTarget(session, {
        agent_id: agentId,
        month,
        year,
        ...values,
      });
      await refresh();
      showToast('Monthly target saved', 'success', getMonthLabel(month, year));
      setEditOpen(false);
    } catch (err) {
      setFormErr(err instanceof Error ? err.message : 'Failed to save target.');
    } finally {
      setSaving(false);
    }
  };

  if (loading && !data) return <LoadingSkeleton />;
  if (error) return <ErrorState message={error} onRetry={() => void refresh()} />;
  if (!data || !session) return null;

  const chartData = rows.map((r) => ({
    name: r.name.split(' ')[0],
    Target: r.premiumTarget,
    Actual: r.actualPremium,
  }));

  return (
    <div className="flex-col gap-4">
      <div className="page-header">
        <div>
          <div className="breadcrumbs">LeadTrack / Targets</div>
          <h1>Monthly Targets</h1>
          <p className="text-sm text-muted">
            Actuals use confirmed issued policies and actual annual premium only (zero targets handled safely).
          </p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <select className="select" style={{ width: 120 }} aria-label="Select month" value={month} onChange={(e) => setMonth(Number(e.target.value))}>
            {Array.from({ length: 12 }).map((_, idx) => (
              <option key={idx + 1} value={idx + 1}>
                {new Date(2025, idx, 1).toLocaleDateString('en-IN', { month: 'long' })}
              </option>
            ))}
          </select>
          <select className="select" style={{ width: 96 }} aria-label="Select year" value={year} onChange={(e) => setYear(Number(e.target.value))}>
            {[year - 1, year, year + 1].map((y) => (
              <option key={y} value={y}>{y}</option>
            ))}
          </select>
          {canEdit && (
            <button type="button" className="btn btn-primary" onClick={() => openEditor()}>
              <Plus size={16} /> Set Target
            </button>
          )}
        </div>
      </div>

      {/* Summary Progress Cards */}
      <div className="kpi-grid">
        <TargetMetricCard label="Leads Added" actual={totals.leadsA} target={totals.leadsT} color="#1d4ed8" />
        <TargetMetricCard label="Meetings Held" actual={totals.meetA} target={totals.meetT} color="#0d9488" />
        <TargetMetricCard label="Policies Issued" actual={totals.polA} target={totals.polT} color="#16a34a" />
        <TargetMetricCard label="Actual Premium" actual={totals.premA} target={totals.premT} color="#d97706" isCurrency />
      </div>

      {/* Comparison Chart */}
      <div className="card">
        <h2 className="mb-3">Target vs Actual Premium ({getMonthLabel(month, year)})</h2>
        {chartData.length === 0 ? (
          <EmptyState title="No target rows" description="Assign monthly targets to begin comparing performance." />
        ) : (
          <div className="chart-box">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 10, right: 12, left: 0, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip formatter={(val: number) => formatCurrency(val)} />
                <Legend />
                <Bar dataKey="Target" fill="#94a3b8" radius={[6, 6, 0, 0]} />
                <Bar dataKey="Actual" fill="#0d9488" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* Agent Breakdown */}
      <div className="card">
        <h2 className="mb-3">Agent Breakdown</h2>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Agent</th>
                <th>Leads (A/T)</th>
                <th>Meetings (A/T)</th>
                <th>Policies (A/T)</th>
                <th>Premium (Actual / Target)</th>
                <th>Achievement</th>
                {canEdit && <th className="text-right">Action</th>}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const pct = calculateAchievementPct(r.actualPremium, r.premiumTarget);
                return (
                  <tr key={r.agent.id}>
                    <td className="font-semibold">{r.name}</td>
                    <td className="tabular-nums">{r.actualLeads} / {r.leadsTarget}</td>
                    <td className="tabular-nums">{r.actualMeetings} / {r.meetingsTarget}</td>
                    <td className="tabular-nums">{r.actualPolicies} / {r.policiesTarget}</td>
                    <td className="tabular-nums">
                      <span className="font-semibold">{formatCurrency(r.actualPremium)}</span> / {formatCurrency(r.premiumTarget)}
                    </td>
                    <td>
                      <div className="flex items-center gap-2" style={{ minWidth: 110 }}>
                        <div className="progress-track flex-1">
                          <div
                            className="progress-fill"
                            style={{ width: `${Math.min(100, pct)}%`, background: pct >= 100 ? '#16a34a' : '#0d9488' }}
                          />
                        </div>
                        <span className="text-xs font-semibold tabular-nums">{pct}%</span>
                      </div>
                    </td>
                    {canEdit && (
                      <td className="text-right">
                        <button type="button" className="btn btn-outline btn-sm" onClick={() => openEditor(r)}>
                          <Edit3 size={13} /> Edit
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        title={`Configure Target – ${getMonthLabel(month, year)}`}
        footer={
          <>
            <button type="button" className="btn btn-outline" onClick={() => setEditOpen(false)}>Cancel</button>
            <button type="submit" form="target-form" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving...' : 'Save Target'}
            </button>
          </>
        }
      >
        <form id="target-form" onSubmit={(e) => void handleSave(e)} className="flex-col gap-3">
          {formErr && <div className="error-box">{formErr}</div>}
          <div className="field">
            <label htmlFor="tg-agent">Agent *</label>
            <select id="tg-agent" className="select" value={agentId} onChange={(e) => setAgentId(e.target.value)}>
              {data.agents.map((a) => (
                <option key={a.id} value={a.id}>{getAgentName(a.id)} ({a.agent_code})</option>
              ))}
            </select>
          </div>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="tg-leads">Leads Target</label>
              <input id="tg-leads" type="number" min="0" className="input" value={leadsTarget} onChange={(e) => setLeadsTarget(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="tg-meet">Meetings Target</label>
              <input id="tg-meet" type="number" min="0" className="input" value={meetingsTarget} onChange={(e) => setMeetingsTarget(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="tg-pol">Policies Target</label>
              <input id="tg-pol" type="number" min="0" className="input" value={policiesTarget} onChange={(e) => setPoliciesTarget(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="tg-prem">Actual Premium Target (₹)</label>
              <input id="tg-prem" type="number" min="0" step="1000" className="input" value={premiumTarget} onChange={(e) => setPremiumTarget(e.target.value)} />
            </div>
          </div>
        </form>
      </Modal>
    </div>
  );
};

const TargetMetricCard: React.FC<{
  label: string;
  actual: number;
  target: number;
  color: string;
  isCurrency?: boolean;
}> = ({ label, actual, target, color, isCurrency }) => {
  const pct = calculateAchievementPct(actual, target);
  const rem = calculateRemaining(actual, target);
  return (
    <div className="kpi-card">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-muted">{label}</span>
        <span className="badge badge-teal">{pct}%</span>
      </div>
      <div className="kpi-value">{isCurrency ? formatCurrency(actual) : actual}</div>
      <div className="progress-track">
        <div className="progress-fill" style={{ width: `${Math.min(100, pct)}%`, background: color }} />
      </div>
      <div className="text-xs text-muted">
        Target: {isCurrency ? formatCurrency(target) : target} · Remaining: {isCurrency ? formatCurrency(rem) : rem}
      </div>
    </div>
  );
};
