import {
  Asset,
  WorkOrder,
  PurchaseRequest,
  PurchaseOrder,
  StockItem,
  UserAccount,
  Vendor,
  Employee,
  ItemCategory,
  AuditLog,
  AssetLifecycleStatus,
  WorkOrderStatus,
} from '../types/inventory.ts';
import {
  INITIAL_ASSETS,
  INITIAL_WORK_ORDERS,
  INITIAL_PURCHASE_REQUESTS,
  INITIAL_PURCHASE_ORDERS,
  INITIAL_STOCK_ITEMS,
  INITIAL_VENDORS,
} from '../../../mock-backend/data/mockInventoryData.ts';
import {
  INITIAL_USERS,
  generatePositionChallenge,
  verifyPartialPassword,
  VerificationResult,
} from './authService.ts';

const API_BASE = '/api';

export function getAuthHeaders(): Record<string, string> {
  const token = typeof window !== 'undefined' ? localStorage.getItem('fccl_jwt_token') : null;
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  return headers;
}

export interface BackendStatus {
  connected: boolean;
  dotnetBackend: boolean;
  mockBackend: boolean;
  message: string;
}

/**
 * Check connectivity to the standalone .NET 9 Backend with db.json persistence
 */
export async function checkBackendHealth(): Promise<BackendStatus> {
  try {
    const res = await fetch(`${API_BASE}/assets`, { method: 'GET', headers: getAuthHeaders() });
    if (res.ok) {
      return {
        connected: true,
        dotnetBackend: true,
        mockBackend: false,
        message: 'Connected to .NET 9 Core Engine (Port 5140) • MySQL Persistence Active',
      };
    }
  } catch (err) {
    // Offline or network error
  }
  return {
    connected: false,
    dotnetBackend: false,
    mockBackend: false,
    message: 'Backend offline — Running in client in-memory mode',
  };
}

const BACKEND_TO_FRONTEND_ASSET_STATUS: Record<string, AssetLifecycleStatus> = {
  InUse: 'In Use',
  InStock: 'Spare',
  UnderRepair: 'In Repair',
  Damaged: 'In Repair',
  Missing: 'Decommissioned',
  Disposed: 'Decommissioned',
};

const FRONTEND_TO_BACKEND_ASSET_STATUS: Record<AssetLifecycleStatus, string> = {
  'In Use': 'InUse',
  'Spare': 'InStock',
  'In Repair': 'UnderRepair',
  'Decommissioned': 'Disposed',
  'Scrapped': 'Disposed',
};

const ASSET_STATUS_BY_INDEX: AssetLifecycleStatus[] = [
  'In Use',
  'Spare',
  'In Repair',
  'In Repair',
  'Decommissioned',
  'Decommissioned',
];

function mapBackendAsset(item: any): Asset {
  const rawStatus = item.status;
  let status: AssetLifecycleStatus = 'In Use';
  if (typeof rawStatus === 'number') {
    status = ASSET_STATUS_BY_INDEX[rawStatus] || 'In Use';
  } else if (typeof rawStatus === 'string') {
    status = BACKEND_TO_FRONTEND_ASSET_STATUS[rawStatus] || (rawStatus as AssetLifecycleStatus);
  }

  let customSpecs = item.customSpecs;
  if (!customSpecs && typeof item.customSpecifications === 'string' && item.customSpecifications) {
    try {
      customSpecs = JSON.parse(item.customSpecifications);
    } catch {
      customSpecs = undefined;
    }
  }

  return {
    ...item,
    id: item.id ? String(item.id) : item.assetTag,
    plantId: 'plant-1',
    category: item.category || item.type || 'Server',
    costPKR: item.costPKR ?? item.purchaseCost ?? 0,
    locationRoom: item.locationRoom || item.location || 'Main Facility',
    warrantyEnd: item.warrantyEnd || item.warrantyEndDate || '',
    customSpecs,
    status,
    liveStatus: item.liveStatus || 'Online',
    monitoringEnabled: item.monitoringEnabled ?? true,
    receiptConfirmed: item.receiptConfirmed ?? true,
  };
}

