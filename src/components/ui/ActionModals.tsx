import React, { useMemo, useState } from 'react';
import { Calendar, PhoneCall, PlusCircle, Search, Users } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAppData } from '../../contexts/AppDataContext';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { createFollowUp, createMeeting, recordActivity } from '../../services/dataService';
import { Modal } from './Modal';

interface QuickActionModalProps {
  open: boolean;
  onClose: () => void;
  onOpenNewLead: () => void;
}

type ActionTab = 'menu' | 'call' | 'visit' | 'followup' | 'meeting';

export const QuickActionModal: React.FC<QuickActionModalProps> = ({
  open,
  onClose,
  onOpenNewLead,
}) => {
  const { session } = useAuth();
  const { data, refresh } = useAppData();
  const { showToast } = useToast();

  const [tab, setTab] = useState<ActionTab>('menu');
  const [leadId, setLeadId] = useState('');
  const [notes, setNotes] = useState('');
  const [dateTime, setDateTime] = useState('');
  const [purpose, setPurpose] = useState('');
  const [meetingType, setMeetingType] = useState<'in_person' | 'phone' | 'video'>('in_person');
  const [withRole, setWithRole] = useState<'do' | 'master_admin'>('do');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeLeads = (data?.leads ?? []).filter((l) => !l.is_archived);
  const activeAgents = (data?.agents ?? []).filter((a) => a.is_active);

  const reset = () => {
    setTab('menu');
    setLeadId(activeLeads[0]?.id ?? '');
    setNotes('');
    setDateTime('');
    setPurpose('');
    setError(null);
  };

  const handleClose = () => {
    reset();
    onClose();
  };

  const submitQuick = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session) return;
    setError(null);
    setSaving(true);
    try {
      if (tab === 'call' || tab === 'visit') {
        if (!leadId || !notes.trim()) throw new Error('Select a lead and enter summary notes.');
        await recordActivity(
          session,
          leadId,
          tab === 'call' ? 'call_recorded' : 'visit_recorded',
          notes,
        );
        showToast(tab === 'call' ? 'Call recorded' : 'Visit recorded', 'success');
      } else if (tab === 'followup') {
        if (!leadId || !dateTime) throw new Error('Select a lead and scheduled date/time.');
        await createFollowUp(session, leadId, new Date(dateTime).toISOString(), notes);
        showToast('Follow-up scheduled', 'success');
      } else if (tab === 'meeting') {
        const agentId = session.agentRecord?.id ?? activeAgents[0]?.id;
        if (!agentId) throw new Error('No active agent found.');
        if (!purpose.trim() || !dateTime) throw new Error('Enter meeting purpose and proposed date/time.');
        await createMeeting(session, {
          lead_id: leadId || null,
          agent_id: agentId,
          requested_with_role: withRole,
          purpose,
          meeting_type: meetingType,
          proposed_at: new Date(dateTime).toISOString(),
          notes,
        });
        showToast('Meeting requested', 'success');
      }
      await refresh();
      handleClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title={
        tab === 'menu'
          ? 'Quick Action Center'
          : tab === 'call'
            ? 'Record Call'
            : tab === 'visit'
              ? 'Record Customer Visit'
              : tab === 'followup'
                ? 'Schedule Follow-Up'
                : 'Request Meeting'
      }
      subtitle="Instant field productivity shortcuts"
    >
      {tab === 'menu' ? (
        <div className="form-grid">
          <button
            type="button"
            className="demo-cred-btn"
            style={{ padding: 14 }}
            onClick={() => {
              handleClose();
              onOpenNewLead();
            }}
          >
            <span className="flex items-center gap-3 font-semibold text-sm">
              <PlusCircle size={20} color="#0D9488" /> Add New Lead
            </span>
          </button>
          <button
            type="button"
            className="demo-cred-btn"
            style={{ padding: 14 }}
            onClick={() => {
              setLeadId(activeLeads[0]?.id ?? '');
              setTab('call');
            }}
          >
            <span className="flex items-center gap-3 font-semibold text-sm">
              <PhoneCall size={20} color="#1D4ED8" /> Record Call
            </span>
          </button>
          <button
            type="button"
            className="demo-cred-btn"
            style={{ padding: 14 }}
            onClick={() => {
              setLeadId(activeLeads[0]?.id ?? '');
              setTab('visit');
            }}
          >
            <span className="flex items-center gap-3 font-semibold text-sm">
              <Users size={20} color="#7C3AED" /> Record Visit
            </span>
          </button>
          <button
            type="button"
            className="demo-cred-btn"
            style={{ padding: 14 }}
            onClick={() => {
              setLeadId(activeLeads[0]?.id ?? '');
              setTab('followup');
            }}
          >
            <span className="flex items-center gap-3 font-semibold text-sm">
              <Calendar size={20} color="#D97706" /> Schedule Follow-Up
            </span>
          </button>
          <button
            type="button"
            className="demo-cred-btn span-2"
            style={{ padding: 14 }}
            onClick={() => {
              setLeadId(activeLeads[0]?.id ?? '');
              setTab('meeting');
            }}
          >
            <span className="flex items-center gap-3 font-semibold text-sm">
              <Calendar size={20} color="#0F1F3D" /> Request Meeting with DO / Master Admin
            </span>
          </button>
        </div>
      ) : (
        <form onSubmit={(e) => void submitQuick(e)} className="flex-col gap-3">
          {error && <div className="error-box">{error}</div>}
          <div className="field">
            <label htmlFor="qa-lead">{tab === 'meeting' ? 'Related Lead (optional)' : 'Select Lead *'}</label>
            <select id="qa-lead" className="select" value={leadId} onChange={(e) => setLeadId(e.target.value)}>
              {tab === 'meeting' && <option value="">None (General meeting)</option>}
              {activeLeads.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.lead_code} – {l.customer_name} ({l.primary_mobile})
                </option>
              ))}
            </select>
          </div>

          {tab === 'meeting' && (
            <>
              <div className="field">
                <label htmlFor="qa-purpose">Meeting Purpose *</label>
                <input
                  id="qa-purpose"
                  className="input"
                  value={purpose}
                  onChange={(e) => setPurpose(e.target.value)}
                  placeholder="e.g. Joint proposal discussion"
                  required
                />
              </div>
              <div className="form-grid">
                <div className="field">
                  <label htmlFor="qa-with">Request With</label>
                  <select id="qa-with" className="select" value={withRole} onChange={(e) => setWithRole(e.target.value as 'do' | 'master_admin')}>
                    <option value="do">Development Officer</option>
                    <option value="master_admin">Master Admin</option>
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="qa-type">Meeting Type</label>
                  <select id="qa-type" className="select" value={meetingType} onChange={(e) => setMeetingType(e.target.value as 'in_person' | 'phone' | 'video')}>
                    <option value="in_person">In-Person</option>
                    <option value="video">Video Call</option>
                    <option value="phone">Phone Call</option>
                  </select>
                </div>
              </div>
            </>
          )}

          {(tab === 'followup' || tab === 'meeting') && (
            <div className="field">
              <label htmlFor="qa-dt">Date & Time *</label>
              <input
                id="qa-dt"
                type="datetime-local"
                className="input"
                value={dateTime}
                onChange={(e) => setDateTime(e.target.value)}
                required
              />
            </div>
          )}

          <div className="field">
            <label htmlFor="qa-notes">{tab === 'call' || tab === 'visit' ? 'Interaction Summary *' : 'Notes'}</label>
            <textarea
              id="qa-notes"
              className="textarea"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Write brief factual notes..."
              required={tab === 'call' || tab === 'visit'}
            />
          </div>

          <div className="flex justify-between gap-2 mt-2">
            <button type="button" className="btn btn-outline" onClick={() => setTab('menu')}>
              Back
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving...' : 'Save'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
};

