/**
 * PixelMatch — AdminUsersPage (FR-13, FR-15)
 * Full admin control over the users collection: search/filter every user,
 * toggle status flags inline, change roles, edit any field (form or raw JSON),
 * reset passwords, revoke sessions, create and delete accounts.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import AppShell from '@/components/layout/AppShell';
import {
  getAdminUsers,
  createAdminUser,
  updateAdminUser,
  deleteAdminUser,
  forceLogoutUser,
  getPhotographerProfiles,
  verifyPhotographer,
  type AdminUser,
  type PhotographerProfileSummary,
  type AdminUserPatch,
  ADMIN_LIVE_QUERY,
} from '@/api/admin.api';

type StatusFilter = 'all' | 'active' | 'blocked' | 'suspended' | 'inactive' | 'unverified' | 'pending-approval';
type Verification = PhotographerProfileSummary['verificationStatus'];

const VERIFICATION_BADGE: Record<Verification, string> = {
  PENDING:  'bg-amber-500/10 text-amber-400 border-amber-500/20',
  VERIFIED: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
  REJECTED: 'bg-rose-500/10 text-rose-400 border-rose-500/20',
};

const ROLE_BADGE: Record<string, string> = {
  admin:        'bg-rose-500/10 text-rose-400 border-rose-500/20',
  photographer: 'bg-violet-500/10 text-violet-400 border-violet-500/20',
  client:       'bg-sky-500/10 text-sky-400 border-sky-500/20',
};

// Boolean flags that can be flipped straight from the table
const FLAGS: Array<{ key: 'isActive' | 'isBlocked' | 'isSuspended' | 'isEmailVerified'; label: string; on: string; danger?: boolean }> = [
  { key: 'isActive',        label: 'Active',    on: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30' },
  { key: 'isEmailVerified', label: 'Verified',  on: 'bg-sky-500/15 text-sky-400 border-sky-500/30' },
  { key: 'isBlocked',       label: 'Blocked',   on: 'bg-rose-500/15 text-rose-400 border-rose-500/30', danger: true },
  { key: 'isSuspended',     label: 'Suspended', on: 'bg-amber-500/15 text-amber-400 border-amber-500/30', danger: true },
];

const displayName = (u: AdminUser) =>
  u.fullName || [u.firstName, u.lastName].filter(Boolean).join(' ') || '—';

const fmtDate = (d?: string) => (d ? new Date(d).toLocaleString() : '—');

const errMsg = (err: unknown) =>
  (err as { response?: { data?: { message?: string } } }).response?.data?.message ??
  (err as Error).message ?? 'Request failed.';

const inputCls =
  'w-full px-3 py-2 rounded-lg bg-bg-surface-2 border border-border-subtle text-sm text-text-primary ' +
  'placeholder:text-text-muted focus:outline-none focus:border-accent-blue';

// ─── Edit / Create Modal ──────────────────────────────────────────────────────

interface EditorProps {
  user: AdminUser | null; // null = create mode
  onClose: () => void;
  onSaved: (msg: string) => void;
}

const UserEditor: React.FC<EditorProps> = ({ user, onClose, onSaved }) => {
  const isCreate = !user;
  const [tab, setTab] = useState<'form' | 'json'>('form');
  const [form, setForm] = useState<AdminUserPatch>(() =>
    user
      ? { ...user }
      : { role: 'client', isActive: true, isEmailVerified: true, isBlocked: false, isSuspended: false },
  );
  const [password, setPassword] = useState('');
  const [json, setJson] = useState(() => JSON.stringify(user ?? form, null, 2));
  const [error, setError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: (payload: AdminUserPatch) =>
      isCreate ? createAdminUser(payload) : updateAdminUser(user!._id, payload),
    onSuccess: () => onSaved(isCreate ? 'User created.' : 'User updated.'),
    onError: (err) => setError(errMsg(err)),
  });

  const set = (key: string, value: unknown) => setForm((f) => ({ ...f, [key]: value }));

  const handleSave = () => {
    setError(null);
    if (tab === 'json') {
      try {
        save.mutate(JSON.parse(json));
      } catch {
        setError('Invalid JSON.');
      }
      return;
    }
    const payload: AdminUserPatch = { ...form };
    if (password) payload.password = password;
    if (isCreate && !password) return setError('Password is required for a new user.');
    save.mutate(payload);
  };

  const text = (key: keyof AdminUser, label: string, type = 'text') => (
    <label className="flex flex-col gap-1">
      <span className="text-xs text-text-muted">{label}</span>
      <input
        type={type}
        className={inputCls}
        value={(form[key] as string | null | undefined) ?? ''}
        onChange={(e) => set(key as string, e.target.value || null)}
      />
    </label>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={onClose}>
      <div
        className="w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-bg-surface border border-border-subtle rounded-2xl p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 mb-4">
          <div>
            <h2 className="text-xl font-bold text-text-primary">{isCreate ? 'Create user' : `Edit ${displayName(user!)}`}</h2>
            {user && <p className="text-xs text-text-muted font-mono mt-1">_id: {user._id}</p>}
          </div>
          <button onClick={onClose} className="text-text-muted hover:text-text-primary text-xl leading-none" aria-label="Close">×</button>
        </div>

        <div className="flex gap-2 mb-4">
          {(['form', 'json'] as const).map((t) => (
            <button
              key={t}
              onClick={() => {
                if (t === 'json') setJson(JSON.stringify(password ? { ...form, password } : form, null, 2));
                setTab(t);
              }}
              className={`px-3 py-1.5 rounded-lg text-sm font-medium ${
                tab === t ? 'bg-accent-blue text-white' : 'bg-bg-surface-2 text-text-secondary hover:text-text-primary'
              }`}
            >
              {t === 'form' ? 'Form' : 'Raw JSON'}
            </button>
          ))}
        </div>

        {tab === 'form' ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {text('firstName', 'First name')}
            {text('lastName', 'Last name')}
            {text('fullName', 'Full name')}
            {text('email', 'Email', 'email')}
            {text('phone', 'Phone')}
            {text('avatar', 'Avatar URL')}
            <label className="flex flex-col gap-1">
              <span className="text-xs text-text-muted">Role</span>
              <select className={inputCls} value={form.role ?? 'client'} onChange={(e) => set('role', e.target.value)}>
                <option value="client">client</option>
                <option value="photographer">photographer</option>
                <option value="admin">admin</option>
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs text-text-muted">Photographer sub-role</span>
              <select className={inputCls} value={form.activeRole ?? ''} onChange={(e) => set('activeRole', e.target.value || null)}>
                <option value="">none</option>
                <option value="contractor">contractor</option>
                <option value="freelancer">freelancer</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 sm:col-span-2">
              <span className="text-xs text-text-muted">
                {isCreate ? 'Password (min 8 chars)' : 'New password (leave blank to keep current)'}
              </span>
              <input type="text" className={inputCls} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
            </label>
            <div className="sm:col-span-2 flex flex-wrap gap-4 pt-1">
              {FLAGS.map((f) => (
                <label key={f.key} className="flex items-center gap-2 text-sm text-text-secondary">
                  <input type="checkbox" checked={!!form[f.key]} onChange={(e) => set(f.key, e.target.checked)} />
                  {f.label}
                </label>
              ))}
            </div>
            {text('suspensionReason', 'Suspension reason')}
          </div>
        ) : (
          <div>
            <p className="text-xs text-text-muted mb-2">
              Edit any top-level field. <code>_id</code>, timestamps and <code>refreshToken</code> are ignored;
              a <code>password</code> key is hashed on save.
            </p>
            <textarea
              className={`${inputCls} font-mono text-xs h-80`}
              spellCheck={false}
              value={json}
              onChange={(e) => setJson(e.target.value)}
            />
          </div>
        )}

        {error && <p role="alert" className="mt-3 text-sm text-rose-400">{error}</p>}

        <div className="flex justify-end gap-2 mt-5">
          <button onClick={onClose} className="px-4 py-2 rounded-lg text-sm bg-bg-surface-2 text-text-secondary hover:text-text-primary">
            Cancel
          </button>
          <button
            onClick={handleSave}
            disabled={save.isPending}
            className="px-4 py-2 rounded-lg text-sm font-semibold bg-accent-blue text-white disabled:opacity-50"
          >
            {save.isPending ? 'Saving…' : isCreate ? 'Create user' : 'Save changes'}
          </button>
        </div>
      </div>
    </div>
  );
};

// ─── Page ─────────────────────────────────────────────────────────────────────

const AdminUsersPage: React.FC = () => {
  const queryClient = useQueryClient();
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('');
  const [status, setStatus] = useState<StatusFilter>('all');
  const [editing, setEditing] = useState<AdminUser | null | undefined>(undefined); // undefined = closed, null = create
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null);

  // Debounce the search box
  useEffect(() => {
    const id = setTimeout(() => setSearch(searchInput), 300);
    return () => clearTimeout(id);
  }, [searchInput]);

  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(() => setNotice(null), 3500);
    return () => clearTimeout(id);
  }, [notice]);

  const { data: users = [], isLoading, isFetching, isError, refetch } = useQuery({
    queryKey: ['adminUsers', role, search],
    ...ADMIN_LIVE_QUERY,
    queryFn: () => getAdminUsers({ role: role || undefined, search: search || undefined }),
  });

  // Photographer verification state, keyed by user id
  const { data: profiles = [] } = useQuery({
    queryKey: ['adminPhotographerProfiles', 'ALL'],
    ...ADMIN_LIVE_QUERY,
    queryFn: () => getPhotographerProfiles(),
  });
  const profileByUser = useMemo(() => {
    const map = new Map<string, PhotographerProfileSummary>();
    profiles.forEach((p) => p.user?._id && map.set(p.user._id, p));
    return map;
  }, [profiles]);

  const filtered = useMemo(() => {
    switch (status) {
      case 'pending-approval':
        return users.filter((u) => profileByUser.get(u._id)?.verificationStatus === 'PENDING');
      case 'active':     return users.filter((u) => u.isActive !== false && !u.isBlocked && !u.isSuspended);
      case 'blocked':    return users.filter((u) => u.isBlocked);
      case 'suspended':  return users.filter((u) => u.isSuspended);
      case 'inactive':   return users.filter((u) => u.isActive === false);
      case 'unverified': return users.filter((u) => !u.isEmailVerified);
      default:           return users;
    }
  }, [users, status, profileByUser]);

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['adminUsers'] });
  const ok = (text: string) => { setNotice({ text }); refresh(); };
  const fail = (err: unknown) => setNotice({ text: errMsg(err), error: true });

  const patch = useMutation({
    mutationFn: ({ id, data }: { id: string; data: AdminUserPatch }) => updateAdminUser(id, data),
    onSuccess: () => ok('User updated.'),
    onError: fail,
  });
  const verify = useMutation({
    mutationFn: ({ profileId, status: next }: { profileId: string; status: Verification }) =>
      verifyPhotographer(profileId, { status: next }),
    onSuccess: (_d, v) => {
      ok(`Photographer ${v.status === 'VERIFIED' ? 'approved' : v.status === 'REJECTED' ? 'rejected' : 'set to pending'}.`);
      queryClient.invalidateQueries({ queryKey: ['adminPhotographerProfiles'] });
      queryClient.invalidateQueries({ queryKey: ['adminDashboardStats'] });
    },
    onError: fail,
  });
  const remove = useMutation({
    mutationFn: deleteAdminUser,
    onSuccess: () => { setConfirmDelete(null); ok('User deleted.'); },
    onError: fail,
  });
  const logout = useMutation({
    mutationFn: forceLogoutUser,
    onSuccess: () => ok('Sessions revoked — user must log in again.'),
    onError: fail,
  });

  const counts = useMemo(() => ({
    total:     users.length,
    blocked:   users.filter((u) => u.isBlocked).length,
    suspended: users.filter((u) => u.isSuspended).length,
    admins:    users.filter((u) => u.role === 'admin').length,
    pending:   profiles.filter((p) => p.verificationStatus === 'PENDING').length,
  }), [users, profiles]);

  return (
    <AppShell>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-extrabold text-text-primary flex items-center gap-3">
              <span className="w-9 h-9 rounded-xl bg-accent-blue/10 text-accent-blue flex items-center justify-center font-bold text-lg">👥</span>
              User Manager
            </h1>
            <p className="text-text-secondary mt-1 text-sm">
              Every account in the users collection. Changes apply instantly — blocking, suspending or
              deactivating locks the user out on their next request.
            </p>
          </div>
          <button
            onClick={() => setEditing(null)}
            className="px-4 py-2 rounded-lg text-sm font-semibold bg-accent-blue text-white hover:opacity-90"
          >
            + New user
          </button>
        </div>

        {/* Summary */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 mb-5">
          {[
            { label: 'Shown users', value: counts.total, cls: 'text-accent-blue' },
            { label: 'Admins',      value: counts.admins, cls: 'text-rose-400' },
            { label: 'Blocked',     value: counts.blocked, cls: 'text-rose-400' },
            { label: 'Suspended',   value: counts.suspended, cls: 'text-amber-400' },
            { label: 'Awaiting approval', value: counts.pending, cls: 'text-amber-400' },
          ].map((c) => (
            <div key={c.label} className="bg-bg-surface border border-border-subtle rounded-xl px-4 py-3">
              <p className="text-xs text-text-muted">{c.label}</p>
              <p className={`text-2xl font-extrabold ${c.cls}`}>{c.value}</p>
            </div>
          ))}
        </div>

        {/* Filters */}
        <div className="flex flex-wrap gap-2 mb-4">
          <input
            className={`${inputCls} max-w-xs`}
            placeholder="Search name, email, phone…"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
          />
          <select className={`${inputCls} w-auto`} value={role} onChange={(e) => setRole(e.target.value)}>
            <option value="">All roles</option>
            <option value="client">Clients</option>
            <option value="photographer">Photographers</option>
            <option value="admin">Admins</option>
          </select>
          <select className={`${inputCls} w-auto`} value={status} onChange={(e) => setStatus(e.target.value as StatusFilter)}>
            <option value="all">Any status</option>
            <option value="active">Active</option>
            <option value="blocked">Blocked</option>
            <option value="suspended">Suspended</option>
            <option value="inactive">Inactive</option>
            <option value="unverified">Email unverified</option>
            <option value="pending-approval">Photographer awaiting approval</option>
          </select>
          <button
            onClick={() => refetch()}
            className="px-3 py-2 rounded-lg text-sm bg-bg-surface-2 text-text-secondary hover:text-text-primary"
          >
            {isFetching ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>

        {notice && (
          <div
            role="status"
            className={`mb-4 px-4 py-2 rounded-lg text-sm border ${
              notice.error ? 'bg-rose-500/10 text-rose-400 border-rose-500/20' : 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
            }`}
          >
            {notice.text}
          </div>
        )}

        {/* Table */}
        <div className="bg-bg-surface border border-border-subtle rounded-2xl overflow-x-auto">
          {isLoading ? (
            <p className="p-8 text-center text-sm text-text-muted">Loading users…</p>
          ) : isError ? (
            <p className="p-8 text-center text-sm text-rose-400">Could not load users. Is the backend running and are you logged in as admin?</p>
          ) : filtered.length === 0 ? (
            <p className="p-8 text-center text-sm text-text-muted">No users match these filters.</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wide text-text-muted border-b border-border-subtle">
                  <th className="px-4 py-3">User</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Status (click to toggle)</th>
                  <th className="px-4 py-3">Approval</th>
                  <th className="px-4 py-3">Joined / last login</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((u) => (
                  <tr key={u._id} className="border-b border-border-subtle last:border-0 hover:bg-bg-surface-2/50 align-top">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        {u.avatar ? (
                          <img src={u.avatar} alt="" className="w-9 h-9 rounded-full object-cover" />
                        ) : (
                          <div className="w-9 h-9 rounded-full bg-bg-surface-2 flex items-center justify-center text-xs font-bold text-text-secondary">
                            {displayName(u).slice(0, 2).toUpperCase()}
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="font-semibold text-text-primary truncate">{displayName(u)}</p>
                          <p className="text-xs text-text-muted truncate">{u.email}</p>
                          {u.phone && <p className="text-xs text-text-muted">{u.phone}</p>}
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <select
                        value={u.role}
                        onChange={(e) => patch.mutate({ id: u._id, data: { role: e.target.value as AdminUser['role'] } })}
                        className={`px-2 py-1 rounded-md border text-xs font-semibold bg-transparent ${ROLE_BADGE[u.role] ?? ''}`}
                      >
                        <option value="client">client</option>
                        <option value="photographer">photographer</option>
                        <option value="admin">admin</option>
                      </select>
                      {u.activeRole && <p className="text-xs text-text-muted mt-1">{u.activeRole}</p>}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1.5">
                        {FLAGS.map((f) => {
                          // isActive / isEmailVerified default to "on" semantics when missing
                          const value = f.key === 'isActive' ? u.isActive !== false : !!u[f.key];
                          return (
                            <button
                              key={f.key}
                              title={`Set ${f.label} = ${!value}`}
                              onClick={() => patch.mutate({ id: u._id, data: { [f.key]: !value } })}
                              className={`px-2 py-0.5 rounded-md border text-xs font-medium transition-colors ${
                                value ? f.on : 'border-border-subtle text-text-muted line-through opacity-60 hover:opacity-100'
                              }`}
                            >
                              {f.label}
                            </button>
                          );
                        })}
                      </div>
                      {u.isSuspended && u.suspensionReason && (
                        <p className="text-xs text-amber-400 mt-1">Reason: {u.suspensionReason}</p>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {(() => {
                        const profile = profileByUser.get(u._id);
                        if (!profile) return <span className="text-xs text-text-muted">{u.role === 'photographer' ? 'No profile yet' : '—'}</span>;
                        const vs = profile.verificationStatus;
                        const btn = 'px-2 py-0.5 rounded-md text-xs font-medium disabled:opacity-50';
                        return (
                          <div className="flex flex-col items-start gap-1.5">
                            <span className={`px-2 py-0.5 rounded-md border text-xs font-semibold ${VERIFICATION_BADGE[vs]}`}>{vs}</span>
                            <div className="flex gap-1">
                              {vs !== 'VERIFIED' && (
                                <button disabled={verify.isPending} onClick={() => verify.mutate({ profileId: profile._id, status: 'VERIFIED' })}
                                        className={`${btn} bg-emerald-500/15 text-emerald-400 hover:bg-emerald-500/25`}>Approve</button>
                              )}
                              {vs !== 'REJECTED' && (
                                <button disabled={verify.isPending} onClick={() => verify.mutate({ profileId: profile._id, status: 'REJECTED' })}
                                        className={`${btn} bg-rose-500/15 text-rose-400 hover:bg-rose-500/25`}>Reject</button>
                              )}
                              {vs !== 'PENDING' && (
                                <button disabled={verify.isPending} onClick={() => verify.mutate({ profileId: profile._id, status: 'PENDING' })}
                                        className={`${btn} bg-bg-surface-2 text-text-secondary hover:text-text-primary`}>Reset</button>
                              )}
                            </div>
                          </div>
                        );
                      })()}
                    </td>
                    <td className="px-4 py-3 text-xs text-text-muted whitespace-nowrap">
                      <p>{fmtDate(u.createdAt)}</p>
                      <p>{fmtDate(u.lastLogin)}</p>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-1.5 whitespace-nowrap">
                        <button
                          onClick={() => setEditing(u)}
                          className="px-2.5 py-1 rounded-md text-xs bg-bg-surface-2 text-text-secondary hover:text-text-primary"
                        >
                          Edit
                        </button>
                        <button
                          onClick={() => logout.mutate(u._id)}
                          title="Revoke refresh token"
                          className="px-2.5 py-1 rounded-md text-xs bg-bg-surface-2 text-text-secondary hover:text-text-primary"
                        >
                          Logout
                        </button>
                        {confirmDelete === u._id ? (
                          <>
                            <button
                              onClick={() => remove.mutate(u._id)}
                              disabled={remove.isPending}
                              className="px-2.5 py-1 rounded-md text-xs font-semibold bg-rose-600 text-white disabled:opacity-50"
                            >
                              Confirm delete
                            </button>
                            <button
                              onClick={() => setConfirmDelete(null)}
                              className="px-2.5 py-1 rounded-md text-xs bg-bg-surface-2 text-text-secondary"
                            >
                              Cancel
                            </button>
                          </>
                        ) : (
                          <button
                            onClick={() => setConfirmDelete(u._id)}
                            className="px-2.5 py-1 rounded-md text-xs text-rose-400 bg-rose-500/10 hover:bg-rose-500/20"
                          >
                            Delete
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {editing !== undefined && (
        <UserEditor
          user={editing}
          onClose={() => setEditing(undefined)}
          onSaved={(msg) => { setEditing(undefined); ok(msg); }}
        />
      )}
    </AppShell>
  );
};

export default AdminUsersPage;