/**
 * Fetch Assets from .NET Backend API with graceful in-memory fallback
 */
export async function fetchAssetsFromApi(): Promise<Asset[]> {
  try {
    const res = await fetch(`${API_BASE}/assets?pageSize=200`, { headers: getAuthHeaders() });
    if (res.ok) {
      const data = await res.json();
      const list = Array.isArray(data) ? data : (Array.isArray(data?.assets) ? data.assets : null);
      if (list) {
        return list.map(mapBackendAsset);
      }
    }
  } catch (err) {
    console.info('[apiService] Assets endpoint offline, using local mock data fallback.');
  }
  return INITIAL_ASSETS;
}

/**
 * Create Asset in .NET Backend API
 */
export async function createAssetApi(newAsset: Omit<Asset, 'id' | 'liveStatus'>): Promise<Asset> {
  const guidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const payload = {
    assetTag: newAsset.assetTag || '',
    serialNumber: newAsset.serialNumber || '',
    type: newAsset.category || 'Server',
    brand: (newAsset as any).brand || '',
    model: newAsset.model || '',
    plantId: guidRegex.test(String(newAsset.plantId)) ? newAsset.plantId : '00000000-0000-0000-0000-000000000000',
    location: newAsset.locationRoom || 'Main Facility',
    vendor: newAsset.vendorId || null,
    status: FRONTEND_TO_BACKEND_ASSET_STATUS[newAsset.status] || 'InUse',
    purchaseDate: newAsset.purchaseDate || new Date().toISOString(),
    purchaseCost: newAsset.costPKR ?? 0,
    warrantyEndDate: newAsset.warrantyEnd || null,
    notes: newAsset.notes,
    customSpecifications: newAsset.customSpecs ? JSON.stringify(newAsset.customSpecs) : null,
  };

  try {
    const res = await fetch(`${API_BASE}/assets`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      return mapBackendAsset(await res.json());
    }
    const errText = await res.text();
    console.warn('[apiService] Backend rejected asset creation:', res.status, errText);
  } catch (err) {
    console.warn('[apiService] Could not persist asset to backend:', err);
  }
  return {
    ...newAsset,
    id: `ast-${Date.now()}`,
    liveStatus: newAsset.monitoringEnabled ? 'Online' : 'Unknown',
  } as Asset;
}

/**
 * Issue Asset to Employee in .NET Backend API
 */
export async function issueAssetApi(assetId: string, employeeId: string, notes?: string): Promise<any> {
  try {
    const res = await fetch(`${API_BASE}/assets/${encodeURIComponent(assetId)}/issue`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ employeeId, notes, issuedBy: 'System Administrator' }),
    });
    if (res.ok) {
      return await res.json();
    }
  } catch (err) {
    console.warn('[apiService] Could not issue device via backend:', err);
  }
  return null;
}

/**
 * Update Asset Status
 */
export async function updateAssetStatusApi(assetId: string, status: AssetLifecycleStatus): Promise<void> {
  try {
    await fetch(`${API_BASE}/assets/${encodeURIComponent(assetId)}`, {
      method: 'PUT',
      headers: getAuthHeaders(),
      body: JSON.stringify({ status }),
    });
  } catch (err) {
    console.warn('[apiService] Could not update asset status in backend:', err);
  }
}

/**
 * Fetch Work Orders
 */
export async function fetchWorkOrdersFromApi(): Promise<WorkOrder[]> {
  try {
    const res = await fetch(`${API_BASE}/workorders`, { headers: getAuthHeaders() });
    if (res.ok) {
      const data = await res.json();
      const list = Array.isArray(data) ? data : (Array.isArray(data?.workOrders) ? data.workOrders : null);
      if (list) {
        return list.map((wo: any) => ({
          ...wo,
          id: wo.id ? String(wo.id) : wo.workOrderNumber,
          cost: wo.cost ?? 0,
          status: typeof wo.status === 'number'
            ? (['New', 'Approved', 'Assigned', 'InProgress', 'OnHold', 'Resolved', 'Closed', 'Reopened'][wo.status] || 'InProgress')
            : (wo.status || 'InProgress'),
        }));
      }
    }
  } catch (err) {
    console.info('[apiService] WorkOrders endpoint offline, using local mock data fallback.');
  }
  return INITIAL_WORK_ORDERS;
}

