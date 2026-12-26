import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Ban,
  CheckCircle2,
  Crown,
  Eye,
  EyeOff,
  KeyRound,
  Mail,
  Pencil,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import {
  normalizeEmail,
  OWNER_ADMIN_EMAIL,
  type AuthorizedUser,
  type AuthorizedUserRole,
  type AuthorizedUserStatus,
} from '../types/logistics';
import { canModifyAuthorizedUser } from '../utils/accessControl';
import { useConfirmDelete } from './ConfirmDeleteModal';
import { RequiredMark } from './RequiredMark';
import { SortControl, compareValues, type SortDirection, type SortOption } from './SortControl';

type AccessSortKey = 'email' | 'displayName' | 'role' | 'status';

const ACCESS_SORT_OPTIONS: SortOption<AccessSortKey>[] = [
  { value: 'email', label: 'Email' },
  { value: 'displayName', label: 'Display Name' },
  { value: 'role', label: 'Role' },
  { value: 'status', label: 'Status' },
];

interface TeamAccessViewProps {
  isOwner: boolean;
  authorizedUsers: AuthorizedUser[];
  currentUserEmail: string;
  currentUserRole: AuthorizedUserRole | null;
  onSaveAuthorizedUser: (input: {
    email: string;
    displayName: string;
    password?: string;
    linkExistingAuth?: boolean;
    role: AuthorizedUserRole;
    status?: AuthorizedUserStatus;
    notes: string;
  }) => Promise<void>;
  onUpdateOwnPassword?: (currentPassword: string, newPassword: string) => Promise<void>;
  onToggleStatus: (email: string) => Promise<void>;
  onDeleteUser: (email: string) => Promise<void>;
}

