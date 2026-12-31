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
  WorkOrderPriority,
  Plant,
  PlantId,
  Rack,
} from '../types/inventory.ts';
import {
  generatePositionChallenge,
  verifyPartialPassword,
  VerificationResult,
} from './authService.ts';

const API_BASE = '/api';
const ZERO_GUID = '00000000-0000-0000-0000-000000000000';
const GUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const PLANT_SLUG_TO_GUID = new Map<string, string>([
  ['plant-1', '11111111-1111-1111-1111-111111111101'],
  ['plant-2', '11111111-1111-1111-1111-111111111102'],
  ['plant-3', '11111111-1111-1111-1111-111111111103'],
  ['plant-4', '11111111-1111-1111-1111-111111111104'],
  ['plant-5', '11111111-1111-1111-1111-111111111105'],
  ['head-office', '11111111-1111-1111-1111-111111111106'],
]);

const PLANT_GUID_TO_SLUG = new Map<string, PlantId>([
  ['11111111-1111-1111-1111-111111111101', 'plant-1'],
  ['11111111-1111-1111-1111-111111111102', 'plant-2'],
  ['11111111-1111-1111-1111-111111111103', 'plant-3'],
  ['11111111-1111-1111-1111-111111111104', 'plant-4'],
  ['11111111-1111-1111-1111-111111111105', 'plant-5'],
  ['11111111-1111-1111-1111-111111111106', 'head-office'],
]);

function toValidGuid(val: unknown): string {
  if (typeof val !== 'string') return ZERO_GUID;
  const trimmed = val.trim();
  if (GUID_REGEX.test(trimmed)) return trimmed;
  return PLANT_SLUG_TO_GUID.get(trimmed.toLowerCase()) || ZERO_GUID;
}

function toPlantSlug(val: unknown): PlantId {
  if (typeof val === 'string') {
    const trimmed = val.trim().toLowerCase();
    if (trimmed === 'plant-1' || trimmed === 'plant-2' || trimmed === 'plant-3' || trimmed === 'plant-4' || trimmed === 'plant-5' || trimmed === 'head-office') {
      return trimmed as PlantId;
    }
    const mapped = PLANT_GUID_TO_SLUG.get(trimmed);
    if (mapped) return mapped;
  }
  return 'plant-1';
}

export async function fetchPlantsFromApi(signal?: AbortSignal): Promise<Plant[]> {
  const res = await fetch(`${API_BASE}/plants`, { headers: getAuthHeaders(), signal });
  if (res.status === 401 || res.status === 403) return [];
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Failed to load plant directory'));
  }
  const data = await res.json();
  if (!Array.isArray(data)) return [];
  return data.map((p: any) => {
    const guid = typeof p.id === 'string' ? p.id.toLowerCase() : '';
    const slug = (p.slug || toPlantSlug(guid)) as PlantId;
    if (guid && GUID_REGEX.test(guid) && slug) {
      PLANT_SLUG_TO_GUID.set(slug.toLowerCase(), guid);
      PLANT_GUID_TO_SLUG.set(guid, slug);
    }
    return {
      id: slug,
      name: p.name || slug,
      code: p.code || '',
      city: p.city || p.name || '',
      siteDescription: p.siteDescription || p.name || '',
      totalAssets: 0,
      rackCount: 0,
      activeAlerts: 0,
      status: p.status || 'Operational',
    };
  });
}

export async function fetchCurrentUserFromApi(signal?: AbortSignal): Promise<UserAccount | null> {
  const token = typeof window !== 'undefined' ? localStorage.getItem('fccl_jwt_token') : null;
  if (!token) return null;

  const res = await fetch(`${API_BASE}/auth/me`, { headers: getAuthHeaders(), signal });
  if (res.status === 401) {
    localStorage.removeItem('fccl_jwt_token');
    return null;
  }
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Failed to verify active session'));
  }
  const data = await res.json();
  return {
    id: String(data.id),
    username: data.username || '',
    fullName: data.fullName || data.username || '',
    designation: data.designation || '',
    role: (data.role as UserAccount['role']) || 'Employee',
    plantId: (data.plantId === 'all' ? 'all' : toPlantSlug(data.plantId)) as UserAccount['plantId'],
    department: data.department || 'IT Infrastructure',
    salt: '',
    digitHashes: [],
    failedAttempts: 0,
    isAdmin: Boolean(data.isAdmin),
    endpointPermissions: data.endpointPermissions || {},
  };
}

async function readErrorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const text = await res.text();
    if (!text) return `${fallback} (${res.status})`;
    try {
      const parsed = JSON.parse(text);
      return parsed.error || parsed.message || parsed.title || `${fallback} (${res.status})`;
    } catch {
      return `${fallback} (${res.status}): ${text.slice(0, 140)}`;
    }
  } catch {
    return `${fallback} (${res.status})`;
  }
}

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
 * Check connectivity to the .NET 9 Backend with MySQL persistence
 */
export async function checkBackendHealth(): Promise<BackendStatus> {
  try {
    const res = await fetch(`${API_BASE}/auth/me`, { method: 'GET', headers: getAuthHeaders() });
    if (res.ok || res.status === 401 || res.status === 403) {
      return {
        connected: true,
        dotnetBackend: true,
        mockBackend: false,
        message: 'Connected to backend API',
      };
    }
  } catch {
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
      customSpecs = {};
    }
  }

  return {
    ...item,
    id: item.id !== undefined && item.id !== null ? String(item.id) : item.assetTag,
    plantId: toPlantSlug(item.plantId),
    category: item.category || item.type || 'Server',
    vendorId: item.vendorId || item.vendor || 'ven-1',
    costPKR: item.costPKR ?? item.purchaseCost ?? 0,
    locationRoom: item.locationRoom || item.location || 'Main Facility',
    purchaseDate: item.purchaseDate ? String(item.purchaseDate).split('T')[0] : '',
    warrantyEnd: item.warrantyEndDate
      ? String(item.warrantyEndDate).split('T')[0]
      : (item.warrantyEnd || ''),
    assignedEmployeeId: item.assignedEmployeeId ? String(item.assignedEmployeeId) : undefined,
    rackId: item.rackId ? String(item.rackId) : undefined,
    rackUnitStart: item.rackUnitStart ?? undefined,
    rackUnitHeight: item.rackUnitHeight ?? undefined,
    rackFace: item.rackFace || undefined,
    customSpecs: customSpecs || {},
    status,
    liveStatus: item.liveStatus || 'Online',
    monitoringEnabled: item.monitoringEnabled ?? true,
    receiptConfirmed: item.receiptConfirmed ?? true,
  };
}