/**
 * Create Work Order
 */
export async function createWorkOrderApi(orderData: Omit<WorkOrder, 'id' | 'workOrderNumber' | 'createdAt'>): Promise<WorkOrder> {
  try {
    const res = await fetch(`${API_BASE}/workorders`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(orderData),
    });
    if (res.ok) {
      return await res.json();
    }
  } catch (err) {
    console.warn('[apiService] Could not persist work order to backend:', err);
  }
  return {
    ...orderData,
    id: `wo-${Date.now()}`,
    workOrderNumber: `WO-HTR-2026-${Math.floor(Math.random() * 890 + 100)}`,
    createdAt: new Date().toISOString(),
  } as WorkOrder;
}

/**
 * Fetch Purchase Requests
 */
export async function fetchPurchaseRequestsFromApi(): Promise<PurchaseRequest[]> {
  try {
    const res = await fetch(`${API_BASE}/procurement/prs`, { headers: getAuthHeaders() });
    if (res.ok) {
      const data = await res.json();
      const list = Array.isArray(data) ? data : (Array.isArray(data?.purchaseRequests) ? data.purchaseRequests : null);
      if (list) {
        return list;
      }
    }
  } catch (err) {
    console.info('[apiService] PR endpoint offline, using local mock data fallback.');
  }
  return INITIAL_PURCHASE_REQUESTS;
}

/**
 * Create Purchase Request
 */
export async function createPRApi(pr: PurchaseRequest): Promise<PurchaseRequest> {
  try {
    const res = await fetch(`${API_BASE}/procurement/prs`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(pr),
    });
    if (res.ok) return await res.json();
  } catch (err) {
    console.warn('[apiService] Could not persist PR to backend:', err);
  }
  return pr;
}

/**
 * Approve Purchase Request
 */
export async function approvePRApi(prId: string, decision: string, comments?: string): Promise<any> {
  try {
    const res = await fetch(`${API_BASE}/procurement/prs/${encodeURIComponent(prId)}/approve`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ decision, comments }),
    });
    if (res.ok) return await res.json();
  } catch (err) {
    console.warn('[apiService] Could not approve PR in backend:', err);
  }
  return null;
}

/**
 * Fetch Purchase Orders
 */
export async function fetchPurchaseOrdersFromApi(): Promise<PurchaseOrder[]> {
  try {
    const res = await fetch(`${API_BASE}/procurement/pos`, { headers: getAuthHeaders() });
    if (res.ok) {
      const data = await res.json();
      const list = Array.isArray(data) ? data : (Array.isArray(data?.purchaseOrders) ? data.purchaseOrders : null);
      if (list) {
        return list;
      }
    }
  } catch (err) {
    console.info('[apiService] PO endpoint offline, using local mock data fallback.');
  }
  return INITIAL_PURCHASE_ORDERS;
}

/**
 * Create Purchase Order
 */
export async function createPOApi(prId: string, vendorId: string): Promise<any> {
  try {
    const res = await fetch(`${API_BASE}/procurement/pos`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ prId, vendorId }),
    });
    if (res.ok) return await res.json();
  } catch (err) {
    console.warn('[apiService] Could not create PO in backend:', err);
  }
  return null;
}

/**
 * Complete Purchase Order & induct new assets
 */
export async function completePOApi(poId: string, skipAutoInduct = false): Promise<any> {
  try {
    const res = await fetch(`${API_BASE}/procurement/pos/${encodeURIComponent(poId)}/complete`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ completedBy: 'Store Officer', skipAutoInduct }),
    });
    if (res.ok) return await res.json();
  } catch (err) {
    console.warn('[apiService] Could not complete PO in backend:', err);
  }
  return null;
}

/**
 * Fetch Spare Parts
 */
