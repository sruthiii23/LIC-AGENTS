import React, { useEffect, useState } from 'react';
import { useAppData } from '../../contexts/AppDataContext';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { reassignLead } from '../../services/dataService';
import type { Lead } from '../../types/domain';
import { Modal } from '../ui/Modal';

interface ReassignLeadModalProps {
  open: boolean;
  onClose: () => void;
  lead: Lead | null;
}

export const ReassignLeadModal: React.FC<ReassignLeadModalProps> = ({ open, onClose, lead }) => {
  const { session } = useAuth();
  const { data, refresh, getProfileName, getDOName } = useAppData();
  const { showToast } = useToast();

  const [newAgentId, setNewAgentId] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const candidates = (data?.agents ?? []).filter((a) => {
    if (!a.is_active || a.id === lead?.agent_id) return false;
    if (session?.profile.role === 'do') return a.do_id === session.doRecord?.id;
    return true;
  });

  useEffect(() => {
    if (!open) return;
    setError(null);
    setReason('');
    setNewAgentId(candidates[0]?.id ?? '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, lead]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session || !lead || !newAgentId) return;
    setError(null);
    setSaving(true);
    try {
      await reassignLead(session, lead.id, newAgentId, reason);
      await refresh();
      showToast('Lead reassigned', 'success', `${lead.lead_code} ownership updated.`);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reassign lead.');
    } finally {
      setSaving(false);
    }
  };

  if (!lead) return null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Reassign Lead"
      subtitle={`${lead.lead_code} · ${lead.customer_name}`}
      footer={
        <>
          <button type="button" className="btn btn-outline" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button
            type="submit"
            form="reassign-form"
            className="btn btn-primary"
            disabled={saving || candidates.length === 0}
          >
            {saving ? 'Reassigning...' : 'Reassign Lead'}
          </button>
        </>
      }
    >
      <form id="reassign-form" onSubmit={(e) => void handleSubmit(e)} className="flex-col gap-3">
        {error && <div className="error-box">{error}</div>}
        {candidates.length === 0 ? (
          <div className="info-banner">No other active agents are available within your permitted scope.</div>
        ) : (
          <>
            <div className="field">
              <label htmlFor="reassign-agent">New Assigned Agent *</label>
              <select
                id="reassign-agent"
                className="select"
                value={newAgentId}
                onChange={(e) => setNewAgentId(e.target.value)}
              >
                {candidates.map((a) => (
                  <option key={a.id} value={a.id}>
                    {getProfileName(a.profile_id)} ({a.agent_code}) – {getDOName(a.do_id)}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="reassign-reason">Reason (optional)</label>
              <textarea
                id="reassign-reason"
                className="textarea"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g. Territory balancing, agent leave..."
              />
            </div>
          </>
        )}
      </form>
    </Modal>
  );
};
