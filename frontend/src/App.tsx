import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Plant,
  PlantId,
  UserRole,
  UserAccount,
  Asset,
  StockItem,
  Vendor,
  WorkOrder,
  ChangeEvent,
  AuditLog,
  PurchaseRequest,
  PurchaseOrder,
  AssetLifecycleStatus,
  Employee,
  WorkOrderStatus,
  ItemCategory,
  Rack,
} from './types/inventory.ts';
import { CreateItemCategoryModal } from './components/forms/index.ts';
import { INITIAL_PLANTS } from '../../mock-backend/data/mockInventoryData.ts';
import {
  calculateStockHealth,
} from './utils/inventoryRules.ts';
import { canAccessTab, authorizeAction } from './utils/rbac.ts';
import { completePurchaseOrder } from './utils/procurementService.ts';
import { LoginScreen } from './components/LoginScreen.tsx';
import { NavigationHeader } from './components/NavigationHeader.tsx';
import { DashboardOverview } from './components/DashboardOverview.tsx';
import { AssetInventoryView } from './components/AssetInventoryView.tsx';
import { StockAndSparesView } from './components/StockAndSparesView.tsx';
import { SupplierTrackingView } from './components/SupplierTrackingView.tsx';
import { PurchaseOrdersView } from './components/PurchaseOrdersView.tsx';
import { NavigationDrawer } from './components/NavigationDrawer.tsx';
import { RackVisualizerView } from './components/RackVisualizerView.tsx';
import { WorkOrdersView } from './components/WorkOrdersView.tsx';
import { AuditTrailView } from './components/AuditTrailView.tsx';
import { AdminUsersView } from './components/AdminUsersView.tsx';
import { ProfileView } from './components/ProfileView.tsx';
import { ShieldAlert, ArrowLeft } from 'lucide-react';
import {
  fetchCurrentUserFromApi,
  fetchPlantsFromApi,
  fetchAssetsFromApi,
  fetchWorkOrdersFromApi,
  fetchPurchaseRequestsFromApi,
  fetchPurchaseOrdersFromApi,
  fetchStockItemsFromApi,
  fetchVendorsFromApi,
  fetchEmployeesFromApi,
  fetchCategoriesFromApi,
  fetchAuditLogsFromApi,
  fetchRacksFromApi,
  createAssetApi,
  updateAssetApi,
  deleteAssetApi,
  issueAssetApi,
  updateAssetStatusApi,
  createWorkOrderApi,
  updateWorkOrderApi,
  deleteWorkOrderApi,
  createStockItemApi,
  updateStockItemApi,
  deleteStockItemApi,
  restockStockItemApi,
  issueStockItemApi,
  createVendorApi,
  updateVendorApi,
  deleteVendorApi,
  createEmployeeApi,
  updateEmployeeApi,
  createCategoryApi,
  updateCategoryApi,
  createPRApi,
  approvePRApi,
  deletePRApi,
  createPOApi,
  updatePurchaseOrderApi,
  completePOApi,
  deletePurchaseOrderApi,
  createRackApi,
  updateRackApi,
  deleteRackApi,
  logoutApi,
  heartbeatApi,
} from './utils/apiService.ts';
import { MinimizedTabsDock } from './components/forms/index.ts';

