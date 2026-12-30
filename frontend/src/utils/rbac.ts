import { UserRole } from '../types/inventory.ts';

export type Permission =
  | 'VIEW_OVERVIEW'
  | 'VIEW_ASSETS'
  | 'CREATE_EDIT_ASSET'
  | 'DELETE_DECOMMISSION_ASSET'
  | 'VIEW_STOCK'
  | 'MANAGE_STOCK'
  | 'VIEW_RACKS'
  | 'VIEW_WORK_ORDERS'
  | 'CREATE_WORK_ORDER'
  | 'APPROVE_WORK_ORDER'
  | 'VIEW_SUPPLIERS'
  | 'MANAGE_SUPPLIERS'
  | 'VIEW_PURCHASE_REQUESTS'
  | 'CREATE_PURCHASE_REQUEST'
  | 'APPROVE_PURCHASE_REQUEST'
  | 'VIEW_PURCHASE_ORDERS'
  | 'GENERATE_PURCHASE_ORDER'
  | 'COMPLETE_PURCHASE_ORDER'
  | 'VIEW_AUDIT_TRAIL'
  | 'TAMPER_AUDIT_DEMO'
  | 'MANAGE_USERS';

export interface RoleConfig {
  role: UserRole;
  displayName: string;
  description: string;
  allowedTabs: string[];
  permissions: Permission[];
}

export const ROLE_DEFINITIONS: Record<UserRole, RoleConfig> = {
  'System Admin': {
    role: 'System Admin',
    displayName: 'System Admin',
    description: 'Highest-level system authority.',
    allowedTabs: ['overview', 'assets', 'stock', 'procurement', 'racks', 'workorders', 'suppliers', 'audit', 'users'],
    permissions: [
      'VIEW_OVERVIEW',
      'VIEW_ASSETS',
      'CREATE_EDIT_ASSET',
      'DELETE_DECOMMISSION_ASSET',
      'VIEW_STOCK',
      'MANAGE_STOCK',
      'VIEW_RACKS',
      'VIEW_WORK_ORDERS',
      'CREATE_WORK_ORDER',
      'APPROVE_WORK_ORDER',
      'VIEW_SUPPLIERS',
      'MANAGE_SUPPLIERS',
      'VIEW_PURCHASE_REQUESTS',
      'CREATE_PURCHASE_REQUEST',
      'APPROVE_PURCHASE_REQUEST',
      'VIEW_PURCHASE_ORDERS',
      'GENERATE_PURCHASE_ORDER',
      'COMPLETE_PURCHASE_ORDER',
      'VIEW_AUDIT_TRAIL',
      'TAMPER_AUDIT_DEMO',
      'MANAGE_USERS',
    ],
  },
  'Admin': {
    role: 'Admin',
    displayName: 'Admin',
    description: 'Full system control, user access management, inventory, procurement, and audit oversight.',
    allowedTabs: ['overview', 'assets', 'stock', 'procurement', 'racks', 'workorders', 'suppliers', 'audit', 'users'],
    permissions: [
      'VIEW_OVERVIEW',
      'VIEW_ASSETS',
      'CREATE_EDIT_ASSET',
      'DELETE_DECOMMISSION_ASSET',
      'VIEW_STOCK',
      'MANAGE_STOCK',
      'VIEW_RACKS',
      'VIEW_WORK_ORDERS',
      'CREATE_WORK_ORDER',
      'APPROVE_WORK_ORDER',
      'VIEW_SUPPLIERS',
      'MANAGE_SUPPLIERS',
      'VIEW_PURCHASE_REQUESTS',
      'CREATE_PURCHASE_REQUEST',
      'APPROVE_PURCHASE_REQUEST',
      'VIEW_PURCHASE_ORDERS',
      'GENERATE_PURCHASE_ORDER',
      'COMPLETE_PURCHASE_ORDER',
      'VIEW_AUDIT_TRAIL',
      'TAMPER_AUDIT_DEMO',
      'MANAGE_USERS',
    ],
  },
  'Employee': {
    role: 'Employee',
    displayName: 'Employee',
    description: 'General employee: view dashboard, submit work orders, and raise purchase requisitions.',
    allowedTabs: ['overview', 'procurement', 'workorders'],
    permissions: [
      'VIEW_OVERVIEW',
      'VIEW_WORK_ORDERS',
      'CREATE_WORK_ORDER',
      'VIEW_PURCHASE_REQUESTS',
      'CREATE_PURCHASE_REQUEST',
    ],
  },
  'Auditor': {
    role: 'Auditor',
    displayName: 'Auditor',
    description: 'Independent audit scrutiny: read-only access to asset registry, suppliers, orders, and tamper-evident audit logs.',
    allowedTabs: ['overview', 'assets', 'stock', 'procurement', 'racks', 'workorders', 'suppliers', 'audit'],
    permissions: [
      'VIEW_OVERVIEW',
      'VIEW_ASSETS',
      'VIEW_STOCK',
      'VIEW_RACKS',
      'VIEW_WORK_ORDERS',
      'VIEW_SUPPLIERS',
      'VIEW_PURCHASE_REQUESTS',
      'VIEW_PURCHASE_ORDERS',
      'VIEW_AUDIT_TRAIL',
    ],
  },
};

/**
 * Checks whether a given role has a specific permission.
 */
export function hasPermission(role: UserRole, permission: Permission): boolean {
  const config = ROLE_DEFINITIONS[role];
  if (!config) return false;
  return config.permissions.includes(permission);
}

/**
 * Validates server-side/service-layer action authorization.
 */
export function authorizeAction(
  role: UserRole,
  permission: Permission
): { authorized: boolean; statusCode: 200 | 403; message?: string } {
  if (hasPermission(role, permission)) {
    return { authorized: true, statusCode: 200 };
  }
  return {
    authorized: false,
    statusCode: 403,
    message: `Access Denied: Role "${role}" is not authorized to execute permission "${permission}".`,
  };
}

/**
 * Maps frontend navigation tab IDs to backend per-user endpoint permission keys.
 */
export const TAB_TO_PERMISSION_KEY: Record<string, string> = {
  assets: 'assets',
  stock: 'spare-parts',
  procurement: 'procurement',
  racks: 'racks',
  workorders: 'workorders',
  suppliers: 'vendors',
  audit: 'audit-logs',
};

/**
 * Checks whether a user can navigate to a tab.
 * Uses Admin-assigned per-user `endpointPermissions` whenever provided;
 * falls back to hardcoded role defaults only when offline/unset.
 */
export function canAccessTab(
  role: UserRole,
  tabId: string,
  endpointPermissions?: Record<string, boolean>
): boolean {
  if (tabId === 'profile' || tabId === 'overview') return true;
  if (role === 'Admin' || role === 'System Admin') return true;
  if (tabId === 'users') return false;

  if (endpointPermissions !== undefined) {
    const key = TAB_TO_PERMISSION_KEY[tabId];
    if (!key) return false;
    return !!endpointPermissions[key];
  }

  const config = ROLE_DEFINITIONS[role];
  if (!config) return false;
  return config.allowedTabs.includes(tabId);
}