export async function fetchStockItemsFromApi(): Promise<StockItem[]> {
  try {
    const res = await fetch(`${API_BASE}/spare-parts`, { headers: getAuthHeaders() });
    if (res.ok) {
      const data = await res.json();
      const list = Array.isArray(data) ? data : (Array.isArray(data?.spareParts) ? data.spareParts : null);
      if (list) {
        return list.map((item: any) => ({
          id: item.id ? String(item.id) : item.sku,
          sku: item.sku,
          name: item.name,
          category: item.category,
          plantId: item.plantId || 'plant-1',
          vendorId: item.vendorId || 'ven-1',
          currentStock: item.currentStock ?? item.quantity ?? 10,
          minThreshold: item.minThreshold ?? item.minimumThreshold ?? 3,
          reorderPoint: item.reorderPoint ?? 5,
          unitPricePKR: item.unitPricePKR ?? item.unitPrice ?? 15000,
          leadTimeDays: item.leadTimeDays ?? item.leadTime ?? 5,
          status: item.status || 'Optimal',
          shelfLocation: item.shelfLocation || 'Bay A-01',
          lastRestocked: item.lastRestocked || new Date().toISOString(),
        }));
      }
    }
  } catch (err) {
    console.info('[apiService] SpareParts endpoint offline, using local mock data fallback.');
  }
  return INITIAL_STOCK_ITEMS;
}

/**
 * Create Spare Part
 */
export async function createStockItemApi(item: Omit<StockItem, 'id' | 'status' | 'lastRestocked'>): Promise<StockItem> {
  try {
    const res = await fetch(`${API_BASE}/spare-parts`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(item),
    });
    if (res.ok) return await res.json();
  } catch (err) {
    console.warn('[apiService] Could not create spare part in backend:', err);
  }
  return {
    ...item,
    id: `stk-${Date.now()}`,
    status: 'Optimal',
    lastRestocked: new Date().toISOString().split('T')[0],
  } as StockItem;
}

/**
 * Restock Item
 */
export async function restockStockItemApi(id: string, quantity: number, poNumber: string, minThreshold?: number): Promise<void> {
  try {
    await fetch(`${API_BASE}/spare-parts/${encodeURIComponent(id)}/restock`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ quantity, poNumber, minThreshold }),
    });
  } catch (err) {
    console.warn('[apiService] Could not restock item in backend:', err);
  }
}

/**
 * Issue Spare Part
 */
export async function issueStockItemApi(id: string, quantity: number, assetTag: string, reason: string): Promise<void> {
  try {
    await fetch(`${API_BASE}/spare-parts/${encodeURIComponent(id)}/issue`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ quantity, assetTag, reason }),
    });
  } catch (err) {
    console.warn('[apiService] Could not issue spare part in backend:', err);
  }
}

/**
 * Fetch Vendors
 */
export async function fetchVendorsFromApi(): Promise<Vendor[]> {
  try {
    const res = await fetch(`${API_BASE}/vendors`, { headers: getAuthHeaders() });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data) && data.length > 0) return data;
    }
  } catch (err) {
    console.info('[apiService] Vendors endpoint offline, using fallback.');
  }
  return INITIAL_VENDORS;
}

/**
 * Create Vendor
 */
export async function createVendorApi(vendor: Omit<Vendor, 'id'>): Promise<Vendor> {
  try {
    const res = await fetch(`${API_BASE}/vendors`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(vendor),
    });
    if (res.ok) return await res.json();
  } catch (err) {
    console.warn('[apiService] Could not create vendor in backend:', err);
  }
  return { ...vendor, id: `ven-${Date.now()}` } as Vendor;
}

/**
 * Fetch Employees
 */
export async function fetchEmployeesFromApi(): Promise<Employee[]> {
  try {
    const res = await fetch(`${API_BASE}/employees`, { headers: getAuthHeaders() });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data) && data.length > 0) return data;
    }
  } catch (err) {
    console.info('[apiService] Employees endpoint offline, using fallback.');
  }
  return [];
}

/**
 * Create Employee
 */
export async function createEmployeeApi(employee: Omit<Employee, 'id' | 'assignedAssetTags'>): Promise<Employee> {
  try {
    const res = await fetch(`${API_BASE}/employees`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(employee),
    });
    if (res.ok) return await res.json();
  } catch (err) {
    console.warn('[apiService] Could not create employee in backend:', err);
  }
  return { ...employee, id: `emp-${Date.now()}`, assignedAssetTags: [] } as Employee;
}