function mapBackendEmployee(item: any): Employee {
  let email = item.email || '';
  let phone = item.phone || '';
  if (typeof item.contactDetails === 'string' && item.contactDetails) {
    try {
      const parsed = JSON.parse(item.contactDetails);
      email = email || parsed.email || '';
      phone = phone || parsed.phone || '';
    } catch {
      if (item.contactDetails.includes('@')) {
        email = email || item.contactDetails;
      } else {
        phone = phone || item.contactDetails;
      }
    }
  }

  return {
    id: String(item.id),
    employeeNumber: item.employeeNumber || '',
    name: item.name || '',
    department: item.department || 'IT Infrastructure',
    plantId: toPlantSlug(item.plantId),
    designation: item.designation || item.jobTitle || '',
    role: item.role || 'Employee',
    email,
    phone,
    status: item.status || (item.isActive === false ? 'Terminated' : 'Active'),
    assignedAssetTags: Array.isArray(item.assignedAssetTags) ? item.assignedAssetTags : [],
  };
}

const WO_PRIORITY_BY_INDEX: WorkOrderPriority[] = ['Low', 'Medium', 'High', 'Critical'];
const WO_STATUS_BY_INDEX: WorkOrderStatus[] = [
  'New',
  'Approved',
  'Assigned',
  'In Progress',
  'On Hold',
  'Resolved',
  'Closed',
  'Reopened',
];

function mapFrontendWorkOrderStatus(status?: WorkOrderStatus): string {
  switch (status) {
    case 'In Progress':
      return 'InProgress';
    case 'On Hold':
      return 'OnHold';
    case 'Open':
      return 'New';
    case 'Completed':
      return 'Closed';
    default:
      return status || 'New';
  }
}

function mapBackendWorkOrder(wo: any): WorkOrder {
  const priority: WorkOrderPriority =
    typeof wo.priority === 'number'
      ? (WO_PRIORITY_BY_INDEX[wo.priority] || 'Medium')
      : (wo.priority || 'Medium');

  let status: WorkOrderStatus = 'New';
  if (typeof wo.status === 'number') {
    status = WO_STATUS_BY_INDEX[wo.status] || 'New';
  } else if (typeof wo.status === 'string') {
    if (wo.status === 'InProgress') status = 'In Progress';
    else if (wo.status === 'OnHold') status = 'On Hold';
    else status = wo.status as WorkOrderStatus;
  }

  let partsUsed: { partId: string; quantity: number }[] | undefined;
  if (Array.isArray(wo.partsUsed)) {
    partsUsed = wo.partsUsed;
  } else if (typeof wo.partsUsed === 'string' && wo.partsUsed) {
    try {
      const parsed = JSON.parse(wo.partsUsed);
      if (Array.isArray(parsed)) partsUsed = parsed;
    } catch {
      partsUsed = undefined;
    }
  }

  return {
    ...wo,
    id: wo.id !== undefined && wo.id !== null ? String(wo.id) : wo.workOrderNumber,
    workOrderNumber: wo.workOrderNumber || '',
    title: wo.title || wo.description || '',
    assetId: wo.assetId ? String(wo.assetId) : undefined,
    plantId: toPlantSlug(wo.plantId),
    locationRoom: wo.locationRoom || wo.location || 'Main Facility',
    priority,
    createdAt: wo.createdAt || wo.dateReported || new Date().toISOString(),
    assignedResponsiblePerson: wo.assignedResponsiblePerson || wo.assignedResponsiblePersonId || undefined,
    reporterName: wo.reporterName || wo.reporterId || undefined,
    partsUsed,
    plannedChangesJson: wo.plannedChangesJson ?? undefined,
    status,
  };
}

function mapBackendStockItem(item: any): StockItem {
  const currentStock = item.currentStock ?? item.currentQuantity ?? 0;
  const minThreshold = item.minThreshold ?? item.minimumThreshold ?? 3;
  const reorderPoint = minThreshold + 2;
  const status =
    currentStock <= minThreshold
      ? 'Critical Reorder'
      : currentStock <= reorderPoint
        ? 'Low Stock'
        : 'Optimal';

  return {
    id: item.id !== undefined && item.id !== null ? String(item.id) : item.sku,
    sku: item.sku || '',
    name: item.name || '',
    category: item.category || 'Hardware & Networking',
    plantId: toPlantSlug(item.plantId),
    vendorId: item.vendorId || item.vendor || '',
    currentStock,
    minThreshold,
    reorderPoint,
    unitPricePKR: item.unitPricePKR ?? item.unitPrice ?? 0,
    leadTimeDays: 0,
    status: item.status || status,
    shelfLocation: item.location || item.shelfLocation || 'Main Store',
    lastRestocked: item.lastRestocked
      ? String(item.lastRestocked).split('T')[0]
      : new Date().toISOString().split('T')[0],
  };
}

function mapBackendRack(r: any): Rack {
  return {
    id: String(r.id),
    code: r.code || `RCK-${r.id}`,
    plantId: toPlantSlug(r.plantId),
    name: r.name || '',
    locationRoom: r.locationRoom || '',
    uHeight: r.uHeight === 48 ? 48 : 42,
    maxPowerWatts: r.maxPowerWatts ?? 8000,
    maxWeightKg: Number(r.maxWeightKg ?? 900),
    direction: r.direction === 'top-down' ? 'top-down' : 'bottom-up',
  };
}

function mapBackendVendor(v: any): Vendor {
  return {
    id: String(v.id),
    code: v.code || `VEN-${v.id}`,
    name: v.name || '',
    category: v.category || 'Hardware & Networking',
    contactPerson: v.contactPerson || '',
    email: v.email || v.contactEmail || '',
    phone: v.phone || v.contactPhone || '',
    address: v.address || '',
    rating: v.rating ?? 5,
    activeContracts: v.activeContracts ?? 1,
    slaHours: v.slaHours ?? 24,
    supportHotline: v.supportHotline || v.contactPhone || '',
    suppliedCategories: Array.isArray(v.suppliedCategories) ? v.suppliedCategories : ['Server'],
    totalSpendPKR: v.totalSpendPKR ?? 0,
  };
}