export default function App() {
  // Authentication State (hydrates from saved JWT before deciding Login vs Dashboard)
  const [currentUser, setCurrentUser] = useState<UserAccount | null>(null);
  const [isHydratingSession, setIsHydratingSession] = useState<boolean>(
    () => typeof window !== 'undefined' && !!localStorage.getItem('fccl_jwt_token')
  );
  const [activeTab, setActiveTab] = useState<string>('overview');
  const [visitedTabs, setVisitedTabs] = useState<string[]>(['overview']);
  // Bug 10: Navigation history stack for global back button
  const [navHistory, setNavHistory] = useState<string[]>([]);
  const [selectedPlant, setSelectedPlant] = useState<PlantId | 'all'>('all');
  const [currentRole, setCurrentRole] = useState<UserRole>('Admin');
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);

  // Bug 9: Track a specific PO to open in PurchaseOrdersView (linked PO from Supplier screen)
  const [pendingPOToView, setPendingPOToView] = useState<string | undefined>();

  // Helper: navigate to a tab while pushing history (supports Back button)
  const navigateTo = (tab: string) => {
    if (tab === activeTab) return;
    setNavHistory((prev) => (prev[prev.length - 1] === activeTab ? prev : [...prev, activeTab]));
    setVisitedTabs((prev) => (prev.includes(tab) ? prev : [...prev, tab]));
    setActiveTab(tab);
  };

  // Helper: go back one step in nav history
  const handleGoBack = () => {
    setNavHistory((prev) => {
      if (prev.length === 0) return prev;
      const previous = prev[prev.length - 1];
      setVisitedTabs((v) => (v.includes(previous) ? v : [...v, previous]));
      setActiveTab(previous);
      return prev.slice(0, -1);
    });
  };

  // Application Data State (populated exclusively from live .NET + MySQL backend)
  const [plants, setPlants] = useState<Plant[]>(INITIAL_PLANTS);
  const [racks, setRacks] = useState<Rack[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [stockItems, setStockItems] = useState<StockItem[]>([]);
  const [workOrders, setWorkOrders] = useState<WorkOrder[]>([]);
  const [changeEvents] = useState<ChangeEvent[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);

  // Procurement (PR & PO) State
  const [purchaseRequests, setPurchaseRequests] = useState<PurchaseRequest[]>([]);
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>([]);
  // Item Categories State (Form F-02 support)
  const [itemCategories, setItemCategories] = useState<ItemCategory[]>([
    { code: 'CAT-SVR', name: 'Server', description: 'Enterprise rack and tower servers' },
    { code: 'CAT-SWT', name: 'Network Switch', description: 'Managed core and edge distribution switches' },
    { code: 'CAT-PC', name: 'Workstation PC', description: 'Desktop PCs & SCADA control room workstations' },
    { code: 'CAT-LAP', name: 'Industrial Laptop', description: 'Field and ruggedized laptops' },
    { code: 'CAT-RCK', name: 'Rack Cabinet', description: 'Standard 42U and 48U datacenter rack enclosures' },
    { code: 'CAT-UPS', name: 'UPS System', description: 'Uninterruptible power supplies & online battery banks' },
    { code: 'CAT-SAN', name: 'SAN Storage', description: 'Storage area networks & high-availability NAS' },
    { code: 'CAT-RTR', name: 'Core Router', description: 'WAN perimeter and site-to-site core routers' },
    { code: 'CAT-HDW', name: 'Hardware & Networking', description: 'General hardware, accessories and networking gear' },
    { code: 'CAT-RAM', name: 'Memory (RAM)', description: 'Server and workstation DDR4/DDR5 RDIMMs' },
    { code: 'CAT-DSK', name: 'Storage Disks', description: 'Enterprise NVMe, SSD and SAS storage drives' },
  ]);

  const [isGlobalCategoryModalOpen, setIsGlobalCategoryModalOpen] = useState(false);
  const [createUserModalTrigger, setCreateUserModalTrigger] = useState(0);
  const [syncTick, setSyncTick] = useState(0);
  const [toastBanner, setToastBanner] = useState<{ type: 'error' | 'info'; text: string } | null>(null);

  const showToast = (text: string, type: 'error' | 'info' = 'info') => {
    setToastBanner({ type, text });
    setTimeout(() => {
      setToastBanner((prev) => (prev?.text === text ? null : prev));
    }, 4000);
  };

  const handleSaveCategory = async (newCat: ItemCategory, originalCode?: string) => {
    if (originalCode) {
      await updateCategoryApi(originalCode, newCat);
      setItemCategories((prev) =>
        prev.map((c) => (c.code === originalCode ? newCat : c))
      );
    } else {
      await createCategoryApi(newCat);
      setItemCategories((prev) => {
        const existing = prev.find((c) => c.code === newCat.code);
        if (existing) {
          return prev.map((c) => (c.code === newCat.code ? newCat : c));
        }
        return [...prev, newCat];
      });
    }
    void refreshAuditLogsOnly();
  };

  const handleSaveEmployee = async (
    empData: Omit<Employee, 'id' | 'assignedAssetTags'>,
    editingId?: string
  ) => {
    if (editingId) {
      const updated = await updateEmployeeApi(editingId, empData);
      setEmployees((prev) =>
        prev.map((e) => (e.id === editingId ? { ...e, ...empData, ...(updated || {}) } : e))
      );
      void refreshAuditLogsOnly();
      return;
    }

    const created = await createEmployeeApi(empData);
    const newEmp: Employee = {
      ...empData,
      ...created,
      id: created.id,
      assignedAssetTags: created.assignedAssetTags || [],
    };
    setEmployees((prev) => [...prev.filter((e) => e.id !== newEmp.id), newEmp]);
    void refreshAuditLogsOnly();
  };

  const [pktTime, setPktTime] = useState('');
  const [selectedVendorForDetail, setSelectedVendorForDetail] = useState<string | undefined>(undefined);
  const currentUserIdRef = useRef<string | null>(null);
  const syncSeqRef = useRef<number>(0);

  const broadcastSync = useCallback(() => {
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        const ch = new BroadcastChannel('fccl-inventory-sync');
        ch.postMessage({ ts: Date.now() });
        ch.close();
      }
      localStorage.setItem('fccl_sync_ping', String(Date.now()));
    } catch {
      // Ignore storage/BroadcastChannel restriction errors
    }
  }, []);

  const handleOpenCreateUserForm = useCallback(() => {
    if (currentRole !== 'Admin') {
      showToast('Only Admin users can create employee/user accounts.', 'error');
      return;
    }
    navigateTo('users');
    setCreateUserModalTrigger((n) => n + 1);
  }, [currentRole, activeTab]);

  const refreshAuditLogsOnly = useCallback(async () => {
    if (!currentUserIdRef.current) return;
    broadcastSync();
    try {
      const logs = await fetchAuditLogsFromApi();
      setAuditLogs(logs);
    } catch {
      // Ignore transient refresh failure if user lacks audit-logs permission
    }
  }, [broadcastSync]);

  // Hydrate authenticated session on page reload without logging user out
  useEffect(() => {
    const controller = new AbortController();
    async function hydrateSession() {
      const token = localStorage.getItem('fccl_jwt_token');
      if (!token) {
        setIsHydratingSession(false);
        return;
      }
      try {
        const user = await fetchCurrentUserFromApi(controller.signal);
        if (!controller.signal.aborted && user) {
          setCurrentUser(user);
          setCurrentRole(user.role);
        }
      } catch {
        // Keep login screen available if API unreachable or session invalid
      } finally {
        if (!controller.signal.aborted) {
          setIsHydratingSession(false);
        }
      }
    }
    hydrateSession();
    return () => controller.abort();
  }, []);

  // Synchronized multi-user live data & permission loader (only runs when authenticated)
  const syncAllData = useCallback(async (signal?: AbortSignal) => {
    if (!currentUserIdRef.current) return;
    const seq = ++syncSeqRef.current;

    try {
      const freshUser = await fetchCurrentUserFromApi(signal);
      if (signal?.aborted || seq !== syncSeqRef.current) return;

      if (!freshUser) {
        localStorage.removeItem('fccl_jwt_token');
        setCurrentUser(null);
        return;
      }

      setCurrentUser((prev) => {
        if (!prev) return freshUser;
        const prevKey = JSON.stringify({
          role: prev.role,
          plantId: prev.plantId,
          designation: prev.designation,
          perms: prev.endpointPermissions,
        });
        const nextKey = JSON.stringify({
          role: freshUser.role,
          plantId: freshUser.plantId,
          designation: freshUser.designation,
          perms: freshUser.endpointPermissions,
        });
        return prevKey === nextKey ? prev : freshUser;
      });
      setCurrentRole(freshUser.role);

      // Load plants directory first so slug <-> GUID mapping is up to date
      const plantsRes = await fetchPlantsFromApi(signal).catch(() => null);
      if (signal?.aborted || seq !== syncSeqRef.current) return;
      if (plantsRes && plantsRes.length > 0) {
        setPlants(plantsRes);
      }

      const [
        assetsRes,
        workOrdersRes,
        prsRes,
        posRes,
        sparesRes,
        vendorsRes,
        employeesRes,
        categoriesRes,
        auditLogsRes,
        racksRes,
      ] = await Promise.allSettled([
        fetchAssetsFromApi(signal),
        fetchWorkOrdersFromApi(signal),
        fetchPurchaseRequestsFromApi(signal),
        fetchPurchaseOrdersFromApi(signal),
        fetchStockItemsFromApi(signal),
        fetchVendorsFromApi(signal),
        fetchEmployeesFromApi(signal),
        fetchCategoriesFromApi(signal),
        fetchAuditLogsFromApi(undefined, signal),
        fetchRacksFromApi(signal),
      ]);

      if (signal?.aborted || seq !== syncSeqRef.current) return;

      if (assetsRes.status === 'fulfilled') setAssets(assetsRes.value);
      if (workOrdersRes.status === 'fulfilled') setWorkOrders(workOrdersRes.value);
      if (prsRes.status === 'fulfilled') setPurchaseRequests(prsRes.value);
      if (posRes.status === 'fulfilled') setPurchaseOrders(posRes.value);
      if (sparesRes.status === 'fulfilled') setStockItems(sparesRes.value);
      if (vendorsRes.status === 'fulfilled') setVendors(vendorsRes.value);
      if (employeesRes.status === 'fulfilled') setEmployees(employeesRes.value);
      if (auditLogsRes.status === 'fulfilled') setAuditLogs(auditLogsRes.value);
      if (racksRes.status === 'fulfilled') setRacks(racksRes.value);
      if (categoriesRes.status === 'fulfilled' && categoriesRes.value.length > 0) {
        setItemCategories(categoriesRes.value);
      }
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        showToast(err instanceof Error ? err.message : 'Unable to sync live inventory data.', 'error');
      }
    }
  }, []);

  // Trigger initial data sync, heartbeat, and live background polling when authenticated
  useEffect(() => {
    currentUserIdRef.current = currentUser?.id ?? null;

    if (!currentUser) {
      setAssets([]);
      setWorkOrders([]);
      setPurchaseRequests([]);
      setPurchaseOrders([]);
      setStockItems([]);
      setVendors([]);
      setEmployees([]);
      setRacks([]);
      setAuditLogs([]);
      return;
    }

    setCurrentRole(currentUser.role);
    const controller = new AbortController();
    void syncAllData(controller.signal);
    void heartbeatApi();

    const hbInterval = setInterval(() => {
      void heartbeatApi();
    }, 60_000);

    const liveSyncInterval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        void syncAllData();
        setSyncTick((t) => t + 1);
      }
    }, 5_000);

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        void syncAllData();
        setSyncTick((t) => t + 1);
      }
    };

    const handleStorageSync = (e: StorageEvent) => {
      if (e.key === 'fccl_sync_ping') {
        void syncAllData();
        setSyncTick((t) => t + 1);
      }
    };

    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel('fccl-inventory-sync');
      channel.onmessage = () => {
        void syncAllData();
        setSyncTick((t) => t + 1);
      };
    }

    window.addEventListener('focus', handleVisibilityOrFocus);
    window.addEventListener('storage', handleStorageSync);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    return () => {
      controller.abort();
      clearInterval(hbInterval);
      clearInterval(liveSyncInterval);
      channel?.close();
      window.removeEventListener('focus', handleVisibilityOrFocus);
      window.removeEventListener('storage', handleStorageSync);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    };
  }, [currentUser?.id, syncAllData]);

  // PKT Clock timer
  useEffect(() => {
    const updateClock = () => {
      const now = new Date();
      const formatted = new Intl.DateTimeFormat('en-PK', {
        timeZone: 'Asia/Karachi',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: true,
      }).format(now);
      setPktTime(`${formatted} PKT`);
    };

    updateClock();
    const interval = setInterval(updateClock, 1000);
    return () => clearInterval(interval);
  }, []);

  /* ==========================================================================
     Procurement Event Handlers (PR, PO, Admin Approval, Automatic Asset Inductions)
     ========================================================================== */

  const handleAddPR = async (newPR: PurchaseRequest) => {
    try {
      const savedPR = await createPRApi(newPR);
      const mergedPR: PurchaseRequest = { ...newPR, ...savedPR, id: savedPR.id };
      setPurchaseRequests((prev) => [mergedPR, ...prev]);
      void refreshAuditLogsOnly();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save PR.', 'error');
    }
  };

  const handleApprovePR = async (prId: string, decision: 'Approved' | 'Rejected', comments?: string) => {
    const auth = authorizeAction(currentRole, 'APPROVE_PURCHASE_REQUEST');
    if (!auth.authorized) {
      showToast(`Access Denied: ${auth.message}`, 'error');
      return;
    }

    const targetPR = purchaseRequests.find((p) => p.id === prId);
    if (!targetPR) return;

    try {
      await approvePRApi(prId, decision, comments);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update PR approval.', 'error');
      return;
    }

    setPurchaseRequests((prev) =>
      prev.map((pr) =>
        pr.id === prId
          ? {
            ...pr,
            status: decision,
            approvalDecision: {
              decision,
              decidedBy: currentUser?.fullName || 'Admin',
              decidedAt: new Date().toISOString(),
              comments,
            },
          }
          : pr
      )
    );
    void refreshAuditLogsOnly();
  };

  const handleDeletePR = async (prId: string) => {
    await deletePRApi(prId);
    setPurchaseRequests((prev) => prev.filter((pr) => pr.id !== prId));
    void refreshAuditLogsOnly();
  };

  const handleAddPO = async (newPO: PurchaseOrder, updatedPR: PurchaseRequest) => {
    try {
      const savedPO = await createPOApi(newPO.prId, newPO.vendorId, {
        vendorName: newPO.vendorName,
        orderNo: newPO.orderNo,
        issuedBy: newPO.customerName,
        totalPKR: newPO.totalPKR,
      });
      const mergedPO: PurchaseOrder = { ...newPO, ...savedPO, id: savedPO.id };
      setPurchaseOrders((prev) => [mergedPO, ...prev]);
      setPurchaseRequests((prev) =>
        prev.map((pr) => (pr.id === updatedPR.id ? updatedPR : pr))
      );
      void refreshAuditLogsOnly();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save PO.', 'error');
    }
  };

  const handleDeletePO = async (poId: string) => {
    await deletePurchaseOrderApi(poId);
    setPurchaseOrders((prev) => prev.filter((po) => po.id !== poId));
    void syncAllData();
  };

  const handleCompletePO = async (poId: string, skipAutoInduct = false) => {
    const auth = authorizeAction(currentRole, 'COMPLETE_PURCHASE_ORDER');
    if (!auth.authorized) {
      showToast(`Access Denied: ${auth.message}`, 'error');
      return;
    }

    const targetPO = purchaseOrders.find((p) => p.id === poId);
    if (!targetPO) return;

    try {
      await completePOApi(poId, skipAutoInduct);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to complete PO.', 'error');
      return;
    }

    if (skipAutoInduct) {
      setPurchaseOrders((prev) =>
        prev.map((po) =>
          po.id === poId
            ? {
              ...po,
              orderStatus: 'Completed',
              completedAt: new Date().toISOString(),
              completedBy: currentUser?.fullName || 'Store Officer',
            }
            : po
        )
      );
      void syncAllData();
      return;
    }

    const result = completePurchaseOrder(
      targetPO,
      assets,
      currentUser?.fullName || 'Store Officer',
      currentRole
    );

    setPurchaseOrders((prev) =>
      prev.map((po) => (po.id === poId ? result.updatedPO : po))
    );
    void syncAllData();
  };

  // Heartbeat UI toggle helpers
  const handleSimulateHeartbeat = (assetId: string) => {
    const nowIso = new Date().toISOString();
    setAssets((prev) =>
      prev.map((a) =>
        a.id === assetId ? { ...a, lastHeartbeatUtc: nowIso, liveStatus: 'Online' } : a
      )
    );
  };

  const handleSimulateDisconnect = (assetId: string) => {
    const pastIso = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    setAssets((prev) =>
      prev.map((a) =>
        a.id === assetId ? { ...a, lastHeartbeatUtc: pastIso, liveStatus: 'Offline' } : a
      )
    );
  };

  // Rack CRUD Handlers
  const handleAddRack = async (rackData: Omit<Rack, 'id'>) => {
    const created = await createRackApi(rackData);
    setRacks((prev) => [...prev, created]);
    void refreshAuditLogsOnly();
  };

  const handleUpdateRack = async (id: string, updated: Partial<Rack>) => {
    const saved = await updateRackApi(id, updated);
    setRacks((prev) => prev.map((r) => (r.id === id ? { ...r, ...saved } : r)));
    void refreshAuditLogsOnly();
  };

  const handleDeleteRack = async (id: string) => {
    await deleteRackApi(id);
    setRacks((prev) => prev.filter((r) => r.id !== id));
    void refreshAuditLogsOnly();
  };

  // Delete Spare Part
  const handleDeleteStockItem = async (id: string) => {
    await deleteStockItemApi(id);
    setStockItems((prev) => prev.filter((s) => s.id !== id));
    void refreshAuditLogsOnly();
  };

  // Store Officer: Issue Spare Part
  const handleIssueSpare = async (
    stockId: string,
    quantity: number,
    assetTag: string,
    reason: string
  ) => {
    const item = stockItems.find((s) => s.id === stockId);
    if (!item) return;

    try {
      await issueStockItemApi(stockId, quantity, assetTag, reason);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to issue spare part.', 'error');
      return;
    }

    const newStock = Math.max(0, item.currentStock - quantity);
    const newStatus = calculateStockHealth(newStock, item.minThreshold, item.reorderPoint);

    setStockItems((prev) =>
      prev.map((s) =>
        s.id === stockId
          ? {
            ...s,
            currentStock: newStock,
            status: newStatus,
          }
          : s
      )
    );
    void refreshAuditLogsOnly();
  };

  // Store Officer: Restock Item
  const handleRestockItem = async (stockId: string, quantity: number, poNumber: string, newMinThreshold?: number) => {
    const item = stockItems.find((s) => s.id === stockId);
    if (!item) return;

    try {
      await restockStockItemApi(stockId, quantity, poNumber, newMinThreshold);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to restock spare part.', 'error');
      return;
    }

    const newStock = item.currentStock + quantity;
    const updatedThreshold = newMinThreshold !== undefined ? newMinThreshold : item.minThreshold;
    const newStatus = calculateStockHealth(newStock, updatedThreshold, item.reorderPoint);

    setStockItems((prev) =>
      prev.map((s) =>
        s.id === stockId
          ? {
            ...s,
            currentStock: newStock,
            minThreshold: updatedThreshold,
            status: newStatus,
            lastRestocked: new Date().toISOString().split('T')[0],
          }
          : s
      )
    );
    void refreshAuditLogsOnly();
  };

  // Add or Update stock item
  const handleAddNewStockItem = async (newItem: Omit<StockItem, 'id' | 'status' | 'lastRestocked'>) => {
    const created = await createStockItemApi(newItem);
    const status = calculateStockHealth(newItem.currentStock, newItem.minThreshold, newItem.reorderPoint);
    const fullItem: StockItem = {
      ...newItem,
      ...created,
      id: created.id,
      status,
      lastRestocked: new Date().toISOString().split('T')[0],
    };

    setStockItems((prev) => [fullItem, ...prev]);
    void refreshAuditLogsOnly();
  };

  const handleUpdateStockItem = async (id: string, updatedFields: Partial<StockItem>) => {
    const updated = await updateStockItemApi(id, updatedFields);
    setStockItems((prev) =>
      prev.map((s) => {
        if (s.id !== id) return s;
        const merged = { ...s, ...updatedFields, ...(updated || {}) };
        merged.status = calculateStockHealth(merged.currentStock, merged.minThreshold, merged.reorderPoint);
        return merged;
      })
    );
    void refreshAuditLogsOnly();
  };

  // Register, Update, or Delete Asset
  const handleAddAsset = async (newAssetData: Omit<Asset, 'id' | 'liveStatus'>) => {
    const created = await createAssetApi(newAssetData);
    const nextNum = assets.length + 1;
    const newAsset: Asset = {
      ...newAssetData,
      ...created,
      id: created.id,
      deviceNumber: newAssetData.deviceNumber || nextNum,
      liveStatus: newAssetData.monitoringEnabled ? 'Online' : 'Unknown',
      lastHeartbeatUtc: newAssetData.monitoringEnabled ? new Date().toISOString() : undefined,
    };

    setAssets((prev) => [newAsset, ...prev]);
    void refreshAuditLogsOnly();
  };

  const handleUpdateAsset = async (assetId: string, updatedFields: Partial<Asset>) => {
    const updated = await updateAssetApi(assetId, updatedFields);
    setAssets((prev) =>
      prev.map((a) => (a.id === assetId ? { ...a, ...updatedFields, ...(updated || {}) } : a))
    );
    void refreshAuditLogsOnly();
  };

  const handleDeleteAsset = async (assetId: string) => {
    await deleteAssetApi(assetId);
    setAssets((prev) => prev.filter((a) => a.id !== assetId));
    void refreshAuditLogsOnly();
  };

  // Update Asset Lifecycle Status
  const handleUpdateAssetStatus = async (assetId: string, status: AssetLifecycleStatus) => {
    const asset = assets.find((a) => a.id === assetId);
    if (!asset) return;

    try {
      await updateAssetStatusApi(assetId, status);
      setAssets((prev) =>
        prev.map((a) => (a.id === assetId ? { ...a, status } : a))
      );
      void refreshAuditLogsOnly();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update asset status.', 'error');
    }
  };

  // Add, Update, or Delete Vendor
  const handleAddVendor = async (vendorData: Omit<Vendor, 'id'>, editingId?: string) => {
    if (editingId) {
      const updated = await updateVendorApi(editingId, vendorData);
      setVendors((prev) =>
        prev.map((v) => (v.id === editingId ? { ...v, ...vendorData, ...(updated || {}) } : v))
      );
      void refreshAuditLogsOnly();
      return;
    }

    const created = await createVendorApi(vendorData);
    const newVendor: Vendor = {
      ...vendorData,
      ...created,
      id: created.id,
    };
    setVendors((prev) => [...prev, newVendor]);
    void refreshAuditLogsOnly();
  };

  const handleDeleteVendor = async (vendorId: string) => {
    await deleteVendorApi(vendorId);
    setVendors((prev) => prev.filter((v) => v.id !== vendorId));
    void refreshAuditLogsOnly();
  };

  // Add, Update, or Delete Work Order
  const handleAddWorkOrder = async (
    orderData: Omit<WorkOrder, 'id' | 'workOrderNumber' | 'createdAt'> & { code?: string }
  ) => {
    if (orderData.code) {
      const existing = workOrders.find((w) => w.workOrderNumber === orderData.code || w.id === orderData.code);
      if (existing) {
        const updated = await updateWorkOrderApi(existing.id, orderData);
        setWorkOrders((prev) =>
          prev.map((w) => (w.id === existing.id ? { ...w, ...orderData, ...(updated || {}) } : w))
        );
        void syncAllData();
        return;
      }
    }

    const created = await createWorkOrderApi(orderData);
    const num = created.workOrderNumber;
    const newOrder: WorkOrder = {
      ...orderData,
      ...created,
      id: created.id,
      workOrderNumber: num,
      createdAt: created.createdAt || new Date().toISOString(),
    };

    setWorkOrders((prev) => [newOrder, ...prev]);
    void refreshAuditLogsOnly();
  };

  const handleUpdatePendingPO = async (updatedPO: PurchaseOrder) => {
    const saved = await updatePurchaseOrderApi(updatedPO.id, updatedPO);
    setPurchaseOrders((prev) =>
      prev.map((po) => (po.id === updatedPO.id ? { ...po, ...updatedPO, ...(saved || {}) } : po))
    );
    void refreshAuditLogsOnly();
  };

  // Update Work Order Status
  const handleUpdateWorkOrderStatus = async (orderId: string, status: WorkOrderStatus) => {
    const order = workOrders.find((w) => w.id === orderId);
    if (!order) return;

    try {
      await updateWorkOrderApi(orderId, { ...order, status });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update work order status.', 'error');
      return;
    }

    setWorkOrders((prev) =>
      prev.map((w) =>
        w.id === orderId
          ? {
            ...w,
            status,
            completedAt: status === 'Completed' || status === 'Resolved' || status === 'Closed' ? new Date().toISOString() : w.completedAt,
          }
          : w
      )
    );
    void syncAllData();
  };

  const handleDeleteWorkOrder = async (orderId: string) => {
    await deleteWorkOrderApi(orderId);
    setWorkOrders((prev) => prev.filter((w) => w.id !== orderId));
    void refreshAuditLogsOnly();
  };

  if (isHydratingSession) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-center space-y-2">
          <div className="w-8 h-8 border-2 border-[#063d2a] border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-xs font-semibold text-slate-600">Restoring authenticated session...</p>
        </div>
      </div>
    );
  }

  // If not authenticated, render Login Screen with Partial Password Authentication
  if (!currentUser) {
    return (
      <LoginScreen
        onLoginSuccess={(user) => {
          setCurrentUser(user);
          setCurrentRole(user.role);
          setActiveTab('overview');
        }}
      />
    );
  }

  // Check RBAC & dynamic per-user permission for current tab
  const isTabAllowed = canAccessTab(currentRole, activeTab, currentUser.endpointPermissions);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col font-sans">
      {/* Top Bar Navigation Header */}
      <NavigationHeader
        activeTab={activeTab}
        onTabChange={navigateTo}
        onOpenDrawer={() => setIsDrawerOpen(true)}
        plants={plants}
        selectedPlant={selectedPlant}
        onPlantChange={setSelectedPlant}
        currentRole={currentRole}
        endpointPermissions={currentUser.endpointPermissions}
        pktTime={pktTime}
        currentUserName={currentUser.fullName}
        onSignOut={() => {
          logoutApi();
          setCurrentUser(null);
        }}
        onGoBack={handleGoBack}
        canGoBack={navHistory.length > 0}
      />

      {/* Slide-out Left Navigation Drawer */}
      <NavigationDrawer
        isOpen={isDrawerOpen}
        onClose={() => setIsDrawerOpen(false)}
        activeTab={activeTab}
        onSelectTab={navigateTo}
        onOpenItemCategory={() => setIsGlobalCategoryModalOpen(true)}
        onOpenAddEmployee={handleOpenCreateUserForm}
        selectedPlant={selectedPlant}
        totalDevicesCount={assets.length}
        onlineDevicesCount={assets.filter((a) => a.liveStatus === 'Online').length}
        offlineDevicesCount={assets.filter((a) => a.liveStatus === 'Offline').length}
        currentRole={currentRole}
        endpointPermissions={currentUser.endpointPermissions}
      />

      {/* Main Content Viewport (padded on md+ for the floating left icon rail) */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 md:pl-[92px] py-6">
        {/* RBAC Access Denied Fallback */}
        {!isTabAllowed ? (
          <div className="bg-white rounded-2xl border border-red-200 p-8 shadow-sm text-center max-w-lg mx-auto my-12 space-y-4">
            <div className="w-14 h-14 bg-red-100 rounded-full flex items-center justify-center mx-auto text-red-600">
              <ShieldAlert className="w-7 h-7" />
            </div>
            <h2 className="text-lg font-bold text-slate-900">403 Access Denied (RBAC)</h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              Your assigned role <strong className="font-semibold text-slate-800">&quot;{currentRole}&quot;</strong> does not possess clearance to view or perform actions on the{' '}
              <strong className="font-mono text-red-700 font-bold">{activeTab.toUpperCase()}</strong> workspace.
            </p>
            <div className="pt-2">
              <button
                onClick={() => setActiveTab('overview')}
                className="inline-flex items-center gap-2 px-4 py-2 bg-[#063d2a] hover:bg-[#0b6340] text-white text-xs font-bold rounded-lg shadow-sm transition cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Return to Overview Dashboard</span>
              </button>
            </div>
          </div>
        ) : (
          <>
            {visitedTabs.includes('overview') && (
              <div className={activeTab === 'overview' ? '' : 'hidden'}>
                <DashboardOverview
                  plants={plants}
                  assets={assets}
                  stockItems={stockItems}
                  workOrders={workOrders}
                  changeEvents={changeEvents}
                  purchaseRequests={purchaseRequests}
                  currentRole={currentRole}
                  selectedPlant={selectedPlant}
                  onPlantChange={setSelectedPlant}
                  onNavigate={navigateTo}
                  onOpenAuditScanner={() => {}}
                  onOpenNewAssetModal={() => navigateTo('assets')}
                  onApprovePR={handleApprovePR}
                />
              </div>
            )}

            {visitedTabs.includes('procurement') && (
              <div className={activeTab === 'procurement' ? '' : 'hidden'}>
                <PurchaseOrdersView
                  purchaseRequests={purchaseRequests}
                  purchaseOrders={purchaseOrders}
                  vendors={vendors}
                  assets={assets}
                  auditLogs={auditLogs}
                  selectedPlant={selectedPlant}
                  currentRole={currentRole}
                  currentUserName={currentUser.fullName}
                  onAddPR={handleAddPR}
                  onApprovePR={handleApprovePR}
                  onAddPO={handleAddPO}
                  onUpdatePendingPO={handleUpdatePendingPO}
                  onCompletePO={handleCompletePO}
                  onDeletePR={handleDeletePR}
                  onDeletePO={handleDeletePO}
                  itemCategories={itemCategories}
                  onRegisterAsset={handleAddAsset}
                  onUpdateAsset={handleUpdateAsset}
                  initialSelectedPOId={pendingPOToView}
                  onClearInitialPO={() => setPendingPOToView(undefined)}
                  onNavigateToAssets={() => navigateTo('assets')}
                  onNavigateToVendor={(vId) => {
                    setSelectedVendorForDetail(vId);
                    navigateTo('suppliers');
                  }}
                />
              </div>
            )}

            {visitedTabs.includes('assets') && (
              <div className={activeTab === 'assets' ? '' : 'hidden'}>
                <AssetInventoryView
                  assets={assets}
                  plants={plants}
                  racks={racks}
                  vendors={vendors}
                  employees={employees}
                  completedPOs={purchaseOrders}
                  itemCategories={itemCategories}
                  auditLogs={auditLogs}
                  selectedPlant={selectedPlant}
                  currentRole={currentRole}
                  onAddAsset={handleAddAsset}
                  onUpdateAsset={handleUpdateAsset}
                  onDeleteAsset={handleDeleteAsset}
                  onAssetsImported={() => syncAllData()}
                  onUpdateAssetStatus={handleUpdateAssetStatus}
                  onAssignAsset={async (assetId, empId) => {
                    const targetEmp = employees.find((e) => e.id === empId);
                    const targetAsset = assets.find((a) => a.id === assetId);
                    try {
                      await issueAssetApi(assetId, empId);
                      setAssets((prev) =>
                        prev.map((a) =>
                          a.id === assetId
                            ? {
                              ...a,
                              assignedEmployeeId: empId,
                              assignedTo: targetEmp?.name || a.assignedTo,
                              department: targetEmp?.department || a.department,
                              status: 'In Use',
                              custodyStatus: 'Assigned',
                            }
                            : a
                        )
                      );

                      if (targetEmp && targetAsset) {
                        setEmployees((prev) =>
                          prev.map((e) =>
                            e.id === empId
                              ? {
                                ...e,
                                assignedAssetTags: Array.from(new Set([...(e.assignedAssetTags || []), targetAsset.assetTag])),
                              }
                              : e
                          )
                        );
                      }
                      void refreshAuditLogsOnly();
                    } catch (err) {
                      showToast(err instanceof Error ? err.message : 'Failed to issue asset.', 'error');
                    }
                  }}
                  onSaveCategory={handleSaveCategory}
                  onOpenAddEmployee={handleOpenCreateUserForm}
                  onSaveEmployee={handleSaveEmployee}
                  onSimulateHeartbeat={handleSimulateHeartbeat}
                  onSimulateDisconnect={handleSimulateDisconnect}
                />
              </div>
            )}

            {visitedTabs.includes('stock') && (
              <div className={activeTab === 'stock' ? '' : 'hidden'}>
                <StockAndSparesView
                  stockItems={stockItems}
                  vendors={vendors}
                  plants={plants}
                  assets={assets}
                  completedPOs={purchaseOrders}
                  itemCategories={itemCategories}
                  auditLogs={auditLogs}
                  selectedPlant={selectedPlant}
                  currentRole={currentRole}
                  currentUserName={currentUser.fullName}
                  onAddPR={handleAddPR}
                  onUpdatePendingPO={handleUpdatePendingPO}
                  onIssueSpare={handleIssueSpare}
                  onRestockItem={handleRestockItem}
                  onAddNewStockItem={handleAddNewStockItem}
                  onUpdateStockItem={handleUpdateStockItem}
                  onDeleteStockItem={handleDeleteStockItem}
                  onSaveCategory={handleSaveCategory}
                  onNavigateToVendor={(vId) => {
                    setSelectedVendorForDetail(vId);
                    navigateTo('suppliers');
                  }}
                />
              </div>
            )}

            {visitedTabs.includes('suppliers') && (
              <div className={activeTab === 'suppliers' ? '' : 'hidden'}>
                <SupplierTrackingView
                  vendors={vendors}
                  assets={assets}
                  stockItems={stockItems}
                  purchaseOrders={purchaseOrders}
                  auditLogs={auditLogs}
                  selectedVendorId={selectedVendorForDetail}
                  onSelectVendor={setSelectedVendorForDetail}
                  onAddVendor={handleAddVendor}
                  onDeleteVendor={handleDeleteVendor}
                  currentRole={currentRole}
                  currentUserName={currentUser.fullName}
                  onAddPR={handleAddPR}
                  onUpdatePendingPO={handleUpdatePendingPO}
                  onNavigateToAsset={() => navigateTo('assets')}
                  onNavigateToProcurement={(vendorId, poId) => {
                    if (vendorId) setSelectedVendorForDetail(vendorId);
                    if (poId) setPendingPOToView(poId);
                    navigateTo('procurement');
                  }}
                />
              </div>
            )}

            {visitedTabs.includes('racks') && (
              <div className={activeTab === 'racks' ? '' : 'hidden'}>
                <RackVisualizerView
                  racks={racks}
                  assets={assets}
                  plants={plants}
                  selectedPlant={selectedPlant}
                  onInspectAsset={() => navigateTo('assets')}
                  onAddRack={handleAddRack}
                  onUpdateRack={handleUpdateRack}
                  onDeleteRack={handleDeleteRack}
                />
              </div>
            )}

            {visitedTabs.includes('workorders') && (
              <div className={activeTab === 'workorders' ? '' : 'hidden'}>
                <WorkOrdersView
                  workOrders={workOrders}
                  assets={assets}
                  plants={plants}
                  itemCategories={itemCategories}
                  employees={employees}
                  vendors={vendors}
                  auditLogs={auditLogs}
                  selectedPlant={selectedPlant}
                  currentRole={currentRole}
                  onAddWorkOrder={handleAddWorkOrder}
                  onSaveCategory={handleSaveCategory}
                  onUpdateStatus={handleUpdateWorkOrderStatus}
                  onDeleteWorkOrder={handleDeleteWorkOrder}
                />
              </div>
            )}

            {visitedTabs.includes('audit') && (
              <div className={activeTab === 'audit' ? '' : 'hidden'}>
                <AuditTrailView
                  auditLogs={auditLogs}
                  onSimulateTamper={() => {}}
                  onRestoreChain={() => void refreshAuditLogsOnly()}
                />
              </div>
            )}

            {visitedTabs.includes('users') && (
              <div className={activeTab === 'users' ? '' : 'hidden'}>
                <AdminUsersView
                  currentRole={currentRole}
                  currentUsername={currentUser.username}
                  openCreateUserTrigger={createUserModalTrigger}
                  syncSignal={syncTick}
                  onUsersMutated={() => {
                    void syncAllData();
                    broadcastSync();
                  }}
                />
              </div>
            )}

            {activeTab === 'profile' && (
              <div className="animate-in fade-in duration-300">
                <ProfileView
                  currentUser={currentUser}
                  onProfileUpdated={(updated) => {
                    setCurrentUser((prev) => (prev ? { ...prev, ...updated } : prev));
                  }}
                />
              </div>
            )}
          </>
        )}
      </main>

      {/* Global Form F-02: Create Item Category Modal */}
      <CreateItemCategoryModal
        isOpen={isGlobalCategoryModalOpen}
        onClose={() => setIsGlobalCategoryModalOpen(false)}
        existingCategories={itemCategories}
        onSaveCategory={handleSaveCategory}
        auditLogs={auditLogs}
      />

      {/* Non-blocking Toast Banner */}
      {toastBanner && (
        <div
          role="status"
          className={`fixed bottom-5 right-5 z-[110] px-4 py-3 rounded-xl shadow-xl border text-xs font-semibold flex items-center gap-2.5 animate-in fade-in slide-in-from-bottom-2 duration-150 ${toastBanner.type === 'error'
            ? 'bg-red-50 border-red-300 text-red-900'
            : 'bg-emerald-50 border-emerald-300 text-emerald-900'
            }`}
        >
          <span>{toastBanner.text}</span>
          <button
            type="button"
            onClick={() => setToastBanner(null)}
            className="text-slate-500 hover:text-slate-800 font-bold ml-2 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Clean quiet footer */}
      <footer className="border-t border-slate-200 bg-white py-4 text-center text-xs text-slate-500 md:pl-[84px]">
        <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-2">
          <span>
            FCCL IT Asset &amp; Infrastructure Platform &copy; 2026 Fauji Cement Company Limited.
          </span>
          <div className="flex items-center gap-4 text-[11px] text-slate-400 font-mono">
            <span>PKT (UTC+5) Timezone</span>
            <span>·</span>
            <span>Partial-Password Split Auth Active</span>
            <span>·</span>
            <span>Server RBAC Enforced</span>
          </div>
        </div>
      </footer>
      {/* Persistent Dock for Minimized Form Tabs */}
      <MinimizedTabsDock />
    </div>
  );
}