/**
 * Fetch Categories
 */
export async function fetchCategoriesFromApi(): Promise<ItemCategory[]> {
  try {
    const res = await fetch(`${API_BASE}/categories`, { headers: getAuthHeaders() });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data) && data.length > 0) return data;
    }
  } catch (err) {
    console.info('[apiService] Categories endpoint offline, using fallback.');
  }
  return [];
}

/**
 * Create Category
 */
export async function createCategoryApi(category: ItemCategory): Promise<ItemCategory> {
  try {
    const res = await fetch(`${API_BASE}/categories`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(category),
    });
    if (res.ok) return await res.json();
  } catch (err) {
    console.warn('[apiService] Could not create category in backend:', err);
  }
  return category;
}

/**
 * Request partial password challenge via .NET Backend API
 */
export async function requestChallengeApi(
  username: string
): Promise<{ challengeToken: string; positions: number[] }> {
  try {
    const res = await fetch(`${API_BASE}/auth/challenge`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ username }),
    });
    if (res.ok) {
      const data = await res.json();
      return {
        challengeToken: data.challengeToken,
        positions: data.positions,
      };
    }
  } catch (err) {
    console.info('[apiService] Auth challenge API offline, using local challenge generator.');
  }
  return {
    challengeToken: `local_${Date.now()}`,
    positions: generatePositionChallenge(3, 6),
  };
}

/**
 * Verify partial password login via .NET Backend API
 */
export async function verifyLoginApi(
  currentUser: UserAccount,
  challengeToken: string,
  positions: number[],
  submittedDigits: Record<number, string>
): Promise<VerificationResult & { token?: string }> {
  try {
    if (!challengeToken.startsWith('local_')) {
      const res = await fetch(`${API_BASE}/auth/login`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          challengeToken,
          username: currentUser.username,
          submittedDigits,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        if (data.token) {
          localStorage.setItem('fccl_jwt_token', data.token);
        }
        return {
          success: true,
          locked: false,
          user: currentUser,
          message: 'Authenticated successfully via .NET 9 Backend',
          token: data.token,
        };
      } else if (!res.ok) {
        return {
          success: false,
          locked: data.locked || false,
          remainingSeconds: data.remainingSeconds,
          attemptsRemaining: data.remainingAttempts ?? data.attemptsRemaining,
          message: data.message || data.error || 'Authentication failed',
        };
      }
    }
  } catch (err) {
    console.info('[apiService] Auth login API offline, using local verification fallback.');
  }

  // Graceful local verification fallback
  return verifyPartialPassword(currentUser, positions, submittedDigits);
}

/**
 * Update Asset in .NET Backend API
 */
export async function updateAssetApi(id: string, updatedFields: Partial<Asset>): Promise<Asset | null> {
  try {
    const res = await fetch(`${API_BASE}/assets/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: getAuthHeaders(),
      body: JSON.stringify(updatedFields),
    });
    if (res.ok) return await res.json();
  } catch (err) {
    console.warn('[apiService] Could not update asset in backend:', err);
  }
  return null;
}

/**
 * Update Category in .NET Backend API
 */
export async function updateCategoryApi(code: string, category: ItemCategory): Promise<ItemCategory | null> {
  try {
    const res = await fetch(`${API_BASE}/categories/${encodeURIComponent(code)}`, {
      method: 'PUT',
      headers: getAuthHeaders(),
      body: JSON.stringify(category),
    });
    if (res.ok) return await res.json();
  } catch (err) {
    console.warn('[apiService] Could not update category in backend:', err);
  }
  return null;
}

/**
 * Update Employee in .NET Backend API
 */
export async function updateEmployeeApi(id: string, updatedFields: Partial<Employee>): Promise<Employee | null> {
  try {
    const res = await fetch(`${API_BASE}/employees/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: getAuthHeaders(),
      body: JSON.stringify(updatedFields),
    });
    if (res.ok) return await res.json();
  } catch (err) {
    console.warn('[apiService] Could not update employee in backend:', err);
  }
  return null;
}

