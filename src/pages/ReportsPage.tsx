import React, { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { EmptyState, ErrorState, LoadingSkeleton } from '../components/ui/Feedback';
import { useAppData } from '../contexts/AppDataContext';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { downloadCsv } from '../utils/csv';
import { calculateConversionRate, formatCurrency, formatShortDate } from '../utils/metrics';

export const ReportsPage: React.FC = () => {
  const { session } = useAuth();
  const { data, loading, error, refresh, getAgentName, getDOName, getProductName, getSourceName, getStageName } = useAppData();
  const { showToast } = useToast();

  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [doFilter, setDoFilter] = useState('all');
  const [agentFilter, setAgentFilter] = useState('all');
  const [stageFilter, setStageFilter] = useState('all');
  const [productFilter, setProductFilter] = useState('all');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [areaFilter, setAreaFilter] = useState('');

  const filteredLeads = useMemo(() => {
    if (!data) return [];
    return data.leads.filter((l) => {
      if (l.is_archived) return false;
      if (startDate && l.created_at.slice(0, 10) < startDate) return false;
      if (endDate && l.created_at.slice(0, 10) > endDate) return false;
      if (doFilter !== 'all' && l.do_id !== doFilter) return false;
      if (agentFilter !== 'all' && l.agent_id !== agentFilter) return false;
      if (stageFilter !== 'all' && l.stage_id !== stageFilter) return false;
      if (productFilter !== 'all' && l.product_id !== productFilter) return false;
      if (sourceFilter !== 'all' && l.source_id !== sourceFilter) return false;
      if (areaFilter.trim() && !l.area.toLowerCase().includes(areaFilter.trim().toLowerCase())) return false;
      return true;
    });
  }, [agentFilter, areaFilter, data, doFilter, endDate, productFilter, sourceFilter, stageFilter, startDate]);

  const analytics = useMemo(() => {
    if (!data) return null;
    const issued = filteredLeads.filter((l) => l.policy_confirmed);
    const totalExpected = filteredLeads.reduce((s, l) => s + l.expected_annual_premium, 0);
    const totalActual = issued.reduce((s, l) => s + (l.actual_annual_premium ?? 0), 0);
    const conv = calculateConversionRate(issued.length, filteredLeads.length);

    const bySource = data.lead_sources.map((src) => ({
      name: src.name,
      leads: filteredLeads.filter((l) => l.source_id === src.id).length,
      issued: issued.filter((l) => l.source_id === src.id).length,
    }));

    const byStage = data.lead_stages.map((st) => ({
      name: st.name.length > 12 ? st.name.slice(0, 12) + '…' : st.name,
      count: filteredLeads.filter((l) => l.stage_id === st.id).length,
      color: st.color,
    }));

    return { issuedCount: issued.length, totalExpected, totalActual, conv, bySource, byStage };
  }, [data, filteredLeads]);

  const handleExportCsv = () => {
    if (!filteredLeads.length) {
      showToast('Nothing to export', 'warning', 'No leads match the current filters.');
      return;
    }
    const headers = [
      'Lead Code',
      'Customer Name',
      'Primary Mobile',
      'Area',
      'Stage',
      'Product',
      'Source',
      'Agent',
      'Development Officer',
      'Expected Premium',
      'Policy Confirmed',
      'Actual Premium',
      'Policy Issue Date',
      'Created Date',
    ];
    const rows = filteredLeads.map((l) => [
      l.lead_code,
      l.customer_name,
      l.primary_mobile,
      l.area,
      getStageName(l.stage_id),
      getProductName(l.product_id),
      getSourceName(l.source_id),
      getAgentName(l.agent_id),
      getDOName(l.do_id),
      l.expected_annual_premium,
      l.policy_confirmed ? 'Yes' : 'No',
      l.actual_annual_premium ?? '',
      l.policy_issue_date ?? '',
      l.created_at.slice(0, 10),
    ]);
    downloadCsv(`leadtrack-report-${new Date().toISOString().slice(0, 10)}.csv`, headers, rows);
    showToast('CSV exported', 'success', `${filteredLeads.length} authorized records downloaded.`);
  };

  if (loading && !data) return <LoadingSkeleton />;
  if (error) return <ErrorState message={error} onRetry={() => void refresh()} />;
  if (!data || !session || !analytics) return null;

  return (
    <div className="flex-col gap-4">
      <div className="page-header">
        <div>
          <div className="breadcrumbs">LeadTrack / Reports</div>
          <h1>Reports & Analytics</h1>
          <p className="text-sm text-muted">Filter performance metrics and export authorized CSV snapshots safely.</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={handleExportCsv}>
          <Download size={16} /> Export CSV ({filteredLeads.length})
        </button>
      </div>

      {/* Filters */}
      <div className="card">
        <div className="form-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
          <div className="field">
            <label htmlFor="r-start">Start Date</label>
            <input id="r-start" type="date" className="input" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="r-end">End Date</label>
            <input id="r-end" type="date" className="input" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
          </div>
          {session.profile.role === 'master_admin' && (
            <div className="field">
              <label htmlFor="r-do">Development Officer</label>
              <select id="r-do" className="select" value={doFilter} onChange={(e) => setDoFilter(e.target.value)}>
                <option value="all">All DOs</option>
                {data.development_officers.map((d) => (
                  <option key={d.id} value={d.id}>{getDOName(d.id)}</option>
                ))}
              </select>
            </div>
          )}
          {session.profile.role !== 'agent' && (
            <div className="field">
              <label htmlFor="r-ag">Agent</label>
              <select id="r-ag" className="select" value={agentFilter} onChange={(e) => setAgentFilter(e.target.value)}>
                <option value="all">All Agents</option>
                {data.agents.map((a) => (
                  <option key={a.id} value={a.id}>{getAgentName(a.id)}</option>
                ))}
              </select>
            </div>
          )}
          <div className="field">
            <label htmlFor="r-st">Stage</label>
            <select id="r-st" className="select" value={stageFilter} onChange={(e) => setStageFilter(e.target.value)}>
              <option value="all">All Stages</option>
              {data.lead_stages.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="r-pr">Product</label>
            <select id="r-pr" className="select" value={productFilter} onChange={(e) => setProductFilter(e.target.value)}>
              <option value="all">All Products</option>
              {data.products.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="r-sr">Source</label>
            <select id="r-sr" className="select" value={sourceFilter} onChange={(e) => setSourceFilter(e.target.value)}>
              <option value="all">All Sources</option>
              {data.lead_sources.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="r-area">Area</label>
            <input id="r-area" className="input" placeholder="e.g. Andheri" value={areaFilter} onChange={(e) => setAreaFilter(e.target.value)} />
          </div>
        </div>
      </div>

      {/* KPIs */}
      <div className="kpi-grid">
        <div className="kpi-card">
          <span className="text-xs font-semibold text-muted">Filtered Leads</span>
          <div className="kpi-value">{filteredLeads.length}</div>
        </div>
        <div className="kpi-card">
          <span className="text-xs font-semibold text-muted">Confirmed Policies</span>
          <div className="kpi-value">{analytics.issuedCount}</div>
        </div>
        <div className="kpi-card">
          <span className="text-xs font-semibold text-muted">Actual Premium</span>
          <div className="kpi-value">{formatCurrency(analytics.totalActual)}</div>
        </div>
        <div className="kpi-card">
          <span className="text-xs font-semibold text-muted">Conversion Rate</span>
          <div className="kpi-value">{analytics.conv}%</div>
        </div>
      </div>

      {/* Charts */}
      <div className="grid-2">
        <div className="card">
          <h2 className="mb-3">Stage Funnel Breakdown</h2>
          {filteredLeads.length === 0 ? (
            <EmptyState title="No data" description="Adjust filters to view report charts." />
          ) : (
            <div className="chart-box">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analytics.byStage} margin={{ top: 10, right: 10, left: -18, bottom: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="name" tick={{ fontSize: 10 }} angle={-28} textAnchor="end" interval={0} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="count" radius={[6, 6, 0, 0]}>
                    {analytics.byStage.map((entry, idx) => (
                      <Cell key={idx} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
        <div className="card">
          <h2 className="mb-3">Lead Source Effectiveness</h2>
          <div className="chart-box">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analytics.bySource} margin={{ top: 10, right: 20, left: -14, bottom: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="name" tick={{ fontSize: 10 }} angle={-18} textAnchor="end" interval={0} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="leads" fill="#1d4ed8" radius={[6, 6, 0, 0]} name="Total Leads" />
                <Bar dataKey="issued" fill="#0d9488" radius={[6, 6, 0, 0]} name="Issued" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Filtered table */}
      <div className="card">
        <h2 className="mb-3">Filtered Records ({filteredLeads.length})</h2>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Code</th>
                <th>Customer</th>
                <th>Area</th>
                <th>Stage</th>
                <th>Product</th>
                <th>Source</th>
                <th>Agent</th>
                <th>Actual Prem.</th>
                <th>Created</th>
              </tr>
            </thead>
            <tbody>
              {filteredLeads.map((l) => (
                <tr key={l.id}>
                  <td className="font-semibold">{l.lead_code}</td>
                  <td>{l.customer_name}</td>
                  <td>{l.area}</td>
                  <td><span className="badge badge-primary">{getStageName(l.stage_id)}</span></td>
                  <td>{getProductName(l.product_id)}</td>
                  <td>{getSourceName(l.source_id)}</td>
                  <td>{getAgentName(l.agent_id)}</td>
                  <td className="tabular-nums font-semibold">
                    {l.policy_confirmed ? formatCurrency(l.actual_annual_premium) : '—'}
                  </td>
                  <td className="text-xs text-muted">{formatShortDate(l.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
