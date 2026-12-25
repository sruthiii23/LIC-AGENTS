import React, { useState } from 'react';
import { Eye, GitBranch } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { StageTransitionModal } from '../components/leads/StageTransitionModal';
import { ErrorState, LoadingSkeleton } from '../components/ui/Feedback';
import { useAppData } from '../contexts/AppDataContext';
import type { Lead } from '../types/domain';
import { formatCurrency } from '../utils/metrics';

export const PipelinePage: React.FC = () => {
  const { data, loading, error, refresh, getAgentName, getProductName } = useAppData();
  const navigate = useNavigate();

  const [selectedStageId, setSelectedStageId] = useState<string>('all');
  const [transitionLead, setTransitionLead] = useState<Lead | null>(null);

  if (loading && !data) return <LoadingSkeleton />;
  if (error) return <ErrorState message={error} onRetry={() => void refresh()} />;
  if (!data) return null;

  const activeLeads = data.leads.filter((l) => !l.is_archived);
  const stages = data.lead_stages.filter((s) => s.is_active);
  const visibleStages = selectedStageId === 'all' ? stages : stages.filter((s) => s.id === selectedStageId);

  return (
    <div className="flex-col gap-4">
      <div className="page-header">
        <div>
          <div className="breadcrumbs">LeadTrack / Pipeline</div>
          <h1>Lead Pipeline</h1>
          <p className="text-sm text-muted">
            Visual 8-stage journey. Swipe horizontally on mobile to browse stages.
          </p>
        </div>
      </div>

      <div className="tabs" role="tablist" aria-label="Filter pipeline stage">
        <button
          type="button"
          className={`tab ${selectedStageId === 'all' ? 'active' : ''}`}
          onClick={() => setSelectedStageId('all')}
        >
          All ({activeLeads.length})
        </button>
        {stages.map((s) => {
          const count = activeLeads.filter((l) => l.stage_id === s.id).length;
          return (
            <button
              key={s.id}
              type="button"
              className={`tab ${selectedStageId === s.id ? 'active' : ''}`}
              onClick={() => setSelectedStageId(s.id)}
            >
              <span
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: '50%',
                  background: selectedStageId === s.id ? '#fff' : s.color,
                  display: 'inline-block',
                }}
              />
              {s.name} ({count})
            </button>
          );
        })}
      </div>

      <div className="pipeline-board">
        {visibleStages.map((stage) => {
          const leadsInStage = activeLeads.filter((l) => l.stage_id === stage.id);
          const stageSum = leadsInStage.reduce(
            (sum, l) => sum + (l.policy_confirmed ? (l.actual_annual_premium ?? 0) : l.expected_annual_premium),
            0,
          );
          return (
            <div key={stage.id} className="pipeline-col">
              <div className="flex items-center justify-between" style={{ paddingBottom: 6, borderBottom: `3px solid ${stage.color}` }}>
                <div>
                  <div className="font-bold text-sm" style={{ color: 'var(--color-primary)' }}>
                    {stage.name}
                  </div>
                  <div className="text-xs text-muted tabular-nums">{formatCurrency(stageSum)}</div>
                </div>
                <span className="badge badge-neutral">{leadsInStage.length}</span>
              </div>

              {leadsInStage.length === 0 ? (
                <div className="text-xs text-muted text-center" style={{ padding: '20px 8px' }}>
                  No leads in this stage
                </div>
              ) : (
                leadsInStage.map((lead) => (
                  <div key={lead.id} className="pipeline-card">
                    <div className="flex items-start justify-between gap-2">
                      <div style={{ minWidth: 0 }}>
                        <div className="text-xs text-muted">{lead.lead_code}</div>
                        <div className="font-bold text-sm truncate" style={{ color: 'var(--color-primary)' }}>
                          {lead.customer_name}
                        </div>
                      </div>
                      <span className="text-xs font-semibold tabular-nums">
                        {formatCurrency(
                          lead.policy_confirmed ? lead.actual_annual_premium : lead.expected_annual_premium,
                        )}
                      </span>
                    </div>
                    <div className="text-xs text-muted">
                      {getProductName(lead.product_id)} · {getAgentName(lead.agent_id)}
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        className="btn btn-outline btn-sm flex-1"
                        style={{ minHeight: 32 }}
                        onClick={() => navigate(`/leads/${lead.id}`)}
                      >
                        <Eye size={13} /> View
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm flex-1"
                        style={{ minHeight: 32 }}
                        onClick={() => setTransitionLead(lead)}
                      >
                        <GitBranch size={13} /> Move
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          );
        })}
      </div>

      <StageTransitionModal
        open={Boolean(transitionLead)}
        onClose={() => setTransitionLead(null)}
        lead={transitionLead}
      />
    </div>
  );
};