/**
 * Fetch & Create Dynamic Departments
 */
export async function fetchDepartmentsFromApi(): Promise<string[]> {
  try {
    const res = await fetch(`${API_BASE}/departments`, { headers: getAuthHeaders() });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data)) return data;
    }
  } catch (err) {
    console.info('[apiService] Departments endpoint offline, using default list.');
  }
  return [
    'IT Infrastructure',
    'IT Operations',
    'Plant Operations',
    'Electrical & Instrumentation',
    'Mechanical Maintenance',
    'Procurement & Supply Chain',
    'Finance & Audit',
    'Human Resources',
  ];
}

export async function createDepartmentApi(name: string): Promise<string> {
  try {
    const res = await fetch(`${API_BASE}/departments`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ name }),
    });
    if (res.ok) {
      const data = await res.json();
      return data.name || name;
    }
  } catch (err) {
    console.warn('[apiService] Could not persist department in backend:', err);
  }
  return name;
}

/**
 * Update Spare Part in .NET Backend API
 */
export async function updateStockItemApi(id: string, updatedFields: Partial<StockItem>): Promise<StockItem | null> {
  try {
    const res = await fetch(`${API_BASE}/spare-parts/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: getAuthHeaders(),
      body: JSON.stringify(updatedFields),
    });
    if (res.ok) return await res.json();
  } catch (err) {
    console.warn('[apiService] Could not update spare part in backend:', err);
  }
  return null;
}

/**
 * Update Work Order in .NET Backend API
 */
export async function updateWorkOrderApi(id: string, updatedFields: Partial<WorkOrder>): Promise<WorkOrder | null> {
  try {
    const res = await fetch(`${API_BASE}/workorders/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: getAuthHeaders(),
      body: JSON.stringify(updatedFields),
    });
    if (res.ok) return await res.json();
  } catch (err) {
    console.warn('[apiService] Could not update work order in backend:', err);
  }
  return null;
}

/**
 * Update Pending Purchase Order in .NET Backend API
 */
export async function updatePurchaseOrderApi(id: string, updatedFields: Partial<PurchaseOrder>): Promise<PurchaseOrder | null> {
  try {
    const res = await fetch(`${API_BASE}/procurement/pos/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: getAuthHeaders(),
      body: JSON.stringify(updatedFields),
    });
    if (res.ok) return await res.json();
  } catch (err) {
    console.warn('[apiService] Could not update PO in backend:', err);
  }
  return null;
}

/**
 * Update Vendor in .NET Backend API
 */
export async function updateVendorApi(id: string, updatedFields: Partial<Vendor>): Promise<Vendor | null> {
  try {
    const res = await fetch(`${API_BASE}/vendors/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: getAuthHeaders(),
      body: JSON.stringify(updatedFields),
    });
    if (res.ok) return await res.json();
  } catch (err) {
    console.warn('[apiService] Could not update vendor in backend:', err);
  }
  return null;
}

/**
 * Fetch Audit Logs from .NET Backend API
 */
export async function fetchAuditLogsFromApi(
  filters?: { entityId?: string; entityTypes?: string; action?: string; search?: string },
  signal?: AbortSignal
): Promise<AuditLog[]> {
  try {
    const params = new URLSearchParams();
    if (filters?.entityId) params.set('entityId', filters.entityId);
    if (filters?.entityTypes) params.set('entityTypes', filters.entityTypes);
    if (filters?.action) params.set('action', filters.action);
    if (filters?.search) params.set('search', filters.search);
    const qs = params.toString();
    const res = await fetch(`${API_BASE}/audit-logs${qs ? `?${qs}` : ''}`, {
      headers: getAuthHeaders(),
      signal,
    });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data)) return data;
    }
  } catch (err) {
    if ((err as Error)?.name !== 'AbortError') {
      console.info('[apiService] Audit logs endpoint offline, using local records.');
    }
  }
  return [];
}

/**
 * Persist Audit Log entry to .NET Backend API
 */
