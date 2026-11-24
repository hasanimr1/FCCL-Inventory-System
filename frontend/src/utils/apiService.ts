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
    const res = await fetch(`${API_BASE}/assets`, { method: 'GET' });
    if (res.ok) {
      return {
        connected: true,
        dotnetBackend: true,
        mockBackend: false,
        message: 'Connected to .NET 9 Core Engine (Port 5140) • db.json File Persistence Active',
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

/**
 * Fetch Assets from .NET Backend API with graceful in-memory fallback
 */
export async function fetchAssetsFromApi(): Promise<Asset[]> {
  try {
    const res = await fetch(`${API_BASE}/assets`);
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data) && data.length > 0) {
        return data.map((item: any) => ({
          ...item,
          id: item.id ? String(item.id) : item.assetTag,
          category: item.category || item.type || 'Compute',
          costPKR: item.costPKR ?? item.purchaseCost ?? 0,
          locationRoom: item.locationRoom || item.location || 'Main Facility',
          status: typeof item.status === 'number'
            ? (['In Use', 'In Stock', 'Under Repair', 'Damaged', 'Missing', 'Disposed'][item.status] || 'In Use')
            : (item.status || 'In Use'),
          liveStatus: item.liveStatus || 'Online',
          monitoringEnabled: item.monitoringEnabled ?? true,
          receiptConfirmed: item.receiptConfirmed ?? true,
        }));
      }
    }
  } catch (err) {
    console.info('[apiService] Assets endpoint offline, using local mock data fallback.');
  }
  return INITIAL_ASSETS;
}

/**
 * Create Asset in .NET Backend API & db.json
 */
export async function createAssetApi(newAsset: Omit<Asset, 'id' | 'liveStatus'>): Promise<Asset> {
  try {
    const res = await fetch(`${API_BASE}/assets`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newAsset),
    });
    if (res.ok) {
      return await res.json();
    }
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
 * Issue Asset to Employee in .NET Backend API & db.json
 */
export async function issueAssetApi(assetId: string, employeeId: string, notes?: string): Promise<any> {
  try {
    const res = await fetch(`${API_BASE}/assets/${encodeURIComponent(assetId)}/issue`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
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
      headers: { 'Content-Type': 'application/json' },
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
    const res = await fetch(`${API_BASE}/workorders`);
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data) && data.length > 0) {
        return data.map((wo: any) => ({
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
      headers: { 'Content-Type': 'application/json' },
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
    const res = await fetch(`${API_BASE}/procurement/prs`);
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data) && data.length > 0) {
        return data;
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
      headers: { 'Content-Type': 'application/json' },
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
      headers: { 'Content-Type': 'application/json' },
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
    const res = await fetch(`${API_BASE}/procurement/pos`);
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data) && data.length > 0) {
        return data;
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
      headers: { 'Content-Type': 'application/json' },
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
export async function completePOApi(poId: string): Promise<any> {
  try {
    const res = await fetch(`${API_BASE}/procurement/pos/${encodeURIComponent(poId)}/complete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ completedBy: 'Store Officer' }),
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
    const res = await fetch(`${API_BASE}/spare-parts`);
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data) && data.length > 0) {
        return data.map((item: any) => ({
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
      headers: { 'Content-Type': 'application/json' },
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
      headers: { 'Content-Type': 'application/json' },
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
      headers: { 'Content-Type': 'application/json' },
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
    const res = await fetch(`${API_BASE}/vendors`);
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
      headers: { 'Content-Type': 'application/json' },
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
    const res = await fetch(`${API_BASE}/employees`);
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
      headers: { 'Content-Type': 'application/json' },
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
    const res = await fetch(`${API_BASE}/categories`);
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
      headers: { 'Content-Type': 'application/json' },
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
      headers: { 'Content-Type': 'application/json' },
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
        headers: { 'Content-Type': 'application/json' },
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