function mapBackendPR(pr: any): PurchaseRequest {
  return {
    id: String(pr.id),
    prNumber: pr.prNumber || '',
    title: pr.title || '',
    department: pr.department || 'IT Infrastructure',
    plantId: toPlantSlug(pr.plantId),
    requestedBy: pr.requestedBy || 'System Administrator',
    requesterRole: pr.requesterRole || 'Admin',
    priority: pr.priority || 'Medium',
    justification: pr.justification || '',
    requestedDate: pr.requestedDate || (pr.createdAt ? String(pr.createdAt).split('T')[0] : ''),
    items: Array.isArray(pr.items)
      ? pr.items.map((item: any, idx: number) => ({
          id: item.id ? String(item.id) : `pri-${idx}`,
          description: item.description || '',
          category: item.category || 'Server',
          quantity: item.quantity ?? 1,
          estimatedUnitPricePKR: item.estimatedUnitPricePKR ?? item.unitCost ?? 0,
          estimatedTotalPKR:
            item.estimatedTotalPKR ?? (item.quantity ?? 1) * (item.unitCost ?? 0),
        }))
      : [],
    totalEstimatedCostPKR: pr.totalEstimatedCostPKR ?? 0,
    targetVendorId: pr.targetVendorId || undefined,
    status: pr.status || 'Pending Approval',
  };
}

function mapBackendPO(po: any): PurchaseOrder {
  const issuedDate = po.issuedAt ? String(po.issuedAt).split('T')[0] : '';
  return {
    id: String(po.id),
    orderNo: po.orderNo || '',
    prId: po.prId ? String(po.prId) : '',
    date: po.date || issuedDate,
    customerName: po.customerName || po.issuedBy || 'System Administrator',
    company: po.company || 'Fauji Cement Company Limited',
    phoneNo: po.phoneNo || '',
    email: po.email || '',
    address: po.address || 'Main Facility',
    plantId: toPlantSlug(po.plantId),
    vendorId: po.vendorId ? String(po.vendorId) : '',
    vendorName: po.vendorName || '',
    vendorCompany: po.vendorCompany || po.vendorName || '',
    vendorPhone: po.vendorPhone || '',
    vendorEmail: po.vendorEmail || '',
    vendorAddress: po.vendorAddress || '',
    items: Array.isArray(po.items)
      ? po.items.map((item: any, idx: number) => {
          const qty = item.qty ?? item.quantity ?? 1;
          const price = item.price ?? item.unitCost ?? 0;
          return {
            itemNo: idx + 1,
            description: item.description || '',
            category: item.category || 'Server',
            qty,
            price,
            discount: item.discount ?? 0,
            total: item.total ?? qty * price,
          };
        })
      : [],
    subtotalPKR: po.subtotalPKR ?? po.totalPKR ?? 0,
    taxPKR: po.taxPKR ?? 0,
    shippingPKR: po.shippingPKR ?? 0,
    totalPKR: po.totalPKR ?? 0,
    orderStatus: (po.orderStatus || po.status || 'Started') as PurchaseOrder['orderStatus'],
    deliveryMethod: po.deliveryMethod || 'Standard Courier',
    deliveryDate: po.deliveryDate || issuedDate,
    trackingNo: po.trackingNo || '',
    notes: po.notes || '',
  };
}

/**
 * Fetch Assets from .NET Backend API
 */
export async function fetchAssetsFromApi(signal?: AbortSignal): Promise<Asset[]> {
  const res = await fetch(`${API_BASE}/assets?pageSize=200`, { headers: getAuthHeaders(), signal });
  if (res.status === 401 || res.status === 403) return [];
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Failed to load assets from database'));
  }
  const data = await res.json();
  const list = Array.isArray(data) ? data : (Array.isArray(data?.assets) ? data.assets : []);
  return list.map(mapBackendAsset);
}

/**
 * Create Asset in .NET Backend API
 */
export async function createAssetApi(newAsset: Omit<Asset, 'id' | 'liveStatus'>): Promise<Asset> {
  const payload = {
    assetTag: newAsset.assetTag || '',
    serialNumber: newAsset.serialNumber || '',
    type: newAsset.category || 'Server',
    brand: (newAsset as any).brand || '',
    model: newAsset.model || '',
    plantId: toValidGuid(newAsset.plantId),
    location: newAsset.locationRoom || 'Main Facility',
    vendor: newAsset.vendorId || null,
    status: FRONTEND_TO_BACKEND_ASSET_STATUS[newAsset.status] || 'InUse',
    purchaseDate: newAsset.purchaseDate || new Date().toISOString(),
    purchaseCost: newAsset.costPKR ?? 0,
    warrantyEndDate: newAsset.warrantyEnd || null,
    rackId: newAsset.rackId && /^\d+$/.test(String(newAsset.rackId)) ? Number(newAsset.rackId) : null,
    rackUnitStart: newAsset.rackUnitStart ?? null,
    rackUnitHeight: newAsset.rackUnitHeight ?? null,
    rackFace: newAsset.rackFace || null,
    notes: newAsset.notes,
    customSpecifications: newAsset.customSpecs ? JSON.stringify(newAsset.customSpecs) : null,
  };

  const res = await fetch(`${API_BASE}/assets`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Failed to save asset to database'));
  }
  return mapBackendAsset(await res.json());
}

/**
 * Issue Asset to Employee in .NET Backend API
 */
export async function issueAssetApi(assetId: string, employeeId: string, notes?: string): Promise<any> {
  const res = await fetch(`${API_BASE}/assets/${encodeURIComponent(assetId)}/issue`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify({ employeeId, notes, issuedBy: 'Admin' }),
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Failed to issue device to employee'));
  }
  return await res.json();
}

/**
 * Update Asset Status
 */