export async function createAuditLogApi(log: Omit<AuditLog, 'id' | 'sequence' | 'timestampUtc' | 'previousHash' | 'recordHash'>): Promise<AuditLog | null> {
  try {
    const res = await fetch(`${API_BASE}/audit-logs`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(log),
    });
    if (res.ok) return await res.json();
  } catch (err) {
    console.warn('[apiService] Could not persist audit log to backend:', err);
  }
  return null;
}

export interface PaginatedResponse<T> {
  items: T[];
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
}

export interface BulkImportError {
  row: number;
  field: string;
  message: string;
}

export interface BulkImportResult {
  importedCount: number;
  skippedCount: number;
  totalRows: number;
  errors: BulkImportError[];
  importedAssets?: Asset[];
}

export async function bulkImportAssetsApi(file: File): Promise<BulkImportResult> {
  const formData = new FormData();
  formData.append('file', file);

  const token = localStorage.getItem('fccl_jwt_token');
  const headers: Record<string, string> = {};
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const res = await fetch(`${API_BASE}/assets/import`, {
    method: 'POST',
    headers,
    body: formData,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Bulk import failed (${res.status})`) as Error & { importResult?: BulkImportResult };
    if (Array.isArray(data.errors)) {
      err.importResult = data as BulkImportResult;
    }
    throw err;
  }
  return data as BulkImportResult;
}

export interface ManagedUserRecord {
  id: string;
  username: string;
  fullName: string;
  role: string;
  department: string;
  plantId: string;
  status: 'Active' | 'Inactive';
  failedAttempts?: number;
  lockedUntil?: string | null;
  createdAt?: string;
}

export async function fetchUsersApi(
  params?: { search?: string; role?: string; status?: string; page?: number; pageSize?: number },
  signal?: AbortSignal
): Promise<PaginatedResponse<ManagedUserRecord>> {
  const qs = new URLSearchParams();
  if (params?.search) qs.set('search', params.search);
  if (params?.role && params.role !== 'all') qs.set('role', params.role);
  if (params?.status && params.status !== 'all') qs.set('status', params.status);
  qs.set('page', String(params?.page ?? 1));
  qs.set('pageSize', String(params?.pageSize ?? 25));

  const res = await fetch(`${API_BASE}/users?${qs.toString()}`, {
    headers: getAuthHeaders(),
    signal,
  });
  if (!res.ok) {
    throw new Error(`Failed to fetch users (${res.status})`);
  }
  return await res.json();
}

export async function createUserApi(payload: {
  username: string;
  fullName: string;
  role: string;
  department: string;
  plantId: string;
  pin: string;
  status?: 'Active' | 'Inactive';
}): Promise<ManagedUserRecord> {
  const res = await fetch(`${API_BASE}/users`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to create user.');
  return data;
}

export async function updateUserApi(
  id: string,
  payload: {
    fullName?: string;
    role?: string;
    department?: string;
    plantId?: string;
    status?: 'Active' | 'Inactive';
    pin?: string;
  }
): Promise<ManagedUserRecord> {
  const res = await fetch(`${API_BASE}/users/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: getAuthHeaders(),
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to update user.');
  return data;
}

export async function updateUserStatusApi(
  id: string,
  status: 'Active' | 'Inactive',
  unlock?: boolean
): Promise<ManagedUserRecord> {
  const res = await fetch(`${API_BASE}/users/${encodeURIComponent(id)}/status`, {
    method: 'PATCH',
    headers: getAuthHeaders(),
    body: JSON.stringify({ status, unlock: !!unlock }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to update user status.');
  return data;
}

export interface NotificationDeliveryRecord {
  id: string;
  eventType: string;
  channel: string;
  target: string;
  status: string;
  detail: string;
  timestampUtc: string;
}

export async function fetchNotificationLogsApi(signal?: AbortSignal): Promise<NotificationDeliveryRecord[]> {
  try {
    const res = await fetch(`${API_BASE}/users/notifications`, {
      headers: getAuthHeaders(),
      signal,
    });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data)) return data;
    }
  } catch (err) {
    if ((err as Error)?.name !== 'AbortError') {
      console.info('[apiService] Notifications log endpoint unavailable.');
    }
  }
  return [];
}
