import {
  Asset,
  WorkOrder,
  PurchaseRequest,
  PurchaseOrder,
  StockItem,
  UserAccount,
} from '../types/inventory.ts';
import {
  INITIAL_ASSETS,
  INITIAL_WORK_ORDERS,
  INITIAL_PURCHASE_REQUESTS,
  INITIAL_PURCHASE_ORDERS,
  INITIAL_STOCK_ITEMS,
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
 * Check connectivity to the unified .NET + Mock backend
 */
export async function checkBackendHealth(): Promise<BackendStatus> {
  try {
    const res = await fetch(`${API_BASE}/assets`, { method: 'GET' });
    if (res.ok) {
      return {
        connected: true,
        dotnetBackend: true,
        mockBackend: true,
        message: 'Connected to .NET Core Backend (Port 5140) & Mock Backend (Port 4000)',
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
 * Fetch Assets through .NET Backend API with graceful in-memory fallback
 */
export async function fetchAssetsFromApi(): Promise<Asset[]> {
  try {
    const res = await fetch(`${API_BASE}/assets`);
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data) && data.length > 0) {
        // Map any .NET field naming conventions if needed, or preserve existing
        return data.map((item: any) => ({
          ...item,
          id: item.id ? `ast-${item.id}` : item.assetTag,
          category: item.type || item.category || 'Compute',
          costPKR: item.purchaseCost ?? item.costPKR ?? 0,
          locationRoom: item.location || item.locationRoom || 'Main Facility',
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
 * Fetch Work Orders through .NET Backend API with fallback
 */
export async function fetchWorkOrdersFromApi(): Promise<WorkOrder[]> {
  try {
    const res = await fetch(`${API_BASE}/workorders`);
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data) && data.length > 0) {
        return data.map((wo: any) => ({
          ...wo,
          id: wo.id ? `wo-${wo.id}` : wo.workOrderNumber,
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
 * Fetch Purchase Requests (routed by .NET backend to mock procurement service)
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
 * Fetch Purchase Orders (routed by .NET backend to mock procurement service)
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
 * Request partial password challenge via .NET / Mock Backend API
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
 * Verify partial password login via .NET / Mock Backend API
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
          message: 'Authenticated successfully via .NET Backend Gateway',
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
