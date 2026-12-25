import React, { useState } from 'react';
import { Database, Download, LogOut, RotateCcw, Smartphone, Wifi } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { useAppData } from '../contexts/AppDataContext';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { usePwaInstall } from '../hooks/usePwaInstall';
import { resetDemoDatabase, updateOwnProfile } from '../services/dataService';
import { getRoleLabel } from '../utils/rbac';

export const SettingsPage: React.FC = () => {
  const { session, isDemoMode, logout, refreshSession } = useAuth();
  const { refresh } = useAppData();
  const { showToast } = useToast();
  const { canInstall, isInstalled, promptInstall } = usePwaInstall();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState(session?.profile.full_name ?? '');
  const [phone, setPhone] = useState(session?.profile.phone ?? '');
  const [saving, setSaving] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);

  if (!session) return null;

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || fullName.trim().length < 2) {
      showToast('Enter a valid full name', 'error');
      return;
    }
    setSaving(true);
    try {
      await updateOwnProfile(session, { full_name: fullName, phone });
      await refreshSession();
      await refresh();
      showToast('Profile updated', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update profile', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleResetDemo = async () => {
    resetDemoDatabase();
    await refreshSession();
    await refresh();
    setResetOpen(false);
    showToast('Demo data reset to clean seed', 'info');
  };

  return (
    <div className="flex-col gap-4">
      <div className="page-header">
        <div>
          <div className="breadcrumbs">LeadTrack / Profile & Settings</div>
          <h1>Profile & App Settings</h1>
          <p className="text-sm text-muted">Manage your profile, Android PWA installation, and backend connection status.</p>
        </div>
      </div>

      <div className="grid-2">
        <div className="card">
          <h2 className="mb-3">My Profile</h2>
          <form onSubmit={(e) => void handleSaveProfile(e)} className="flex-col gap-3">
            <div className="field">
              <label htmlFor="pf-name">Full Name</label>
              <input id="pf-name" className="input" value={fullName} onChange={(e) => setFullName(e.target.value)} required />
            </div>
            <div className="field">
              <label htmlFor="pf-email">Email (read-only)</label>
              <input id="pf-email" className="input" value={session.profile.email} disabled />
            </div>
            <div className="field">
              <label htmlFor="pf-phone">Mobile Number</label>
              <input id="pf-phone" inputMode="tel" className="input" value={phone} onChange={(e) => setPhone(e.target.value)} />
            </div>
            <div className="field">
              <label>Assigned Role</label>
              <div><span className="badge badge-primary">{getRoleLabel(session.profile.role)}</span></div>
            </div>
            <div className="flex gap-2 flex-wrap mt-2">
              <button type="submit" className="btn btn-primary" disabled={saving}>
                {saving ? 'Saving...' : 'Save Profile'}
              </button>
              <button
                type="button"
                className="btn btn-outline"
                onClick={async () => {
                  await logout();
                  navigate('/login');
                }}
              >
                <LogOut size={15} /> Sign Out
              </button>
            </div>
          </form>
        </div>

        <div className="flex-col gap-4">
          <div className="card flex-col gap-3">
            <h2 className="flex items-center gap-2"><Smartphone size={18} /> Android App (PWA)</h2>
            <p className="text-sm text-secondary">
              {isInstalled
                ? 'LeadTrack is installed in standalone app mode on this device.'
                : 'Install LeadTrack on your Android home screen for full-screen app navigation, quick shortcuts, and offline fallback.'}
            </p>
            <div className="flex items-center gap-2 text-xs text-muted">
              <Wifi size={14} /> Connectivity: <strong>{navigator.onLine ? 'Online' : 'Offline'}</strong>
            </div>
            {canInstall && (
              <button
                type="button"
                className="btn btn-accent"
                onClick={async () => {
                  const ok = await promptInstall();
                  if (ok) showToast('LeadTrack installed!', 'success');
                }}
              >
                <Download size={16} /> Install LeadTrack App
              </button>
            )}
          </div>

          <div className="card flex-col gap-3">
            <h2 className="flex items-center gap-2"><Database size={18} /> Backend Connection</h2>
            {isDemoMode ? (
              <>
                <div className="info-banner">
                  <span>
                    <strong>Demo Mode (Local Browser Store):</strong> To connect live Supabase PostgreSQL + RLS + Auth, configure{' '}
                    <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> in <code>.env.local</code> and run the SQL migrations in <code>supabase/migrations/</code>.
                  </span>
                </div>
                <button type="button" className="btn btn-outline btn-sm" onClick={() => setResetOpen(true)}>
                  <RotateCcw size={14} /> Reset Demo Database
                </button>
              </>
            ) : (
              <div className="badge badge-success">Connected to Supabase Cloud (RLS Enforced)</div>
            )}
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={resetOpen}
        onClose={() => setResetOpen(false)}
        onConfirm={handleResetDemo}
        title="Reset Demo Data"
        message="This restores all synthetic demonstration leads, meetings, targets, and users back to the initial seed state."
        confirmLabel="Reset Demo Data"
      />
    </div>
  );
};