export async function updateAssetStatusApi(assetId: string, status: AssetLifecycleStatus): Promise<void> {
  const res = await fetch(`${API_BASE}/assets/${encodeURIComponent(assetId)}`, {
    method: 'PUT',
    headers: getAuthHeaders(),
    body: JSON.stringify({ status: FRONTEND_TO_BACKEND_ASSET_STATUS[status] || 'InUse' }),
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Failed to update asset status in database'));
  }
}

export async function deleteAssetApi(id: string): Promise<void> {
  const res = await fetch(`${API_BASE}/assets/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: getAuthHeaders(),
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Failed to delete asset from database'));
  }
}

/**
 * Fetch Work Orders
 */
export async function fetchWorkOrdersFromApi(signal?: AbortSignal): Promise<WorkOrder[]> {
  const res = await fetch(`${API_BASE}/workorders?pageSize=200`, { headers: getAuthHeaders(), signal });
  if (res.status === 401 || res.status === 403) return [];
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Failed to load work orders from database'));
  }
  const data = await res.json();
  const list = Array.isArray(data) ? data : (Array.isArray(data?.workOrders) ? data.workOrders : []);
  return list.map(mapBackendWorkOrder);
}

/**
 * Create Work Order
 */
export async function createWorkOrderApi(orderData: Omit<WorkOrder, 'id' | 'workOrderNumber' | 'createdAt'>): Promise<WorkOrder> {
  const payload = {
    description: orderData.title || 'Work Order',
    assetId: orderData.assetId && /^\d+$/.test(String(orderData.assetId)) ? Number(orderData.assetId) : null,
    plantId: toValidGuid(orderData.plantId),
    location: orderData.locationRoom || 'Main Facility',
    priority: orderData.priority || 'Medium',
    reporterId: orderData.reporterName || 'Admin',
    assignedResponsiblePersonId: orderData.assignedResponsiblePerson || orderData.technicianName || null,
    status: mapFrontendWorkOrderStatus(orderData.status),
    workPerformed: orderData.workPerformed || null,
    partsUsed: orderData.partsUsed ? JSON.stringify(orderData.partsUsed) : null,
    plannedChangesJson: orderData.plannedChangesJson ?? null,
  };

  const res = await fetch(`${API_BASE}/workorders`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Failed to save work order to database'));
  }
  return mapBackendWorkOrder(await res.json());
}

export async function deleteWorkOrderApi(id: string): Promise<void> {
  const res = await fetch(`${API_BASE}/workorders/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: getAuthHeaders(),
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Failed to delete work order from database'));
  }
}

/**
 * Fetch Purchase Requests
 */
export async function fetchPurchaseRequestsFromApi(signal?: AbortSignal): Promise<PurchaseRequest[]> {
  const res = await fetch(`${API_BASE}/procurement/prs?pageSize=200`, { headers: getAuthHeaders(), signal });
  if (res.status === 401 || res.status === 403) return [];
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Failed to load purchase requests from database'));
  }
  const data = await res.json();
  const list = Array.isArray(data) ? data : (Array.isArray(data?.purchaseRequests) ? data.purchaseRequests : []);
  return list.map(mapBackendPR);
}

/**
 * Create Purchase Request
 */
export async function createPRApi(pr: PurchaseRequest): Promise<PurchaseRequest> {
  const payload = {
    prNumber: pr.prNumber || '',
    title: pr.title || 'Purchase Request',
    department: pr.department || 'IT Infrastructure',
    justification: pr.justification || '',
    status: pr.status || 'Pending Approval',
    targetVendorId: pr.targetVendorId || null,
    totalEstimatedCostPKR: pr.totalEstimatedCostPKR ?? 0,
    plantId: toValidGuid(pr.plantId),
    items: (pr.items || []).map((item) => ({
      description: item.description || '',
      quantity: item.quantity ?? 1,
      unitCost: item.estimatedUnitPricePKR ?? 0,
      category: item.category || 'Server',
    })),
  };

  const res = await fetch(`${API_BASE}/procurement/prs`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Failed to save purchase request to database'));
  }
  return mapBackendPR(await res.json());
}

/**
 * Approve Purchase Request
 */
export async function approvePRApi(prId: string, decision: string, comments?: string): Promise<any> {
  const res = await fetch(`${API_BASE}/procurement/prs/${encodeURIComponent(prId)}/approve`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify({ decision, comments }),
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Failed to update PR approval in database'));
  }
  return await res.json();
}

/**
 * Delete Purchase Request
 */
export async function deletePRApi(prId: string): Promise<void> {
  const res = await fetch(`${API_BASE}/procurement/prs/${encodeURIComponent(prId)}`, {
    method: 'DELETE',
    headers: getAuthHeaders(),
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Failed to delete purchase request from database'));
  }
}

/**
 * Fetch Purchase Orders
 */
export async function fetchPurchaseOrdersFromApi(signal?: AbortSignal): Promise<PurchaseOrder[]> {
  const res = await fetch(`${API_BASE}/procurement/pos?pageSize=200`, { headers: getAuthHeaders(), signal });
  if (res.status === 401 || res.status === 403) return [];
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Failed to load purchase orders from database'));
  }
  const data = await res.json();
  const list = Array.isArray(data) ? data : (Array.isArray(data?.purchaseOrders) ? data.purchaseOrders : []);
  return list.map(mapBackendPO);
}

export async function deletePurchaseOrderApi(poId: string): Promise<void> {
  const res = await fetch(`${API_BASE}/procurement/pos/${encodeURIComponent(poId)}`, {
    method: 'DELETE',
    headers: getAuthHeaders(),
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Failed to delete purchase order from database'));
  }
}

/**
 * Create Purchase Order
 */
export async function createPOApi(
  prId: string,
  vendorId: string,
  extra?: { vendorName?: string; orderNo?: string; issuedBy?: string; totalPKR?: number }
): Promise<PurchaseOrder> {
  const res = await fetch(`${API_BASE}/procurement/pos`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify({
      prId,
      vendorId,
      vendorName: extra?.vendorName,
      orderNo: extra?.orderNo,
      issuedBy: extra?.issuedBy,
      totalPKR: extra?.totalPKR ?? 0,
    }),
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Failed to save purchase order to database'));
  }
  return mapBackendPO(await res.json());
}

/**
 * Complete Purchase Order & induct new assets
 */
export async function completePOApi(poId: string, skipAutoInduct = false): Promise<any> {
  const res = await fetch(`${API_BASE}/procurement/pos/${encodeURIComponent(poId)}/complete`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify({ completedBy: 'Store Officer', skipAutoInduct }),
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Failed to complete PO in database'));
  }
  return await res.json();
}

/**
 * Fetch Spare Parts
 */
export async function fetchStockItemsFromApi(signal?: AbortSignal): Promise<StockItem[]> {
  const res = await fetch(`${API_BASE}/spare-parts?pageSize=200`, { headers: getAuthHeaders(), signal });
  if (res.status === 401 || res.status === 403) return [];
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Failed to load spare parts from database'));
  }
  const data = await res.json();
  const list = Array.isArray(data) ? data : (Array.isArray(data?.spareParts) ? data.spareParts : []);
  return list.map(mapBackendStockItem);
}