interface GlobalSearchModalProps {
  open: boolean;
  onClose: () => void;
}

export const GlobalSearchModal: React.FC<GlobalSearchModalProps> = ({ open, onClose }) => {
  const { data, getAgentName, getStageName } = useAppData();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');

  const q = query.trim().toLowerCase();

  const results = useMemo(() => {
    if (!data || !q) return { leads: [], agents: [] };
    const leads = data.leads
      .filter((l) => {
        const agentName = getAgentName(l.agent_id).toLowerCase();
        return (
          l.customer_name.toLowerCase().includes(q) ||
          l.primary_mobile.includes(q) ||
          l.lead_code.toLowerCase().includes(q) ||
          l.area.toLowerCase().includes(q) ||
          agentName.includes(q)
        );
      })
      .slice(0, 8);

    const agents = data.agents
      .filter((a) => {
        const p = data.profiles.find((pr) => pr.id === a.profile_id);
        return (
          a.agent_code.toLowerCase().includes(q) ||
          a.territory.toLowerCase().includes(q) ||
          (p?.full_name.toLowerCase().includes(q) ?? false)
        );
      })
      .slice(0, 5);

    return { leads, agents };
  }, [data, getAgentName, q]);

  return (
    <Modal open={open} onClose={onClose} title="Global Search" subtitle="Search authorized leads, mobiles, IDs, and agents">
      <div className="flex-col gap-3">
        <div className="search-box">
          <Search size={18} />
          <input
            autoFocus
            className="input"
            placeholder="Name, 10-digit mobile, LT-1001, or agent..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>

        {!q ? (
          <p className="text-xs text-muted text-center" style={{ padding: '20px 0' }}>
            Start typing to search strictly within your permitted records.
          </p>
        ) : results.leads.length === 0 && results.agents.length === 0 ? (
          <p className="text-sm text-muted text-center" style={{ padding: '20px 0' }}>
            No matching authorized records found for &ldquo;{query}&rdquo;.
          </p>
        ) : (
          <div className="flex-col gap-3">
            {results.leads.length > 0 && (
              <div className="flex-col gap-2">
                <div className="text-xs font-semibold text-muted">LEADS ({results.leads.length})</div>
                {results.leads.map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    className="demo-cred-btn"
                    onClick={() => {
                      onClose();
                      navigate(`/leads/${l.id}`);
                    }}
                  >
                    <div>
                      <div className="font-semibold text-sm" style={{ color: 'var(--color-primary)' }}>
                        {l.customer_name} <span className="text-muted text-xs">({l.lead_code})</span>
                      </div>
                      <div className="text-xs text-muted">
                        {l.primary_mobile} · {getAgentName(l.agent_id)}
                      </div>
                    </div>
                    <span className="badge badge-primary">{getStageName(l.stage_id)}</span>
                  </button>
                ))}
              </div>
            )}

            {results.agents.length > 0 && (
              <div className="flex-col gap-2">
                <div className="text-xs font-semibold text-muted">AGENTS ({results.agents.length})</div>
                {results.agents.map((a) => {
                  const p = data?.profiles.find((pr) => pr.id === a.profile_id);
                  return (
                    <button
                      key={a.id}
                      type="button"
                      className="demo-cred-btn"
                      onClick={() => {
                        onClose();
                        navigate('/team');
                      }}
                    >
                      <div>
                        <div className="font-semibold text-sm">{p?.full_name ?? a.agent_code}</div>
                        <div className="text-xs text-muted">{a.agent_code} · {a.territory}</div>
                      </div>
                      <span className="badge badge-teal">Agent</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
};
