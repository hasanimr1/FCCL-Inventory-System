import React, { useState, useEffect, useCallback } from 'react';
import {
  Users,
  UserPlus,
  Search,
  Shield,
  Edit3,
  Power,
  Trash2,
  Unlock,
  Bell,
  ChevronLeft,
  ChevronRight,
  Loader2,
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Copy,
  Radio,
  Lock,
} from 'lucide-react';
import {
  ManagedUserRecord,
  EndpointPermissionItem,
  NotificationDeliveryRecord,
  fetchUsersApi,
  createUserApi,
  updateUserApi,
  updateUserStatusApi,
  resetUserPinApi,
  deleteUserApi,
  fetchNotificationLogsApi,
  fetchUserPermissionsMatrixApi,
  toggleUserEndpointPermissionApi,
  updateUserEndpointPermissionsApi,
} from '../utils/apiService.ts';
import { useDebouncedValue } from '../utils/useDebouncedValue.ts';
import { FormModalWindow } from './forms/FormModalWindow.tsx';
import { ConfirmDialog } from './forms/ConfirmDialog.tsx';
import { UserRole } from '../types/inventory.ts';

interface AdminUsersViewProps {
  currentRole: UserRole;
  currentUsername: string;
  openCreateUserTrigger?: number;
  syncSignal?: number;
  onUsersMutated?: () => void;
}

const ROLE_OPTIONS = ['Admin', 'Employee', 'Auditor'];