/**
 * Create Spare Part
 */
export async function createStockItemApi(item: Omit<StockItem, 'id' | 'status' | 'lastRestocked'>): Promise<StockItem> {
  const payload = {
    sku: item.sku || '',
    name: item.name || '',
    category: item.category || 'Hardware & Networking',
    plantId: toValidGuid(item.plantId),
    vendor: item.vendorId || null,
    currentQuantity: item.currentStock ?? 0,
    minimumThreshold: item.minThreshold ?? 0,
    unitPrice: item.unitPricePKR ?? 0,
    location: item.shelfLocation || 'Main Store',
  };

  const res = await fetch(`${API_BASE}/spare-parts`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Failed to save spare part to database'));
  }
  return mapBackendStockItem(await res.json());
}

/**
 * Delete Spare Part
 */
export async function deleteStockItemApi(id: string): Promise<void> {
  const res = await fetch(`${API_BASE}/spare-parts/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: getAuthHeaders(),
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Failed to delete spare part from database'));
  }
}

/**
 * Restock Item
 */
export async function restockStockItemApi(id: string, quantity: number, poNumber: string, minThreshold?: number): Promise<void> {
  const res = await fetch(`${API_BASE}/spare-parts/${encodeURIComponent(id)}/restock`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify({ quantity, poNumber, minThreshold }),
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Failed to restock spare part in database'));
  }
}

/**
 * Issue Spare Part
 */
export async function issueStockItemApi(id: string, quantity: number, assetTag: string, reason: string): Promise<void> {
  const res = await fetch(`${API_BASE}/spare-parts/${encodeURIComponent(id)}/issue`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify({ quantity, assetTag, reason }),
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Failed to issue spare part in database'));
  }
}

/**
 * Fetch Vendors
 */
export async function fetchVendorsFromApi(signal?: AbortSignal): Promise<Vendor[]> {
  const res = await fetch(`${API_BASE}/vendors?pageSize=200`, { headers: getAuthHeaders(), signal });
  if (res.status === 401 || res.status === 403) return [];
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Failed to load vendors from database'));
  }
  const data = await res.json();
  const list = Array.isArray(data) ? data : (Array.isArray(data?.vendors) ? data.vendors : []);
  return list.map(mapBackendVendor);
}

/**
 * Create Vendor
 */
export async function createVendorApi(vendor: Omit<Vendor, 'id'>): Promise<Vendor> {
  const payload = {
    code: vendor.code || '',
    name: vendor.name || '',
    contactPerson: vendor.contactPerson || '',
    contactEmail: vendor.email || '',
    contactPhone: vendor.phone || '',
    address: vendor.address || '',
  };

  const res = await fetch(`${API_BASE}/vendors`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Failed to save vendor to database'));
  }
  return mapBackendVendor(await res.json());
}

export async function deleteVendorApi(id: string): Promise<void> {
  const res = await fetch(`${API_BASE}/vendors/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: getAuthHeaders(),
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Failed to delete vendor from database'));
  }
}

/**
 * Fetch Employees
 */
export async function fetchEmployeesFromApi(signal?: AbortSignal): Promise<Employee[]> {
  const res = await fetch(`${API_BASE}/employees?pageSize=200`, { headers: getAuthHeaders(), signal });
  if (res.status === 401 || res.status === 403) return [];
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Failed to load employees from database'));
  }
  const data = await res.json();
  const list = Array.isArray(data) ? data : (Array.isArray(data?.employees) ? data.employees : []);
  return list.map(mapBackendEmployee);
}

/**
 * Create Employee
 */
export async function createEmployeeApi(employee: Omit<Employee, 'id' | 'assignedAssetTags'>): Promise<Employee> {
  const payload = {
    employeeNumber: employee.employeeNumber || '',
    name: employee.name || '',
    department: employee.department || 'IT Infrastructure',
    jobTitle: employee.designation || '',
    role: employee.role || 'Employee',
    contactDetails: JSON.stringify({
      email: employee.email || '',
      phone: employee.phone || '',
    }),
    plantId: toValidGuid(employee.plantId),
    isActive: employee.status !== 'Terminated',
  };

  const res = await fetch(`${API_BASE}/employees`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Failed to save employee to database'));
  }
  return mapBackendEmployee(await res.json());
}

