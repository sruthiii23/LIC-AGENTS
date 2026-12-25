import React, { useEffect, useState } from 'react';
import { useAppData } from '../../contexts/AppDataContext';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { transitionLeadStage } from '../../services/dataService';
import type { Lead } from '../../types/domain';
import { canIssueOrReopen } from '../../utils/rbac';
import { Modal } from '../ui/Modal';

interface StageTransitionModalProps {
  open: boolean;
  onClose: () => void;
  lead: Lead | null;
  defaultStageId?: string;
}

export const StageTransitionModal: React.FC<StageTransitionModalProps> = ({
  open,
  onClose,
  lead,
  defaultStageId,
}) => {
  const { session } = useAuth();
  const { data, refresh } = useAppData();
  const { showToast } = useToast();

  const [toStageId, setToStageId] = useState('');
  const [notes, setNotes] = useState('');
  const [actualPremium, setActualPremium] = useState('');
  const [issueDate, setIssueDate] = useState(new Date().toISOString().slice(0, 10));
  const [lostReason, setLostReason] = useState('');
  const [reopenReason, setReopenReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const stages = (data?.lead_stages ?? []).filter((s) => s.is_active);
  const fromStage = stages.find((s) => s.id === lead?.stage_id);
  const toStage = stages.find((s) => s.id === toStageId);
  const isReopening = Boolean(fromStage?.is_terminal && toStage && !toStage.is_terminal);
  const roleAllowed = session ? canIssueOrReopen(session.profile.role) : false;

  useEffect(() => {
    if (!open || !lead) return;
    setError(null);
    setNotes('');
    setLostReason('');
    setReopenReason('');
    setActualPremium(String(lead.actual_annual_premium ?? lead.expected_annual_premium ?? ''));
    setIssueDate(new Date().toISOString().slice(0, 10));
    const fallback = stages.find((s) => s.id !== lead.stage_id)?.id ?? '';
    setToStageId(defaultStageId && defaultStageId !== lead.stage_id ? defaultStageId : fallback);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, lead, defaultStageId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session || !lead) return;
    setError(null);
    setSaving(true);
    try {
      await transitionLeadStage(session, {
        lead_id: lead.id,
        to_stage_id: toStageId,
        notes,
        actual_annual_premium: toStage?.terminal_outcome === 'won' ? Number(actualPremium) : undefined,
        policy_issue_date: toStage?.terminal_outcome === 'won' ? issueDate : undefined,
        lost_reason: toStage?.terminal_outcome === 'lost' ? lostReason : undefined,
        reopen_reason: isReopening ? reopenReason : undefined,
      });
      await refresh();
      showToast('Stage updated', 'success', `${lead.customer_name} moved to ${toStage?.name}.`);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to transition stage.');
    } finally {
      setSaving(false);
    }
  };

  if (!lead) return null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Update Lead Stage"
      subtitle={`${lead.lead_code} · ${lead.customer_name} (Current: ${fromStage?.name ?? '—'})`}
      footer={
        <>
          <button type="button" className="btn btn-outline" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="submit" form="stage-form" className="btn btn-primary" disabled={saving}>
            {saving ? 'Updating...' : 'Confirm Transition'}
          </button>
        </>
      }
    >
      <form id="stage-form" onSubmit={(e) => void handleSubmit(e)} className="flex-col gap-3">
        {error && <div className="error-box">{error}</div>}
        <div className="field">
          <label htmlFor="to-stage">Target Stage *</label>
          <select
            id="to-stage"
            className="select"
            value={toStageId}
            onChange={(e) => setToStageId(e.target.value)}
          >
            {stages
              .filter((s) => s.id !== lead.stage_id)
              .map((s) => (
                <option
                  key={s.id}
                  value={s.id}
                  disabled={s.terminal_outcome === 'won' && !roleAllowed}
                >
                  {s.name}
                  {s.terminal_outcome === 'won' && !roleAllowed ? ' (DO / Admin only)' : ''}
                </option>
              ))}
          </select>
        </div>

        {isReopening && (
          <div className="field">
            <label htmlFor="reopen-reason">Reason to Reopen Terminal Lead *</label>
            <textarea
              id="reopen-reason"
              className="textarea"
              value={reopenReason}
              onChange={(e) => setReopenReason(e.target.value)}
              placeholder="Explain why this closed lead is being reopened (min 5 chars)..."
              required
            />
          </div>
        )}

        {toStage?.terminal_outcome === 'won' && (
          <>
            <div className="info-banner">
              Policy Issued confirmation counts directly toward monthly policies issued and actual premium targets.
            </div>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="actual-premium">Actual Annual Premium (₹) *</label>
                <input
                  id="actual-premium"
                  type="number"
                  min="1"
                  className="input"
                  value={actualPremium}
                  onChange={(e) => setActualPremium(e.target.value)}
                  required
                />
              </div>
              <div className="field">
                <label htmlFor="issue-date">Policy Issue Date *</label>
                <input
                  id="issue-date"
                  type="date"
                  className="input"
                  value={issueDate}
                  onChange={(e) => setIssueDate(e.target.value)}
                  required
                />
              </div>
            </div>
          </>
        )}

        {toStage?.terminal_outcome === 'lost' && (
          <div className="field">
            <label htmlFor="lost-reason">Reason for Losing Lead *</label>
            <textarea
              id="lost-reason"
              className="textarea"
              value={lostReason}
              onChange={(e) => setLostReason(e.target.value)}
              placeholder="e.g. Budget constraint, chose competitor, not reachable..."
              required
            />
          </div>
        )}

        <div className="field">
          <label htmlFor="stage-notes">Transition Notes (optional)</label>
          <textarea
            id="stage-notes"
            className="textarea"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Record summary of discussion or next step..."
          />
        </div>
      </form>
    </Modal>
  );
};
