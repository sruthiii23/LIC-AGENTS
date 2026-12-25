import React from 'react';
import { AlertCircle, Inbox, RefreshCw } from 'lucide-react';

export const LoadingSkeleton: React.FC<{ rows?: number }> = ({ rows = 4 }) => (
  <div className="flex-col gap-3" aria-busy="true" aria-label="Loading content">
    <div className="kpi-grid">
      {[1, 2, 3, 4].map((i) => (
        <div key={i} className="skeleton" style={{ height: 92, borderRadius: 16 }} />
      ))}
    </div>
    <div className="card flex-col gap-3">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="skeleton" style={{ height: 42 }} />
      ))}
    </div>
  </div>
);

export const EmptyState: React.FC<{
  title: string;
  description: string;
  action?: React.ReactNode;
}> = ({ title, description, action }) => (
  <div className="empty-state">
    <Inbox size={36} strokeWidth={1.5} color="#94a3b8" />
    <div className="font-semibold" style={{ color: 'var(--color-primary)' }}>
      {title}
    </div>
    <p className="text-sm text-muted" style={{ maxWidth: 360 }}>
      {description}
    </p>
    {action && <div className="mt-2">{action}</div>}
  </div>
);

export const ErrorState: React.FC<{ message: string; onRetry?: () => void }> = ({
  message,
  onRetry,
}) => (
  <div className="error-box justify-between items-center flex-wrap">
    <div className="flex items-start gap-2">
      <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
      <span>{message}</span>
    </div>
    {onRetry && (
      <button type="button" className="btn btn-outline btn-sm" onClick={onRetry}>
        <RefreshCw size={14} /> Retry
      </button>
    )}
  </div>
);