export function TeamAccessView({
  isOwner,
  authorizedUsers,
  currentUserEmail,
  currentUserRole,
  onSaveAuthorizedUser,
  onUpdateOwnPassword,
  onToggleStatus,
  onDeleteUser,
}: TeamAccessViewProps) {
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showExistingAuthOption, setShowExistingAuthOption] = useState(false);
  const [linkExistingAuth, setLinkExistingAuth] = useState(false);
  const [role, setRole] = useState<AuthorizedUserRole>('dispatcher');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [busyEmail, setBusyEmail] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [sortBy, setSortBy] = useState<AccessSortKey>('email');
  const [sortDir, setSortDir] = useState<SortDirection>('asc');
  const [editingMember, setEditingMember] = useState<AuthorizedUser | null>(null);
  const [editName, setEditName] = useState('');
  const [editRole, setEditRole] = useState<AuthorizedUserRole>('dispatcher');
  const [editStatus, setEditStatus] = useState<AuthorizedUserStatus>('active');
  const [editNotes, setEditNotes] = useState('');
  const [editCurrentPassword, setEditCurrentPassword] = useState('');
  const [editNewPassword, setEditNewPassword] = useState('');
  const [editConfirmPassword, setEditConfirmPassword] = useState('');
  const [editShowPasswords, setEditShowPasswords] = useState(false);
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const confirmDelete = useConfirmDelete();

  const sortedUsers = useMemo(() => {
    const mult = sortDir === 'asc' ? 1 : -1;
    return [...authorizedUsers].sort((a, b) => {
      const cmp = compareValues(a[sortBy], b[sortBy]);
      if (cmp !== 0) return cmp * mult;
      return compareValues(a.email, b.email);
    });
  }, [authorizedUsers, sortBy, sortDir]);

  const summary = useMemo(() => {
    const active = authorizedUsers.filter((u) => u.status === 'active').length;
    const admins = authorizedUsers.filter(
      (u) => u.status === 'active' && u.role === 'admin'
    ).length;
    const revoked = authorizedUsers.filter((u) => u.status === 'revoked').length;
    return { active, admins, revoked };
  }, [authorizedUsers]);

  if (!isOwner) {
    return (
      <div className="bg-white border border-red-200 rounded-xl p-6 flex items-start gap-3">
        <ShieldAlert className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
        <div className="space-y-1 text-sm text-slate-700">
          <h2 className="font-semibold text-slate-900">Owner Access Only</h2>
          <p>
            Only the primary account owner (<span className="font-mono">{OWNER_ADMIN_EMAIL}</span>)
            can view team accounts, create logins, or modify roles.
          </p>
        </div>
      </div>
    );
  }

  const handleAddUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setSubmitting(true);
    try {
      const normalized = normalizeEmail(email);
      await onSaveAuthorizedUser({
        email: normalized,
        displayName: displayName.trim(),
        password: linkExistingAuth ? undefined : password,
        linkExistingAuth,
        role,
        notes: notes.trim(),
      });
      setSuccessMsg(
        linkExistingAuth
          ? `Re-authorized ${normalized} as ${role === 'admin' ? 'Admin' : 'Dispatcher'}.`
          : `Created account for ${displayName.trim()} (${normalized}) as ${role === 'admin' ? 'Admin' : 'Dispatcher'}. A verification email was sent.`
      );
      setEmail('');
      setDisplayName('');
      setPassword('');
      setShowPassword(false);
      setShowExistingAuthOption(false);
      setLinkExistingAuth(false);
      setRole('dispatcher');
      setNotes('');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not create team account.';
      if (msg.startsWith('AUTH_EMAIL_EXISTS:')) {
        setShowExistingAuthOption(true);
        setError(msg.replace('AUTH_EMAIL_EXISTS:', '').trim());
      } else {
        setError(msg);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleRoleChange = async (userItem: AuthorizedUser, nextRole: AuthorizedUserRole) => {
    setError(null);
    setSuccessMsg(null);
    setBusyEmail(userItem.email);
    try {
      await onSaveAuthorizedUser({
        email: userItem.email,
        displayName: userItem.displayName || userItem.email.split('@')[0] || 'Team Member',
        role: nextRole,
        notes: userItem.notes,
      });
      setSuccessMsg(`Updated ${userItem.email} role to ${nextRole === 'admin' ? 'Admin' : 'Dispatcher'}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not change user role.');
    } finally {
      setBusyEmail(null);
    }
  };

  const handleToggle = async (targetEmail: string) => {
    setError(null);
    setSuccessMsg(null);
    setBusyEmail(targetEmail);
    try {
      await onToggleStatus(targetEmail);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update access status.');
    } finally {
      setBusyEmail(null);
    }
  };

  const openEditModal = (member: AuthorizedUser) => {
    setEditingMember(member);
    setEditName(member.displayName || '');
    setEditRole(member.role);
    setEditStatus(member.status);
    setEditNotes(member.notes || '');
    setEditCurrentPassword('');
    setEditNewPassword('');
    setEditConfirmPassword('');
    setEditShowPasswords(false);
    setEditError(null);
  };

  const editingIsOwner = editingMember
    ? normalizeEmail(editingMember.email) === normalizeEmail(OWNER_ADMIN_EMAIL)
    : false;
  const editingIsSelf = editingMember
    ? normalizeEmail(editingMember.email) === normalizeEmail(currentUserEmail)
    : false;

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMember) return;
    if (!editName.trim()) {
      setEditError('Enter the team member name.');
      return;
    }

    const wantsOwnPasswordChange =
      editingIsSelf && Boolean(editNewPassword || editConfirmPassword || editCurrentPassword);
    if (wantsOwnPasswordChange) {
      if (!editCurrentPassword) {
        setEditError('Enter your current password to change your password.');
        return;
      }
      if (editNewPassword !== editConfirmPassword) {
        setEditError('New password and confirmation do not match.');
        return;
      }
      if (!onUpdateOwnPassword) {
        setEditError('Password updates are unavailable in this mode.');
        return;
      }
    }

    setEditSaving(true);
    setEditError(null);
    setError(null);
    setSuccessMsg(null);
    try {
      await onSaveAuthorizedUser({
        email: editingMember.email,
        displayName: editName.trim(),
        role: editingIsOwner ? 'admin' : editRole,
        status: editingIsOwner ? 'active' : editStatus,
        notes: editNotes.trim(),
      });
      if (wantsOwnPasswordChange && onUpdateOwnPassword) {
        await onUpdateOwnPassword(editCurrentPassword, editNewPassword);
      }
      setSuccessMsg(
        wantsOwnPasswordChange
          ? `Updated profile and password for ${editingMember.email}.`
          : `Updated ${editingMember.email}.`
      );
      setEditingMember(null);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Could not update account.');
    } finally {
      setEditSaving(false);
    }
  };

  const handleDelete = async (targetEmail: string) => {
    const confirmed = await confirmDelete({
      entryType: 'Authorized User',
      itemName: targetEmail,
      description: 'This user will immediately lose login access to the shared fleet workspace.',
    });
    if (!confirmed) return;

    setError(null);
    setSuccessMsg(null);
    setBusyEmail(targetEmail);
    try {
      await onDeleteUser(targetEmail);
      setSuccessMsg(`Removed ${targetEmail} from authorized team list.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove user.');
    } finally {
      setBusyEmail(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-3 bg-white border border-slate-200 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <div className="p-4 sm:p-5 space-y-1">
          <p className="text-xs font-medium text-slate-500">Active Authorized Logins</p>
          <p className="text-2xl font-bold text-slate-900 tabular-nums">{summary.active}</p>
          <p className="text-xs text-slate-500">Email accounts allowed to access fleet data</p>
        </div>

        <div className="p-4 sm:p-5 space-y-1">
          <p className="text-xs font-medium text-slate-500">Authorized Admins</p>
          <p className="text-2xl font-bold text-slate-900 tabular-nums">{summary.admins}</p>
          <p className="text-xs text-slate-500">Full fleet &amp; delete access (Team Access stays Owner-only)</p>
        </div>

        <div className="p-4 sm:p-5 space-y-1">
          <p className="text-xs font-medium text-slate-500">Revoked / Blocked</p>
          <p
            className={`text-2xl font-bold tabular-nums ${
              summary.revoked > 0 ? 'text-amber-700' : 'text-slate-900'
            }`}
          >
            {summary.revoked}
          </p>
          <p className="text-xs text-slate-500">Immediately blocked in database rules</p>
        </div>
      </div>

      <div className="bg-[#e8eef7]/70 border border-[#c5d3e8] rounded-xl p-4 flex items-start gap-3">
        <KeyRound className="w-5 h-5 text-[#132a52] shrink-0 mt-0.5" />
        <div className="text-xs sm:text-sm text-slate-700 space-y-1">
          <p className="font-semibold text-slate-900">
            Owner-Only Account Provisioning &amp; Strict Login Control
          </p>
          <p className="leading-relaxed">
            Public self-signup is disabled. Only accounts provisioned here with{' '}
            <strong>Active</strong> status and a verified email (plus owner{' '}
            <span className="font-mono">{OWNER_ADMIN_EMAIL}</span>) can access this workspace. Only
            the owner can view this page, create accounts, assign roles, or revoke logins.
          </p>
        </div>
      </div>

      <form
        onSubmit={(e) => void handleAddUser(e)}
        className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <UserPlus className="w-4 h-4 text-[#132a52]" />
            <h2 className="text-sm font-semibold text-slate-900">
              Create Team Member Account
            </h2>
          </div>
          <span className="text-xs text-slate-500">
            Member receives a verification email before first sign-in
          </span>
        </div>

        {error && (
          <div className="flex items-start gap-2 p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {successMsg && (
          <div className="flex items-start gap-2 p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{successMsg}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div>
            <label htmlFor="auth-email" className="block text-xs font-medium text-slate-700 mb-1">
              Email Address
              <RequiredMark />
            </label>
            <input
              id="auth-email"
              type="email"
              required
              autoComplete="off"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setShowExistingAuthOption(false);
                setLinkExistingAuth(false);
              }}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label htmlFor="auth-name" className="block text-xs font-medium text-slate-700 mb-1">
              Staff Name
              <RequiredMark />
            </label>
            <input
              id="auth-name"
              type="text"
              required
              autoComplete="off"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label htmlFor="auth-password" className="block text-xs font-medium text-slate-700 mb-1">
              Initial Password
              {!linkExistingAuth && <RequiredMark />}
            </label>
            <div className="relative">
              <input
                id="auth-password"
                type={showPassword ? 'text' : 'password'}
                required={!linkExistingAuth}
                disabled={linkExistingAuth}
                minLength={linkExistingAuth ? undefined : 8}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full pl-3 pr-9 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-100 disabled:text-slate-400"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                disabled={linkExistingAuth}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute inset-y-0 right-0 px-2.5 flex items-center text-slate-400 hover:text-slate-700 disabled:opacity-40"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            <p className="text-[11px] text-slate-500 mt-1">
              Min 8 chars with uppercase, lowercase, and a number.
            </p>
          </div>

          <div>
            <label htmlFor="auth-role" className="block text-xs font-medium text-slate-700 mb-1">
              Access Role
              <RequiredMark />
            </label>
            <select
              id="auth-role"
              value={role}
              onChange={(e) => setRole(e.target.value as AuthorizedUserRole)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="dispatcher">Dispatcher (Orders, Fleet, HR)</option>
              <option value="admin">Admin (Full Fleet &amp; Delete Access)</option>
            </select>
          </div>

          <div>
            <label htmlFor="auth-notes" className="block text-xs font-medium text-slate-700 mb-1">
              Notes (Optional)
            </label>
            <input
              id="auth-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
        </div>

        {showExistingAuthOption && (
          <label className="flex items-center gap-2 text-xs text-slate-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 cursor-pointer">
            <input
              type="checkbox"
              checked={linkExistingAuth}
              onChange={(e) => setLinkExistingAuth(e.target.checked)}
              className="rounded border-slate-300 text-[#132a52] accent-[#132a52]"
            />
            <span>Re-authorize existing login account (keeps current password)</span>
          </label>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#132a52] rounded-lg hover:bg-[#0e1f3d] disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            {submitting
              ? 'Creating Account...'
              : linkExistingAuth
              ? 'Restore Login Access'
              : 'Create & Authorize Account'}
          </button>
        </div>
      </form>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Authorized Team Directory ({authorizedUsers.length})
            </h3>
            <span className="text-xs text-slate-500">
              Changes apply immediately across all devices
            </span>
          </div>
          <SortControl
            label="Sort team directory"
            options={ACCESS_SORT_OPTIONS}
            sortBy={sortBy}
            sortDir={sortDir}
            onChangeSortBy={setSortBy}
            onToggleDir={() => setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))}
          />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Email Account</th>
                <th className="py-3 px-4">Role</th>
                <th className="py-3 px-4">Login Status</th>
                <th className="py-3 px-4">Notes</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {sortedUsers.map((item) => {
                const isPrimaryOwner =
                  normalizeEmail(item.email) === normalizeEmail(OWNER_ADMIN_EMAIL);
                const isSelf = normalizeEmail(item.email) === normalizeEmail(currentUserEmail);
                const canToggle = canModifyAuthorizedUser({
                  actorEmail: currentUserEmail,
                  actorRole: currentUserRole,
                  targetEmail: item.email,
                  action: 'toggle_status',
                  nextStatus: item.status === 'active' ? 'revoked' : 'active',
                }).allowed;
                const canDelete = canModifyAuthorizedUser({
                  actorEmail: currentUserEmail,
                  actorRole: currentUserRole,
                  targetEmail: item.email,
                  action: 'delete',
                }).allowed;
                const isBusy = busyEmail === item.email;

                return (
                  <tr key={item.id} className="hover:bg-slate-50/60 transition-colors">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2">
                        <Mail className="w-4 h-4 text-slate-400 shrink-0" />
                        <div className="min-w-0">
                          <div className="font-mono text-xs sm:text-sm font-medium text-slate-900 flex items-center gap-2 flex-wrap">
                            <span>{item.email}</span>
                            {isPrimaryOwner && (
                              <span className="inline-flex items-center gap-1 text-[11px] font-sans font-semibold text-blue-700">
                                <Crown className="w-3 h-3" />
                                Owner
                              </span>
                            )}
                            {isSelf && !isPrimaryOwner && (
                              <span className="text-[11px] font-sans font-medium text-slate-500">
                                (You)
                              </span>
                            )}
                          </div>
                          {item.displayName && (
                            <div className="text-xs text-slate-500">{item.displayName}</div>
                          )}
                        </div>
                      </div>
                    </td>

                    <td className="py-3 px-4 whitespace-nowrap">
                      {isPrimaryOwner ? (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-900">
                          <ShieldCheck className="w-3.5 h-3.5 text-blue-700" />
                          Admin (Locked)
                        </span>
                      ) : (
                        <select
                          aria-label={`Role for ${item.email}`}
                          value={item.role}
                          disabled={isBusy}
                          onChange={(e) =>
                            void handleRoleChange(item, e.target.value as AuthorizedUserRole)
                          }
                          className="px-2.5 py-1 text-xs font-medium bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                        >
                          <option value="dispatcher">Dispatcher</option>
                          <option value="admin">Admin</option>
                        </select>
                      )}
                    </td>

                    <td className="py-3 px-4 whitespace-nowrap">
                      {item.status === 'active' ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                          <UserCheck className="w-3.5 h-3.5" />
                          Active
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700">
                          <Ban className="w-3.5 h-3.5" />
                          Revoked
                        </span>
                      )}
                    </td>

                    <td className="py-3 px-4 text-xs text-slate-600 max-w-[240px] truncate">
                      {item.notes || '—'}
                    </td>

                    <td className="py-3 px-4 whitespace-nowrap text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => openEditModal(item)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-lg border border-slate-200 text-slate-700 bg-white hover:bg-slate-100 transition-colors"
                        >
                          <Pencil className="w-3 h-3" />
                          Edit
                        </button>
                        {canToggle && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleToggle(item.email)}
                            className={`px-2.5 py-1 text-xs font-medium rounded-lg border transition-colors ${
                              item.status === 'active'
                                ? 'text-amber-800 bg-amber-50 border-amber-200 hover:bg-amber-100'
                                : 'text-emerald-800 bg-emerald-50 border-emerald-200 hover:bg-emerald-100'
                            }`}
                          >
                            {item.status === 'active' ? 'Revoke' : 'Restore'}
                          </button>
                        )}

                        {canDelete && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleDelete(item.email)}
                            aria-label={`Remove ${item.email}`}
                            className="p-1.5 text-slate-400 hover:text-red-700 rounded-lg transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {editingMember && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-2xl rounded-2xl bg-white shadow-xl border border-slate-200 overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  {editingIsOwner ? 'Edit Owner Account' : 'Edit Team Member'}
                </h3>
                <p className="text-xs font-mono text-slate-500 mt-0.5">{editingMember.email}</p>
              </div>
              <button
                type="button"
                onClick={() => setEditingMember(null)}
                aria-label="Close modal"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleSaveEdit(e)} className="p-6 space-y-4">
              {editError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {editError}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {editingIsOwner ? 'Display Name *' : 'Staff Name *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Access Role
                  </label>
                  <select
                    value={editingIsOwner ? 'admin' : editRole}
                    disabled={editingIsOwner}
                    onChange={(e) => setEditRole(e.target.value as AuthorizedUserRole)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52] disabled:bg-slate-100 disabled:text-slate-500"
                  >
                    <option value="dispatcher">Dispatcher (Orders, Fleet, HR)</option>
                    <option value="admin">Admin (Full Fleet &amp; Delete Access)</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Status
                  </label>
                  <select
                    value={editingIsOwner ? 'active' : editStatus}
                    disabled={editingIsOwner}
                    onChange={(e) => setEditStatus(e.target.value as AuthorizedUserStatus)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52] disabled:bg-slate-100 disabled:text-slate-500"
                  >
                    <option value="active">Active</option>
                    <option value="revoked">Revoked</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Notes
                  </label>
                  <input
                    type="text"
                    value={editNotes}
                    onChange={(e) => setEditNotes(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
                  />
                </div>
              </div>

              {editingIsSelf && onUpdateOwnPassword && (
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900">
                      Change My Password (Optional)
                    </span>
                    <button
                      type="button"
                      onClick={() => setEditShowPasswords((prev) => !prev)}
                      className="inline-flex items-center gap-1 text-xs text-slate-600 hover:text-slate-900"
                    >
                      {editShowPasswords ? (
                        <>
                          <EyeOff className="w-3.5 h-3.5" />
                          Hide
                        </>
                      ) : (
                        <>
                          <Eye className="w-3.5 h-3.5" />
                          Show
                        </>
                      )}
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Current Password
                      </label>
                      <input
                        type={editShowPasswords ? 'text' : 'password'}
                        autoComplete="current-password"
                        value={editCurrentPassword}
                        onChange={(e) => setEditCurrentPassword(e.target.value)}
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        New Password
                      </label>
                      <input
                        type={editShowPasswords ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={editNewPassword}
                        onChange={(e) => setEditNewPassword(e.target.value)}
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Confirm Password
                      </label>
                      <input
                        type={editShowPasswords ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={editConfirmPassword}
                        onChange={(e) => setEditConfirmPassword(e.target.value)}
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#132a52]"
                      />
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Leave blank to keep your current password. Owner email ({OWNER_ADMIN_EMAIL}) is locked to protect owner-only access rules.
                  </p>
                </div>
              )}

              {!editingIsSelf && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 leading-relaxed">
                  <strong>Editing another user&apos;s login email or password:</strong> Because this app runs on Firebase Starter Tier (without Admin SDK user-management permissions), editing another team member&apos;s login email or password directly from here is blocked by Firebase. Update it in Firebase Console → Authentication, delete and re-create the account above with the new credentials, or upgrade from Starter Tier to enable server-side Admin SDK user management.
                </div>
              )}
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditingMember(null)}
                  className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editSaving}
                  className="px-4 py-2 rounded-lg bg-[#132a52] text-white text-xs font-medium hover:bg-[#0e1f3d] disabled:opacity-50"
                >
                  {editSaving ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
