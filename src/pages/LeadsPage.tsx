import React, { useMemo, useState } from 'react';
import {
  Archive,
  ArrowRightLeft,
  Edit3,
  Eye,
  GitBranch,
  Plus,
  Search,
  UserPlus,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { LeadFormModal } from '../components/leads/LeadFormModal';
import { ReassignLeadModal } from '../components/leads/ReassignLeadModal';
import { StageTransitionModal } from '../components/leads/StageTransitionModal';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { EmptyState, ErrorState, LoadingSkeleton } from '../components/ui/Feedback';
import { useAppData } from '../contexts/AppDataContext';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { archiveLead } from '../services/dataService';
import type { Lead } from '../types/domain';
import { computeLeadPriority, isStaleLead } from '../utils/leadRules';
import { formatCurrency, formatShortDate } from '../utils/metrics';
import { canReassignLeads } from '../utils/rbac';

const PAGE_SIZE = 8;

export const LeadsPage: React.FC = () => {
  const { session } = useAuth();
  const { data, loading, error, refresh, getAgentName, getProductName, getSourceName, getStageName } = useAppData();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [query, setQuery] = useState('');
  const [stageFilter, setStageFilter] = useState('all');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [agentFilter, setAgentFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [onlyStale, setOnlyStale] = useState(false);
  const [sortBy, setSortBy] = useState<'newest' | 'premium' | 'inactive'>('newest');
  const [page, setPage] = useState(1);

  const [formOpen, setFormOpen] = useState(false);
  const [editingLead, setEditingLead] = useState<Lead | null>(null);
  const [stageLead, setStageLead] = useState<Lead | null>(null);
  const [reassignLeadItem, setReassignLeadItem] = useState<Lead | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<Lead | null>(null);
  const [archiving, setArchiving] = useState(false);

  const canManageTeam = session ? canReassignLeads(session.profile.role) : false;

  const enriched = useMemo(() => {
    if (!data) return [];
    const stageMap = new Map(data.lead_stages.map((s) => [s.id, s]));
    const now = new Date();
    return data.leads
      .filter((l) => !l.is_archived)
      .map((lead) => {
        const stage = stageMap.get(lead.stage_id);
        const priority = computeLeadPriority(lead, stage, data.follow_ups, data.meetings, now);
        const stale = isStaleLead(lead, stage, now);
        return { lead, stage, priority, stale };
      });
  }, [data]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = enriched.filter(({ lead, priority, stale }) => {
      if (stageFilter !== 'all' && lead.stage_id !== stageFilter) return false;
      if (sourceFilter !== 'all' && lead.source_id !== sourceFilter) return false;
      if (agentFilter !== 'all' && lead.agent_id !== agentFilter) return false;
      if (priorityFilter !== 'all' && priority.level !== priorityFilter) return false;
      if (onlyStale && !stale) return false;
      if (q) {
        const match =
          lead.customer_name.toLowerCase().includes(q) ||
          lead.primary_mobile.includes(q) ||
          lead.lead_code.toLowerCase().includes(q) ||
          lead.area.toLowerCase().includes(q) ||
          getAgentName(lead.agent_id).toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });

    if (sortBy === 'premium') {
      return [...list].sort((a, b) => b.lead.expected_annual_premium - a.lead.expected_annual_premium);
    }
    if (sortBy === 'inactive') {
      return [...list].sort((a, b) => a.lead.last_activity_at.localeCompare(b.lead.last_activity_at));
    }
    return [...list].sort((a, b) => b.lead.created_at.localeCompare(a.lead.created_at));
  }, [agentFilter, enriched, getAgentName, onlyStale, priorityFilter, query, sortBy, sourceFilter, stageFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginated = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const handleConfirmArchive = async () => {
    if (!session || !archiveTarget) return;
    setArchiving(true);
    try {
      await archiveLead(session, archiveTarget.id);
      await refresh();
      showToast('Lead archived', 'success', `${archiveTarget.lead_code} moved to archive.`);
      setArchiveTarget(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to archive lead', 'error');
    } finally {
      setArchiving(false);
    }
  };

  if (loading && !data) return <LoadingSkeleton />;
  if (error) return <ErrorState message={error} onRetry={() => void refresh()} />;
  if (!data || !session) return null;

  return (
    <div className="flex-col gap-4">
      <div className="page-header">
        <div>
          <div className="breadcrumbs">LeadTrack / Leads</div>
          <h1>Leads ({filtered.length})</h1>
          <p className="text-sm text-muted">Manage, filter, prioritize, and track every authorized customer lead.</p>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => {
            setEditingLead(null);
            setFormOpen(true);
          }}
        >
          <Plus size={16} /> Add Lead
        </button>
      </div>

      {/* Filters Card */}
      <div className="card flex-col gap-3">
        <div className="form-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))' }}>
          <div className="search-box">
            <Search size={17} />
            <input
              className="input"
              placeholder="Search name, mobile, ID..."
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
            />
          </div>

          <select
            className="select"
            aria-label="Filter by stage"
            value={stageFilter}
            onChange={(e) => {
              setStageFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="all">All Stages</option>
            {data.lead_stages.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>

          <select
            className="select"
            aria-label="Filter by source"
            value={sourceFilter}
            onChange={(e) => {
              setSourceFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="all">All Sources</option>
            {data.lead_sources.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>

          {session.profile.role !== 'agent' && (
            <select
              className="select"
              aria-label="Filter by agent"
              value={agentFilter}
              onChange={(e) => {
                setAgentFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="all">All Agents</option>
              {data.agents.map((a) => (
                <option key={a.id} value={a.id}>{getAgentName(a.id)}</option>
              ))}
            </select>
          )}

          <select
            className="select"
            aria-label="Filter by priority"
            value={priorityFilter}
            onChange={(e) => {
              setPriorityFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="all">All Priorities</option>
            <option value="High">High Priority</option>
            <option value="Medium">Medium Priority</option>
            <option value="Low">Low Priority</option>
          </select>

          <select
            className="select"
            aria-label="Sort leads"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'newest' | 'premium' | 'inactive')}
          >
            <option value="newest">Sort: Newest</option>
            <option value="premium">Sort: Expected Premium</option>
            <option value="inactive">Sort: Oldest Activity</option>
          </select>
        </div>

        <div className="flex items-center justify-between flex-wrap gap-2">
          <label className="flex items-center gap-2 text-xs font-semibold text-secondary" style={{ cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={onlyStale}
              onChange={(e) => {
                setOnlyStale(e.target.checked);
                setPage(1);
              }}
            />
            Show only stale leads (14+ days inactive)
          </label>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => {
              setQuery('');
              setStageFilter('all');
              setSourceFilter('all');
              setAgentFilter('all');
              setPriorityFilter('all');
              setOnlyStale(false);
              setSortBy('newest');
              setPage(1);
            }}
          >
            Reset Filters
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="card">
          <EmptyState
            title="No matching leads"
            description="Try adjusting your filters or create a new customer lead."
            action={
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setFormOpen(true)}>
                <UserPlus size={15} /> Add Lead
              </button>
            }
          />
        </div>
      ) : (
        <>
          {/* Mobile Cards (Android-first) */}
          <div className="mobile-card-list hide-desktop">
            {paginated.map(({ lead, stage, priority, stale }) => (
              <div key={lead.id} className="lead-mobile-card">
                <div className="flex items-start justify-between gap-2">
                  <div style={{ minWidth: 0 }}>
                    <div className="text-xs text-muted font-semibold">{lead.lead_code}</div>
                    <div className="font-bold" style={{ color: 'var(--color-primary)', fontSize: 16 }}>
                      {lead.customer_name}
                    </div>
                    <div className="text-xs text-secondary">
                      {lead.primary_mobile} · {lead.area}
                    </div>
                  </div>
                  <span
                    className={`badge ${
                      priority.level === 'High'
                        ? 'badge-error'
                        : priority.level === 'Medium'
                          ? 'badge-warning'
                          : 'badge-neutral'
                    }`}
                  >
                    {priority.level}
                  </span>
                </div>

                <div className="flex items-center flex-wrap gap-2">
                  <span
                    className="badge"
                    style={{ background: `${stage?.color ?? '#2563EB'}1a`, color: stage?.color ?? '#1d4ed8' }}
                  >
                    {stage?.name ?? getStageName(lead.stage_id)}
                  </span>
                  {stale && <span className="badge badge-error">Stale 14d+</span>}
                  <span className="badge badge-neutral">{getProductName(lead.product_id)}</span>
                </div>

                <div className="flex items-center justify-between text-xs text-muted">
                  <span>{getAgentName(lead.agent_id)}</span>
                  <span className="font-semibold" style={{ color: 'var(--color-primary)' }}>
                    {lead.policy_confirmed
                      ? `Issued: ${formatCurrency(lead.actual_annual_premium)}`
                      : `Exp: ${formatCurrency(lead.expected_annual_premium)}`}
                  </span>
                </div>

                <div className="flex gap-2 flex-wrap">
                  <button
                    type="button"
                    className="btn btn-primary btn-sm flex-1"
                    onClick={() => navigate(`/leads/${lead.id}`)}
                  >
                    <Eye size={14} /> View
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm flex-1"
                    onClick={() => setStageLead(lead)}
                  >
                    <GitBranch size={14} /> Stage
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    aria-label="Edit lead"
                    onClick={() => {
                      setEditingLead(lead);
                      setFormOpen(true);
                    }}
                  >
                    <Edit3 size={14} />
                  </button>
                  {canManageTeam && (
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      aria-label="Reassign lead"
                      onClick={() => setReassignLeadItem(lead)}
                    >
                      <ArrowRightLeft size={14} />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Desktop Table */}
          <div className="table-wrap desktop-only-block">
            <table className="table">
              <thead>
                <tr>
                  <th>Lead</th>
                  <th>Mobile & Area</th>
                  <th>Product / Source</th>
                  <th>Stage</th>
                  <th>Priority</th>
                  <th>Agent</th>
                  <th>Premium</th>
                  <th>Last Activity</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {paginated.map(({ lead, stage, priority, stale }) => (
                  <tr key={lead.id}>
                    <td>
                      <div className="font-semibold" style={{ color: 'var(--color-primary)' }}>
                        {lead.customer_name}
                      </div>
                      <div className="text-xs text-muted">{lead.lead_code}</div>
                    </td>
                    <td>
                      <div className="tabular-nums">{lead.primary_mobile}</div>
                      <div className="text-xs text-muted">{lead.area}</div>
                    </td>
                    <td>
                      <div className="text-sm">{getProductName(lead.product_id)}</div>
                      <div className="text-xs text-muted">{getSourceName(lead.source_id)}</div>
                    </td>
                    <td>
                      <div className="flex items-center gap-1 flex-wrap">
                        <span
                          className="badge"
                          style={{ background: `${stage?.color ?? '#2563EB'}1a`, color: stage?.color ?? '#1d4ed8' }}
                        >
                          {stage?.name}
                        </span>
                        {stale && <span className="badge badge-error">Stale</span>}
                      </div>
                    </td>
                    <td>
                      <span
                        title={priority.reasons.join(' • ')}
                        className={`badge ${
                          priority.level === 'High'
                            ? 'badge-error'
                            : priority.level === 'Medium'
                              ? 'badge-warning'
                              : 'badge-neutral'
                        }`}
                      >
                        {priority.level}
                      </span>
                    </td>
                    <td>{getAgentName(lead.agent_id)}</td>
                    <td className="tabular-nums font-semibold">
                      {lead.policy_confirmed
                        ? formatCurrency(lead.actual_annual_premium)
                        : formatCurrency(lead.expected_annual_premium)}
                      <div className="text-xs text-muted font-medium">
                        {lead.policy_confirmed ? 'Actual' : 'Expected'}
                      </div>
                    </td>
                    <td className="text-xs text-muted">{formatShortDate(lead.last_activity_at)}</td>
                    <td>
                      <div className="flex justify-end gap-1">
                        <button
                          type="button"
                          className="icon-btn"
                          title="View Details"
                          onClick={() => navigate(`/leads/${lead.id}`)}
                        >
                          <Eye size={16} />
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          title="Update Stage"
                          onClick={() => setStageLead(lead)}
                        >
                          <GitBranch size={16} />
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          title="Edit Lead"
                          onClick={() => {
                            setEditingLead(lead);
                            setFormOpen(true);
                          }}
                        >
                          <Edit3 size={16} />
                        </button>
                        {canManageTeam && (
                          <>
                            <button
                              type="button"
                              className="icon-btn"
                              title="Reassign Lead"
                              onClick={() => setReassignLeadItem(lead)}
                            >
                              <ArrowRightLeft size={16} />
                            </button>
                            <button
                              type="button"
                              className="icon-btn"
                              title="Archive Lead"
                              onClick={() => setArchiveTarget(lead)}
                            >
                              <Archive size={16} />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="pagination">
            <span>
              Showing {(safePage - 1) * PAGE_SIZE + 1}–{Math.min(safePage * PAGE_SIZE, filtered.length)} of{' '}
              {filtered.length}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                className="btn btn-outline btn-sm"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </button>
              <span className="flex items-center font-semibold">
                {safePage} / {totalPages}
              </span>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                Next
              </button>
            </div>
          </div>
        </>
      )}

      <LeadFormModal
        open={formOpen}
        onClose={() => {
          setFormOpen(false);
          setEditingLead(null);
        }}
        existingLead={editingLead}
      />
      <StageTransitionModal open={Boolean(stageLead)} onClose={() => setStageLead(null)} lead={stageLead} />
      <ReassignLeadModal
        open={Boolean(reassignLeadItem)}
        onClose={() => setReassignLeadItem(null)}
        lead={reassignLeadItem}
      />
      <ConfirmDialog
        open={Boolean(archiveTarget)}
        onClose={() => setArchiveTarget(null)}
        onConfirm={handleConfirmArchive}
        title="Archive Lead"
        message={`Archive ${archiveTarget?.customer_name} (${archiveTarget?.lead_code})? Archived leads are removed from active lists and stale alerts.`}
        confirmLabel="Archive"
        loading={archiving}
      />
    </div>
  );
};
