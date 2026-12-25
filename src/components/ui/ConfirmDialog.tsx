import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { Modal } from './Modal';

interface ConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  loading?: boolean;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  open,
  onClose,
  onConfirm,
  title,
  message,
  confirmLabel = 'Confirm',
  danger = true,
  loading = false,
}) => (
  <Modal
    open={open}
    onClose={onClose}
    title={title}
    footer={
      <>
        <button type="button" className="btn btn-outline" onClick={onClose} disabled={loading}>
          Cancel
        </button>
        <button
          type="button"
          className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`}
          onClick={() => void onConfirm()}
          disabled={loading}
        >
          {loading ? 'Processing...' : confirmLabel}
        </button>
      </>
    }
  >
    <div className="flex items-start gap-3">
      <div
        className="kpi-icon"
        style={{
          background: danger ? 'var(--color-error-soft)' : 'var(--color-warning-soft)',
          color: danger ? 'var(--color-error)' : 'var(--color-warning)',
        }}
      >
        <AlertTriangle size={20} />
      </div>
      <p className="text-sm text-secondary" style={{ lineHeight: 1.55 }}>
        {message}
      </p>
    </div>
  </Modal>
);