export async function deleteEmployeeApi(id: string): Promise<void> {
  const res = await fetch(`${API_BASE}/employees/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: getAuthHeaders(),
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Failed to delete employee from database'));
  }
}

/**
 * Fetch Categories
 */
export async function fetchCategoriesFromApi(signal?: AbortSignal): Promise<ItemCategory[]> {
  const res = await fetch(`${API_BASE}/categories?pageSize=200`, { headers: getAuthHeaders(), signal });
  if (res.status === 401 || res.status === 403) return [];
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Failed to load categories from database'));
  }
  const data = await res.json();
  const list = Array.isArray(data) ? data : (Array.isArray(data?.categories) ? data.categories : []);
  return list.map((c: any) => ({
    id: c.id ? String(c.id) : undefined,
    code: c.code || '',
    name: c.name || '',
    description: c.description || '',
  }));
}

export async function deleteCategoryApi(code: string): Promise<void> {
  const res = await fetch(`${API_BASE}/categories/${encodeURIComponent(code)}`, {
    method: 'DELETE',
    headers: getAuthHeaders(),
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Failed to delete category from database'));
  }
}

/**
 * Create Category
 */
export async function createCategoryApi(category: ItemCategory): Promise<ItemCategory> {
  const res = await fetch(`${API_BASE}/categories`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify({
      code: category.code || '',
      name: category.name || '',
      description: category.description || '',
    }),
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Failed to save category to database'));
  }
  return await res.json();
}

export interface UserLookupResult {
  found: boolean;
  userId?: string;
  fullName?: string;
  designation?: string;
  department?: string;
  role?: string;
  isActive?: boolean;
  isLocked?: boolean;
  lockedUntil?: string | null;
}

export async function lookupUserApi(userId: string): Promise<UserLookupResult> {
  try {
    const res = await fetch(`${API_BASE}/auth/lookup?userId=${encodeURIComponent(userId.trim())}`);
    if (res.ok) {
      return await res.json();
    }
  } catch {
    // Offline fallback handled by caller
  }
  return { found: false };
}

export async function logoutApi(): Promise<void> {
  try {
    await fetch(`${API_BASE}/auth/logout`, {
      method: 'POST',
      headers: getAuthHeaders(),
    });
  } catch {
    // Ignore network errors on logout
  } finally {
    localStorage.removeItem('fccl_jwt_token');
  }
}

export async function heartbeatApi(): Promise<void> {
  try {
    const token = localStorage.getItem('fccl_jwt_token');
    if (!token) return;
    await fetch(`${API_BASE}/auth/heartbeat`, {
      method: 'POST',
      headers: getAuthHeaders(),
    });
  } catch {
    // Ignore transient errors
  }
}

export async function updateMyProfileApi(payload: {
  location: string;
  designation: string;
  department?: string;
}): Promise<{
  id: string;
  username: string;
  fullName: string;
  designation: string;
  department: string;
  plantId: string;
  role: string;
}> {
  const res = await fetch(`${API_BASE}/auth/profile`, {
    method: 'PUT',
    headers: getAuthHeaders(),
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to update profile.');
  return data.user;
}

export async function changeMyPinApi(payload: {
  currentPin: string;
  newPin: string;
}): Promise<{ success: boolean; message: string; token?: string }> {
  const res = await fetch(`${API_BASE}/auth/change-pin`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to update PIN.');
  if (data.token) {
    localStorage.setItem('fccl_jwt_token', data.token);
  }
  return data;
}

/**
 * Request partial password challenge via .NET Backend API
 */
export async function requestChallengeApi(
  username: string
): Promise<{ challengeToken: string; positions: number[]; expiresAt?: string; locked?: boolean; remainingSeconds?: number; error?: string }> {
  try {
    const res = await fetch(`${API_BASE}/auth/challenge`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ username }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      return {
        challengeToken: data.challengeToken,
        positions: data.positions,
        expiresAt: data.expiresAt,
      };
    }
    return {
      challengeToken: '',
      positions: [1, 3, 5],
      locked: data.locked || res.status === 423,
      remainingSeconds: data.remainingSeconds,
      error: data.message || data.error || `Challenge failed (${res.status})`,
    };
  } catch (err) {
    if (import.meta.env.DEV) {
      console.info('[apiService] Auth challenge API offline, using local challenge generator (dev only).');
      return {
        challengeToken: `local_${Date.now()}`,
        positions: generatePositionChallenge(3, 6),
      };
    }
    return {
      challengeToken: '',
      positions: [1, 3, 5],
      error: 'Unable to reach the authentication server. Please try again later.',
    };
  }
}

/**
 * Verify partial password login via .NET Backend API
 */
export async function verifyLoginApi(
  currentUser: UserAccount,
  challengeToken: string,
  positions: number[],
  submittedDigits: Record<number, string>
): Promise<VerificationResult & { token?: string; expired?: boolean }> {
  try {
    if (challengeToken && !challengeToken.startsWith('local_')) {
      const res = await fetch(`${API_BASE}/auth/login`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          challengeToken,
          username: currentUser.username,
          submittedDigits,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        if (data.token) {
          localStorage.setItem('fccl_jwt_token', data.token);
        }
        const backendUser: UserAccount = data.user
          ? {
              ...currentUser,
              id: data.user.id || currentUser.id,
              username: data.user.username || currentUser.username,
              fullName: data.user.fullName || currentUser.fullName,
              designation: data.user.designation || currentUser.designation,
              role: (data.user.role as UserAccount['role']) || currentUser.role,
              department: data.user.department || currentUser.department,
              plantId: data.user.plantId || currentUser.plantId,
              isAdmin: data.user.isAdmin,
              endpointPermissions: data.user.endpointPermissions,
              failedAttempts: 0,
              lockedUntil: undefined,
            }
          : currentUser;
        return {
          success: true,
          locked: false,
          user: backendUser,
          message: 'Authenticated successfully via .NET 9 Backend',
          token: data.token,
        };
      } else if (!res.ok) {
        return {
          success: false,
          locked: data.locked || res.status === 423,
          expired: data.expired || false,
          remainingSeconds: data.remainingSeconds,
          attemptsRemaining: data.remainingAttempts ?? data.attemptsRemaining,
          message: data.message || data.error || 'Authentication failed',
        };
      }
    }
  } catch {
    if (import.meta.env.DEV) {
      console.info('[apiService] Auth login API offline, using local verification fallback (dev only).');
      return verifyPartialPassword(currentUser, positions, submittedDigits);
    }
    return {
      success: false,
      locked: false,
      message: 'Unable to reach the authentication server. Please try again later.',
    };
  }

  if (import.meta.env.DEV && (!challengeToken || challengeToken.startsWith('local_'))) {
    return verifyPartialPassword(currentUser, positions, submittedDigits);
  }

  return {
    success: false,
    locked: false,
    message: 'Authentication failed. Please request a new challenge.',
  };
}

/**
 * Update Asset in .NET Backend API
 */
export async function updateAssetApi(id: string, updatedFields: Partial<Asset>): Promise<Asset | null> {
  const payload: Record<string, any> = {};
  if (updatedFields.model !== undefined) payload.model = updatedFields.model;
  if (updatedFields.serialNumber !== undefined) payload.serialNumber = updatedFields.serialNumber;
  if (updatedFields.category !== undefined) payload.type = updatedFields.category;
  if (updatedFields.locationRoom !== undefined) payload.location = updatedFields.locationRoom;
  if (updatedFields.vendorId !== undefined) payload.vendor = updatedFields.vendorId;
  if (updatedFields.costPKR !== undefined) payload.purchaseCost = updatedFields.costPKR;
  if (updatedFields.warrantyEnd !== undefined) payload.warrantyEndDate = updatedFields.warrantyEnd || null;
  if (updatedFields.notes !== undefined) payload.notes = updatedFields.notes;
  if (updatedFields.customSpecs !== undefined) payload.customSpecifications = JSON.stringify(updatedFields.customSpecs);
  if (updatedFields.rackId !== undefined) payload.rackId = /^\d+$/.test(String(updatedFields.rackId)) ? Number(updatedFields.rackId) : null;
  if (updatedFields.rackUnitStart !== undefined) payload.rackUnitStart = updatedFields.rackUnitStart;
  if (updatedFields.rackUnitHeight !== undefined) payload.rackUnitHeight = updatedFields.rackUnitHeight;
  if (updatedFields.rackFace !== undefined) payload.rackFace = updatedFields.rackFace;
  if (updatedFields.status !== undefined) payload.status = FRONTEND_TO_BACKEND_ASSET_STATUS[updatedFields.status] || 'InUse';

  const res = await fetch(`${API_BASE}/assets/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: getAuthHeaders(),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Failed to update asset in database'));
  }
  return mapBackendAsset(await res.json());
}

