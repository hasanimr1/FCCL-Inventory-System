import React, { useState, useEffect } from 'react';
import {
  PlantId,
  UserRole,
  UserAccount,
  Asset,
  StockItem,
  Vendor,
  WorkOrder,
  ChangeEvent,
  AuditFinding,
  AuditLog,
  PurchaseRequest,
  PurchaseOrder,
  AssetLifecycleStatus,
  Employee,
  WorkOrderStatus,
  ItemCategory,
} from './types/inventory.ts';
import { CreateItemCategoryModal, AddEmployeeModal } from './components/forms/index.ts';
import {
  INITIAL_PLANTS,
  INITIAL_VENDORS,
  INITIAL_ASSETS,
  INITIAL_STOCK_ITEMS,
  INITIAL_RACKS,
  INITIAL_EMPLOYEES,
  INITIAL_WORK_ORDERS,
  INITIAL_CHANGE_EVENTS,
  INITIAL_AUDIT_FINDINGS,
  INITIAL_AUDIT_LOGS,
  INITIAL_PURCHASE_REQUESTS,
  INITIAL_PURCHASE_ORDERS,
} from '../../mock-backend/data/mockInventoryData.ts';
import { INITIAL_USERS } from './utils/authService.ts';
import {
  calculateStockHealth,
  evaluateDeviceLiveStatus,
  detectHardwareDifferences,
  matchChangeWithWorkOrder,
  computeRecordHash,
  formatPKT,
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
import { LiveMonitoringBoard } from './components/LiveMonitoringBoard.tsx';
import { ProfileView } from './components/ProfileView.tsx';
import { PhysicalAuditScannerModal } from './components/PhysicalAuditScannerModal.tsx';
import { ShieldAlert, ArrowLeft } from 'lucide-react';
import {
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
  fetchChangeEventsFromApi,
  fetchAuditFindingsFromApi,
  createAssetApi,
  updateAssetApi,
  issueAssetApi,
  updateAssetStatusApi,
  createWorkOrderApi,
  updateWorkOrderApi,
  createStockItemApi,
  updateStockItemApi,
  deleteStockItemApi,
  restockStockItemApi,
  issueStockItemApi,
  createVendorApi,
  updateVendorApi,
  createEmployeeApi,
  updateEmployeeApi,
  createCategoryApi,
  updateCategoryApi,
  createPRApi,
  approvePRApi,
  createPOApi,
  updatePurchaseOrderApi,
  completePOApi,
  createRackApi,
  updateRackApi,
  deleteRackApi,
  createChangeEventApi,
  updateChangeEventApi,
  deleteChangeEventApi,
  createAuditFindingApi,
  updateAuditFindingApi,
  deleteAuditFindingApi,
  checkBackendHealth,
  logoutApi,
  heartbeatApi,
  BackendStatus,
} from './utils/apiService.ts';
import { MinimizedTabsDock } from './components/forms/index.ts';

export default function App() {
  // Authentication State (Starts at Login Screen)
  const [currentUser, setCurrentUser] = useState<UserAccount | null>(null);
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

  // Application Data State (populated from backend on sync; falls back to mock only if offline)
  const [plants] = useState(INITIAL_PLANTS);
  const [racks, setRacks] = useState<typeof INITIAL_RACKS>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [stockItems, setStockItems] = useState<StockItem[]>([]);
  const [workOrders, setWorkOrders] = useState<WorkOrder[]>([]);
  const [changeEvents, setChangeEvents] = useState<ChangeEvent[]>([]);
  const [auditFindings, setAuditFindings] = useState<AuditFinding[]>([]);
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
  const [isGlobalEmployeeModalOpen, setIsGlobalEmployeeModalOpen] = useState(false);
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
      appendAuditLog(
        currentUser?.username || 'admin@fccl.com.pk',
        currentRole,
        'Updated Item Category',
        'Category',
        newCat.code,
        `Updated category "${newCat.name}" (${newCat.code}): ${newCat.description}`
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
      appendAuditLog(
        currentUser?.username || 'admin@fccl.com.pk',
        currentRole,
        'Created Item Category',
        'Category',
        newCat.code,
        `Registered category "${newCat.name}" (${newCat.code}).`
      );
    }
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
      appendAuditLog(
        currentUser?.username || 'admin@fccl.com.pk',
        currentRole,
        'Updated Employee Record',
        'Employee',
        empData.employeeNumber,
        `Updated employee ${empData.name} (${empData.employeeNumber}), Dept: ${empData.department}.`
      );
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
    appendAuditLog(
      currentUser?.username || 'admin@fccl.com.pk',
      currentRole,
      'Registered Employee Record',
      'Employee',
      newEmp.employeeNumber,
      `Added employee record ${newEmp.name} (${newEmp.employeeNumber}), ${newEmp.designation}.`
    );
  };


  // Real-time WebSocket simulator state
  const [isStreaming, setIsStreaming] = useState(true);
  const [liveHeartbeatCount, setLiveHeartbeatCount] = useState(148);
  const [pktTime, setPktTime] = useState('');
  const [isAuditScannerOpen, setIsAuditScannerOpen] = useState(false);
  const [selectedVendorForDetail, setSelectedVendorForDetail] = useState<string | undefined>(undefined);
  const [backendStatus, setBackendStatus] = useState<BackendStatus | null>(null);

  // Sync data from .NET 9 + MySQL Backend (on mount and after login)
  useEffect(() => {
    async function syncData() {
      const status = await checkBackendHealth();
      setBackendStatus(status);

      if (status.connected) {
        const [
          apiAssets,
          apiWorkOrders,
          apiPRs,
          apiPOs,
          apiSpares,
          apiVendors,
          apiEmployees,
          apiCategories,
          apiAuditLogs,
          apiRacks,
          apiChangeEvents,
          apiAuditFindings,
        ] = await Promise.all([
          fetchAssetsFromApi(),
          fetchWorkOrdersFromApi(),
          fetchPurchaseRequestsFromApi(),
          fetchPurchaseOrdersFromApi(),
          fetchStockItemsFromApi(),
          fetchVendorsFromApi(),
          fetchEmployeesFromApi(),
          fetchCategoriesFromApi(),
          fetchAuditLogsFromApi(),
          fetchRacksFromApi(),
          fetchChangeEventsFromApi(),
          fetchAuditFindingsFromApi(),
        ]);

        setAssets(apiAssets);
        setWorkOrders(apiWorkOrders);
        setPurchaseRequests(apiPRs);
        setPurchaseOrders(apiPOs);
        setStockItems(apiSpares);
        setVendors(apiVendors);
        setEmployees(apiEmployees);
        setAuditLogs(apiAuditLogs);
        setRacks(apiRacks);
        setChangeEvents(apiChangeEvents);
        setAuditFindings(apiAuditFindings);
        if (apiCategories.length > 0) setItemCategories(apiCategories);
      } else {
        setRacks(INITIAL_RACKS);
        setAssets(INITIAL_ASSETS);
        setWorkOrders(INITIAL_WORK_ORDERS);
        setPurchaseRequests(INITIAL_PURCHASE_REQUESTS);
        setPurchaseOrders(INITIAL_PURCHASE_ORDERS);
        setStockItems(INITIAL_STOCK_ITEMS);
        setVendors(INITIAL_VENDORS);
        setEmployees(INITIAL_EMPLOYEES);
        setChangeEvents(INITIAL_CHANGE_EVENTS);
        setAuditFindings(INITIAL_AUDIT_FINDINGS);
        setAuditLogs(INITIAL_AUDIT_LOGS);
      }
    }

    syncData();
  }, [currentUser]);

  // Synchronize role change when currentUser updates & send session heartbeat
  useEffect(() => {
    if (!currentUser) return;
    setCurrentRole(currentUser.role);
    heartbeatApi();
    const hb = setInterval(() => {
      heartbeatApi();
    }, 60_000);
    return () => clearInterval(hb);
  }, [currentUser]);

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

  // Live WebSocket Heartbeat Stream simulation
  useEffect(() => {
    if (!isStreaming) return;

    const streamInterval = setInterval(() => {
      setLiveHeartbeatCount((prev) => prev + 1);

      // Periodically refresh online asset heartbeat time
      setAssets((prevAssets) => {
        const onlineAssets = prevAssets.filter((a) => a.liveStatus === 'Online');
        if (onlineAssets.length === 0) return prevAssets;

        const randomAsset = onlineAssets[Math.floor(Math.random() * onlineAssets.length)];
        return prevAssets.map((a) =>
          a.id === randomAsset.id
            ? { ...a, lastHeartbeatUtc: new Date().toISOString() }
            : a
        );
      });
    }, 6000);

    return () => clearInterval(streamInterval);
  }, [isStreaming]);

  // Append entry to tamper-evident hash-chained audit log
  const appendAuditLog = (
    actor: string,
    actorRole: string,
    action: string,
    entityType: AuditLog['entityType'],
    entityId: string,
    changesSummary: string
  ) => {
    setAuditLogs((prevLogs) => {
      const last = prevLogs[prevLogs.length - 1];
      const previousHash = last ? last.recordHash : '0x0000000000000000';
      const sequence = (last ? last.sequence : 0) + 1;
      const recordHash = computeRecordHash(previousHash, sequence, entityId, action);

      const newLog: AuditLog = {
        id: `log-${Date.now()}`,
        sequence,
        timestampUtc: new Date().toISOString(),
        actor,
        actorRole,
        action,
        entityType,
        entityId,
        previousHash,
        recordHash,
        changesSummary,
      };

      return [...prevLogs, newLog];
    });
  };

  /* ==========================================================================
     Procurement Event Handlers (PR, PO, Admin Approval, Automatic Asset Inductions)
     ========================================================================== */

  const handleAddPR = async (newPR: PurchaseRequest) => {
    try {
      const savedPR = await createPRApi(newPR);
      const mergedPR: PurchaseRequest = { ...newPR, ...savedPR, id: savedPR.id };
      setPurchaseRequests((prev) => [mergedPR, ...prev]);
      appendAuditLog(
        currentUser?.username || 'user@fccl.com.pk',
        currentRole,
        'Created Purchase Request',
        'PurchaseRequest',
        mergedPR.prNumber,
        `Submitted PR for ${mergedPR.items.length} line item(s). Total: PKR ${mergedPR.totalEstimatedCostPKR.toLocaleString()}. Routed to Admin dashboard.`
      );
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
              decidedBy: currentUser?.fullName || 'Plant Admin',
              decidedAt: new Date().toISOString(),
              comments,
            },
          }
          : pr
      )
    );

    appendAuditLog(
      currentUser?.username || 'admin@fccl.com.pk',
      currentRole,
      `Purchase Request ${decision}`,
      'PurchaseRequest',
      targetPR.prNumber,
      `Admin decision: ${decision}. ${comments || ''}`
    );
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

      appendAuditLog(
        currentUser?.username || 'admin@fccl.com.pk',
        currentRole,
        'Generated Purchase Order',
        'PurchaseOrder',
        mergedPO.orderNo,
        `Generated PO from approved request ${updatedPR.prNumber} for supplier ${mergedPO.vendorName}. Total: PKR ${mergedPO.totalPKR.toLocaleString()}.`
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save PO.', 'error');
    }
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

      appendAuditLog(
        currentUser?.username || 'admin@fccl.com.pk',
        currentRole,
        'Purchase Order Completed & Devices Inducted',
        'PurchaseOrder',
        targetPO.orderNo,
        `PO ${targetPO.orderNo} completed after manual device serial number registration.`
      );
      return;
    }

    // Execute automatic hardware inventory creation
    const result = completePurchaseOrder(
      targetPO,
      assets,
      currentUser?.fullName || 'Store Officer',
      currentRole
    );

    // Update PO state
    setPurchaseOrders((prev) =>
      prev.map((po) => (po.id === poId ? result.updatedPO : po))
    );

    // Automatically add ordered items to Hardware Register (Assets)
    setAssets((prevAssets) => [...result.newAssets, ...prevAssets]);

    appendAuditLog(
      currentUser?.username || 'admin@fccl.com.pk',
      currentRole,
      'Purchase Order Completed & Assets Inducted',
      'PurchaseOrder',
      targetPO.orderNo,
      result.summary
    );
  };

  // Heartbeat simulator
  const handleSimulateHeartbeat = (assetId: string) => {
    const target = assets.find((a) => a.id === assetId);
    if (!target) return;

    const nowIso = new Date().toISOString();
    setAssets((prev) =>
      prev.map((a) =>
        a.id === assetId
          ? { ...a, lastHeartbeatUtc: nowIso, liveStatus: 'Online' }
          : a
      )
    );
    setLiveHeartbeatCount((prev) => prev + 1);

    if (target.liveStatus !== 'Online') {
      appendAuditLog(
        'Agent-Go-Daemon-v1.4',
        'Go Endpoint Agent',
        'State Transition: Online',
        'Asset',
        target.assetTag,
        `Device resumed heartbeat stream; live status transitioned from ${target.liveStatus} to Online.`
      );
    }
  };

  // Disconnect simulator
  const handleSimulateDisconnect = (assetId: string) => {
    const target = assets.find((a) => a.id === assetId);
    if (!target) return;

    const pastIso = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    setAssets((prev) =>
      prev.map((a) =>
        a.id === assetId
          ? { ...a, lastHeartbeatUtc: pastIso, liveStatus: 'Offline' }
          : a
      )
    );

    appendAuditLog(
      'System-Telemetry-Monitor',
      'Go Endpoint Agent',
      'State Transition: Offline',
      'Asset',
      target.assetTag,
      `Device missed 3 consecutive 60s heartbeats. Marked Offline in Redis cache.`
    );
  };

  // Hardware change simulation (persisted to ChangeEvents table)
  const handleSimulateHardwareChange = async (
    assetId: string,
    field: string,
    oldValue: string,
    newValue: string
  ) => {
    const asset = assets.find((a) => a.id === assetId);
    if (!asset) return;

    const newSpecs = { ...asset.customSpecs };
    if (field.includes('RAM')) {
      newSpecs.ramGb = parseInt(newValue, 10);
    } else if (field.includes('Storage')) {
      newSpecs.storageGb = parseInt(newValue, 10);
    } else if (field.includes('CPU')) {
      newSpecs.cpu = newValue;
    }

    const changeDiff = { field, oldValue, newValue };
    const authResult = matchChangeWithWorkOrder(asset.id, changeDiff, workOrders);

    const payload: Omit<ChangeEvent, 'id'> = {
      assetId: asset.id,
      assetTag: asset.assetTag,
      plantId: asset.plantId,
      timestampUtc: new Date().toISOString(),
      fieldChanged: field,
      oldValue,
      newValue,
      matchedWorkOrderId: authResult.matchedWorkOrder?.id,
      isAuthorized: authResult.isAuthorized,
      status: authResult.isAuthorized ? 'Auto-Resolved' : 'Requires Review',
      technicianAttributed:
        (authResult.matchedWorkOrder as any)?.technicianName ||
        authResult.matchedWorkOrder?.assignedResponsiblePerson ||
        'Unassigned (Agent Detection)',
    };

    try {
      const saved = await createChangeEventApi(payload);
      await updateAssetApi(asset.id, { customSpecs: newSpecs });

      setAssets((prev) =>
        prev.map((a) => (a.id === assetId ? { ...a, customSpecs: newSpecs } : a))
      );
      setChangeEvents((prev) => [saved, ...prev]);

      appendAuditLog(
        'Agent-Go-Daemon-v1.4',
        'Go Endpoint Agent',
        authResult.isAuthorized ? 'Authorized Hardware Change' : 'Unauthorized Hardware Mutation Alert',
        'Asset',
        asset.assetTag,
        `${field} mutated from ${oldValue} to ${newValue}.`
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to record hardware change event.', 'error');
    }
  };

  const handleUpdateChangeEvent = async (id: string, updated: Partial<ChangeEvent>) => {
    const saved = await updateChangeEventApi(id, updated);
    setChangeEvents((prev) => prev.map((c) => (c.id === id ? { ...c, ...saved } : c)));
  };

  const handleDeleteChangeEvent = async (id: string) => {
    await deleteChangeEventApi(id);
    setChangeEvents((prev) => prev.filter((c) => c.id !== id));
  };

  // Rack CRUD Handlers
  const handleAddRack = async (rackData: Omit<typeof racks[number], 'id'>) => {
    const created = await createRackApi(rackData);
    setRacks((prev) => [...prev, created]);
    appendAuditLog(
      currentUser?.username || 'admin@fccl.com.pk',
      currentRole,
      'Created Rack',
      'Rack',
      created.code || created.id,
      `Created rack ${created.name} (${created.uHeight}U).`
    );
  };

  const handleUpdateRack = async (id: string, updated: Partial<typeof racks[number]>) => {
    const saved = await updateRackApi(id, updated);
    setRacks((prev) => prev.map((r) => (r.id === id ? { ...r, ...saved } : r)));
    appendAuditLog(
      currentUser?.username || 'admin@fccl.com.pk',
      currentRole,
      'Updated Rack',
      'Rack',
      saved.code || id,
      `Updated rack ${saved.name}.`
    );
  };

  const handleDeleteRack = async (id: string) => {
    await deleteRackApi(id);
    setRacks((prev) => prev.filter((r) => r.id !== id));
    setAssets((prev) =>
      prev.map((a) =>
        a.rackId === id
          ? { ...a, rackId: undefined, rackUnitStart: undefined, rackUnitHeight: undefined, rackFace: undefined }
          : a
      )
    );
    appendAuditLog(
      currentUser?.username || 'admin@fccl.com.pk',
      currentRole,
      'Deleted Rack',
      'Rack',
      id,
      `Deleted rack ${id}.`
    );
  };

  // Delete Spare Part
  const handleDeleteStockItem = async (id: string) => {
    const target = stockItems.find((s) => s.id === id);
    await deleteStockItemApi(id);
    setStockItems((prev) => prev.filter((s) => s.id !== id));
    appendAuditLog(
      currentUser?.username || 'store@fccl.com.pk',
      currentRole,
      'Deleted Spare Part',
      'StockItem',
      target?.sku || id,
      `Deleted spare part ${target?.name || id}.`
    );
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

    appendAuditLog(
      currentUser?.username || 'store@fccl.com.pk',
      currentRole,
      'Issued Spare Component',
      'StockItem',
      item.sku,
      `Issued ${quantity} unit(s) to ${assetTag}. Remaining stock: ${newStock}. Reason: ${reason}`
    );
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

    appendAuditLog(
      currentUser?.username || 'store@fccl.com.pk',
      currentRole,
      'Received Stock Replenishment',
      'StockItem',
      item.sku,
      `Restocked +${quantity} units via ${poNumber}. New stock: ${newStock}.`
    );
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
    appendAuditLog(
      currentUser?.username || 'store@fccl.com.pk',
      currentRole,
      'Registered New Spare SKU',
      'StockItem',
      fullItem.sku,
      `Registered ${fullItem.name} with initial stock ${fullItem.currentStock} units.`
    );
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
    const target = stockItems.find((s) => s.id === id);
    appendAuditLog(
      currentUser?.username || 'store@fccl.com.pk',
      currentRole,
      'Updated Spare Part',
      'StockItem',
      target?.sku || id,
      `Updated spare part ${updatedFields.name || target?.name || id}.`
    );
  };

  // Register or Update Asset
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
    appendAuditLog(
      currentUser?.username || 'admin@fccl.com.pk',
      currentRole,
      'Device Created',
      'Asset',
      newAsset.assetTag || newAsset.serialNumber,
      `Registered Device #${newAsset.deviceNumber} (${newAsset.model}) at ${newAsset.locationRoom}. Serial: ${newAsset.serialNumber}.`
    );
  };

  const handleUpdateAsset = async (assetId: string, updatedFields: Partial<Asset>) => {
    const updated = await updateAssetApi(assetId, updatedFields);
    const target = assets.find((a) => a.id === assetId);
    setAssets((prev) =>
      prev.map((a) => (a.id === assetId ? { ...a, ...updatedFields, ...(updated || {}) } : a))
    );
    appendAuditLog(
      currentUser?.username || 'admin@fccl.com.pk',
      currentRole,
      'Updated Asset',
      'Asset',
      target?.assetTag || assetId,
      `Updated device ${target?.assetTag || assetId} (${updatedFields.model || target?.model || ''}).`
    );
  };

  // Update Asset Lifecycle Status
  const handleUpdateAssetStatus = (assetId: string, status: AssetLifecycleStatus) => {
    updateAssetStatusApi(assetId, status);
    const asset = assets.find((a) => a.id === assetId);
    if (!asset) return;

    setAssets((prev) =>
      prev.map((a) => (a.id === assetId ? { ...a, status } : a))
    );

    appendAuditLog(
      currentUser?.username || 'admin@fccl.com.pk',
      currentRole,
      `Lifecycle Transition: ${status}`,
      'Asset',
      asset.assetTag,
      `Asset status updated from ${asset.status} to ${status}.`
    );
  };

  // Add or Update Vendor
  const handleAddVendor = async (vendorData: Omit<Vendor, 'id'>, editingId?: string) => {
    if (editingId) {
      const updated = await updateVendorApi(editingId, vendorData);
      setVendors((prev) =>
        prev.map((v) => (v.id === editingId ? { ...v, ...vendorData, ...(updated || {}) } : v))
      );
      appendAuditLog(
        currentUser?.username || 'admin@fccl.com.pk',
        currentRole,
        'Updated Vendor',
        'Vendor',
        vendorData.code,
        `Updated supplier ${vendorData.name} (${vendorData.code}).`
      );
      return;
    }

    const created = await createVendorApi(vendorData);
    const newVendor: Vendor = {
      ...vendorData,
      ...created,
      id: created.id,
    };
    setVendors((prev) => [...prev, newVendor]);
    appendAuditLog(
      currentUser?.username || 'admin@fccl.com.pk',
      currentRole,
      'Registered Supplier',
      'Vendor',
      newVendor.code,
      `Added supplier ${newVendor.name} with ${newVendor.slaHours}h SLA.`
    );
  };

  // Add or Update Work Order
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
        appendAuditLog(
          currentUser?.username || 'admin@fccl.com.pk',
          currentRole,
          'Updated Work Order',
          'WorkOrder',
          existing.workOrderNumber,
          `Updated work order ${existing.workOrderNumber}: "${orderData.title}" (Status: ${orderData.status || existing.status}).`
        );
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
    appendAuditLog(
      currentUser?.username || 'admin@fccl.com.pk',
      currentRole,
      'Created Work Order',
      'WorkOrder',
      newOrder.workOrderNumber,
      `Created work order for ${newOrder.assetTag}: "${newOrder.title}".`
    );
  };

  const handleUpdatePendingPO = async (updatedPO: PurchaseOrder) => {
    const saved = await updatePurchaseOrderApi(updatedPO.id, updatedPO);
    setPurchaseOrders((prev) =>
      prev.map((po) => (po.id === updatedPO.id ? { ...po, ...updatedPO, ...(saved || {}) } : po))
    );
    appendAuditLog(
      currentUser?.username || 'admin@fccl.com.pk',
      currentRole,
      'Updated Purchase Order',
      'PurchaseOrder',
      updatedPO.orderNo,
      `Updated pending Purchase Order ${updatedPO.orderNo} (Total: PKR ${updatedPO.totalPKR.toLocaleString()}).`
    );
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

    appendAuditLog(
      currentUser?.username || 'technician@fccl.com.pk',
      currentRole,
      `Work Order Status: ${status}`,
      'WorkOrder',
      order.workOrderNumber,
      `Work order status transitioned to ${status}.`
    );
  };

  // Physical Audit Finding Recording (persisted to AuditFindings table)
  const handleRecordAuditFinding = async (findingData: Omit<AuditFinding, 'id' | 'scannedAt'>) => {
    const saved = await createAuditFindingApi(findingData);
    setAuditFindings((prev) => [saved, ...prev]);

    appendAuditLog(
      currentUser?.username || 'auditor@fccl.com.pk',
      currentRole,
      'Logged Audit Discrepancy',
      'Asset',
      findingData.assetTag,
      `Recorded audit discrepancy: ${findingData.discrepancyType}.`
    );
  };

  // Verify and correct audit finding
  const handleVerifyAndCorrectFinding = async (findingId: string) => {
    const finding = auditFindings.find((f) => f.id === findingId);
    if (!finding) return;

    try {
      const saved = await updateAuditFindingApi(findingId, {
        resolutionStatus: 'Verified & Corrected',
        scannedLocation: finding.scannedLocation,
        scannedStatus: finding.scannedStatus,
      });

      setAuditFindings((prev) =>
        prev.map((f) => (f.id === findingId ? { ...f, ...saved, resolutionStatus: 'Verified & Corrected' } : f))
      );

      setAssets((prev) =>
        prev.map((a) =>
          a.assetTag === finding.assetTag
            ? {
              ...a,
              locationRoom: finding.scannedLocation,
              status: finding.scannedStatus,
            }
            : a
        )
      );

      appendAuditLog(
        currentUser?.username || 'admin@fccl.com.pk',
        currentRole,
        'Approved Audit Discrepancy Correction',
        'Asset',
        finding.assetTag,
        `Corrected master inventory for ${finding.assetTag} based on physical audit.`
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to approve audit finding.', 'error');
    }
  };

  const handleUpdateAuditFindingStatus = async (
    findingId: string,
    resolutionStatus: AuditFinding['resolutionStatus']
  ) => {
    try {
      const saved = await updateAuditFindingApi(findingId, { resolutionStatus });
      setAuditFindings((prev) =>
        prev.map((f) => (f.id === findingId ? { ...f, ...saved } : f))
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update audit finding.', 'error');
    }
  };

  const handleDeleteAuditFinding = async (findingId: string) => {
    try {
      await deleteAuditFindingApi(findingId);
      setAuditFindings((prev) => prev.filter((f) => f.id !== findingId));
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to delete audit finding.', 'error');
    }
  };

  // Tamper simulation for cryptographic audit demo
  const handleSimulateTamper = () => {
    setAuditLogs((prev) => {
      if (prev.length < 2) return prev;
      const tampered = [...prev];
      tampered[1] = {
        ...tampered[1],
        recordHash: '0xBADCOFFEE9999',
        changesSummary: 'UNAUTHORIZED DATABASE TAMPER: Mutated purchase cost maliciously.',
      };
      return tampered;
    });
  };

  const handleRestoreChain = () => {
    setAuditLogs(INITIAL_AUDIT_LOGS);
  };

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

  // Check RBAC permission for current tab
  const isTabAllowed = canAccessTab(currentRole, activeTab);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col font-sans">
      {/* Top Bar Navigation Header */}
      <NavigationHeader
        activeTab={activeTab}
        onTabChange={navigateTo}
        onOpenDrawer={() => setIsDrawerOpen(true)}
        selectedPlant={selectedPlant}
        onPlantChange={setSelectedPlant}
        currentRole={currentRole}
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
        onOpenScannerModal={() => setIsAuditScannerOpen(true)}
        onOpenItemCategory={() => setIsGlobalCategoryModalOpen(true)}
        onOpenAddEmployee={() => setIsGlobalEmployeeModalOpen(true)}
        selectedPlant={selectedPlant}
        totalDevicesCount={assets.length}
        onlineDevicesCount={assets.filter((a) => a.liveStatus === 'Online').length}
        offlineDevicesCount={assets.filter((a) => a.liveStatus === 'Offline').length}
        currentRole={currentRole}
      />

      {/* Main Content Viewport */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {/* Backend Connectivity Status Bar */}
        <div className="mb-4 flex flex-wrap items-center justify-between bg-slate-900 border border-slate-800 text-slate-300 text-xs px-4 py-2.5 rounded-lg shadow-sm gap-2">
          <div className="flex items-center space-x-2.5">
            <span className={`w-2 h-2 rounded-full ${backendStatus?.connected ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'}`}></span>
            <span className="font-semibold text-slate-200">
              {backendStatus?.connected ? 'Live .NET 9 Backend Connected' : 'Offline In-Memory Mode'}
            </span>
            <span className="text-slate-500">•</span>
            <span className="text-slate-400">
              {backendStatus?.connected
                ? '.NET 9 Engine • MySQL Persistence Active'
                : 'Local mock fallback active'}
            </span>
          </div>
          <div className="flex items-center space-x-3 text-slate-400 font-mono text-[11px]">
            <span>Assets: <strong className="text-slate-200 font-bold">{assets.length}</strong></span>
            <span>•</span>
            <span>Work Orders: <strong className="text-slate-200 font-bold">{workOrders.length}</strong></span>
            <span>•</span>
            <span>Spares: <strong className="text-slate-200 font-bold">{stockItems.length}</strong></span>
          </div>
        </div>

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
                  onOpenAuditScanner={() => setIsAuditScannerOpen(true)}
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
                  onAddAsset={handleAddAsset}
                  onUpdateAsset={handleUpdateAsset}
                  onUpdateAssetStatus={handleUpdateAssetStatus}
                  onAssignAsset={async (assetId, empId) => {
                    const targetEmp = employees.find((e) => e.id === empId);
                    const targetAsset = assets.find((a) => a.id === assetId);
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

                    appendAuditLog(
                      currentUser?.username || 'admin@fccl.com.pk',
                      currentRole,
                      'Issued Device',
                      'Asset',
                      targetAsset?.assetTag || assetId,
                      `Device issued to ${targetEmp?.name || empId} (${targetEmp?.department || 'Operations'}).`
                    );
                  }}
                  onSaveCategory={handleSaveCategory}
                  onSaveEmployee={handleSaveEmployee}
                  onSimulateHeartbeat={handleSimulateHeartbeat}
                  onSimulateDisconnect={handleSimulateDisconnect}
                  onSimulateHardwareChange={handleSimulateHardwareChange}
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

            {visitedTabs.includes('telemetry') && (
              <div className={activeTab === 'telemetry' ? '' : 'hidden'}>
                <LiveMonitoringBoard
                  assets={assets}
                  plants={plants}
                  changeEvents={changeEvents}
                  workOrders={workOrders}
                  selectedPlant={selectedPlant}
                  onSimulateHeartbeat={handleSimulateHeartbeat}
                  onSimulateDisconnect={handleSimulateDisconnect}
                  onSimulateHardwareChange={handleSimulateHardwareChange}
                  onUpdateChangeEvent={handleUpdateChangeEvent}
                  onDeleteChangeEvent={handleDeleteChangeEvent}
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
                  onAddWorkOrder={handleAddWorkOrder}
                  onSaveCategory={handleSaveCategory}
                  onUpdateStatus={handleUpdateWorkOrderStatus}
                />
              </div>
            )}

            {visitedTabs.includes('audit') && (
              <div className={activeTab === 'audit' ? '' : 'hidden'}>
                <AuditTrailView
                  auditLogs={auditLogs}
                  onSimulateTamper={handleSimulateTamper}
                  onRestoreChain={handleRestoreChain}
                />
              </div>
            )}

            {visitedTabs.includes('users') && (
              <div className={activeTab === 'users' ? '' : 'hidden'}>
                <AdminUsersView
                  currentRole={currentRole}
                  currentUsername={currentUser.username}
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

      {/* Mobile QR Audit Scanner Modal */}
      <PhysicalAuditScannerModal
        isOpen={isAuditScannerOpen}
        onClose={() => setIsAuditScannerOpen(false)}
        assets={assets}
        plants={plants}
        auditFindings={auditFindings}
        onRecordFinding={handleRecordAuditFinding}
        onVerifyAndCorrect={handleVerifyAndCorrectFinding}
        onUpdateFindingStatus={handleUpdateAuditFindingStatus}
        onDeleteFinding={handleDeleteAuditFinding}
      />


      {/* Global Form F-02: Create Item Category Modal */}
      <CreateItemCategoryModal
        isOpen={isGlobalCategoryModalOpen}
        onClose={() => setIsGlobalCategoryModalOpen(false)}
        existingCategories={itemCategories}
        onSaveCategory={handleSaveCategory}
        auditLogs={auditLogs}
      />

      {/* Global Form F-07: Add Employee Modal */}
      <AddEmployeeModal
        isOpen={isGlobalEmployeeModalOpen}
        onClose={() => setIsGlobalEmployeeModalOpen(false)}
        existingEmployees={employees}
        onSaveEmployee={handleSaveEmployee}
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
      <footer className="border-t border-slate-200 bg-white py-4 text-center text-xs text-slate-500">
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
