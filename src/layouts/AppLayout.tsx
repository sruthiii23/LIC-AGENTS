import React, { useState } from 'react';
import {
  BarChart3,
  Bell,
  CalendarClock,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Download,
  Kanban,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Target,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { LeadFormModal } from '../components/leads/LeadFormModal';
import { GlobalSearchModal, QuickActionModal } from '../components/ui/ActionModals';
import { BrandLogo } from '../components/ui/BrandLogo';
import { Modal } from '../components/ui/Modal';
import { useAppData } from '../contexts/AppDataContext';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { useOfflineSync } from '../hooks/useOfflineSync';
import { usePwaInstall } from '../hooks/usePwaInstall';
import { markAllNotificationsRead, markNotificationRead } from '../services/dataService';
import { formatDateTime } from '../utils/metrics';
import { canViewAuditLogs, getRoleLabel } from '../utils/rbac';

interface NavItem {
  to: string;
  label: string;
  shortLabel: string;
  icon: React.FC<{ size?: number }>;
  roles?: Array<'master_admin' | 'do' | 'agent'>;
}

const NAV_ITEMS: NavItem[] = [
  { to: '/dashboard', label: 'Dashboard', shortLabel: 'Home', icon: LayoutDashboard },
  { to: '/leads', label: 'Leads', shortLabel: 'Leads', icon: Users },
  { to: '/pipeline', label: 'Pipeline', shortLabel: 'Pipeline', icon: Kanban },
  { to: '/follow-ups', label: 'Follow-Ups', shortLabel: 'Follow-Up', icon: CalendarClock },
  { to: '/meetings', label: 'Meetings', shortLabel: 'Meetings', icon: CalendarDays },
  { to: '/targets', label: 'Targets', shortLabel: 'Targets', icon: Target },
  { to: '/reports', label: 'Reports', shortLabel: 'Reports', icon: BarChart3 },
  { to: '/team', label: 'Team & Users', shortLabel: 'Team', icon: ShieldCheck, roles: ['master_admin', 'do'] },
  { to: '/settings', label: 'Profile & Settings', shortLabel: 'Settings', icon: Settings },
];

export const AppLayout: React.FC = () => {
  const { session, logout, isDemoMode } = useAuth();
  const { data, refresh } = useAppData();
  const { showToast } = useToast();
  const { isOnline, queueCount, syncing } = useOfflineSync(session, () => {
    void refresh();
    showToast('Offline updates synced', 'success');
  });
  const { canInstall, promptInstall } = usePwaInstall();

  const navigate = useNavigate();
  const location = useLocation();

  const [collapsed, setCollapsed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [newLeadOpen, setNewLeadOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  if (!session) return null;

  const role = session.profile.role;
  const visibleNav = NAV_ITEMS.filter((item) => !item.roles || item.roles.includes(role));
  const bottomNavItems = visibleNav.slice(0, 4);
  const unreadNotifications = (data?.notifications ?? []).filter((n) => !n.is_read);

  const handleLogout = async () => {
    await logout();
    showToast('Signed out', 'info');
    navigate('/login');
  };

  const handleReadAll = async () => {
    await markAllNotificationsRead(session);
    await refresh();
    showToast('All notifications marked read', 'success');
  };

  const handleInstall = async () => {
    const accepted = await promptInstall();
    if (accepted) showToast('LeadTrack installed on your device!', 'success');
  };

  return (
    <div className="app-shell">
      {/* Desktop Sidebar */}
      <aside className={`sidebar ${collapsed ? 'collapsed' : ''}`} aria-label="Primary navigation">
        <div className="sidebar-brand">
          <BrandLogo dark compact={collapsed} />
          <button
            type="button"
            className="icon-btn"
            style={{ color: 'rgba(255,255,255,0.75)' }}
            onClick={() => setCollapsed((v) => !v)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
          </button>
        </div>

        <nav className="sidebar-nav">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) => `sidebar-link ${isActive ? 'active' : ''}`}
                title={item.label}
              >
                <Icon size={19} />
                {!collapsed && <span>{item.label}</span>}
              </NavLink>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          {!collapsed && (
            <div style={{ marginBottom: 10, padding: '0 6px' }}>
              <div className="font-semibold text-sm truncate">{session.profile.full_name}</div>
              <div className="text-xs" style={{ color: 'rgba(255,255,255,0.65)' }}>
                {getRoleLabel(role)}
              </div>
            </div>
          )}
          <button
            type="button"
            className="sidebar-link w-full"
            style={{ background: 'rgba(255,255,255,0.06)', border: 'none', cursor: 'pointer' }}
            onClick={() => void handleLogout()}
          >
            <LogOut size={18} />
            {!collapsed && <span>Logout</span>}
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className={`app-main ${collapsed ? 'sidebar-collapsed' : ''}`}>
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="icon-btn mobile-tablet-only"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open menu"
            >
              <Menu size={21} />
            </button>
            <div className="mobile-tablet-only">
              <BrandLogo />
            </div>
            <button
              type="button"
              className="btn btn-outline btn-sm hide-mobile-flex"
              style={{ minWidth: 220, justifyContent: 'flex-start', color: 'var(--color-text-muted)' }}
              onClick={() => setSearchOpen(true)}
            >
              <Search size={15} /> Search leads, mobile, agents...
            </button>
          </div>

          <div className="topbar-right">
            {canInstall && (
              <button type="button" className="btn btn-accent btn-sm" onClick={() => void handleInstall()}>
                <Download size={14} /> <span className="hide-mobile">Install App</span>
              </button>
            )}
            <button
              type="button"
              className="icon-btn hide-desktop"
              onClick={() => setSearchOpen(true)}
              aria-label="Search"
            >
              <Search size={19} />
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={() => setNotifOpen(true)}
              aria-label={`Notifications (${unreadNotifications.length} unread)`}
            >
              <Bell size={19} />
              {unreadNotifications.length > 0 && (
                <span className="notif-dot">{unreadNotifications.length}</span>
              )}
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm hide-mobile-flex"
              onClick={() => setNewLeadOpen(true)}
            >
              <Plus size={15} /> Add Lead
            </button>
          </div>
        </header>

        {/* Honest Connectivity / Demo Mode Banners */}
        {!isOnline && (
          <div className="status-banner offline" role="status">
            <span className="flex items-center gap-2">
              <WifiOff size={14} /> You are offline. Viewing cached shell; queued updates: {queueCount}.
            </span>
          </div>
        )}
        {syncing && (
          <div className="status-banner syncing" role="status">
            Synchronizing queued offline operations...
          </div>
        )}
        {isDemoMode && (
          <div className="status-banner demo" role="status">
            <span className="truncate">
              <strong>Demo Mode:</strong> Local browser database active (add Supabase env vars for live Cloud RLS).
            </span>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              style={{ minHeight: 26, padding: '0 8px', color: '#1e3a8a' }}
              onClick={() => navigate('/settings')}
            >
              Details
            </button>
          </div>
        )}

        <main className="page-content" key={location.pathname}>
          <Outlet context={{ openNewLead: () => setNewLeadOpen(true), openQuickAction: () => setQuickOpen(true) }} />
        </main>
      </div>

      {/* Android-style Floating Quick Action Button */}
      <button
        type="button"
        className="fab"
        onClick={() => setQuickOpen(true)}
        aria-label="Open Quick Action Center"
        title="Quick Actions"
      >
        <Plus size={26} />
      </button>

      {/* Android-style Bottom Navigation */}
      <nav className="bottom-nav" aria-label="Mobile navigation">
        {bottomNavItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) => `bottom-nav-item ${isActive ? 'active' : ''}`}
            >
              <span className="bottom-nav-pill">
                <Icon size={20} />
              </span>
              <span>{item.shortLabel}</span>
            </NavLink>
          );
        })}
        <button
          type="button"
          className="bottom-nav-item"
          onClick={() => setDrawerOpen(true)}
          aria-label="More navigation items"
        >
          <span className="bottom-nav-pill">
            <Menu size={20} />
          </span>
          <span>More</span>
        </button>
      </nav>

      {/* Mobile / Tablet Slide Drawer */}
      {drawerOpen && (
        <div
          className="drawer-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDrawerOpen(false);
          }}
        >
          <div className="drawer-panel">
            <div className="sidebar-brand">
              <BrandLogo dark />
              <button
                type="button"
                className="icon-btn"
                style={{ color: '#fff' }}
                onClick={() => setDrawerOpen(false)}
                aria-label="Close menu"
              >
                <X size={20} />
              </button>
            </div>
            <div style={{ padding: '14px 16px', borderBottom: '1px solid rgba(255,255,255,0.1)' }}>
              <div className="font-semibold text-sm">{session.profile.full_name}</div>
              <div className="text-xs" style={{ color: 'rgba(255,255,255,0.68)' }}>
                {getRoleLabel(role)} · {session.profile.email}
              </div>
            </div>
            <nav className="sidebar-nav">
              {visibleNav.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    onClick={() => setDrawerOpen(false)}
                    className={({ isActive }) => `sidebar-link ${isActive ? 'active' : ''}`}
                  >
                    <Icon size={19} />
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}
              {canViewAuditLogs(role) && (
                <NavLink
                  to="/team?tab=audit"
                  onClick={() => setDrawerOpen(false)}
                  className="sidebar-link"
                >
                  <ShieldCheck size={19} />
                  <span>Audit Logs</span>
                </NavLink>
              )}
            </nav>
            <div className="sidebar-footer">
              <button
                type="button"
                className="sidebar-link w-full"
                style={{ background: 'rgba(255,255,255,0.08)', border: 'none', cursor: 'pointer' }}
                onClick={() => {
                  setDrawerOpen(false);
                  void handleLogout();
                }}
              >
                <LogOut size={18} />
                <span>Sign Out</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Notifications Modal */}
      <Modal
        open={notifOpen}
        onClose={() => setNotifOpen(false)}
        title="Notifications"
        subtitle={`${unreadNotifications.length} unread`}
        footer={
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={() => void handleReadAll()}
            disabled={unreadNotifications.length === 0}
          >
            Mark all as read
          </button>
        }
      >
        {(data?.notifications ?? []).length === 0 ? (
          <p className="text-sm text-muted text-center" style={{ padding: '24px 0' }}>
            You are all caught up!
          </p>
        ) : (
          <div className="flex-col gap-2">
            {(data?.notifications ?? []).map((n) => (
              <button
                key={n.id}
                type="button"
                className="demo-cred-btn"
                style={{
                  background: n.is_read ? '#fff' : '#eff6ff',
                  borderColor: n.is_read ? 'var(--color-border)' : '#bfdbfe',
                  alignItems: 'flex-start',
                }}
                onClick={async () => {
                  if (!n.is_read) {
                    await markNotificationRead(session, n.id);
                    await refresh();
                  }
                  setNotifOpen(false);
                  if (n.entity_type === 'lead' && n.entity_id) navigate(`/leads/${n.entity_id}`);
                  else if (n.entity_type === 'meeting') navigate('/meetings');
                }}
              >
                <div className="flex-1">
                  <div className="font-semibold text-sm" style={{ color: 'var(--color-primary)' }}>
                    {n.title}
                  </div>
                  <div className="text-xs text-secondary" style={{ marginTop: 2 }}>
                    {n.message}
                  </div>
                  <div className="text-xs text-muted" style={{ marginTop: 4 }}>
                    {formatDateTime(n.created_at)}
                  </div>
                </div>
                {!n.is_read && <span className="badge badge-primary">New</span>}
              </button>
            ))}
          </div>
        )}
      </Modal>

      <GlobalSearchModal open={searchOpen} onClose={() => setSearchOpen(false)} />
      <QuickActionModal
        open={quickOpen}
        onClose={() => setQuickOpen(false)}
        onOpenNewLead={() => setNewLeadOpen(true)}
      />
      <LeadFormModal open={newLeadOpen} onClose={() => setNewLeadOpen(false)} />
    </div>
  );
};
