import React, { useState } from 'react';
import { Eye, EyeOff, Lock, Mail, ShieldCheck } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { BrandLogo } from '../components/ui/BrandLogo';
import { Modal } from '../components/ui/Modal';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { DEMO_ACCOUNTS } from '../services/demoSeed';
import { validateLoginForm } from '../utils/validation';

export const LoginPage: React.FC = () => {
  const { login, requestPasswordReset, isDemoMode } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [resetOpen, setResetOpen] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetMsg, setResetMsg] = useState<string | null>(null);
  const [resetLoading, setResetLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const validation = validateLoginForm(email, password);
    if (!validation.valid) {
      setErrors(validation.errors);
      return;
    }
    setErrors({});
    setSubmitError(null);
    setSubmitting(true);
    try {
      await login(email, password);
      showToast('Welcome back!', 'success', 'Signed in securely.');
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetMsg(null);
    setResetLoading(true);
    try {
      const msg = await requestPasswordReset(resetEmail);
      setResetMsg(msg);
    } catch (err) {
      setResetMsg(err instanceof Error ? err.message : 'Could not send reset link.');
    } finally {
      setResetLoading(false);
    }
  };

  return (
    <div className="login-page">
      <div className="login-card">
        <div className="flex justify-center mb-4">
          <BrandLogo />
        </div>
        <h1 className="text-center" style={{ fontSize: 22 }}>
          Sign in to LeadTrack
        </h1>
        <p className="text-sm text-muted text-center mt-2 mb-4">
          Multi-role lead management & performance platform. Accounts are provisioned by your administrator.
        </p>

        {isDemoMode && (
          <div className="info-banner mb-4">
            <ShieldCheck size={16} style={{ flexShrink: 0, marginTop: 1 }} />
            <span>
              <strong>Demo Mode Active:</strong> Supabase credentials are not set, so data is stored safely in this browser.
            </span>
          </div>
        )}

        {submitError && <div className="error-box mb-3">{submitError}</div>}

        <form onSubmit={(e) => void handleSubmit(e)} noValidate className="flex-col gap-3">
          <div className="field">
            <label htmlFor="login-email">Email Address</label>
            <div className="search-box">
              <Mail size={17} />
              <input
                id="login-email"
                type="email"
                autoComplete="email"
                className={`input ${errors.email ? 'error' : ''}`}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@organization.com"
              />
            </div>
            {errors.email && <span className="field-error">{errors.email}</span>}
          </div>

          <div className="field">
            <label htmlFor="login-password">Password</label>
            <div className="search-box" style={{ position: 'relative' }}>
              <Lock size={17} />
              <input
                id="login-password"
                type={showPwd ? 'text' : 'password'}
                autoComplete="current-password"
                className={`input ${errors.password ? 'error' : ''}`}
                style={{ paddingRight: 42 }}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
              />
              <button
                type="button"
                className="icon-btn"
                style={{ position: 'absolute', right: 2, width: 38, height: 38 }}
                onClick={() => setShowPwd((v) => !v)}
                aria-label={showPwd ? 'Hide password' : 'Show password'}
              >
                {showPwd ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
            {errors.password && <span className="field-error">{errors.password}</span>}
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              style={{ minHeight: 28, padding: '0 4px', color: 'var(--color-secondary)' }}
              onClick={() => {
                setResetEmail(email);
                setResetMsg(null);
                setResetOpen(true);
              }}
            >
              Forgot password?
            </button>
          </div>

          <button type="submit" className="btn btn-primary btn-lg w-full" disabled={submitting}>
            {submitting ? 'Signing in...' : 'Sign In'}
          </button>
        </form>

        {isDemoMode && (
          <div style={{ marginTop: 22, paddingTop: 16, borderTop: '1px solid var(--color-border)' }}>
            <div className="text-xs font-semibold text-muted mb-2">
              QUICK-FILL DEMO ACCOUNTS (PASSWORD: LeadTrack@123)
            </div>
            <div className="demo-creds-grid">
              {DEMO_ACCOUNTS.slice(0, 4).map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  className="demo-cred-btn"
                  onClick={() => {
                    setEmail(acc.email);
                    setPassword(acc.passwordHint);
                    setErrors({});
                    setSubmitError(null);
                  }}
                >
                  <div>
                    <div className="font-semibold" style={{ color: 'var(--color-primary)' }}>
                      {acc.name}
                    </div>
                    <div className="text-muted">{acc.email}</div>
                  </div>
                  <span className="badge badge-teal">
                    {acc.roleLabel.startsWith('Master')
                      ? 'Admin'
                      : acc.roleLabel.startsWith('Development Officer')
                        ? 'DO'
                        : 'Agent'}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      <p className="text-xs text-center mt-4" style={{ color: 'rgba(255,255,255,0.68)' }}>
        LeadTrack CRM · Bluconn Internship Project · Public registration is disabled.
      </p>

      <Modal
        open={resetOpen}
        onClose={() => setResetOpen(false)}
        title="Reset Password"
        subtitle="Enter your registered account email"
        footer={
          <>
            <button type="button" className="btn btn-outline" onClick={() => setResetOpen(false)}>
              Close
            </button>
            <button type="submit" form="reset-form" className="btn btn-primary" disabled={resetLoading}>
              {resetLoading ? 'Sending...' : 'Send Reset Link'}
            </button>
          </>
        }
      >
        <form id="reset-form" onSubmit={(e) => void handleReset(e)} className="flex-col gap-3">
          <div className="field">
            <label htmlFor="reset-email">Email Address</label>
            <input
              id="reset-email"
              type="email"
              className="input"
              value={resetEmail}
              onChange={(e) => setResetEmail(e.target.value)}
              required
            />
          </div>
          {resetMsg && <div className="info-banner">{resetMsg}</div>}
        </form>
      </Modal>
    </div>
  );
};
