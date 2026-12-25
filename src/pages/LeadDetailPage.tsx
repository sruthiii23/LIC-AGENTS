import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRightLeft,
  CalendarPlus,
  Edit3,
  GitBranch,
  Mail,
  MapPin,
  Phone,
  PhoneCall,
  Users,
} from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';
import { LeadFormModal } from '../components/leads/LeadFormModal';
import { ReassignLeadModal } from '../components/leads/ReassignLeadModal';
import { StageTransitionModal } from '../components/leads/StageTransitionModal';
import { EmptyState, ErrorState, LoadingSkeleton } from '../components/ui/Feedback';
import { Modal } from '../components/ui/Modal';
import { useAppData } from '../contexts/AppDataContext';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { createFollowUp, recordActivity } from '../services/dataService';
import type { ActivityType } from '../types/domain';
import { computeLeadPriority, daysSince, isStaleLead } from '../utils/leadRules';
import { formatCurrency, formatDateTime, formatShortDate } from '../utils/metrics';
import { canReassignLeads } from '../utils/rbac';

export const LeadDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { session } = useAuth();
  const { data, loading, error, refresh, getAgentName, getDOName, getProductName, getProfileName, getSourceName, getStageName } = useAppData();
  const { showToast } = useToast();

  const [editOpen, setEditOpen] = useState(false);
  const [stageOpen, setStageOpen] = useState(false);
  const [reassignOpen, setReassignOpen] = useState(false);
  const [activityModal, setActivityModal] = useState<ActivityType | null>(null);
  const [activityNotes, setActivityNotes] = useState('');
  const [fuOpen, setFuOpen] = useState(false);
  const [fuDate, setFuDate] = useState('');
  const [fuNotes, setFuNotes] = useState('');
  const [saving, setSaving] = useState(false);

  if (loading && !data) return <LoadingSkeleton />;
  if (error) return <ErrorState message={error} onRetry={() => void refresh()} />;
  if (!data || !session) return null;

  const lead = data.leads.find((l) => l.id === id);
  if (!lead) {
    return (
      <div className="card">
        <EmptyState
          title="Lead not found or unauthorized"
          description="This lead does not exist or lies outside your permitted access scope."
          action={
            <button type="button" className="btn btn-primary btn-sm" onClick={() => navigate('/leads')}>
              Back to Leads
            </button>
          }
        />
      </div>
    );
  }

  const stage = data.lead_stages.find((s) => s.id === lead.stage_id);
  const priority = computeLeadPriority(lead, stage, data.follow_ups, data.meetings);
  const stale = isStaleLead(lead, stage);
  const activities = data.lead_activities.filter((a) => a.lead_id === lead.id);
  const stageHistory = data.lead_stage_history.filter((h) => h.lead_id === lead.id);
  const followUps = data.follow_ups.filter((f) => f.lead_id === lead.id);

  const handleSaveActivity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activityModal || !activityNotes.trim()) return;
    setSaving(true);
    try {
      await recordActivity(session, lead.id, activityModal, activityNotes);
      await refresh();
      showToast('Activity logged', 'success');
      setActivityModal(null);
      setActivityNotes('');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to log activity', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveFollowUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fuDate) return;
    setSaving(true);
    try {
      await createFollowUp(session, lead.id, new Date(fuDate).toISOString(), fuNotes);
      await refresh();
      showToast('Follow-up scheduled', 'success');
      setFuOpen(false);
      setFuDate('');
      setFuNotes('');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to schedule follow-up', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex-col gap-4">
      <div className="page-header">
        <div>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            style={{ padding: 0, minHeight: 28, marginBottom: 4 }}
            onClick={() => navigate('/leads')}
          >
            <ArrowLeft size={15} /> Back to Leads
          </button>
          <h1>
            {lead.customer_name} <span className="text-muted text-sm font-medium">({lead.lead_code})</span>
          </h1>
          <div className="flex items-center gap-2 flex-wrap mt-2">
            <span
              className="badge"
              style={{ background: `${stage?.color ?? '#2563EB'}1a`, color: stage?.color ?? '#1d4ed8' }}
            >
              {stage?.name}
            </span>
            <span
              className={`badge ${
                priority.level === 'High'
                  ? 'badge-error'
                  : priority.level === 'Medium'
                    ? 'badge-warning'
                    : 'badge-neutral'
              }`}
            >
              Priority: {priority.level}
            </span>
            {stale && <span className="badge badge-error">Stale ({daysSince(lead.last_activity_at)}d inactive)</span>}
            {lead.policy_confirmed && <span className="badge badge-success">Policy Confirmed</span>}
          </div>
        </div>

        <div className="flex gap-2 flex-wrap">
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setStageOpen(true)}>
            <GitBranch size={15} /> Update Stage
          </button>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => setEditOpen(true)}>
            <Edit3 size={15} /> Edit
          </button>
          {canReassignLeads(session.profile.role) && (
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setReassignOpen(true)}>
              <ArrowRightLeft size={15} /> Reassign
            </button>
          )}
        </div>
      </div>

      {/* Priority explanation banner */}
      <div className="info-banner">
        <span>
          <strong>Smart Priority ({priority.level}):</strong> {priority.reasons.join(' · ')}
        </span>
      </div>

      {/* Quick Interaction Buttons */}
      <div className="flex gap-2 flex-wrap">
        <a className="btn btn-outline btn-sm" href={`tel:${lead.primary_mobile}`}>
          <Phone size={14} /> Call Now
        </a>
        <button type="button" className="btn btn-outline btn-sm" onClick={() => setActivityModal('call_recorded')}>
          <PhoneCall size={14} /> Log Call
        </button>
        <button type="button" className="btn btn-outline btn-sm" onClick={() => setActivityModal('visit_recorded')}>
          <Users size={14} /> Log Visit
        </button>
        <button type="button" className="btn btn-accent btn-sm" onClick={() => setFuOpen(true)}>
          <CalendarPlus size={14} /> Schedule Follow-Up
        </button>
      </div>

      <div className="grid-2">
        {/* Customer Profile */}
        <div className="card flex-col gap-3">
          <h2>Customer Details</h2>
          <div className="form-grid" style={{ gap: 12 }}>
            <div>
              <div className="text-xs text-muted">Primary Mobile</div>
              <div className="font-semibold tabular-nums flex items-center gap-1">
                <Phone size={13} /> {lead.primary_mobile}
              </div>
            </div>
            <div>
              <div className="text-xs text-muted">Alternative Mobile</div>
              <div className="font-semibold tabular-nums">{lead.alt_mobile ?? '—'}</div>
            </div>
            <div>
              <div className="text-xs text-muted">Email</div>
              <div className="font-semibold flex items-center gap-1 truncate">
                <Mail size={13} /> {lead.email ?? '—'}
              </div>
            </div>
            <div>
              <div className="text-xs text-muted">Area</div>
              <div className="font-semibold flex items-center gap-1">
                <MapPin size={13} /> {lead.area}
              </div>
            </div>
            <div>
              <div className="text-xs text-muted">Occupation</div>
              <div className="font-semibold">{lead.occupation ?? '—'}</div>
            </div>
            <div>
              <div className="text-xs text-muted">Source</div>
              <div className="font-semibold">{getSourceName(lead.source_id)}</div>
            </div>
            <div>
              <div className="text-xs text-muted">Product Interest</div>
              <div className="font-semibold">{getProductName(lead.product_id)}</div>
            </div>
            <div>
              <div className="text-xs text-muted">Expected Premium</div>
              <div className="font-semibold tabular-nums">{formatCurrency(lead.expected_annual_premium)}</div>
            </div>
            {lead.policy_confirmed && (
              <>
                <div>
                  <div className="text-xs text-muted">Actual Annual Premium</div>
                  <div className="font-bold text-success tabular-nums">{formatCurrency(lead.actual_annual_premium)}</div>
                </div>
                <div>
                  <div className="text-xs text-muted">Policy Issue Date</div>
                  <div className="font-semibold">{formatShortDate(lead.policy_issue_date)}</div>
                </div>
              </>
            )}
            {lead.lost_reason && (
              <div className="span-2">
                <div className="text-xs text-error font-semibold">Lost Reason</div>
                <div className="text-sm">{lead.lost_reason}</div>
              </div>
            )}
            <div>
              <div className="text-xs text-muted">Assigned Agent</div>
              <div className="font-semibold">{getAgentName(lead.agent_id)}</div>
            </div>
            <div>
              <div className="text-xs text-muted">Development Officer</div>
              <div className="font-semibold">{getDOName(lead.do_id)}</div>
            </div>
          </div>
          {lead.notes && (
            <div style={{ paddingTop: 10, borderTop: '1px solid var(--color-border)' }}>
              <div className="text-xs text-muted mb-1">Notes</div>
              <p className="text-sm text-secondary">{lead.notes}</p>
            </div>
          )}
        </div>

        {/* Stage History & Follow-ups */}
        <div className="flex-col gap-4">
          <div className="card">
            <h2 className="mb-3">Stage History ({stageHistory.length})</h2>
            {stageHistory.length === 0 ? (
              <p className="text-sm text-muted">No stage transitions recorded yet.</p>
            ) : (
              <div className="flex-col gap-2">
                {stageHistory.map((h) => (
                  <div
                    key={h.id}
                    style={{ padding: 10, borderRadius: 10, background: 'var(--color-surface-alt)', border: '1px solid var(--color-border)' }}
                  >
                    <div className="text-sm font-semibold">
                      {h.from_stage_id ? `${getStageName(h.from_stage_id)} → ` : 'Created → '}
                      {getStageName(h.to_stage_id)}
                    </div>
                    {h.notes && <div className="text-xs text-secondary">{h.notes}</div>}
                    {h.reopen_reason && <div className="text-xs text-warning">Reopen reason: {h.reopen_reason}</div>}
                    <div className="text-xs text-muted" style={{ marginTop: 3 }}>
                      {getProfileName(h.changed_by)} · {formatDateTime(h.changed_at)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="card">
            <h2 className="mb-3">Follow-Ups ({followUps.length})</h2>
            {followUps.length === 0 ? (
              <p className="text-sm text-muted">No follow-ups scheduled for this lead.</p>
            ) : (
              <div className="flex-col gap-2">
                {followUps.map((f) => (
                  <div
                    key={f.id}
                    style={{ padding: 10, borderRadius: 10, border: '1px solid var(--color-border)', display: 'flex', justifyContent: 'space-between', gap: 8 }}
                  >
                    <div>
                      <div className="text-sm font-semibold">{formatDateTime(f.scheduled_at)}</div>
                      <div className="text-xs text-muted">{f.notes ?? 'Follow-up call'}</div>
                    </div>
                    <span className={`badge ${f.status === 'completed' ? 'badge-success' : f.status === 'cancelled' ? 'badge-neutral' : 'badge-warning'}`}>
                      {f.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Activity Timeline */}
      <div className="card">
        <h2 className="mb-3">Chronological Activity Timeline ({activities.length})</h2>
        {activities.length === 0 ? (
          <p className="text-sm text-muted">No recorded activities yet.</p>
        ) : (
          <div className="timeline">
            {activities.map((a) => (
              <div key={a.id} className="timeline-item">
                <span className="timeline-dot" />
                <div className="text-sm font-semibold">{a.description}</div>
                <div className="text-xs text-muted">
                  {a.activity_type.replace(/_/g, ' ')} · {getProfileName(a.acting_user_id)} · {formatDateTime(a.created_at)}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <LeadFormModal open={editOpen} onClose={() => setEditOpen(false)} existingLead={lead} />
      <StageTransitionModal open={stageOpen} onClose={() => setStageOpen(false)} lead={lead} />
      <ReassignLeadModal open={reassignOpen} onClose={() => setReassignOpen(false)} lead={lead} />

      <Modal
        open={Boolean(activityModal)}
        onClose={() => setActivityModal(null)}
        title={activityModal === 'call_recorded' ? 'Log Customer Call' : 'Log Customer Visit'}
        footer={
          <>
            <button type="button" className="btn btn-outline" onClick={() => setActivityModal(null)}>
              Cancel
            </button>
            <button type="submit" form="act-form" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving...' : 'Save Activity'}
            </button>
          </>
        }
      >
        <form id="act-form" onSubmit={(e) => void handleSaveActivity(e)} className="field">
          <label htmlFor="act-notes">Summary Notes *</label>
          <textarea
            id="act-notes"
            className="textarea"
            value={activityNotes}
            onChange={(e) => setActivityNotes(e.target.value)}
            placeholder="Record outcome of interaction..."
            required
          />
        </form>
      </Modal>

      <Modal
        open={fuOpen}
        onClose={() => setFuOpen(false)}
        title="Schedule Follow-Up"
        footer={
          <>
            <button type="button" className="btn btn-outline" onClick={() => setFuOpen(false)}>
              Cancel
            </button>
            <button type="submit" form="fu-form" className="btn btn-primary" disabled={saving}>
              {saving ? 'Scheduling...' : 'Schedule'}
            </button>
          </>
        }
      >
        <form id="fu-form" onSubmit={(e) => void handleSaveFollowUp(e)} className="flex-col gap-3">
          <div className="field">
            <label htmlFor="fu-dt">Date & Time *</label>
            <input
              id="fu-dt"
              type="datetime-local"
              className="input"
              value={fuDate}
              onChange={(e) => setFuDate(e.target.value)}
              required
            />
          </div>
          <div className="field">
            <label htmlFor="fu-notes">Notes</label>
            <textarea
              id="fu-notes"
              className="textarea"
              value={fuNotes}
              onChange={(e) => setFuNotes(e.target.value)}
              placeholder="Purpose of next follow-up..."
            />
          </div>
        </form>
      </Modal>
    </div>
  );
};