/**
 * Update Category in .NET Backend API
 */
export async function updateCategoryApi(code: string, category: ItemCategory): Promise<ItemCategory | null> {
  const res = await fetch(`${API_BASE}/categories/${encodeURIComponent(code)}`, {
    method: 'PUT',
    headers: getAuthHeaders(),
    body: JSON.stringify({
      code: category.code || code,
      name: category.name || '',
      description: category.description || '',
    }),
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Failed to update category in database'));
  }
  return await res.json();
}

/**
 * Update Employee in .NET Backend API
 */
export async function updateEmployeeApi(id: string, updatedFields: Partial<Employee>): Promise<Employee | null> {
  const payload = {
    employeeNumber: updatedFields.employeeNumber || '',
    name: updatedFields.name || '',
    department: updatedFields.department || '',
    jobTitle: updatedFields.designation || '',
    ...(updatedFields.role !== undefined ? { role: updatedFields.role } : {}),
    contactDetails: JSON.stringify({
      email: updatedFields.email || '',
      phone: updatedFields.phone || '',
    }),
    isActive: updatedFields.status !== 'Terminated',
  };

  const res = await fetch(`${API_BASE}/employees/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: getAuthHeaders(),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Failed to update employee in database'));
  }
  return mapBackendEmployee(await res.json());
}

/**
 * Fetch & Create Dynamic Departments
 */
export async function fetchDepartmentsFromApi(): Promise<string[]> {
  const defaults = [
    'IT Infrastructure',
    'IT Operations',
    'Plant Operations',
    'Electrical & Instrumentation',
    'Mechanical Maintenance',
    'Procurement & Supply Chain',
    'Finance & Audit',
    'Human Resources',
  ];
  try {
    const res = await fetch(`${API_BASE}/employees/departments`, { headers: getAuthHeaders() });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data) && data.length > 0) return data;
    }
  } catch {
    // Fall back to canonical department list when offline/unauthorized
  }
  return defaults;
}

export async function createDepartmentApi(name: string): Promise<string> {
  return name.trim();
}

/**
 * Update Spare Part in .NET Backend API
 */
export async function updateStockItemApi(id: string, updatedFields: Partial<StockItem>): Promise<StockItem | null> {
  const payload = {
    sku: updatedFields.sku || '',
    name: updatedFields.name || '',
    category: updatedFields.category || '',
    vendor: updatedFields.vendorId ?? undefined,
    currentQuantity: updatedFields.currentStock ?? 0,
    minimumThreshold: updatedFields.minThreshold ?? 0,
    unitPrice: updatedFields.unitPricePKR ?? 0,
    location: updatedFields.shelfLocation || '',
  };

  const res = await fetch(`${API_BASE}/spare-parts/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: getAuthHeaders(),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Failed to update spare part in database'));
  }
  return mapBackendStockItem(await res.json());
}

/**
 * Update Work Order in .NET Backend API
 */
export async function updateWorkOrderApi(id: string, updatedFields: Partial<WorkOrder>): Promise<WorkOrder | null> {
  const payload = {
    description: updatedFields.title || '',
    priority: updatedFields.priority || 'Medium',
    status: mapFrontendWorkOrderStatus(updatedFields.status),
    workPerformed: updatedFields.workPerformed || null,
    partsUsed: updatedFields.partsUsed ? JSON.stringify(updatedFields.partsUsed) : null,
    plannedChangesJson: updatedFields.plannedChangesJson ?? null,
  };

  const res = await fetch(`${API_BASE}/workorders/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: getAuthHeaders(),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Failed to update work order in database'));
  }
  return mapBackendWorkOrder(await res.json());
}

/**
 * Update Pending Purchase Order in .NET Backend API
 */
export async function updatePurchaseOrderApi(id: string, updatedFields: Partial<PurchaseOrder>): Promise<PurchaseOrder | null> {
  const res = await fetch(`${API_BASE}/procurement/pos/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: getAuthHeaders(),
    body: JSON.stringify({
      status: updatedFields.orderStatus || 'Started',
      orderStatus: updatedFields.orderStatus || 'Started',
      totalPKR: updatedFields.totalPKR ?? 0,
    }),
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Failed to update PO in database'));
  }
  return mapBackendPO(await res.json());
}

/**
 * Update Vendor in .NET Backend API
 */
export async function updateVendorApi(id: string, updatedFields: Partial<Vendor>): Promise<Vendor | null> {
  const payload = {
    code: updatedFields.code || '',
    name: updatedFields.name || '',
    contactPerson: updatedFields.contactPerson || '',
    contactEmail: updatedFields.email || '',
    contactPhone: updatedFields.phone || '',
    address: updatedFields.address || '',
  };

  const res = await fetch(`${API_BASE}/vendors/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: getAuthHeaders(),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Failed to update vendor in database'));
  }
  return mapBackendVendor(await res.json());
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
    params.set('pageSize', '200');
    const qs = params.toString();
    const res = await fetch(`${API_BASE}/audit-logs${qs ? `?${qs}` : ''}`, {
      headers: getAuthHeaders(),
      signal,
    });
    if (res.ok) {
      const data = await res.json();
      const list = Array.isArray(data) ? data : (Array.isArray(data?.logs) ? data.logs : []);
      return list.map((l: any, idx: number) => {
        const rawTs = l.timestamp || l.timestampUtc || new Date().toISOString();
        const utcTs = /Z|[+-]\d{2}:?\d{2}$/i.test(rawTs) ? rawTs : `${rawTs}Z`;
        return {
          id: String(l.id),
          sequence: l.id ?? idx + 1,
          timestampUtc: utcTs,
          actor: l.actor || l.actorId || 'System',
          actorRole: l.actorRole || 'System',
          action: l.action || '',
          entityType: l.entityType || 'System',
          entityId: String(l.entityId ?? ''),
          previousHash: '',
          recordHash: '',
          changesSummary: l.changesSummary || l.changeSummary || '',
        };
      });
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

export interface EndpointPermissionItem {
  key: string;
  label: string;
  route: string;
  description: string;
}

export interface ManagedUserRecord {
  id: string;
  username: string;
  fullName: string;
  designation?: string;
  role: string;
  department: string;
  plantId: string;
  status: 'Active' | 'Inactive';
  failedAttempts?: number;
  isLocked?: boolean;
  lockedUntil?: string | null;
  isLoggedIn?: boolean;
  lastLoginAt?: string | null;
  lastActivityAt?: string | null;
  isAdmin?: boolean;
  endpointPermissions?: Record<string, boolean>;
  createdAt?: string;
}

export interface UserPermissionsMatrixResponse {
  catalog: EndpointPermissionItem[];
  users: ManagedUserRecord[];
}

export interface CreateUserResponse {
  user: ManagedUserRecord;
  generatedUserId: string;
  initialPin: string;
}

export async function fetchUsersApi(
  params?: { search?: string; role?: string; status?: string; loggedInOnly?: boolean; page?: number; pageSize?: number },
  signal?: AbortSignal
): Promise<PaginatedResponse<ManagedUserRecord>> {
  const qs = new URLSearchParams();
  if (params?.search) qs.set('search', params.search);
  if (params?.role && params.role !== 'all') qs.set('role', params.role);
  if (params?.status && params.status !== 'all') qs.set('status', params.status);
  if (params?.loggedInOnly) qs.set('loggedInOnly', 'true');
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

export async function fetchLoggedInUsersApi(): Promise<{ items: ManagedUserRecord[]; count: number }> {
  const res = await fetch(`${API_BASE}/users/logged-in`, {
    headers: getAuthHeaders(),
  });
  if (!res.ok) {
    throw new Error(`Failed to fetch logged-in users (${res.status})`);
  }
  return await res.json();
}

export async function createUserApi(payload: {
  fullName: string;
  designation: string;
  role: string;
  username?: string;
  department?: string;
  plantId?: string;
  pin?: string;
  status?: 'Active' | 'Inactive';
}): Promise<CreateUserResponse> {
  const res = await fetch(`${API_BASE}/users`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to create user.');
  return data;
}

export async function resetUserPinApi(id: string): Promise<CreateUserResponse> {
  const res = await fetch(`${API_BASE}/users/${encodeURIComponent(id)}/reset-pin`, {
    method: 'POST',
    headers: getAuthHeaders(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to reset PIN.');
  return data;
}

export async function updateUserApi(
  id: string,
  payload: {
    fullName?: string;
    designation?: string;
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

export async function deleteUserApi(id: string): Promise<void> {
  const res = await fetch(`${API_BASE}/users/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: getAuthHeaders(),
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Failed to delete user'));
  }
}

export async function fetchUserPermissionsMatrixApi(
  signal?: AbortSignal
): Promise<UserPermissionsMatrixResponse> {
  const res = await fetch(`${API_BASE}/users/permissions`, {
    headers: getAuthHeaders(),
    signal,
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Failed to load endpoint permissions'));
  }
  return await res.json();
}

export async function toggleUserEndpointPermissionApi(
  userId: string,
  endpointKey: string,
  allowed: boolean
): Promise<ManagedUserRecord> {
  const res = await fetch(
    `${API_BASE}/users/${encodeURIComponent(userId)}/permissions/${encodeURIComponent(endpointKey)}`,
    {
      method: 'PATCH',
      headers: getAuthHeaders(),
      body: JSON.stringify({ allowed }),
    }
  );
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Failed to update permission (${res.status})`);
  }
  return data;
}

export async function updateUserEndpointPermissionsApi(
  userId: string,
  permissions: Record<string, boolean>
): Promise<ManagedUserRecord> {
  const res = await fetch(`${API_BASE}/users/${encodeURIComponent(userId)}/permissions`, {
    method: 'PUT',
    headers: getAuthHeaders(),
    body: JSON.stringify({ permissions }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Failed to save permissions (${res.status})`);
  }
  return data;
}

