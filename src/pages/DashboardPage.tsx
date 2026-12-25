import React, { useMemo } from 'react';
import {
  AlertTriangle,
  Award,
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  IndianRupee,
  Plus,
  Target,
  TrendingUp,
  UserCheck,
  Users,
} from 'lucide-react';
import { useNavigate, useOutletContext } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { EmptyState, ErrorState, LoadingSkeleton } from '../components/ui/Feedback';
import { useAppData } from '../contexts/AppDataContext';
import { useAuth } from '../contexts/AuthContext';
import { getFollowUpCategory, isStaleLead, isTerminalStage } from '../utils/leadRules';
import {
  calculateAchievementPct,
  calculateConversionRate,
  formatCurrency,
  formatDateTime,
  isSameMonthYear,
} from '../utils/metrics';
import { getRoleLabel } from '../utils/rbac';

const PIE_COLORS = ['#1D4ED8', '#0D9488', '#D97706', '#7C3AED', '#0891B2', '#16A34A', '#DC2626'];

export const DashboardPage: React.FC = () => {
  const { session } = useAuth();
  const { data, loading, error, refresh, getAgentName, getDOName, getSourceName } = useAppData();
  const navigate = useNavigate();
  const outlet = useOutletContext<{ openNewLead: () => void; openQuickAction: () => void }>();

  const now = useMemo(() => new Date(), []);
  const curMonth = now.getMonth() + 1;
  const curYear = now.getFullYear();

  const metrics = useMemo(() => {
    if (!data || !session) return null;
    const stagesById = new Map(data.lead_stages.map((s) => [s.id, s]));
    const activeRecords = data.leads.filter((l) => !l.is_archived);
    const activeLeads = activeRecords.filter((l) => !isTerminalStage(stagesById.get(l.stage_id)));
    const issuedLeads = activeRecords.filter((l) => l.policy_confirmed);
    const totalActualPremium = issuedLeads.reduce((sum, l) => sum + (l.actual_annual_premium ?? 0), 0);
    const monthLeads = activeRecords.filter((l) => isSameMonthYear(l.created_at, curMonth, curYear));
    const monthIssued = issuedLeads.filter((l) => isSameMonthYear(l.policy_issue_date, curMonth, curYear));
    const monthPremium = monthIssued.reduce((sum, l) => sum + (l.actual_annual_premium ?? 0), 0);
    const completedMeetings = data.meetings.filter((m) => m.status === 'completed');
    const pendingMeetings = data.meetings.filter((m) => m.status === 'pending');
    const staleLeads = activeRecords.filter((l) => isStaleLead(l, stagesById.get(l.stage_id), now));
    const todayFollowUps = data.follow_ups.filter((f) => getFollowUpCategory(f, now) === 'today');
    const overdueFollowUps = data.follow_ups.filter((f) => getFollowUpCategory(f, now) === 'overdue');

    const monthTargets = data.monthly_targets.filter((t) => t.month === curMonth && t.year === curYear);
    const targetPremiumTotal = monthTargets.reduce((sum, t) => sum + t.premium_target, 0);
    const targetPoliciesTotal = monthTargets.reduce((sum, t) => sum + t.policies_target, 0);
    const targetAchievementPct = calculateAchievementPct(monthPremium, targetPremiumTotal);
    const conversionRate = calculateConversionRate(issuedLeads.length, activeRecords.length);

    const stageData = data.lead_stages.map((stage) => ({
      name: stage.name.length > 12 ? stage.name.slice(0, 12) + '…' : stage.name,
      fullName: stage.name,
      count: activeRecords.filter((l) => l.stage_id === stage.id).length,
      color: stage.color,
    }));

    const sourceData = data.lead_sources
      .map((src) => ({
        name: src.name,
        count: activeRecords.filter((l) => l.source_id === src.id).length,
        issued: issuedLeads.filter((l) => l.source_id === src.id).length,
      }))
      .filter((s) => s.count > 0);

    const agentRanking = data.agents
      .map((ag) => {
        const agLeads = activeRecords.filter((l) => l.agent_id === ag.id);
        const agIssued = agLeads.filter((l) => l.policy_confirmed);
        const agPrem = agIssued.reduce((s, l) => s + (l.actual_annual_premium ?? 0), 0);
        return {
          id: ag.id,
          name: getAgentName(ag.id),
          leads: agLeads.length,
          issued: agIssued.length,
          premium: agPrem,
        };
      })
      .sort((a, b) => b.premium - a.premium || b.issued - a.issued);

    const doPerformance = data.development_officers.map((d) => {
      const doLeads = activeRecords.filter((l) => l.do_id === d.id);
      const doIssued = doLeads.filter((l) => l.policy_confirmed);
      return {
        id: d.id,
        name: getDOName(d.id),
        region: d.region,
        leads: doLeads.length,
        issued: doIssued.length,
        premium: doIssued.reduce((s, l) => s + (l.actual_annual_premium ?? 0), 0),
      };
    });

    const newCount = activeRecords.filter((l) => stagesById.get(l.stage_id)?.code === 'new').length;
    const contactedCount = activeRecords.filter((l) => stagesById.get(l.stage_id)?.code === 'contacted').length;

    const topSource = [...sourceData].sort((a, b) => b.issued - a.issued || b.count - a.count)[0];

    return {
      totalDOs: data.development_officers.length,
      activeDOs: data.development_officers.filter((d) => d.is_active).length,
      totalAgents: data.agents.length,
      activeAgents: data.agents.filter((a) => a.is_active).length,
      totalLeads: activeRecords.length,
      activeLeadsCount: activeLeads.length,
      issuedCount: issuedLeads.length,
      totalActualPremium,
      monthLeadsCount: monthLeads.length,
      monthIssuedCount: monthIssued.length,
      monthPremium,
      completedMeetingsCount: completedMeetings.length,
      pendingMeetings,
      staleLeads,
      todayFollowUps,
      overdueFollowUps,
      targetPremiumTotal,
      targetPoliciesTotal,
      targetAchievementPct,
      conversionRate,
      stageData,
      sourceData,
      agentRanking,
      doPerformance,
      newCount,
      contactedCount,
      topSource,
      recentActivities: data.lead_activities.slice(0, 6),
      upcomingMeetings: data.meetings.filter((m) => m.status === 'approved' || m.status === 'pending' || m.status === 'rescheduled').slice(0, 5),
    };
  }, [curMonth, curYear, data, getAgentName, getDOName, now, session]);

  if (loading && !data) return <LoadingSkeleton />;
  if (error) return <ErrorState message={error} onRetry={() => void refresh()} />;
  if (!session || !metrics) return null;

  const role = session.profile.role;

  return (
    <div className="flex-col gap-4">
      <div className="page-header">
        <div>
          <div className="breadcrumbs">LeadTrack / {getRoleLabel(role)} Dashboard</div>
          <h1>Welcome, {session.profile.full_name.split(' ')[0]}</h1>
          <p className="text-sm text-muted">
            Live database metrics for {now.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}
          </p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <button type="button" className="btn btn-outline btn-sm" onClick={() => outlet.openQuickAction()}>
            Quick Action
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => outlet.openNewLead()}>
            <Plus size={15} /> Add Lead
          </button>
        </div>
      </div>

      {/* Role-Specific KPI Cards */}
      <div className="kpi-grid">
        {role === 'master_admin' && (
          <>
            <KpiCard label="Total DOs (Active)" value={`${metrics.activeDOs} / ${metrics.totalDOs}`} icon={UserCheck} bg="#eff6ff" color="#1d4ed8" />
            <KpiCard label="Agents (Active)" value={`${metrics.activeAgents} / ${metrics.totalAgents}`} icon={Users} bg="#f0fdfa" color="#0d9488" />
            <KpiCard label="Total / Active Leads" value={`${metrics.totalLeads} / ${metrics.activeLeadsCount}`} icon={TrendingUp} bg="#eef2ff" color="#4f46e5" />
            <KpiCard label="Policies Issued" value={String(metrics.issuedCount)} icon={CheckCircle2} bg="#f0fdf4" color="#16a34a" />
            <KpiCard label="Actual Annual Premium" value={formatCurrency(metrics.totalActualPremium)} icon={IndianRupee} bg="#f0fdf4" color="#15803d" />
            <KpiCard label="Monthly Target %" value={`${metrics.targetAchievementPct}%`} icon={Target} bg="#fffbeb" color="#d97706" />
            <KpiCard label="Conversion Rate" value={`${metrics.conversionRate}%`} icon={Award} bg="#f0fdfa" color="#0d9488" />
            <KpiCard label="Stale Leads (14d+)" value={String(metrics.staleLeads.length)} icon={AlertTriangle} bg="#fef2f2" color="#dc2626" />
          </>
        )}
        {role === 'do' && (
          <>
            <KpiCard label="Team Agents" value={`${metrics.activeAgents}`} icon={Users} bg="#f0fdfa" color="#0d9488" />
            <KpiCard label="Team Leads (Active)" value={`${metrics.totalLeads} / ${metrics.activeLeadsCount}`} icon={TrendingUp} bg="#eff6ff" color="#1d4ed8" />
            <KpiCard label="Added This Month" value={String(metrics.monthLeadsCount)} icon={Plus} bg="#eef2ff" color="#4f46e5" />
            <KpiCard label="Completed Meetings" value={String(metrics.completedMeetingsCount)} icon={CalendarDays} bg="#f0f9ff" color="#0284c7" />
            <KpiCard label="Policies Issued" value={String(metrics.issuedCount)} icon={CheckCircle2} bg="#f0fdf4" color="#16a34a" />
            <KpiCard label="Team Actual Premium" value={formatCurrency(metrics.totalActualPremium)} icon={IndianRupee} bg="#f0fdf4" color="#15803d" />
            <KpiCard label="Monthly Target %" value={`${metrics.targetAchievementPct}%`} icon={Target} bg="#fffbeb" color="#d97706" />
            <KpiCard label="Stale Leads (14d+)" value={String(metrics.staleLeads.length)} icon={AlertTriangle} bg="#fef2f2" color="#dc2626" />
          </>
        )}
        {role === 'agent' && (
          <>
            <KpiCard label="My Total Leads" value={String(metrics.totalLeads)} icon={Users} bg="#eff6ff" color="#1d4ed8" />
            <KpiCard label="New / Contacted" value={`${metrics.newCount} / ${metrics.contactedCount}`} icon={TrendingUp} bg="#eef2ff" color="#4f46e5" />
            <KpiCard label="Meetings Completed" value={String(metrics.completedMeetingsCount)} icon={CalendarDays} bg="#f0f9ff" color="#0284c7" />
            <KpiCard label="Policies Issued" value={String(metrics.issuedCount)} icon={CheckCircle2} bg="#f0fdf4" color="#16a34a" />
            <KpiCard label="Actual Premium" value={formatCurrency(metrics.totalActualPremium)} icon={IndianRupee} bg="#f0fdf4" color="#15803d" />
            <KpiCard label="Monthly Target %" value={`${metrics.targetAchievementPct}%`} icon={Target} bg="#fffbeb" color="#d97706" />
            <KpiCard label="Today's Follow-Ups" value={String(metrics.todayFollowUps.length)} icon={CalendarClock} bg="#f0fdfa" color="#0d9488" />
            <KpiCard label="Overdue Follow-Ups" value={String(metrics.overdueFollowUps.length)} icon={AlertTriangle} bg="#fef2f2" color="#dc2626" />
          </>
        )}
      </div>

      {/* Team Performance Insights */}
      <div className="card">
        <div className="card-header">
          <h2>Performance Insights</h2>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => navigate('/reports')}>
            Full Reports
          </button>
        </div>
        <div className="grid-3">
          <div style={{ padding: 12, borderRadius: 12, background: 'var(--color-surface-alt)', border: '1px solid var(--color-border)' }}>
            <div className="text-xs text-muted font-semibold">TOP PERFORMER</div>
            <div className="font-bold mt-2" style={{ color: 'var(--color-primary)' }}>
              {metrics.agentRanking[0]?.name ?? 'No data yet'}
            </div>
            <div className="text-xs text-muted">
              {metrics.agentRanking[0]
                ? `${formatCurrency(metrics.agentRanking[0].premium)} (${metrics.agentRanking[0].issued} issued)`
                : 'Close confirmed policies to rank'}
            </div>
          </div>
          <div style={{ padding: 12, borderRadius: 12, background: 'var(--color-surface-alt)', border: '1px solid var(--color-border)' }}>
            <div className="text-xs text-muted font-semibold">MOST PRODUCTIVE SOURCE</div>
            <div className="font-bold mt-2" style={{ color: 'var(--color-primary)' }}>
              {metrics.topSource?.name ?? getSourceName(undefined)}
            </div>
            <div className="text-xs text-muted">
              {metrics.topSource ? `${metrics.topSource.count} leads · ${metrics.topSource.issued} issued` : 'No leads recorded'}
            </div>
          </div>
          <div style={{ padding: 12, borderRadius: 12, background: 'var(--color-surface-alt)', border: '1px solid var(--color-border)' }}>
            <div className="text-xs text-muted font-semibold">ATTENTION REQUIRED</div>
            <div className="font-bold mt-2" style={{ color: metrics.overdueFollowUps.length > 0 || metrics.staleLeads.length > 0 ? 'var(--color-error-text)' : 'var(--color-success-text)' }}>
              {metrics.overdueFollowUps.length} overdue · {metrics.staleLeads.length} stale
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              style={{ padding: 0, minHeight: 24, marginTop: 2, color: 'var(--color-secondary)' }}
              onClick={() => navigate('/follow-ups')}
            >
              Review Follow-Ups →
            </button>
          </div>
        </div>
      </div>

      {/* Charts */}
      <div className="grid-2">
        <div className="card">
          <div className="card-header">
            <h2>Lead Stage Distribution</h2>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigate('/pipeline')}>
              Open Pipeline
            </button>
          </div>
          {metrics.totalLeads === 0 ? (
            <EmptyState title="No leads yet" description="Create your first lead to visualize pipeline distribution." />
          ) : (
            <div className="chart-box">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={metrics.stageData} margin={{ top: 10, right: 10, left: -18, bottom: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="name" tick={{ fontSize: 10 }} angle={-28} textAnchor="end" interval={0} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="count" radius={[6, 6, 0, 0]}>
                    {metrics.stageData.map((entry, idx) => (
                      <Cell key={idx} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="card">
          <div className="card-header">
            <h2>Lead Source Mix</h2>
          </div>
          {metrics.sourceData.length === 0 ? (
            <EmptyState title="No source data" description="Lead sources appear once leads are added." />
          ) : (
            <div className="chart-box">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={metrics.sourceData}
                    dataKey="count"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    outerRadius={82}
                    innerRadius={44}
                    paddingAngle={2}
                  >
                    {metrics.sourceData.map((_, idx) => (
                      <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Rankings / DO Performance */}
      {role !== 'agent' && (
        <div className="grid-2">
          {role === 'master_admin' && (
            <div className="card">
              <div className="card-header">
                <h2>DO Performance</h2>
              </div>
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Officer</th>
                      <th>Region</th>
                      <th>Leads</th>
                      <th>Issued</th>
                      <th>Actual Prem.</th>
                    </tr>
                  </thead>
                  <tbody>
                    {metrics.doPerformance.map((d) => (
                      <tr key={d.id}>
                        <td className="font-semibold">{d.name}</td>
                        <td className="text-muted">{d.region}</td>
                        <td>{d.leads}</td>
                        <td>{d.issued}</td>
                        <td className="font-semibold tabular-nums">{formatCurrency(d.premium)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="card">
            <div className="card-header">
              <h2>Agent Ranking</h2>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigate('/targets')}>
                Targets
              </button>
            </div>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Agent</th>
                    <th>Leads</th>
                    <th>Issued</th>
                    <th>Actual Prem.</th>
                  </tr>
                </thead>
                <tbody>
                  {metrics.agentRanking.map((a) => (
                    <tr key={a.id}>
                      <td className="font-semibold">{a.name}</td>
                      <td>{a.leads}</td>
                      <td>{a.issued}</td>
                      <td className="font-semibold tabular-nums">{formatCurrency(a.premium)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Meetings & Activity Feed */}
      <div className="grid-2">
        <div className="card">
          <div className="card-header">
            <h2>Upcoming & Pending Meetings</h2>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigate('/meetings')}>
              View All
            </button>
          </div>
          {metrics.upcomingMeetings.length === 0 ? (
            <EmptyState title="No upcoming meetings" description="Meeting requests and approved sessions will appear here." />
          ) : (
            <div className="flex-col gap-2">
              {metrics.upcomingMeetings.map((m) => (
                <div
                  key={m.id}
                  style={{
                    padding: 12,
                    border: '1px solid var(--color-border)',
                    borderRadius: 12,
                    display: 'flex',
                    justifyContent: 'space-between',
                    gap: 8,
                    alignItems: 'center',
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div className="font-semibold text-sm truncate">{m.purpose}</div>
                    <div className="text-xs text-muted">
                      {getAgentName(m.agent_id)} · {formatDateTime(m.proposed_at)}
                    </div>
                  </div>
                  <span className={`badge ${m.status === 'approved' ? 'badge-success' : 'badge-warning'}`}>
                    {m.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card">
          <div className="card-header">
            <h2>Recent Activity</h2>
          </div>
          {metrics.recentActivities.length === 0 ? (
            <EmptyState title="No activity yet" description="Lead calls, visits, and stage transitions appear here." />
          ) : (
            <div className="timeline">
              {metrics.recentActivities.map((act) => (
                <div key={act.id} className="timeline-item">
                  <span className="timeline-dot" />
                  <div className="text-sm font-medium">{act.description}</div>
                  <div className="text-xs text-muted">
                    {formatDateTime(act.created_at)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

interface KpiCardProps {
  label: string;
  value: string;
  icon: React.FC<{ size?: number }>;
  bg: string;
  color: string;
}

const KpiCard: React.FC<KpiCardProps> = ({ label, value, icon: Icon, bg, color }) => (
  <div className="kpi-card">
    <div className="flex items-center justify-between gap-2">
      <span className="text-xs font-semibold text-muted">{label}</span>
      <div className="kpi-icon" style={{ background: bg, color }}>
        <Icon size={18} />
      </div>
    </div>
    <div className="kpi-value">{value}</div>
  </div>
);
