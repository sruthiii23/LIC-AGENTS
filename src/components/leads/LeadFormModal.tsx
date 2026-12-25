import React, { useEffect, useState } from 'react';
import { useAppData } from '../../contexts/AppDataContext';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { createLead, updateLead } from '../../services/dataService';
import type { Lead } from '../../types/domain';
import { normalizeMobile, validateLeadForm } from '../../utils/validation';
import { Modal } from '../ui/Modal';

interface LeadFormModalProps {
  open: boolean;
  onClose: () => void;
  existingLead?: Lead | null;
  onSaved?: (lead: Lead) => void;
}

export const LeadFormModal: React.FC<LeadFormModalProps> = ({
  open,
  onClose,
  existingLead,
  onSaved,
}) => {
  const { session } = useAuth();
  const { data, refresh, getProfileName } = useAppData();
  const { showToast } = useToast();

  const [customerName, setCustomerName] = useState('');
  const [primaryMobile, setPrimaryMobile] = useState('');
  const [altMobile, setAltMobile] = useState('');
  const [email, setEmail] = useState('');
  const [area, setArea] = useState('');
  const [occupation, setOccupation] = useState('');
  const [sourceId, setSourceId] = useState('');
  const [productId, setProductId] = useState('');
  const [stageId, setStageId] = useState('');
  const [agentId, setAgentId] = useState('');
  const [expectedPremium, setExpectedPremium] = useState('0');
  const [nextFollowUp, setNextFollowUp] = useState('');
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const activeAgents = (data?.agents ?? []).filter((a) => a.is_active);
  const activeProducts = (data?.products ?? []).filter((p) => p.is_active);
  const activeSources = (data?.lead_sources ?? []).filter((s) => s.is_active);
  const nonTerminalStages = (data?.lead_stages ?? []).filter((s) => s.is_active && !s.is_terminal);

  useEffect(() => {
    if (!open || !data || !session) return;
    setErrors({});
    setSubmitError(null);
    if (existingLead) {
      setCustomerName(existingLead.customer_name);
      setPrimaryMobile(existingLead.primary_mobile);
      setAltMobile(existingLead.alt_mobile ?? '');
      setEmail(existingLead.email ?? '');
      setArea(existingLead.area);
      setOccupation(existingLead.occupation ?? '');
      setSourceId(existingLead.source_id);
      setProductId(existingLead.product_id);
      setStageId(existingLead.stage_id);
      setAgentId(existingLead.agent_id);
      setExpectedPremium(String(existingLead.expected_annual_premium));
      setNextFollowUp(existingLead.next_follow_up_at ? existingLead.next_follow_up_at.slice(0, 16) : '');
      setNotes(existingLead.notes ?? '');
    } else {
      setCustomerName('');
      setPrimaryMobile('');
      setAltMobile('');
      setEmail('');
      setArea('');
      setOccupation('');
      setSourceId(activeSources[0]?.id ?? '');
      setProductId(activeProducts[0]?.id ?? '');
      setStageId(nonTerminalStages[0]?.id ?? '');
      setAgentId(session.agentRecord?.id ?? activeAgents[0]?.id ?? '');
      setExpectedPremium('25000');
      setNextFollowUp('');
      setNotes('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, existingLead]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session || !data) return;

    const validation = validateLeadForm({
      customer_name: customerName,
      primary_mobile: primaryMobile,
      alt_mobile: altMobile,
      email,
      area,
      source_id: sourceId,
      product_id: productId,
      stage_id: stageId,
      agent_id: agentId,
      expected_annual_premium: expectedPremium,
    });

    if (!validation.valid) {
      setErrors(validation.errors);
      return;
    }

    // Client-side team-scoped duplicate check (backend also enforces uniquely)
    const normalized = normalizeMobile(primaryMobile);
    const selectedAgent = data.agents.find((a) => a.id === agentId);
    const dup = data.leads.find(
      (l) =>
        !l.is_archived &&
        l.id !== existingLead?.id &&
        l.do_id === (existingLead?.do_id ?? selectedAgent?.do_id) &&
        l.primary_mobile === normalized,
    );
    if (dup) {
      setErrors({ primary_mobile: `Duplicate mobile in this DO team (${dup.lead_code} – ${dup.customer_name}).` });
      return;
    }

    setErrors({});
    setSubmitError(null);
    setSaving(true);
    try {
      const followUpIso = nextFollowUp ? new Date(nextFollowUp).toISOString() : undefined;
      let saved: Lead;
      if (existingLead) {
        saved = await updateLead(session, existingLead.id, {
          customer_name: customerName,
          primary_mobile: primaryMobile,
          alt_mobile: altMobile,
          email,
          area,
          occupation,
          source_id: sourceId,
          product_id: productId,
          expected_annual_premium: Number(expectedPremium) || 0,
          notes,
          next_follow_up_at: followUpIso,
        });
        showToast('Lead updated', 'success', `${saved.customer_name} saved successfully.`);
      } else {
        saved = await createLead(session, {
          customer_name: customerName,
          primary_mobile: primaryMobile,
          alt_mobile: altMobile,
          email,
          area,
          occupation,
          source_id: sourceId,
          product_id: productId,
          stage_id: stageId,
          agent_id: agentId,
          expected_annual_premium: Number(expectedPremium) || 0,
          notes,
          next_follow_up_at: followUpIso,
        });
        showToast('Lead created', 'success', `${saved.lead_code} – ${saved.customer_name} added.`);
      }
      await refresh();
      onSaved?.(saved);
      onClose();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Could not save lead.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={existingLead ? `Edit Lead – ${existingLead.lead_code}` : 'Add New Lead'}
      subtitle="All required fields are validated before saving to the database."
      footer={
        <>
          <button type="button" className="btn btn-outline" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="submit" form="lead-form" className="btn btn-primary" disabled={saving}>
            {saving ? 'Saving...' : existingLead ? 'Save Changes' : 'Create Lead'}
          </button>
        </>
      }
    >
      <form id="lead-form" onSubmit={(e) => void handleSubmit(e)} noValidate className="flex-col gap-3">
        {submitError && <div className="error-box">{submitError}</div>}
        <div className="form-grid">
          <div className="field">
            <label htmlFor="lead-name">Customer Name *</label>
            <input
              id="lead-name"
              className={`input ${errors.customer_name ? 'error' : ''}`}
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="e.g. Ramesh Sharma"
            />
            {errors.customer_name && <span className="field-error">{errors.customer_name}</span>}
          </div>

          <div className="field">
            <label htmlFor="lead-mobile">Primary Mobile *</label>
            <input
              id="lead-mobile"
              inputMode="tel"
              className={`input ${errors.primary_mobile ? 'error' : ''}`}
              value={primaryMobile}
              onChange={(e) => setPrimaryMobile(e.target.value)}
              placeholder="10-digit mobile number"
            />
            {errors.primary_mobile && <span className="field-error">{errors.primary_mobile}</span>}
          </div>

          <div className="field">
            <label htmlFor="lead-alt">Alternative Mobile</label>
            <input
              id="lead-alt"
              inputMode="tel"
              className={`input ${errors.alt_mobile ? 'error' : ''}`}
              value={altMobile}
              onChange={(e) => setAltMobile(e.target.value)}
              placeholder="Optional 10-digit mobile"
            />
            {errors.alt_mobile && <span className="field-error">{errors.alt_mobile}</span>}
          </div>

          <div className="field">
            <label htmlFor="lead-email">Email Address</label>
            <input
              id="lead-email"
              type="email"
              className={`input ${errors.email ? 'error' : ''}`}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@example.com"
            />
            {errors.email && <span className="field-error">{errors.email}</span>}
          </div>

          <div className="field">
            <label htmlFor="lead-area">Area / Locality *</label>
            <input
              id="lead-area"
              className={`input ${errors.area ? 'error' : ''}`}
              value={area}
              onChange={(e) => setArea(e.target.value)}
              placeholder="e.g. Andheri West"
            />
            {errors.area && <span className="field-error">{errors.area}</span>}
          </div>

          <div className="field">
            <label htmlFor="lead-occ">Occupation</label>
            <input
              id="lead-occ"
              className="input"
              value={occupation}
              onChange={(e) => setOccupation(e.target.value)}
              placeholder="e.g. Software Engineer"
            />
          </div>

          <div className="field">
            <label htmlFor="lead-source">Lead Source *</label>
            <select
              id="lead-source"
              className={`select ${errors.source_id ? 'error' : ''}`}
              value={sourceId}
              onChange={(e) => setSourceId(e.target.value)}
            >
              <option value="">Select source</option>
              {activeSources.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
            {errors.source_id && <span className="field-error">{errors.source_id}</span>}
          </div>

          <div className="field">
            <label htmlFor="lead-product">Product Interest *</label>
            <select
              id="lead-product"
              className={`select ${errors.product_id ? 'error' : ''}`}
              value={productId}
              onChange={(e) => setProductId(e.target.value)}
            >
              <option value="">Select product</option>
              {activeProducts.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
            {errors.product_id && <span className="field-error">{errors.product_id}</span>}
          </div>

          {!existingLead && (
            <>
              <div className="field">
                <label htmlFor="lead-stage">Initial Stage *</label>
                <select
                  id="lead-stage"
                  className={`select ${errors.stage_id ? 'error' : ''}`}
                  value={stageId}
                  onChange={(e) => setStageId(e.target.value)}
                >
                  {nonTerminalStages.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
                {errors.stage_id && <span className="field-error">{errors.stage_id}</span>}
              </div>

              <div className="field">
                <label htmlFor="lead-agent">Assigned Agent *</label>
                <select
                  id="lead-agent"
                  className={`select ${errors.agent_id ? 'error' : ''}`}
                  value={agentId}
                  onChange={(e) => setAgentId(e.target.value)}
                  disabled={session?.profile.role === 'agent'}
                >
                  {activeAgents.map((a) => (
                    <option key={a.id} value={a.id}>
                      {getProfileName(a.profile_id)} ({a.agent_code})
                    </option>
                  ))}
                </select>
                {errors.agent_id && <span className="field-error">{errors.agent_id}</span>}
              </div>
            </>
          )}

          <div className="field">
            <label htmlFor="lead-premium">Expected Annual Premium (₹)</label>
            <input
              id="lead-premium"
              type="number"
              min="0"
              step="500"
              className={`input ${errors.expected_annual_premium ? 'error' : ''}`}
              value={expectedPremium}
              onChange={(e) => setExpectedPremium(e.target.value)}
            />
            {errors.expected_annual_premium && (
              <span className="field-error">{errors.expected_annual_premium}</span>
            )}
          </div>

          <div className="field">
            <label htmlFor="lead-followup">Next Follow-Up Date & Time</label>
            <input
              id="lead-followup"
              type="datetime-local"
              className="input"
              value={nextFollowUp}
              onChange={(e) => setNextFollowUp(e.target.value)}
            />
          </div>

          <div className="field span-2">
            <label htmlFor="lead-notes">Notes</label>
            <textarea
              id="lead-notes"
              className="textarea"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Customer goals, preferred call time, family context..."
            />
          </div>
        </div>
      </form>
    </Modal>
  );
};