export const AdminUsersView: React.FC<AdminUsersViewProps> = ({
  currentRole,
  currentUsername,
  openCreateUserTrigger = 0,
  syncSignal = 0,
  onUsersMutated,
}) => {
  const isAdmin = currentRole === 'Admin';

  const [users, setUsers] = useState<ManagedUserRecord[]>([]);
  const [page, setPage] = useState(1);
  const [pageSize] = useState(25);
  const [totalCount, setTotalCount] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const debouncedSearch = useDebouncedValue(searchQuery, 200);
  const [roleFilter, setRoleFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [loggedInOnly, setLoggedInOnly] = useState(false);
  const [generatedCreds, setGeneratedCreds] = useState<{
    userId: string;
    pin: string;
    fullName: string;
    role: string;
  } | null>(null);

  // Notification Logs Drawer/Section
  const [showNotifications, setShowNotifications] = useState(false);
  const [notifications, setNotifications] = useState<NotificationDeliveryRecord[]>([]);

  const loadNotifications = useCallback(async () => {
    try {
      const logs = await fetchNotificationLogsApi();
      setNotifications(logs);
    } catch (err) {
      setBanner({ type: 'error', text: 'Failed to load notification logs.' });
    }
  }, []);

  // Endpoint Access Control Matrix
  const [activeSection, setActiveSection] = useState<'users' | 'permissions'>('users');
  const [permissionCatalog, setPermissionCatalog] = useState<EndpointPermissionItem[]>([]);
  const [permissionUsers, setPermissionUsers] = useState<ManagedUserRecord[]>([]);
  const [isLoadingPermissions, setIsLoadingPermissions] = useState(false);
  const [permissionsError, setPermissionsError] = useState<string | null>(null);
  const [togglingKey, setTogglingKey] = useState<string | null>(null);

  // Create / Edit User Modal
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<ManagedUserRecord | null>(null);
  const [formUsername, setFormUsername] = useState('');
  const [formFullName, setFormFullName] = useState('');
  const [formDesignation, setFormDesignation] = useState('');
  const [formRole, setFormRole] = useState('Employee');
  const [formDepartment, setFormDepartment] = useState('IT Infrastructure');
  const [formPlantId, setFormPlantId] = useState('plant-1');
  const [formStatus, setFormStatus] = useState<'Active' | 'Inactive'>('Active');
  const [formPin, setFormPin] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Confirm Dialogs
  const [modalConfirm, setModalConfirm] = useState<'save' | 'cancel' | null>(null);
  const [statusConfirmTarget, setStatusConfirmTarget] = useState<{
    user: ManagedUserRecord;
    nextStatus: 'Active' | 'Inactive';
    unlock?: boolean;
  } | null>(null);
  const [deleteTargetUser, setDeleteTargetUser] = useState<ManagedUserRecord | null>(null);
  const [isDeletingUser, setIsDeletingUser] = useState(false);

  const loadUsers = useCallback(
    async (signal?: AbortSignal) => {
      setIsLoading(true);
      setError(null);
      try {
        const res = await fetchUsersApi(
          {
            search: debouncedSearch || undefined,
            role: roleFilter,
            status: statusFilter,
            loggedInOnly,
            page,
            pageSize,
          },
          signal
        );
        if (!signal?.aborted) {
          setUsers(Array.isArray(res.items) ? res.items : []);
          setTotalCount(res.totalCount ?? 0);
          setTotalPages(Math.max(1, res.totalPages ?? 1));
        }
      } catch (err) {
        if ((err as Error)?.name !== 'AbortError') {
          setError(err instanceof Error ? err.message : 'Failed to load users.');
        }
      } finally {
        if (!signal?.aborted) setIsLoading(false);
      }
    },
    [debouncedSearch, roleFilter, statusFilter, loggedInOnly, page, pageSize, syncSignal]
  );

  useEffect(() => {
    const controller = new AbortController();
    loadUsers(controller.signal);
    return () => controller.abort();
  }, [loadUsers]);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, roleFilter, statusFilter, loggedInOnly]);

  const lastCreateTriggerRef = React.useRef(0);

  const loadPermissionsMatrix = useCallback(async (signal?: AbortSignal) => {
    setIsLoadingPermissions(true);
    setPermissionsError(null);
    try {
      const data = await fetchUserPermissionsMatrixApi(signal);
      if (!signal?.aborted) {
        setPermissionCatalog(Array.isArray(data.catalog) ? data.catalog : []);
        setPermissionUsers(Array.isArray(data.users) ? data.users : []);
      }
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        setPermissionsError(err instanceof Error ? err.message : 'Failed to load permissions.');
      }
    } finally {
      if (!signal?.aborted) setIsLoadingPermissions(false);
    }
  }, []);

  useEffect(() => {
    if (openCreateUserTrigger > 0 && openCreateUserTrigger !== lastCreateTriggerRef.current && isAdmin) {
      lastCreateTriggerRef.current = openCreateUserTrigger;
      setActiveSection('users');
      setEditingUser(null);
      setFormUsername('');
      setFormFullName('');
      setFormDesignation('');
      setFormRole('Employee');
      setFormDepartment('IT Infrastructure');
      setFormPlantId('plant-1');
      setFormStatus('Active');
      setFormPin('');
      setFormError(null);
      setIsModalOpen(true);
    }
  }, [openCreateUserTrigger, isAdmin]);

  useEffect(() => {
    if (activeSection !== 'permissions') return;
    const controller = new AbortController();
    loadPermissionsMatrix(controller.signal);
    return () => controller.abort();
  }, [activeSection, syncSignal, loadPermissionsMatrix]);

  const handleToggleEndpoint = async (user: ManagedUserRecord, endpointKey: string, nextAllowed: boolean) => {
    const busyId = `${user.id}:${endpointKey}`;
    setTogglingKey(busyId);
    const prevValue = !!user.endpointPermissions?.[endpointKey];

    // Optimistic update
    setPermissionUsers((prev) =>
      prev.map((u) =>
        u.id === user.id
          ? {
              ...u,
              endpointPermissions: {
                ...(u.endpointPermissions || {}),
                [endpointKey]: nextAllowed,
              },
            }
          : u
      )
    );

    try {
      const updated = await toggleUserEndpointPermissionApi(user.id, endpointKey, nextAllowed);
      setPermissionUsers((prev) => prev.map((u) => (u.id === user.id ? updated : u)));
      onUsersMutated?.();
      const sectionLabel = permissionCatalog.find((ep) => ep.key === endpointKey)?.label || endpointKey;
      setBanner({
        type: 'success',
        text: `${nextAllowed ? 'Allowed' : 'Removed'} ${sectionLabel} access for ${user.fullName}.`,
      });
    } catch (err) {
      // Roll back
      setPermissionUsers((prev) =>
        prev.map((u) =>
          u.id === user.id
            ? {
                ...u,
                endpointPermissions: {
                  ...(u.endpointPermissions || {}),
                  [endpointKey]: prevValue,
                },
              }
            : u
        )
      );
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to update access.',
      });
    } finally {
      setTogglingKey(null);
    }
  };

  const handleSetAllEndpointsForUser = async (user: ManagedUserRecord, allowAll: boolean) => {
    const busyId = `${user.id}:__all__`;
    setTogglingKey(busyId);
    const nextMap: Record<string, boolean> = {};
    for (const ep of permissionCatalog) {
      nextMap[ep.key] = allowAll;
    }

    try {
      const updated = await updateUserEndpointPermissionsApi(user.id, nextMap);
      setPermissionUsers((prev) => prev.map((u) => (u.id === user.id ? updated : u)));
      onUsersMutated?.();
      setBanner({
        type: 'success',
        text: `${allowAll ? 'Allowed all' : 'Removed all'} access for ${user.fullName}.`,
      });
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to update user permissions.',
      });
    } finally {
      setTogglingKey(null);
    }
  };

  const openCreateModal = () => {
    setEditingUser(null);
    setFormUsername('');
    setFormFullName('');
    setFormDesignation('');
    setFormRole('Employee');
    setFormDepartment('IT Infrastructure');
    setFormPlantId('plant-1');
    setFormStatus('Active');
    setFormPin('');
    setFormError(null);
    setIsModalOpen(true);
  };

  const openEditModal = (u: ManagedUserRecord) => {
    setEditingUser(u);
    setFormUsername(u.username);
    setFormFullName(u.fullName);
    setFormDesignation(u.designation || '');
    setFormRole(u.role);
    setFormDepartment(u.department || 'IT Infrastructure');
    setFormPlantId(u.plantId || 'plant-1');
    setFormStatus(u.status || 'Active');
    setFormPin('');
    setFormError(null);
    setIsModalOpen(true);
  };

  const validateForm = () => {
    if (!formFullName.trim()) {
      setFormError('Employee Name is required.');
      return false;
    }
    if (!editingUser && !formDesignation.trim()) {
      setFormError('Designation is required.');
      return false;
    }
    if (editingUser && formPin.trim() && !/^\d{6}$/.test(formPin.trim())) {
      setFormError('If resetting PIN, it must be exactly 6 numeric digits.');
      return false;
    }
    setFormError(null);
    return true;
  };

  const executeModalConfirm = async () => {
    const action = modalConfirm;
    setModalConfirm(null);
    if (!action) return;

    if (action === 'cancel') {
      setIsModalOpen(false);
      return;
    }

    setIsSubmitting(true);
    setFormError(null);
    try {
      if (editingUser) {
        await updateUserApi(editingUser.id, {
          fullName: formFullName.trim(),
          designation: formDesignation.trim(),
          role: formRole,
          department: formDepartment.trim(),
          plantId: formPlantId,
          status: formStatus,
          pin: formPin.trim() || undefined,
        });
        setBanner({ type: 'success', text: `User "${formUsername}" updated successfully.` });
      } else {
        const created = await createUserApi({
          fullName: formFullName.trim(),
          designation: formDesignation.trim(),
          role: formRole,
          department: formDepartment.trim(),
          plantId: formPlantId,
          status: formStatus,
        });
        setGeneratedCreds({
          userId: created.generatedUserId,
          pin: created.initialPin,
          fullName: formFullName.trim(),
          role: formRole,
        });
        setBanner({
          type: 'success',
          text: `Account created! Assigned User ID: ${created.generatedUserId} | Initial PIN: ${created.initialPin}`,
        });
      }
      setIsModalOpen(false);
      await loadUsers();
      onUsersMutated?.();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save user.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const executeStatusConfirm = async () => {
    const target = statusConfirmTarget;
    setStatusConfirmTarget(null);
    if (!target) return;
    try {
      await updateUserStatusApi(target.user.id, target.nextStatus, target.unlock);
      setBanner({
        type: 'success',
        text: target.unlock
          ? `Account "${target.user.username}" unlocked.`
          : `User "${target.user.username}" set to ${target.nextStatus}.`,
      });
      await loadUsers();
      onUsersMutated?.();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to update user status.',
      });
    }
  };

  const executeDeleteUser = async () => {
    if (!deleteTargetUser) return;
    setIsDeletingUser(true);
    try {
      await deleteUserApi(deleteTargetUser.id);
      setBanner({ type: 'success', text: `User "${deleteTargetUser.username}" deleted.` });
      setDeleteTargetUser(null);
      await loadUsers();
      onUsersMutated?.();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to delete user.',
      });
      setDeleteTargetUser(null);
    } finally {
      setIsDeletingUser(false);
    }
  };

  if (!isAdmin) {
    return (
      <div className="p-8 bg-white border border-rose-200 rounded-xl text-center space-y-2">
        <Shield className="w-8 h-8 text-rose-500 mx-auto" />
        <h2 className="text-sm font-bold text-slate-900">Restricted Admin Area</h2>
        <p className="text-xs text-slate-600">
          User &amp; Role Management is restricted to Administrators.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 uppercase tracking-wider">
            <Shield className="w-3.5 h-3.5 text-[#0c4228]" />
            <span>System Administration</span>
          </div>
          <h1 className="text-xl md:text-2xl font-bold text-slate-900 tracking-tight mt-1">
            Admin User &amp; Role Management
          </h1>
          <p className="text-xs text-slate-600 mt-1">
            Manage system accounts, RBAC roles, PIN resets, account locks, and inspect SMTP / Webhook notification deliveries.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              const next = !showNotifications;
              setShowNotifications(next);
              if (next) loadNotifications();
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition cursor-pointer"
          >
            <Bell className="w-3.5 h-3.5 text-[#0c4228]" />
            <span>{showNotifications ? 'Hide Notifications' : 'Notification Logs'}</span>
          </button>

          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-[#0c4228] hover:bg-[#08301d] rounded-lg shadow-xs transition cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            <span>Add User</span>
          </button>
        </div>
      </div>

      {banner && (
        <div
          className={`p-3 rounded-lg border text-xs font-semibold flex items-center justify-between ${
            banner.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <span className="flex items-center gap-2">
            {banner.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-600" />
            )}
            {banner.text}
          </span>
          <button type="button" onClick={() => setBanner(null)} className="text-xs underline cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {/* Recent SMTP & Webhook Notification Log Panel */}
      {showNotifications && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
              Recent SMTP &amp; Webhook Notification Deliveries
            </h2>
            <button
              type="button"
              onClick={loadNotifications}
              className="text-xs font-semibold text-[#0c4228] hover:underline cursor-pointer"
            >
              Refresh
            </button>
          </div>
          {notifications.length === 0 ? (
            <p className="text-xs text-slate-500">No notification deliveries recorded in this server session yet.</p>
          ) : (
            <div className="max-h-48 overflow-y-auto divide-y divide-slate-100 text-xs">
              {notifications.map((n) => (
                <div key={n.id} className="py-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-slate-100 font-mono text-[10px] font-bold">
                      {n.channel}
                    </span>
                    <span className="font-semibold text-slate-800">{n.eventType}</span>
                    <span className="text-slate-500">{n.detail}</span>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      n.status === 'Delivered'
                        ? 'bg-emerald-50 text-emerald-700'
                        : n.status === 'Failed'
                        ? 'bg-rose-50 text-rose-700'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {n.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {generatedCreds && (
        <div className="p-4 rounded-xl border border-emerald-300 bg-emerald-50/90 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
          <div className="space-y-1">
            <div className="text-xs font-bold text-emerald-900 flex items-center gap-1.5">
              <KeyRound className="w-4 h-4 text-emerald-700" />
              <span>Assigned Credentials for {generatedCreds.fullName} ({generatedCreds.role})</span>
            </div>
            <div className="flex flex-wrap items-center gap-4 text-xs text-emerald-800">
              <span>
                User ID: <strong className="font-mono text-sm text-emerald-950">{generatedCreds.userId}</strong>
              </span>
              <span>
                Initial 6-Digit PIN: <strong className="font-mono text-sm text-emerald-950">{generatedCreds.pin}</strong>
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(
                  `User ID: ${generatedCreds.userId}\nInitial PIN: ${generatedCreds.pin}`
                );
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0c4228] text-white text-xs font-semibold cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Copy Credentials</span>
            </button>
            <button
              type="button"
              onClick={() => setGeneratedCreds(null)}
              className="px-2.5 py-1.5 rounded-lg border border-emerald-300 text-emerald-800 text-xs font-semibold cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Section Switcher Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
        <button
          type="button"
          onClick={() => setActiveSection('users')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition cursor-pointer ${
            activeSection === 'users'
              ? 'bg-[#0c4228] text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Users className="w-3.5 h-3.5" />
          <span>Users &amp; Accounts</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveSection('permissions')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition cursor-pointer ${
            activeSection === 'permissions'
              ? 'bg-[#0c4228] text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Lock className="w-3.5 h-3.5" />
          <span>User Access</span>
        </button>
      </div>

      {activeSection === 'permissions' ? (
        <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900">User Access</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Choose which sections each user can access. Admins always have full access.
              </p>
            </div>
            <button
              type="button"
              onClick={() => loadPermissionsMatrix()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer self-start sm:self-auto"
            >
              <span>Refresh</span>
            </button>
          </div>

          {permissionsError && (
            <div className="p-4 bg-rose-50 border-b border-rose-200 text-rose-800 text-xs font-semibold">
              {permissionsError}
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <th className="py-3 px-4 sticky left-0 bg-slate-50 z-10 min-w-[200px]">User</th>
                  {permissionCatalog.map((ep) => (
                    <th
                      key={ep.key}
                      className="py-3 px-2.5 text-center whitespace-nowrap"
                    >
                      <div className="text-[11px] font-bold text-slate-800">{ep.label}</div>
                    </th>
                  ))}
                  <th className="py-3 px-4 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {isLoadingPermissions && permissionUsers.length === 0 ? (
                  <tr>
                    <td colSpan={permissionCatalog.length + 2} className="py-10 text-center text-slate-500">
                      <Loader2 className="w-5 h-5 animate-spin inline mr-2 text-[#0c4228]" />
                      Loading permissions...
                    </td>
                  </tr>
                ) : permissionUsers.length === 0 ? (
                  <tr>
                    <td colSpan={permissionCatalog.length + 2} className="py-10 text-center text-slate-500">
                      No users found.
                    </td>
                  </tr>
                ) : (
                  permissionUsers.map((u) => {
                    const isAdminAccount =
                      !!u.isAdmin || u.role === 'Admin';
                    const isBulkBusy = togglingKey === `${u.id}:__all__`;
                    return (
                      <tr key={u.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 sticky left-0 bg-white z-10 border-r border-slate-100">
                          <div className="font-semibold text-slate-900">{u.fullName}</div>
                          <div className="text-[11px] text-slate-500 flex items-center gap-1.5 mt-0.5">
                            <span className="font-mono">{u.username}</span>
                            <span>·</span>
                            <span className="px-1.5 py-0.2 rounded bg-emerald-50 text-[#0c4228] border border-emerald-200 text-[10px] font-semibold">
                              {u.role}
                            </span>
                          </div>
                        </td>
                        {permissionCatalog.map((ep) => {
                          const allowed = isAdminAccount || !!u.endpointPermissions?.[ep.key];
                          const isBusy = togglingKey === `${u.id}:${ep.key}` || isBulkBusy;
                          return (
                            <td key={ep.key} className="py-3 px-2.5 text-center">
                              <button
                                type="button"
                                role="switch"
                                aria-checked={allowed}
                                aria-label={`${ep.label} access for ${u.fullName}`}
                                title={
                                  isAdminAccount
                                    ? 'Admins always have full access'
                                    : `${allowed ? 'Remove' : 'Allow'} ${ep.label}`
                                }
                                disabled={isAdminAccount || isBusy}
                                onClick={() => handleToggleEndpoint(u, ep.key, !allowed)}
                                className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border-2 border-transparent transition-colors focus:outline-none focus:ring-2 focus:ring-[#0c4228]/40 ${
                                  allowed ? 'bg-[#0c4228]' : 'bg-slate-300'
                                } ${
                                  isAdminAccount
                                    ? 'opacity-60 cursor-not-allowed'
                                    : 'cursor-pointer'
                                }`}
                              >
                                <span
                                  className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow transition ${
                                    allowed ? 'translate-x-4' : 'translate-x-0'
                                  }`}
                                />
                              </button>
                            </td>
                          );
                        })}
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          {isAdminAccount ? (
                            <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                              Full Access
                            </span>
                          ) : (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={isBulkBusy}
                                onClick={() => handleSetAllEndpointsForUser(u, true)}
                                className="px-2 py-1 text-[10px] font-semibold rounded border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 cursor-pointer disabled:opacity-50"
                              >
                                Allow All
                              </button>
                              <button
                                type="button"
                                disabled={isBulkBusy}
                                onClick={() => handleSetAllEndpointsForUser(u, false)}
                                className="px-2 py-1 text-[10px] font-semibold rounded border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 cursor-pointer disabled:opacity-50"
                              >
                                Revoke All
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
      <>
      {/* Search & Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search users by username, full name, department, or role..."
            className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg bg-slate-50/50 focus:outline-none focus:border-[#0c4228]"
          />
        </div>

        <select
          aria-label="Filter by role"
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value)}
          className="px-3 py-2 text-xs font-semibold border border-slate-200 rounded-lg bg-white text-slate-700"
        >
          <option value="all">All Roles</option>
          {ROLE_OPTIONS.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 text-xs font-semibold border border-slate-200 rounded-lg bg-white text-slate-700"
        >
          <option value="all">All Statuses</option>
          <option value="Active">Active</option>
          <option value="Inactive">Inactive</option>
        </select>

        <button
          type="button"
          onClick={() => setLoggedInOnly((v) => !v)}
          className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border transition cursor-pointer ${
            loggedInOnly
              ? 'bg-emerald-50 border-emerald-400 text-emerald-800'
              : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
          }`}
        >
          <Radio className={`w-3.5 h-3.5 ${loggedInOnly ? 'text-emerald-600' : 'text-slate-400'}`} />
          <span>Logged-in Users</span>
        </button>
      </div>

      {/* Users Table */}
      <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
        {error && (
          <div className="p-4 bg-rose-50 border-b border-rose-200 text-rose-800 text-xs font-semibold">
            {error}
          </div>
        )}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold uppercase tracking-wider">
                <th className="py-3 px-4">User ID</th>
                <th className="py-3 px-4">Employee Name</th>
                <th className="py-3 px-4">Designation</th>
                <th className="py-3 px-4">Role</th>
                <th className="py-3 px-4">Session</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading && users.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-500">
                    <Loader2 className="w-5 h-5 animate-spin inline mr-2 text-[#0c4228]" />
                    Loading users...
                  </td>
                </tr>
              ) : users.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-500">
                    No users match the current filters.
                  </td>
                </tr>
              ) : (
                users.map((u) => {
                  const isLocked = !!u.isLocked || !!u.lockedUntil;
                  const isSelf = u.username.toLowerCase() === currentUsername.toLowerCase();
                  return (
                    <tr key={u.id || u.username} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-mono font-bold text-slate-900">{u.username}</td>
                      <td className="py-3 px-4 font-medium text-slate-800">{u.fullName}</td>
                      <td className="py-3 px-4 text-slate-600">{u.designation || u.department || '—'}</td>
                      <td className="py-3 px-4">
                        <span className="px-2 py-0.5 rounded bg-emerald-50 text-[#0c4228] border border-emerald-200 text-[11px] font-semibold">
                          {u.role}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        {u.isLoggedIn ? (
                          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-semibold">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                            Online
                          </span>
                        ) : u.lastLoginAt ? (
                          <span className="text-[11px] text-slate-500">
                            Last: {new Date(u.lastLoginAt).toLocaleString()}
                          </span>
                        ) : (
                          <span className="text-[11px] text-slate-400">Never</span>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                            isLocked
                              ? 'bg-amber-50 text-amber-800 border border-amber-200'
                              : u.status === 'Inactive'
                              ? 'bg-slate-100 text-slate-600'
                              : 'bg-emerald-50 text-emerald-700'
                          }`}
                        >
                          {isLocked ? 'Locked' : u.status || 'Active'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditModal(u)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-[11px] font-semibold cursor-pointer"
                          >
                            <Edit3 className="w-3 h-3" />
                            <span>Edit</span>
                          </button>

                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                const res = await resetUserPinApi(u.id);
                                setGeneratedCreds({
                                  userId: res.generatedUserId,
                                  pin: res.initialPin,
                                  fullName: u.fullName,
                                  role: u.role,
                                });
                                setBanner({
                                  type: 'success',
                                  text: `PIN reset for ${res.generatedUserId}. New 6-digit PIN: ${res.initialPin}`,
                                });
                                await loadUsers();
                              } catch (err) {
                                setBanner({
                                  type: 'error',
                                  text: err instanceof Error ? err.message : 'Failed to reset PIN.',
                                });
                              }
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-[11px] font-semibold cursor-pointer"
                          >
                            <KeyRound className="w-3 h-3" />
                            <span>Reset PIN</span>
                          </button>

                          {isLocked && (
                            <button
                              type="button"
                              onClick={() =>
                                setStatusConfirmTarget({ user: u, nextStatus: 'Active', unlock: true })
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-800 text-[11px] font-semibold cursor-pointer"
                            >
                              <Unlock className="w-3 h-3" />
                              <span>Unlock</span>
                            </button>
                          )}

                          {!isSelf && (
                            <button
                              type="button"
                              onClick={() =>
                                setStatusConfirmTarget({
                                  user: u,
                                  nextStatus: u.status === 'Inactive' ? 'Active' : 'Inactive',
                                })
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-[11px] font-semibold cursor-pointer"
                            >
                              <Power className="w-3 h-3" />
                              <span>{u.status === 'Inactive' ? 'Activate' : 'Deactivate'}</span>
                            </button>
                          )}

                          {!isSelf && (
                            <button
                              type="button"
                              onClick={() => setDeleteTargetUser(u)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-semibold cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>Delete</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
          <span>
            Showing {users.length} of {totalCount} users (Page {page} of {totalPages})
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>Prev</span>
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
            >
              <span>Next</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Create / Edit User Modal */}
      </>
      )}
      <FormModalWindow
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onRequestCancel={() => setModalConfirm('cancel')}
        title={editingUser ? 'Edit User Account' : 'Create User Account'}
        badgeText={editingUser ? `Editing · ${editingUser.username}` : 'New user'}
        badgeType={editingUser ? 'amber' : 'green'}
        maxWidthClass="max-w-xl"
        isSubmitting={isSubmitting}
        primaryActionLabel={isSubmitting ? 'Saving...' : editingUser ? 'Update User' : 'Create User'}
        onPrimaryAction={() => {
          if (validateForm()) setModalConfirm('save');
        }}
      >
        {formError && (
          <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold rounded-lg">
            {formError}
          </div>
        )}

        {!editingUser && (
          <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs rounded-lg">
            <strong>Auto-Generated Credentials:</strong> The system will automatically generate a unique{' '}
            <strong>User ID</strong> (e.g. <span className="font-mono">FCCL-1001</span>) and an{' '}
            <strong>Initial 6-Digit PIN</strong> once you create the account.
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Employee Name <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={formFullName}
              onChange={(e) => setFormFullName(e.target.value)}
              placeholder="Muhammad Tariq"
              className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Designation <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={formDesignation}
              onChange={(e) => setFormDesignation(e.target.value)}
              placeholder="Network Engineer"
              className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Role <span className="text-red-500">*</span>
            </label>
            <select
              value={formRole}
              onChange={(e) => setFormRole(e.target.value)}
              className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 bg-white"
            >
              {ROLE_OPTIONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Department</label>
            <input
              type="text"
              value={formDepartment}
              onChange={(e) => setFormDepartment(e.target.value)}
              className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Plant Site</label>
            <select
              value={formPlantId}
              onChange={(e) => setFormPlantId(e.target.value)}
              className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 bg-white"
            >
              <option value="plant-1">Jhang Batar</option>
              <option value="plant-2">Nizampur</option>
              <option value="plant-3">Wah Cantt</option>
              <option value="plant-4">DG Khan</option>
              <option value="plant-5">Hattar</option>
              <option value="head-office">Head Office (Fauji Towers)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Status</label>
            <select
              value={formStatus}
              onChange={(e) => setFormStatus(e.target.value as 'Active' | 'Inactive')}
              className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 bg-white"
            >
              <option value="Active">Active</option>
              <option value="Inactive">Inactive</option>
            </select>
          </div>
        </div>

        {editingUser && (
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Reset Partial-Password PIN (Optional, exactly 6 digits)
            </label>
            <input
              type="password"
              inputMode="numeric"
              maxLength={6}
              value={formPin}
              onChange={(e) => setFormPin(e.target.value)}
              placeholder="Leave blank to keep existing PIN"
              className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 font-mono"
            />
          </div>
        )}
      </FormModalWindow>

      {/* Modal Save / Cancel Confirmation */}
      <ConfirmDialog
        isOpen={modalConfirm !== null}
        title={modalConfirm === 'cancel' ? 'Confirm Exit' : editingUser ? 'Confirm User Update' : 'Confirm User Creation'}
        message={
          modalConfirm === 'cancel'
            ? 'Are you sure you want to cancel or exit?'
            : editingUser
            ? `Are you sure you want to update "${formUsername}"?`
            : `Are you sure you want to create user "${formUsername}"?`
        }
        confirmLabel="Yes"
        dismissLabel="Dismiss"
        variant={modalConfirm === 'cancel' ? 'warning' : 'default'}
        isProcessing={isSubmitting}
        onConfirm={executeModalConfirm}
        onDismiss={() => setModalConfirm(null)}
      />

      {/* Status / Unlock Confirmation */}
      <ConfirmDialog
        isOpen={statusConfirmTarget !== null}
        title={statusConfirmTarget?.unlock ? 'Confirm Account Unlock' : 'Confirm Status Change'}
        message={
          statusConfirmTarget?.unlock
            ? `Unlock account "${statusConfirmTarget.user.username}" and reset failed login attempts?`
            : `Change status of "${statusConfirmTarget?.user.username}" to ${statusConfirmTarget?.nextStatus}?`
        }
        confirmLabel="Yes"
        dismissLabel="Dismiss"
        variant="warning"
        onConfirm={executeStatusConfirm}
        onDismiss={() => setStatusConfirmTarget(null)}
      />

      {/* Delete User Confirmation */}
      <ConfirmDialog
        isOpen={deleteTargetUser !== null}
        title="Confirm User Deletion"
        message={`Permanently delete user "${deleteTargetUser?.fullName}" (${deleteTargetUser?.username})?`}
        confirmLabel="Delete"
        dismissLabel="Cancel"
        variant="warning"
        isProcessing={isDeletingUser}
        onConfirm={executeDeleteUser}
        onDismiss={() => setDeleteTargetUser(null)}
      />
    </div>
  );
};
