import React, { createContext, useCallback, useContext, useState } from 'react';
import { AlertCircle, CheckCircle2, Info, X, AlertTriangle } from 'lucide-react';

export type ToastVariant = 'success' | 'error' | 'warning' | 'info';

interface ToastItem {
  id: string;
  title: string;
  description?: string;
  variant: ToastVariant;
}

interface ToastContextValue {
  showToast: (title: string, variant?: ToastVariant, description?: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (title: string, variant: ToastVariant = 'info', description?: string) => {
      const id = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
      setToasts((prev) => [...prev.slice(-3), { id, title, description, variant }]);
      window.setTimeout(() => dismiss(id), 4200);
    },
    [dismiss],
  );

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <div className="toast-container" aria-live="polite" aria-atomic="true">
        {toasts.map((t) => {
          const Icon =
            t.variant === 'success'
              ? CheckCircle2
              : t.variant === 'error'
                ? AlertCircle
                : t.variant === 'warning'
                  ? AlertTriangle
                  : Info;
          const color =
            t.variant === 'success'
              ? '#16a34a'
              : t.variant === 'error'
                ? '#dc2626'
                : t.variant === 'warning'
                  ? '#d97706'
                  : '#1d4ed8';
          return (
            <div key={t.id} className={`toast ${t.variant}`} role="status">
              <Icon size={18} color={color} style={{ flexShrink: 0, marginTop: 1 }} />
              <div className="flex-1">
                <div className="font-semibold text-sm">{t.title}</div>
                {t.description && (
                  <div className="text-xs text-muted" style={{ marginTop: 2 }}>
                    {t.description}
                  </div>
                )}
              </div>
              <button
                type="button"
                className="icon-btn"
                style={{ width: 26, height: 26, minWidth: 26 }}
                onClick={() => dismiss(t.id)}
                aria-label="Dismiss notification"
              >
                <X size={14} />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
};

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within ToastProvider');
  return ctx;
}
