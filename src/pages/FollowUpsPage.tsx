import React, { useMemo, useState } from 'react';
import { AlertTriangle, CalendarPlus, CheckCircle2, Clock, Eye, XCircle } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { EmptyState, ErrorState, LoadingSkeleton } from '../components/ui/Feedback';
import { Modal } from '../components/ui/Modal';
import { useAppData } from '../contexts/AppDataContext';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { createFollowUp, updateFollowUp } from '../services/dataService';
import type { FollowUp } from '../types/domain';
import { daysSince, getFollowUpCategory, isStaleLead } from '../utils/leadRules';
import { formatDateTime, formatShortDate } from '../utils/metrics';

type TabKey = 'today' | 'overdue' | 'upcoming' | 'completed' | 'stale';

export const FollowUpsPage: React.FC = () => {
  const { session } = useAuth();
  const { data, loading, error, refresh, getAgentName, getStageName } = useAppData();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [tab, setTab] = useState<TabKey>('today');
  const [createOpen, setCreateOpen] = useState(false);
  const [leadId, setLeadId] = useState('');
  const [scheduledAt, setScheduledAt] = useState('');
  const [notes, setNotes] = useState('');

  const [completeTarget, setCompleteTarget] = useState<FollowUp | null>(null);
  const [outcomeNotes, setOutcomeNotes] = useState('');
  const [rescheduleTarget, setRescheduleTarget] = useState<FollowUp | null>(null);
  const [newSchedule, setNewSchedule] = useState('');
  const [cancelTarget, setCancelTarget] = useState<FollowUp | null>(null);
  const [saving, setSaving] = useState(false);

  const grouped = useMemo(() => {
    const now = new Date();
    if (!data) return { today: [], overdue: [], upcoming: [], completed: [], stale: [] };
    const stageMap = new Map(data.lead_stages.map((s) => [s.id, s]));
    const today: FollowUp[] = [];
    const overdue: FollowUp[] = [];
    const upcoming: FollowUp[] = [];
    const completed: FollowUp[] = [];

    for (const f of data.follow_ups) {
      const cat = getFollowUpCategory(f, now);
      if (cat === 'today') today.push(f);
      else if (cat === 'overdue') overdue.push(f);
      else if (cat === 'upcoming') upcoming.push(f);
      else if (cat === 'completed') completed.push(f);
    }

    const stale = data.leads
      .filter((l) => isStaleLead(l, stageMap.get(l.stage_id), now))
      .sort((a, b) => a.last_activity_at.localeCompare(b.last_activity_at));

    return { today, overdue, upcoming, completed, stale };
  }, [data]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session || !leadId || !scheduledAt) return;
    setSaving(true);
    try {
      await createFollowUp(session, leadId, new Date(scheduledAt).toISOString(), notes);
      await refresh();
      showToast('Follow-up scheduled', 'success');
      setCreateOpen(false);
      setNotes('');
      setScheduledAt('');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to create follow-up', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleComplete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session || !completeTarget) return;
    setSaving(true);
    try {
      await updateFollowUp(session, completeTarget.id, {
        status: 'completed',
        outcome_notes: outcomeNotes.trim() || 'Completed',
      });
      await refresh();
      showToast('Follow-up completed', 'success');
      setCompleteTarget(null);
      setOutcomeNotes('');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not complete follow-up', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleReschedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session || !rescheduleTarget || !newSchedule) return;
    setSaving(true);
    try {
      await updateFollowUp(session, rescheduleTarget.id, {
        scheduled_at: new Date(newSchedule).toISOString(),
        notes: rescheduleTarget.notes ?? undefined,
      });
      await refresh();
      showToast('Follow-up rescheduled', 'success');
      setRescheduleTarget(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not reschedule follow-up', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = async () => {
    if (!session || !cancelTarget) return;
    setSaving(true);
    try {
      await updateFollowUp(session, cancelTarget.id, { status: 'cancelled' });
      await refresh();
      showToast('Follow-up cancelled', 'info');
      setCancelTarget(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not cancel follow-up', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (loading && !data) return <LoadingSkeleton />;
  if (error) return <ErrorState message={error} onRetry={() => void refresh()} />;
  if (!data || !session) return null;

  const activeLeads = data.leads.filter((l) => !l.is_archived);
  const currentList = tab === 'stale' ? [] : grouped[tab];

  return (
    <div className="flex-col gap-4">
      <div className="page-header">
        <div>
          <div className="breadcrumbs">LeadTrack / Follow-Ups</div>
          <h1>Follow-Ups & Stale Leads</h1>
          <p className="text-sm text-muted">Active leads with no qualifying activity for 14+ days are flagged stale.</p>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => {
            setLeadId(activeLeads[0]?.id ?? '');
            setCreateOpen(true);
          }}
        >
          <CalendarPlus size={16} /> New Follow-Up
        </button>
      </div>

      <div className="tabs" role="tablist">
        <button type="button" className={`tab ${tab === 'today' ? 'active' : ''}`} onClick={() => setTab('today')}>
          Today ({grouped.today.length})
        </button>
        <button type="button" className={`tab ${tab === 'overdue' ? 'active' : ''}`} onClick={() => setTab('overdue')}>
          Overdue ({grouped.overdue.length})
        </button>
        <button type="button" className={`tab ${tab === 'upcoming' ? 'active' : ''}`} onClick={() => setTab('upcoming')}>
          Upcoming ({grouped.upcoming.length})
        </button>
        <button type="button" className={`tab ${tab === 'stale' ? 'active' : ''}`} onClick={() => setTab('stale')}>
          Stale 14d+ ({grouped.stale.length})
        </button>
        <button type="button" className={`tab ${tab === 'completed' ? 'active' : ''}`} onClick={() => setTab('completed')}>
          Completed ({grouped.completed.length})
        </button>
      </div>

      {tab === 'stale' ? (
        grouped.stale.length === 0 ? (
          <div className="card">
            <EmptyState title="No stale leads!" description="All active leads have recorded activity within the last 14 days." />
          </div>
        ) : (
          <div className="flex-col gap-3">
            {grouped.stale.map((lead) => (
              <div key={lead.id} className="lead-mobile-card" style={{ borderLeft: '4px solid var(--color-error)' }}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-bold" style={{ color: 'var(--color-primary)' }}>
                      {lead.customer_name} <span className="text-xs text-muted">({lead.lead_code})</span>
                    </div>
                    <div className="text-xs text-muted">
                      {getAgentName(lead.agent_id)} · {getStageName(lead.stage_id)} · Last activity: {formatShortDate(lead.last_activity_at)}
                    </div>
                  </div>
                  <span className="badge badge-error">
                    <AlertTriangle size={12} /> {daysSince(lead.last_activity_at)}d inactive
                  </span>
                </div>
                <div className="flex gap-2">
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => navigate(`/leads/${lead.id}`)}>
                    <Eye size={14} /> Open Lead
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => {
                      setLeadId(lead.id);
                      setNotes('Re-engage stale customer lead');
                      setCreateOpen(true);
                    }}
                  >
                    <CalendarPlus size={14} /> Schedule Follow-Up
                  </button>
                </div>
              </div>
            ))}
          </div>
        )
      ) : currentList.length === 0 ? (
        <div className="card">
          <EmptyState title={`No ${tab} follow-ups`} description="Schedule a follow-up to keep every opportunity moving forward." />
        </div>
      ) : (
        <div className="flex-col gap-3">
          {currentList.map((f) => {
            const lead = data.leads.find((l) => l.id === f.lead_id);
            const isOverdue = tab === 'overdue';
            return (
              <div
                key={f.id}
                className="lead-mobile-card"
                style={{ borderLeft: `4px solid ${isOverdue ? 'var(--color-error)' : f.status === 'completed' ? 'var(--color-success)' : 'var(--color-secondary)'}` }}
              >
                <div className="flex items-start justify-between gap-2">
                  <div style={{ minWidth: 0 }}>
                    <div className="font-bold" style={{ color: 'var(--color-primary)' }}>
                      {lead?.customer_name ?? 'Customer'} <span className="text-xs text-muted">({lead?.lead_code ?? '—'})</span>
                    </div>
                    <div className="text-xs text-secondary flex items-center gap-1 mt-1">
                      <Clock size={12} /> {formatDateTime(f.scheduled_at)} · {getAgentName(f.agent_id)}
                    </div>
                    {f.notes && <div className="text-xs text-muted mt-1">{f.notes}</div>}
                    {f.outcome_notes && <div className="text-xs text-success mt-1">Outcome: {f.outcome_notes}</div>}
                  </div>
                  <span className={`badge ${f.status === 'completed' ? 'badge-success' : isOverdue ? 'badge-error' : 'badge-warning'}`}>
                    {isOverdue ? 'Overdue' : f.status}
                  </span>
                </div>

                {f.status === 'pending' && (
                  <div className="flex gap-2 flex-wrap">
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => {
                        setCompleteTarget(f);
                        setOutcomeNotes('');
                      }}
                    >
                      <CheckCircle2 size={14} /> Complete
                    </button>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => {
                        setRescheduleTarget(f);
                        setNewSchedule(f.scheduled_at.slice(0, 16));
                      }}
                    >
                      Reschedule
                    </button>
                    <button type="button" className="btn btn-ghost btn-sm text-error" onClick={() => setCancelTarget(f)}>
                      <XCircle size={14} /> Cancel
                    </button>
                    {lead && (
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigate(`/leads/${lead.id}`)}>
                        View Lead
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Create Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Schedule Follow-Up"
        footer={
          <>
            <button type="button" className="btn btn-outline" onClick={() => setCreateOpen(false)}>Cancel</button>
            <button type="submit" form="create-fu" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving...' : 'Schedule'}
            </button>
          </>
        }
      >
        <form id="create-fu" onSubmit={(e) => void handleCreate(e)} className="flex-col gap-3">
          <div className="field">
            <label htmlFor="cf-lead">Lead *</label>
            <select id="cf-lead" className="select" value={leadId} onChange={(e) => setLeadId(e.target.value)} required>
              {activeLeads.map((l) => (
                <option key={l.id} value={l.id}>{l.lead_code} – {l.customer_name}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="cf-dt">Scheduled Date & Time *</label>
            <input id="cf-dt" type="datetime-local" className="input" value={scheduledAt} onChange={(e) => setScheduledAt(e.target.value)} required />
          </div>
          <div className="field">
            <label htmlFor="cf-notes">Notes</label>
            <textarea id="cf-notes" className="textarea" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Action plan for this follow-up..." />
          </div>
        </form>
      </Modal>

      {/* Complete Modal */}
      <Modal
        open={Boolean(completeTarget)}
        onClose={() => setCompleteTarget(null)}
        title="Complete Follow-Up"
        footer={
          <>
            <button type="button" className="btn btn-outline" onClick={() => setCompleteTarget(null)}>Cancel</button>
            <button type="submit" form="comp-fu" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving...' : 'Mark Completed'}
            </button>
          </>
        }
      >
        <form id="comp-fu" onSubmit={(e) => void handleComplete(e)} className="field">
          <label htmlFor="comp-outcome">Outcome Notes *</label>
          <textarea
            id="comp-outcome"
            className="textarea"
            value={outcomeNotes}
            onChange={(e) => setOutcomeNotes(e.target.value)}
            placeholder="Summarize customer response..."
            required
          />
        </form>
      </Modal>

      {/* Reschedule Modal */}
      <Modal
        open={Boolean(rescheduleTarget)}
        onClose={() => setRescheduleTarget(null)}
        title="Reschedule Follow-Up"
        footer={
          <>
            <button type="button" className="btn btn-outline" onClick={() => setRescheduleTarget(null)}>Cancel</button>
            <button type="submit" form="resched-fu" className="btn btn-primary" disabled={saving}>
              {saving ? 'Updating...' : 'Save New Time'}
            </button>
          </>
        }
      >
        <form id="resched-fu" onSubmit={(e) => void handleReschedule(e)} className="field">
          <label htmlFor="resched-dt">New Date & Time *</label>
          <input id="resched-dt" type="datetime-local" className="input" value={newSchedule} onChange={(e) => setNewSchedule(e.target.value)} required />
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        onConfirm={handleCancel}
        title="Cancel Follow-Up"
        message="Cancel this scheduled follow-up?"
        confirmLabel="Cancel Follow-Up"
        loading={saving}
      />
    </div>
  );
};
