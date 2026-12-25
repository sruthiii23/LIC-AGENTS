import React, { useState } from 'react';
import { CalendarPlus, Check, Clock, X } from 'lucide-react';
import { EmptyState, ErrorState, LoadingSkeleton } from '../components/ui/Feedback';
import { Modal } from '../components/ui/Modal';
import { useAppData } from '../contexts/AppDataContext';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { createMeeting, updateMeetingStatus } from '../services/dataService';
import type { Meeting, MeetingStatus } from '../types/domain';
import { formatDateTime } from '../utils/metrics';
import { canDecideMeetings } from '../utils/rbac';

const STATUS_BADGE: Record<MeetingStatus, string> = {
  pending: 'badge-warning',
  approved: 'badge-info',
  rescheduled: 'badge-primary',
  completed: 'badge-success',
  declined: 'badge-error',
  cancelled: 'badge-neutral',
};

export const MeetingsPage: React.FC = () => {
  const { session } = useAuth();
  const { data, loading, error, refresh, getAgentName } = useAppData();
  const { showToast } = useToast();

  const [statusFilter, setStatusFilter] = useState<'all' | MeetingStatus>('all');
  const [reqOpen, setReqOpen] = useState(false);
  const [leadId, setLeadId] = useState('');
  const [purpose, setPurpose] = useState('');
  const [description, setDescription] = useState('');
  const [meetingType, setMeetingType] = useState<'in_person' | 'phone' | 'video'>('in_person');
  const [withRole, setWithRole] = useState<'do' | 'master_admin'>('do');
  const [proposedAt, setProposedAt] = useState('');
  const [notes, setNotes] = useState('');

  const [actionModal, setActionModal] = useState<{ meeting: Meeting; mode: 'reschedule' | 'decline' | 'complete' } | null>(null);
  const [actionInput, setActionInput] = useState('');
  const [saving, setSaving] = useState(false);

  const canDecide = session ? canDecideMeetings(session.profile.role) : false;

  const handleRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session || !data) return;
    const agentId = session.agentRecord?.id ?? data.agents.find((a) => a.is_active)?.id;
    if (!agentId) {
      showToast('No active agent available', 'error');
      return;
    }
    setSaving(true);
    try {
      await createMeeting(session, {
        lead_id: leadId || null,
        agent_id: agentId,
        requested_with_role: withRole,
        purpose,
        description,
        meeting_type: meetingType,
        proposed_at: new Date(proposedAt).toISOString(),
        notes,
      });
      await refresh();
      showToast('Meeting requested', 'success');
      setReqOpen(false);
      setPurpose('');
      setDescription('');
      setProposedAt('');
      setNotes('');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to request meeting', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickDecision = async (m: Meeting, status: MeetingStatus) => {
    if (!session) return;
    setSaving(true);
    try {
      await updateMeetingStatus(session, m.id, { status });
      await refresh();
      showToast(`Meeting ${status}`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Action failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleModalDecision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session || !actionModal) return;
    setSaving(true);
    try {
      if (actionModal.mode === 'reschedule') {
        await updateMeetingStatus(session, actionModal.meeting.id, {
          status: 'rescheduled',
          proposed_at: new Date(actionInput).toISOString(),
        });
      } else if (actionModal.mode === 'decline') {
        if (!actionInput.trim()) throw new Error('Enter a reason for declining.');
        await updateMeetingStatus(session, actionModal.meeting.id, {
          status: 'declined',
          decline_reason: actionInput.trim(),
        });
      } else {
        if (!actionInput.trim()) throw new Error('Enter the meeting outcome summary.');
        await updateMeetingStatus(session, actionModal.meeting.id, {
          status: 'completed',
          outcome: actionInput.trim(),
        });
      }
      await refresh();
      showToast('Meeting updated', 'success');
      setActionModal(null);
      setActionInput('');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Update failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (loading && !data) return <LoadingSkeleton />;
  if (error) return <ErrorState message={error} onRetry={() => void refresh()} />;
  if (!data || !session) return null;

  const list = data.meetings.filter((m) => statusFilter === 'all' || m.status === statusFilter);
  const statuses: Array<'all' | MeetingStatus> = ['all', 'pending', 'approved', 'rescheduled', 'completed', 'declined', 'cancelled'];

  return (
    <div className="flex-col gap-4">
      <div className="page-header">
        <div>
          <div className="breadcrumbs">LeadTrack / Meetings</div>
          <h1>Meeting Management</h1>
          <p className="text-sm text-muted">Request, approve, reschedule, decline, and record meeting outcomes.</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => setReqOpen(true)}>
          <CalendarPlus size={16} /> Request Meeting
        </button>
      </div>

      <div className="tabs">
        {statuses.map((s) => (
          <button
            key={s}
            type="button"
            className={`tab ${statusFilter === s ? 'active' : ''}`}
            onClick={() => setStatusFilter(s)}
          >
            {s.charAt(0).toUpperCase() + s.slice(1)} (
            {s === 'all' ? data.meetings.length : data.meetings.filter((m) => m.status === s).length})
          </button>
        ))}
      </div>

      {list.length === 0 ? (
        <div className="card">
          <EmptyState title="No meetings in this view" description="Request a joint customer or review meeting to get started." />
        </div>
      ) : (
        <div className="flex-col gap-3">
          {list.map((m) => {
            const lead = data.leads.find((l) => l.id === m.lead_id);
            return (
              <div key={m.id} className="lead-mobile-card">
                <div className="flex items-start justify-between gap-2">
                  <div style={{ minWidth: 0 }}>
                    <div className="font-bold" style={{ color: 'var(--color-primary)' }}>
                      {m.purpose}
                    </div>
                    <div className="text-xs text-secondary flex items-center gap-1 mt-1">
                      <Clock size={12} /> {formatDateTime(m.proposed_at)} · {m.meeting_type.replace('_', ' ')}
                    </div>
                    <div className="text-xs text-muted mt-1">
                      Agent: {getAgentName(m.agent_id)} · With: {m.requested_with_role === 'master_admin' ? 'Master Admin' : 'DO'}
                      {lead ? ` · Lead: ${lead.customer_name}` : ''}
                    </div>
                  </div>
                  <span className={`badge ${STATUS_BADGE[m.status]}`}>{m.status}</span>
                </div>

                {m.description && <p className="text-sm text-secondary">{m.description}</p>}
                {m.decline_reason && <div className="error-box">Decline reason: {m.decline_reason}</div>}
                {m.outcome && (
                  <div className="text-xs font-semibold text-success" style={{ background: 'var(--color-success-soft)', padding: '8px 10px', borderRadius: 8 }}>
                    Outcome: {m.outcome}
                  </div>
                )}

                <div className="flex gap-2 flex-wrap">
                  {canDecide && m.status === 'pending' && (
                    <>
                      <button type="button" className="btn btn-primary btn-sm" disabled={saving} onClick={() => void handleQuickDecision(m, 'approved')}>
                        <Check size={14} /> Approve
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={() => {
                          setActionInput(m.proposed_at.slice(0, 16));
                          setActionModal({ meeting: m, mode: 'reschedule' });
                        }}
                      >
                        Reschedule
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        onClick={() => {
                          setActionInput('');
                          setActionModal({ meeting: m, mode: 'decline' });
                        }}
                      >
                        <X size={14} /> Decline
                      </button>
                    </>
                  )}
                  {canDecide && (m.status === 'approved' || m.status === 'rescheduled') && (
                    <button
                      type="button"
                      className="btn btn-accent btn-sm"
                      onClick={() => {
                        setActionInput('');
                        setActionModal({ meeting: m, mode: 'complete' });
                      }}
                    >
                      <Check size={14} /> Mark Completed
                    </button>
                  )}
                  {(m.status === 'pending' || m.status === 'approved') && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm text-error"
                      disabled={saving}
                      onClick={() => void handleQuickDecision(m, 'cancelled')}
                    >
                      Cancel
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Request Meeting Modal */}
      <Modal
        open={reqOpen}
        onClose={() => setReqOpen(false)}
        title="Request Meeting"
        footer={
          <>
            <button type="button" className="btn btn-outline" onClick={() => setReqOpen(false)}>Cancel</button>
            <button type="submit" form="req-meeting" className="btn btn-primary" disabled={saving}>
              {saving ? 'Submitting...' : 'Submit Request'}
            </button>
          </>
        }
      >
        <form id="req-meeting" onSubmit={(e) => void handleRequest(e)} className="flex-col gap-3">
          <div className="field">
            <label htmlFor="m-purpose">Meeting Purpose *</label>
            <input id="m-purpose" className="input" value={purpose} onChange={(e) => setPurpose(e.target.value)} required placeholder="e.g. Joint closing discussion" />
          </div>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="m-with">Request With</label>
              <select id="m-with" className="select" value={withRole} onChange={(e) => setWithRole(e.target.value as 'do' | 'master_admin')}>
                <option value="do">Development Officer</option>
                <option value="master_admin">Master Admin</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="m-type">Meeting Type</label>
              <select id="m-type" className="select" value={meetingType} onChange={(e) => setMeetingType(e.target.value as 'in_person' | 'phone' | 'video')}>
                <option value="in_person">In-Person</option>
                <option value="video">Video Call</option>
                <option value="phone">Phone Call</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="m-dt">Proposed Date & Time *</label>
              <input id="m-dt" type="datetime-local" className="input" value={proposedAt} onChange={(e) => setProposedAt(e.target.value)} required />
            </div>
            <div className="field">
              <label htmlFor="m-lead">Related Lead (optional)</label>
              <select id="m-lead" className="select" value={leadId} onChange={(e) => setLeadId(e.target.value)}>
                <option value="">None</option>
                {data.leads.filter((l) => !l.is_archived).map((l) => (
                  <option key={l.id} value={l.id}>{l.lead_code} – {l.customer_name}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="field">
            <label htmlFor="m-desc">Description</label>
            <textarea id="m-desc" className="textarea" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Agenda and key questions..." />
          </div>
          <div className="field">
            <label htmlFor="m-notes">Additional Notes</label>
            <input id="m-notes" className="input" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Location or call link notes" />
          </div>
        </form>
      </Modal>

      {/* Decision Modal */}
      <Modal
        open={Boolean(actionModal)}
        onClose={() => setActionModal(null)}
        title={
          actionModal?.mode === 'reschedule'
            ? 'Reschedule Meeting'
            : actionModal?.mode === 'decline'
              ? 'Decline Meeting'
              : 'Record Meeting Outcome'
        }
        footer={
          <>
            <button type="button" className="btn btn-outline" onClick={() => setActionModal(null)}>Cancel</button>
            <button type="submit" form="dec-meeting" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving...' : 'Confirm'}
            </button>
          </>
        }
      >
        <form id="dec-meeting" onSubmit={(e) => void handleModalDecision(e)} className="field">
          {actionModal?.mode === 'reschedule' ? (
            <>
              <label htmlFor="dec-dt">New Date & Time *</label>
              <input id="dec-dt" type="datetime-local" className="input" value={actionInput} onChange={(e) => setActionInput(e.target.value)} required />
            </>
          ) : (
            <>
              <label htmlFor="dec-txt">
                {actionModal?.mode === 'decline' ? 'Reason for Declining *' : 'Meeting Outcome *'}
              </label>
              <textarea id="dec-txt" className="textarea" value={actionInput} onChange={(e) => setActionInput(e.target.value)} required />
            </>
          )}
        </form>
      </Modal>
    </div>
  );
};
