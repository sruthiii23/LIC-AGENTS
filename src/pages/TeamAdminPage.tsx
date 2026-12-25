import React, { useEffect, useState } from 'react';
import { Plus, Power, ShieldAlert } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { EmptyState, ErrorState, LoadingSkeleton } from '../components/ui/Feedback';
import { Modal } from '../components/ui/Modal';
import { useAppData } from '../contexts/AppDataContext';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import {
  createDemoAgent,
  createDemoDO,
  createProductOrSource,
  toggleCatalogActive,
  toggleUserActive,
} from '../services/dataService';
import { formatDateTime } from '../utils/metrics';
import { canManageCatalog, canManageDOs, canViewAuditLogs } from '../utils/rbac';

type AdminTab = 'agents' | 'dos' | 'catalog' | 'audit';

export const TeamAdminPage: React.FC = () => {
  const { session, isDemoMode } = useAuth();
  const { data, loading, error, refresh, getDOName, getProfileName } = useAppData();
  const { showToast } = useToast();

  const [searchParams] = useSearchParams();
  const initialTab = (searchParams.get('tab') as AdminTab | null) ?? 'agents';
  const [tab, setTab] = useState<AdminTab>(initialTab);

  useEffect(() => {
    const paramTab = searchParams.get('tab') as AdminTab | null;
    if (paramTab && ['agents', 'dos', 'catalog', 'audit'].includes(paramTab)) {
      setTab(paramTab);
    }
  }, [searchParams]);
  const [modalKind, setModalKind] = useState<'do' | 'agent' | 'product' | 'source' | null>(null);
  const [toggleTarget, setToggleTarget] = useState<{ profileId: string; name: string; nextActive: boolean } | null>(null);
  const [saving, setSaving] = useState(false);

  // Generic form state
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [extra1, setExtra1] = useState('');
  const [extra2, setExtra2] = useState('');
  const [assignedDoId, setAssignedDoId] = useState('');

  if (loading && !data) return <LoadingSkeleton />;
  if (error) return <ErrorState message={error} onRetry={() => void refresh()} />;
  if (!data || !session) return null;

  const role = session.profile.role;
  if (role === 'agent') {
    return (
      <div className="card">
        <EmptyState title="Access Restricted" description="Only Development Officers and Master Admins can access team management." />
      </div>
    );
  }

  const openModal = (kind: typeof modalKind) => {
    setName('');
    setEmail('');
    setPhone('');
    setCode('');
    setExtra1('');
    setExtra2('');
    setAssignedDoId(session.doRecord?.id ?? data.development_officers[0]?.id ?? '');
    setModalKind(kind);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (modalKind === 'do') {
        await createDemoDO(session, {
          full_name: name,
          email,
          phone,
          employee_code: code,
          branch: extra1,
          region: extra2,
        });
      } else if (modalKind === 'agent') {
        await createDemoAgent(session, {
          full_name: name,
          email,
          phone,
          agent_code: code,
          territory: extra1,
          do_id: assignedDoId,
        });
      } else if (modalKind === 'product' || modalKind === 'source') {
        await createProductOrSource(session, modalKind, {
          name,
          code,
          category: extra1,
          description: extra2,
        });
      }
      await refresh();
      showToast('Record created successfully', 'success');
      setModalKind(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Operation failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleUser = async () => {
    if (!toggleTarget) return;
    setSaving(true);
    try {
      await toggleUserActive(session, toggleTarget.profileId, toggleTarget.nextActive);
      await refresh();
      showToast(
        toggleTarget.nextActive ? 'Account activated' : 'Account deactivated',
        'success',
        toggleTarget.name,
      );
      setToggleTarget(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update status', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex-col gap-4">
      <div className="page-header">
        <div>
          <div className="breadcrumbs">LeadTrack / Team & Administration</div>
          <h1>Team, Catalog & Audit</h1>
          <p className="text-sm text-muted">
            {role === 'master_admin'
              ? 'Manage all DOs, agents, products, lead sources, and immutable audit logs.'
              : 'Manage agents assigned to your Development Officer team.'}
          </p>
        </div>
        <div className="flex gap-2 flex-wrap">
          {tab === 'agents' && (
            <button type="button" className="btn btn-primary btn-sm" onClick={() => openModal('agent')}>
              <Plus size={14} /> Add Agent
            </button>
          )}
          {tab === 'dos' && canManageDOs(role) && (
            <button type="button" className="btn btn-primary btn-sm" onClick={() => openModal('do')}>
              <Plus size={14} /> Add DO
            </button>
          )}
          {tab === 'catalog' && canManageCatalog(role) && (
            <>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => openModal('product')}>
                <Plus size={14} /> Add Product
              </button>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => openModal('source')}>
                <Plus size={14} /> Add Source
              </button>
            </>
          )}
        </div>
      </div>

      {!isDemoMode && (tab === 'agents' || tab === 'dos') && (
        <div className="info-banner">
          <ShieldAlert size={16} style={{ flexShrink: 0 }} />
          <span>In live Supabase mode, create Auth credentials via Supabase Dashboard or a secure Admin Edge Function.</span>
        </div>
      )}

      <div className="tabs">
        <button type="button" className={`tab ${tab === 'agents' ? 'active' : ''}`} onClick={() => setTab('agents')}>
          Agents ({data.agents.length})
        </button>
        {canManageDOs(role) && (
          <button type="button" className={`tab ${tab === 'dos' ? 'active' : ''}`} onClick={() => setTab('dos')}>
            Development Officers ({data.development_officers.length})
          </button>
        )}
        {canManageCatalog(role) && (
          <button type="button" className={`tab ${tab === 'catalog' ? 'active' : ''}`} onClick={() => setTab('catalog')}>
            Products & Sources
          </button>
        )}
        {canViewAuditLogs(role) && (
          <button type="button" className={`tab ${tab === 'audit' ? 'active' : ''}`} onClick={() => setTab('audit')}>
            Audit Logs ({data.audit_logs.length})
          </button>
        )}
      </div>

      {tab === 'agents' && (
        <div className="card">
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Code</th>
                  <th>Territory</th>
                  <th>DO Team</th>
                  <th>Status</th>
                  <th className="text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {data.agents.map((ag) => {
                  const p = data.profiles.find((pr) => pr.id === ag.profile_id);
                  return (
                    <tr key={ag.id}>
                      <td>
                        <div className="font-semibold">{p?.full_name ?? ag.agent_code}</div>
                        <div className="text-xs text-muted">{p?.email}</div>
                      </td>
                      <td>{ag.agent_code}</td>
                      <td>{ag.territory}</td>
                      <td>{getDOName(ag.do_id)}</td>
                      <td>
                        <span className={`badge ${p?.is_active ? 'badge-success' : 'badge-error'}`}>
                          {p?.is_active ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td className="text-right">
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          onClick={() =>
                            setToggleTarget({
                              profileId: ag.profile_id,
                              name: p?.full_name ?? ag.agent_code,
                              nextActive: !p?.is_active,
                            })
                          }
                        >
                          <Power size={13} /> {p?.is_active ? 'Deactivate' : 'Activate'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'dos' && canManageDOs(role) && (
        <div className="card">
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Officer</th>
                  <th>Emp. Code</th>
                  <th>Branch</th>
                  <th>Region</th>
                  <th>Status</th>
                  <th className="text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {data.development_officers.map((d) => {
                  const p = data.profiles.find((pr) => pr.id === d.profile_id);
                  return (
                    <tr key={d.id}>
                      <td>
                        <div className="font-semibold">{p?.full_name ?? d.employee_code}</div>
                        <div className="text-xs text-muted">{p?.email}</div>
                      </td>
                      <td>{d.employee_code}</td>
                      <td>{d.branch}</td>
                      <td>{d.region}</td>
                      <td>
                        <span className={`badge ${p?.is_active ? 'badge-success' : 'badge-error'}`}>
                          {p?.is_active ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td className="text-right">
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          onClick={() =>
                            setToggleTarget({
                              profileId: d.profile_id,
                              name: p?.full_name ?? d.employee_code,
                              nextActive: !p?.is_active,
                            })
                          }
                        >
                          <Power size={13} /> {p?.is_active ? 'Deactivate' : 'Activate'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'catalog' && canManageCatalog(role) && (
        <div className="grid-2">
          <div className="card">
            <h2 className="mb-3">Products ({data.products.length})</h2>
            <div className="flex-col gap-2">
              {data.products.map((p) => (
                <div key={p.id} style={{ padding: 10, border: '1px solid var(--color-border)', borderRadius: 10, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <div>
                    <div className="font-semibold text-sm">{p.name}</div>
                    <div className="text-xs text-muted">{p.code} · {p.category}</div>
                  </div>
                  <button
                    type="button"
                    className={`badge ${p.is_active ? 'badge-success' : 'badge-neutral'}`}
                    style={{ border: 'none', cursor: 'pointer' }}
                    onClick={async () => {
                      await toggleCatalogActive(session, 'product', p.id, !p.is_active);
                      await refresh();
                      showToast('Product updated', 'success');
                    }}
                  >
                    {p.is_active ? 'Active' : 'Disabled'}
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="card">
            <h2 className="mb-3">Lead Sources ({data.lead_sources.length})</h2>
            <div className="flex-col gap-2">
              {data.lead_sources.map((s) => (
                <div key={s.id} style={{ padding: 10, border: '1px solid var(--color-border)', borderRadius: 10, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <div>
                    <div className="font-semibold text-sm">{s.name}</div>
                    <div className="text-xs text-muted">{s.code}</div>
                  </div>
                  <button
                    type="button"
                    className={`badge ${s.is_active ? 'badge-success' : 'badge-neutral'}`}
                    style={{ border: 'none', cursor: 'pointer' }}
                    onClick={async () => {
                      await toggleCatalogActive(session, 'source', s.id, !s.is_active);
                      await refresh();
                      showToast('Source updated', 'success');
                    }}
                  >
                    {s.is_active ? 'Active' : 'Disabled'}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'audit' && canViewAuditLogs(role) && (
        <div className="card">
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Timestamp</th>
                  <th>Actor</th>
                  <th>Role</th>
                  <th>Action</th>
                  <th>Entity</th>
                </tr>
              </thead>
              <tbody>
                {data.audit_logs.map((log) => (
                  <tr key={log.id}>
                    <td className="text-xs text-muted">{formatDateTime(log.created_at)}</td>
                    <td className="font-semibold">{getProfileName(log.actor_id)}</td>
                    <td><span className="badge badge-neutral">{log.actor_role}</span></td>
                    <td className="font-medium">{log.action}</td>
                    <td className="text-xs text-muted">{log.entity_type}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal
        open={Boolean(modalKind)}
        onClose={() => setModalKind(null)}
        title={`Add ${modalKind === 'do' ? 'Development Officer' : modalKind === 'agent' ? 'Agent' : modalKind === 'product' ? 'Product' : 'Lead Source'}`}
        footer={
          <>
            <button type="button" className="btn btn-outline" onClick={() => setModalKind(null)}>Cancel</button>
            <button type="submit" form="admin-create" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving...' : 'Create'}
            </button>
          </>
        }
      >
        <form id="admin-create" onSubmit={(e) => void handleSubmit(e)} className="flex-col gap-3">
          <div className="field">
            <label htmlFor="ac-name">Name *</label>
            <input id="ac-name" className="input" value={name} onChange={(e) => setName(e.target.value)} required />
          </div>
          <div className="field">
            <label htmlFor="ac-code">Code *</label>
            <input id="ac-code" className="input" value={code} onChange={(e) => setCode(e.target.value)} placeholder="e.g. AG-3001 / TERM_PRO" required />
          </div>
          {(modalKind === 'do' || modalKind === 'agent') && (
            <>
              <div className="field">
                <label htmlFor="ac-email">Email *</label>
                <input id="ac-email" type="email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} required />
              </div>
              <div className="field">
                <label htmlFor="ac-phone">Phone</label>
                <input id="ac-phone" inputMode="tel" className="input" value={phone} onChange={(e) => setPhone(e.target.value)} />
              </div>
            </>
          )}
          {modalKind === 'agent' && (
            <>
              <div className="field">
                <label htmlFor="ac-do">Assigned DO Team *</label>
                <select id="ac-do" className="select" value={assignedDoId} onChange={(e) => setAssignedDoId(e.target.value)} disabled={role === 'do'}>
                  {data.development_officers.map((d) => (
                    <option key={d.id} value={d.id}>{getDOName(d.id)} ({d.region})</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="ac-e1">Territory *</label>
                <input id="ac-e1" className="input" value={extra1} onChange={(e) => setExtra1(e.target.value)} required />
              </div>
            </>
          )}
          {modalKind === 'do' && (
            <>
              <div className="field">
                <label htmlFor="ac-br">Branch *</label>
                <input id="ac-br" className="input" value={extra1} onChange={(e) => setExtra1(e.target.value)} required />
              </div>
              <div className="field">
                <label htmlFor="ac-rg">Region *</label>
                <input id="ac-rg" className="input" value={extra2} onChange={(e) => setExtra2(e.target.value)} required />
              </div>
            </>
          )}
          {(modalKind === 'product' || modalKind === 'source') && (
            <>
              {modalKind === 'product' && (
                <div className="field">
                  <label htmlFor="ac-cat">Category *</label>
                  <input id="ac-cat" className="input" value={extra1} onChange={(e) => setExtra1(e.target.value)} placeholder="Protection, Savings, Health..." required />
                </div>
              )}
              <div className="field">
                <label htmlFor="ac-desc">Description</label>
                <textarea id="ac-desc" className="textarea" value={extra2} onChange={(e) => setExtra2(e.target.value)} />
              </div>
            </>
          )}
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(toggleTarget)}
        onClose={() => setToggleTarget(null)}
        onConfirm={handleToggleUser}
        title={toggleTarget?.nextActive ? 'Activate Account' : 'Deactivate Account'}
        message={
          toggleTarget?.nextActive
            ? `Re-enable sign-in access for ${toggleTarget.name}?`
            : `Deactivate ${toggleTarget?.name}? They will immediately lose application access.`
        }
        confirmLabel={toggleTarget?.nextActive ? 'Activate' : 'Deactivate'}
        danger={!toggleTarget?.nextActive}
        loading={saving}
      />
    </div>
  );
};