/* ============================================================================
   Racks CRUD API
   ============================================================================ */

export async function fetchRacksFromApi(signal?: AbortSignal): Promise<Rack[]> {
  const res = await fetch(`${API_BASE}/racks?pageSize=200`, { headers: getAuthHeaders(), signal });
  if (res.status === 401 || res.status === 403) return [];
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Failed to load racks from database'));
  }
  const data = await res.json();
  const list = Array.isArray(data) ? data : (Array.isArray(data?.racks) ? data.racks : []);
  return list.map(mapBackendRack);
}

export async function createRackApi(rack: Omit<Rack, 'id'>): Promise<Rack> {
  const res = await fetch(`${API_BASE}/racks`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify({
      code: rack.code || '',
      name: rack.name,
      plantId: toValidGuid(rack.plantId),
      locationRoom: rack.locationRoom,
      uHeight: rack.uHeight,
      maxPowerWatts: rack.maxPowerWatts,
      maxWeightKg: rack.maxWeightKg,
      direction: rack.direction,
    }),
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Failed to create rack in database'));
  }
  return mapBackendRack(await res.json());
}

export async function updateRackApi(id: string, rack: Partial<Rack>): Promise<Rack> {
  const res = await fetch(`${API_BASE}/racks/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: getAuthHeaders(),
    body: JSON.stringify({
      code: rack.code,
      name: rack.name,
      locationRoom: rack.locationRoom,
      uHeight: rack.uHeight,
      maxPowerWatts: rack.maxPowerWatts,
      maxWeightKg: rack.maxWeightKg,
      direction: rack.direction,
    }),
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Failed to update rack in database'));
  }
  return mapBackendRack(await res.json());
}

export async function deleteRackApi(id: string): Promise<void> {
  const res = await fetch(`${API_BASE}/racks/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: getAuthHeaders(),
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Failed to delete rack from database'));
  }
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
