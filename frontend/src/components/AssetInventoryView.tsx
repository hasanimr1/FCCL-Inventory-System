import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Asset,
  AssetCategory,
  AssetLifecycleStatus,
  Plant,
  PlantId,
  Rack,
  Vendor,
  Employee,
  PurchaseOrder,
  ItemCategory,
  AuditLog,
  UserRole,
} from '../types/inventory.ts';
import { formatPKR, checkRackCollision, getDeviceNumber, formatDeviceName } from '../utils/inventoryRules.ts';
import { bulkImportAssetsApi, BulkImportResult } from '../utils/apiService.ts';
import { DeviceStatusDonut } from './DeviceStatusDonut.tsx';
import { SkeletonRow } from './SkeletonRow.tsx';
import { useDebouncedValue } from '../utils/useDebouncedValue.ts';
import {
  RegisterDeviceModal,
  CreateItemCategoryModal,
  IssueDeviceModal,
  ConfirmDialog,
} from './forms/index.ts';
import {
  Search,
  Filter,
  Download,
  Upload,
  Plus,
  Minus,
  Eye,
  QrCode,
  AlertTriangle,
  Server,
  CheckCircle2,
  X,
  FileSpreadsheet,
  Activity,
  Radio,
  Cpu,
  Boxes,
  Users,
  UserCheck,
  ChevronDown,
  Trash2,
} from 'lucide-react';

interface AssetInventoryViewProps {
  assets: Asset[];
  plants: Plant[];
  racks: Rack[];
  vendors: Vendor[];
  employees: Employee[];
  completedPOs?: PurchaseOrder[];
  itemCategories?: ItemCategory[];
  auditLogs?: AuditLog[];
  selectedPlant: PlantId | 'all';
  onAddAsset: (asset: Omit<Asset, 'id' | 'liveStatus'>) => Promise<void> | void;
  onUpdateAsset?: (assetId: string, updatedFields: Partial<Asset>) => Promise<void> | void;
  onDeleteAsset?: (assetId: string) => Promise<void> | void;
  onAssetsImported?: () => Promise<void> | void;
  currentRole?: UserRole;
  onUpdateAssetStatus: (assetId: string, status: AssetLifecycleStatus) => void;
  onAssignAsset: (assetId: string, employeeId: string) => void;
  onSaveCategory?: (category: ItemCategory, originalCode?: string) => Promise<void> | void;
  onOpenAddEmployee?: () => void;
  onSaveEmployee?: (employee: Omit<Employee, 'id' | 'assignedAssetTags'>, editingId?: string) => Promise<void> | void;
  onSimulateHeartbeat?: (assetId: string) => void;
  onSimulateDisconnect?: (assetId: string) => void;
  onSimulateHardwareChange?: (assetId: string, field: string, oldValue: string, newValue: string) => void;
}

export const AssetInventoryView: React.FC<AssetInventoryViewProps> = ({
  assets,
  plants,
  racks,
  vendors,
  employees,
  completedPOs = [],
  itemCategories = [],
  auditLogs = [],
  selectedPlant,
  onAddAsset,
  onUpdateAsset,
  onDeleteAsset,
  onAssetsImported,
  currentRole = 'Admin',
  onUpdateAssetStatus,
  onAssignAsset,
  onSaveCategory,
  onOpenAddEmployee,
  onSaveEmployee: _onSaveEmployee,
  onSimulateHeartbeat,
  onSimulateDisconnect,
  onSimulateHardwareChange,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [connectivityFilter, setConnectivityFilter] = useState<'all' | 'Online' | 'Offline'>('all');
  const [isLoading, setIsLoading] = useState(false);

  // Detail / QR / Add modal states
  const [inspectAsset, setInspectAsset] = useState<Asset | null>(null);
  const [qrModalAsset, setQrModalAsset] = useState<Asset | null>(null);
  const [issueModalAsset, setIssueModalAsset] = useState<Asset | null>(null);
  const [openMenuAssetId, setOpenMenuAssetId] = useState<string | null>(null);
  const [menuPosition, setMenuPosition] = useState<{ top: number; left: number; openUp: boolean } | null>(null);
  const [editingCategoryCode, setEditingCategoryCode] = useState<string | undefined>(undefined);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);

  const debouncedSearchQuery = useDebouncedValue(searchQuery, 300);

  React.useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (!target.closest('.device-actions-dropdown') && !target.closest('.device-actions-portal')) {
        setOpenMenuAssetId(null);
        setMenuPosition(null);
      }
    };
    const handleClose = () => {
      setOpenMenuAssetId(null);
      setMenuPosition(null);
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleClose();
    };
    if (openMenuAssetId) {
      document.addEventListener('mousedown', handleOutsideClick);
      document.addEventListener('keydown', handleKey);
      window.addEventListener('scroll', handleClose, true);
      window.addEventListener('resize', handleClose);
    }
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKey);
      window.removeEventListener('scroll', handleClose, true);
      window.removeEventListener('resize', handleClose);
    };
  }, [openMenuAssetId]);
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importResult, setImportResult] = useState<BulkImportResult | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [isImporting, setIsImporting] = useState(false);
  const [deleteTargetAsset, setDeleteTargetAsset] = useState<Asset | null>(null);
  const [isDeletingAsset, setIsDeletingAsset] = useState(false);
  const [deleteAssetError, setDeleteAssetError] = useState<string | null>(null);

  // Form states for new device
  const nextDeviceNum = assets.length + 1;
  const [bulkQuantity, setBulkQuantity] = useState(1);
  const [serialNumbers, setSerialNumbers] = useState<string[]>([`SN-${Math.floor(Math.random() * 899999 + 100000)}`]);
  const [newModel, setNewModel] = useState('');
  const [newCategory, setNewCategory] = useState<AssetCategory>('Server');
  const [newVendorId, setNewVendorId] = useState(vendors[0]?.id || '');
  const [newPlantId, setNewPlantId] = useState<PlantId>(selectedPlant === 'all' ? 'plant-1' : selectedPlant);
  const [newDepartment, setNewDepartment] = useState('IT Department');
  const [knownDepartments, setKnownDepartments] = useState<string[]>([
    'IT Department',
    'Finance',
    'HR',
    'Operations',
    'Procurement',
    'Plant Management',
    'Quality Assurance',
    'Security',
    'Administration',
  ]);
  const [newRackId, setNewRackId] = useState<string>('');
  const [newRackUnitStart, setNewRackUnitStart] = useState<number>(1);
  const [newRackUnitHeight, setNewRackUnitHeight] = useState<number>(2);
  const [newRackFace, setNewRackFace] = useState<'front' | 'rear'>('front');
  const [newCost, setNewCost] = useState<number>(3500000);
  const [newWarranty, setNewWarranty] = useState('2028-06-30');
  const [newMonitoring, setNewMonitoring] = useState(true);
  const [collisionWarning, setCollisionWarning] = useState<string | null>(null);

  // Custom technical specs
  const [customCpu, setCustomCpu] = useState('Intel Xeon Gold 6338');
  const [customRam, setCustomRam] = useState(64);
  const [customStorage, setCustomStorage] = useState(3840);
  const [customOs, setCustomOs] = useState('Red Hat Enterprise Linux 9');
  const [customIp, setCustomIp] = useState('10.14.10.');
  const [customMac, setCustomMac] = useState('00:15:5D:');

  // Bulk quantity helpers
  const handleIncrementQuantity = () => {
    const newQty = Math.min(50, bulkQuantity + 1);
    setBulkQuantity(newQty);
    setSerialNumbers((prev) => {
      const updated = [...prev];
      while (updated.length < newQty) {
        updated.push(`SN-${Math.floor(Math.random() * 899999 + 100000)}`);
      }
      return updated;
    });
  };

  const handleDecrementQuantity = () => {
    const newQty = Math.max(1, bulkQuantity - 1);
    setBulkQuantity(newQty);
    setSerialNumbers((prev) => prev.slice(0, newQty));
  };

  const handleSerialChange = (index: number, value: string) => {
    setSerialNumbers((prev) => {
      const updated = [...prev];
      updated[index] = value;
      return updated;
    });
  };

  // Manual Virtualization / Pagination state
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 20;

  React.useEffect(() => {
    setCurrentPage(1);
  }, [debouncedSearchQuery, categoryFilter, statusFilter, connectivityFilter, selectedPlant]);

  // Filter assets
  const filteredAssets = assets.filter((asset) => {
    if (selectedPlant !== 'all' && asset.plantId !== selectedPlant) return false;
    if (categoryFilter !== 'all' && asset.category !== categoryFilter) return false;
    if (statusFilter !== 'all' && asset.status !== statusFilter) return false;
    if (connectivityFilter !== 'all' && asset.liveStatus !== connectivityFilter) return false;

    if (debouncedSearchQuery.trim()) {
      const q = debouncedSearchQuery.toLowerCase();
      const devNum = getDeviceNumber(asset, assets).toString();
      const holder = employees.find((e) => e.id === asset.assignedEmployeeId || e.name === asset.assignedTo);
      const matchDeviceNum = devNum.includes(q) || `device #${devNum}`.includes(q) || `#${devNum}`.includes(q);
      const matchSerial = asset.serialNumber.toLowerCase().includes(q);
      const matchModel = asset.model.toLowerCase().includes(q);
      const matchLocation = asset.locationRoom.toLowerCase().includes(q);
      const matchHolder = (holder?.name.toLowerCase().includes(q) || asset.assignedTo?.toLowerCase().includes(q));
      if (!matchDeviceNum && !matchSerial && !matchModel && !matchLocation && !matchHolder) return false;
    }
    return true;
  });

  // Calculate paginated view for manual virtualization
  const totalPages = Math.ceil(filteredAssets.length / itemsPerPage);
  const paginatedAssets = filteredAssets.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);

  // Scoped counts for donut (based on plant filter but ignoring other filters for accuracy)
  const scopedForDonut = selectedPlant === 'all' ? assets : assets.filter((a) => a.plantId === selectedPlant);
  const donutOnline = scopedForDonut.filter((a) => a.liveStatus === 'Online').length;
  const donutOffline = scopedForDonut.filter((a) => a.liveStatus === 'Offline').length;
  const donutTotal = scopedForDonut.length;

  // Export to CSV functionality (Clean: Device Number & Serial Number, no asset tag)
  const handleExportCSV = () => {
    const headers = [
      'DeviceNumber',
      'SerialNumber',
      'Model',
      'Category',
      'Plant',
      'LocationRoom',
      'Rack',
      'Status',
      'OnlineStatus',
      'PurchaseDate',
      'WarrantyEnd',
      'CostPKR',
    ];

    const rows = filteredAssets.map((a) => [
      getDeviceNumber(a, assets),
      a.serialNumber,
      `"${a.model.replace(/"/g, '""')}"`,
      a.category,
      a.plantId,
      `"${a.locationRoom.replace(/"/g, '""')}"`,
      a.rackId || 'None',
      a.status,
      a.liveStatus,
      a.purchaseDate,
      a.warrantyEnd,
      a.costPKR,
    ]);

    const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `fccl_devices_${selectedPlant}_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Validate rack collision on change
  const handleRackChange = (rackId: string, uStart: number, uHeight: number, face: 'front' | 'rear') => {
    setNewRackId(rackId);
    setNewRackUnitStart(uStart);
    setNewRackUnitHeight(uHeight);
    setNewRackFace(face);

    if (!rackId) {
      setCollisionWarning(null);
      return;
    }

    const collision = checkRackCollision(assets, {
      rackId,
      rackUnitStart: uStart,
      rackUnitHeight: uHeight,
      rackFace: face,
    });

    if (collision.hasCollision) {
      setCollisionWarning(collision.error || 'Rack unit collision detected!');
    } else {
      setCollisionWarning(null);
    }
  };

  const handleCreateAssetSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (collisionWarning) {
      return;
    }

    // Create one asset per serial number in the batch
    for (let i = 0; i < bulkQuantity; i++) {
      const devNum = nextDeviceNum + i;
      onAddAsset({
        deviceNumber: devNum,
        assetTag: `AST-DEV-${String(devNum).padStart(4, '0')}`,
        serialNumber: serialNumbers[i] || `SN-${Math.floor(Math.random() * 899999 + 100000)}`,
        model: newModel,
        category: newCategory,
        vendorId: newVendorId,
        plantId: newPlantId,
        locationRoom: newDepartment,
        rackId: newRackId || undefined,
        rackUnitStart: newRackId ? Number(newRackUnitStart) : undefined,
        rackUnitHeight: newRackId ? Number(newRackUnitHeight) : undefined,
        rackFace: newRackFace,
        status: 'In Use',
        purchaseDate: new Date().toISOString().split('T')[0],
        warrantyEnd: newWarranty,
        costPKR: Number(newCost),
        monitoringEnabled: newMonitoring,
        receiptConfirmed: true,
        customSpecs: {
          cpu: customCpu,
          ramGb: Number(customRam),
          storageGb: Number(customStorage),
          os: customOs,
          ipAddress: customIp,
          macAddress: customMac,
        },
      });
    }

    // Register department in the dropdown if it's genuinely new (case-insensitive)
    const trimmedDept = newDepartment.trim();
    if (trimmedDept) {
      setKnownDepartments((prev) => {
        const alreadyKnown = prev.some((d) => d.toLowerCase() === trimmedDept.toLowerCase());
        return alreadyKnown ? prev : [...prev, trimmedDept];
      });
    }

    setIsAddModalOpen(false);
    // Reset bulk state
    setBulkQuantity(1);
    setSerialNumbers([`SN-${Math.floor(Math.random() * 899999 + 100000)}`]);
  };

  return (
    <div className="space-y-6">
      {/* Header and Action Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 uppercase tracking-wider">
            <span>Hardware Registry</span>
            <span aria-hidden="true">·</span>
            <span>Identified by Serial Number</span>
          </div>
          <h1 className="text-xl md:text-2xl font-bold text-slate-900 tracking-tight mt-1">
            Devices &amp; Hardware Inventory
          </h1>
          <p className="text-xs text-slate-600 mt-1">
            Complete list of plant hardware with simple numbering, serial numbers, locations, and live status indicators.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={() => setIsImportModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors shadow-sm cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5 text-slate-500" />
            <span>Import CSV</span>
          </button>

          <button
            onClick={handleExportCSV}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors shadow-sm cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-slate-500" />
            <span>Export CSV</span>
          </button>

          <button
            onClick={() => setIsCategoryModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-300 hover:bg-emerald-100 rounded-lg transition-colors shadow-2xs cursor-pointer"
            title="Form F-02: Enter Item categories"
          >
            <Boxes className="w-3.5 h-3.5 text-emerald-700" />
            <span>Item Category</span>
          </button>

          <button
            onClick={() => {
              if (onOpenAddEmployee) onOpenAddEmployee();
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-blue-800 bg-blue-50 border border-blue-300 hover:bg-blue-100 rounded-lg transition-colors shadow-2xs cursor-pointer"
            title="Route to User Management Create User form"
          >
            <Users className="w-3.5 h-3.5 text-blue-700" />
            <span>Add Employee</span>
          </button>

          <button
            onClick={() => setIsAddModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-[#0c4228] hover:bg-[#08301d] rounded-lg transition-colors shadow-xs cursor-pointer"
            title="Form F-03: Register Device"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Register Device</span>
          </button>
        </div>
      </div>

      {/* ── Device Status Donut Summary ──────────────────────── */}
      <div className="rounded-2xl bg-[#0f172a] px-6 py-4 flex flex-wrap items-center gap-10">
        {/* Single combined donut */}
        <DeviceStatusDonut
          online={donutOnline}
          offline={donutOffline}
          total={donutTotal}
          size={120}
        />
        <div className="flex flex-col gap-2 text-xs text-slate-300">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-500 animate-pulse" />
            <span><strong className="text-white">{donutOnline}</strong> online</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-orange-500" />
            <span><strong className="text-white">{donutOffline}</strong> offline</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-slate-600" />
            <span><strong className="text-white">{donutTotal - donutOnline - donutOffline}</strong> standby</span>
          </div>
        </div>
      </div>

      {/* Structured Filter and Search Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm space-y-3">
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search by serial number (e.g. SRV-DL-889421), device # (e.g. 1), model, or room..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-slate-800 bg-slate-50/50"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Filter className="w-3.5 h-3.5 text-slate-400 shrink-0" />

            {/* Online / Offline Color Filter */}
            <select
              value={connectivityFilter}
              onChange={(e) => setConnectivityFilter(e.target.value as any)}
              className="text-xs border border-slate-200 rounded-lg px-2.5 py-2 bg-white text-slate-700 font-medium focus:outline-none"
            >
              <option value="all">All Connection States</option>
              <option value="Online">🟢 Online Only</option>
              <option value="Offline">🟠 Offline Only</option>
            </select>

            {/* Category Filter */}
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="text-xs border border-slate-200 rounded-lg px-2.5 py-2 bg-white text-slate-700 focus:outline-none"
            >
              <option value="all">All Equipment Types</option>
              <option value="Server">Servers</option>
              <option value="Network Switch">Network Switches</option>
              <option value="Workstation PC">Workstation PCs</option>
              <option value="Industrial Laptop">Industrial Laptops</option>
              <option value="UPS System">UPS Systems</option>
              <option value="SAN Storage">SAN Storage</option>
            </select>

            {/* Lifecycle Status Filter */}
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="text-xs border border-slate-200 rounded-lg px-2.5 py-2 bg-white text-slate-700 focus:outline-none"
            >
              <option value="all">All Lifecycle States</option>
              <option value="In Use">In Use</option>
              <option value="Spare">Spare</option>
              <option value="In Repair">In Repair</option>
              <option value="Decommissioned">Decommissioned</option>
            </select>
          </div>
        </div>
      </div>

      {/* Device Table (Unique Item Code + Green/Orange Status) */}
      <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold uppercase tracking-wider">
                <th className="py-3 px-4">Item Code &amp; Status</th>
                <th className="py-3 px-4">Model &amp; Category</th>
                <th className="py-3 px-4">Plant &amp; Department</th>
                <th className="py-3 px-4">Lifecycle</th>
                <th className="py-3 px-4">Assigned Custody</th>
                <th className="py-3 px-4 text-center">Inspect &amp; Issue</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading || filteredAssets.length === 0 ? (
                <>
                  {isLoading ? (
                    [...Array(10)].map((_, i) => (
                      <SkeletonRow key={i} />
                    ))
                  ) : (
                    <tr>
                      <td colSpan={6} className="text-center py-12 text-slate-500">
                        No devices match the selected filters.
                      </td>
                    </tr>
                  )}
                </>
              ) : (
                paginatedAssets.map((asset) => {
                  const plant = plants.find((p) => p.id === asset.plantId);
                  const employee = employees.find((e) => e.id === asset.assignedEmployeeId || (asset.assignedTo && e.name === asset.assignedTo));

                  return (
                    <tr key={asset.id} className="hover:bg-slate-50/70 transition-colors">
                      {/* Device Unique Item Code + Online (Green) / Offline (Orange) Indicator */}
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <span className="px-2.5 py-1 rounded font-mono text-xs font-bold bg-slate-100 text-slate-900 border border-slate-200 shadow-2xs">
                            {asset.assetTag}
                          </span>

                          {/* Online (Green) and Offline (Orange) Colors Beside the Device */}
                          {asset.liveStatus === 'Online' ? (
                            <span
                              className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 shadow-xs"
                              title="Device Online — Active connection"
                            >
                              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                              Online
                            </span>
                          ) : asset.liveStatus === 'Offline' ? (
                            <span
                              className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-orange-50 text-orange-700 border border-orange-200 shadow-xs"
                              title="Device Offline — Missed check-in"
                            >
                              <span className="w-2 h-2 rounded-full bg-orange-500" />
                              Offline
                            </span>
                          ) : (
                            <span
                              className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 text-slate-500 border border-slate-200"
                              title="Standby — Unmonitored"
                            >
                              <span className="w-2 h-2 rounded-full bg-slate-400" />
                              Standby
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Model & Category */}
                      <td className="py-3.5 px-4 text-slate-800">
                        <div className="font-medium text-slate-900">{asset.model}</div>
                        <div className="text-[11px] text-slate-500">{asset.category}</div>
                      </td>

                      {/* Plant & Department */}
                      <td className="py-3.5 px-4 text-slate-700">
                        <div className="font-medium text-slate-900">{plant?.name || asset.plantId}</div>
                        <div className="text-[11px] text-slate-500">{asset.locationRoom}</div>
                      </td>

                      {/* Lifecycle Status */}
                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-[11px] font-semibold ${asset.status === 'In Use'
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                            : asset.status === 'Spare'
                              ? 'bg-sky-50 text-sky-800 border border-sky-200'
                              : asset.status === 'In Repair'
                                ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                : 'bg-slate-100 text-slate-600 border border-slate-200'
                            }`}
                        >
                          {asset.status}
                        </span>
                      </td>

                      {/* Assigned Employee Custody */}
                      <td className="py-3.5 px-4 text-slate-700">
                        {employee ? (
                          <div>
                            <div className="font-medium text-slate-900">{employee.name}</div>
                            <div className="text-[10px] text-slate-400 font-mono">
                              {employee.employeeNumber} · {employee.department}
                            </div>
                          </div>
                        ) : asset.assignedTo ? (
                          <div>
                            <div className="font-medium text-slate-900">{asset.assignedTo}</div>
                            <div className="text-[10px] text-slate-400 font-mono">
                              {asset.department || 'Operations'}
                            </div>
                          </div>
                        ) : (
                          <span className="text-slate-400 text-[11px]">Unassigned Pool</span>
                        )}
                      </td>

                      {/* Single Unified Actions Dropdown Menu (rendered via portal to avoid table clipping) */}
                      <td className="py-3.5 px-4 text-center">
                        <div className="relative inline-block text-left device-actions-dropdown">
                          <button
                            type="button"
                            onClick={(e) => {
                              if (openMenuAssetId === asset.id) {
                                setOpenMenuAssetId(null);
                                setMenuPosition(null);
                                return;
                              }
                              const rect = e.currentTarget.getBoundingClientRect();
                              const menuWidth = 224;
                              const estimatedHeight = 190;
                              const spaceBelow = window.innerHeight - rect.bottom;
                              const openUp = spaceBelow < estimatedHeight && rect.top > estimatedHeight;
                              const left = Math.max(8, Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 8));
                              const top = openUp ? rect.top - 6 : rect.bottom + 6;
                              setMenuPosition({ top, left, openUp });
                              setOpenMenuAssetId(asset.id);
                            }}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all cursor-pointer shadow-2xs ${openMenuAssetId === asset.id
                              ? 'bg-[#0c4228] text-white border-[#0c4228]'
                              : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-300'
                              }`}
                            aria-expanded={openMenuAssetId === asset.id}
                            title="Inspect & Issue Device Options"
                          >
                            <span>Actions</span>
                            <ChevronDown
                              className={`w-3.5 h-3.5 transition-transform duration-150 ${openMenuAssetId === asset.id ? 'rotate-180' : ''
                                }`}
                            />
                          </button>

                          {openMenuAssetId === asset.id && menuPosition && createPortal(
                            <div
                              style={{
                                position: 'fixed',
                                top: menuPosition.top,
                                left: menuPosition.left,
                                transform: menuPosition.openUp ? 'translateY(-100%)' : 'none',
                              }}
                              className="device-actions-portal w-56 rounded-xl bg-white shadow-2xl border border-slate-200 py-1.5 z-[90] text-left"
                            >
                              <div className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 border-b border-slate-100 mb-1">
                                {asset.assetTag} Options
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  setInspectAsset(asset);
                                  setOpenMenuAssetId(null);
                                  setMenuPosition(null);
                                }}
                                className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 transition-colors cursor-pointer text-left"
                              >
                                <Eye className="w-4 h-4 text-slate-500" />
                                <span>View</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setQrModalAsset(asset);
                                  setOpenMenuAssetId(null);
                                  setMenuPosition(null);
                                }}
                                className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 transition-colors cursor-pointer text-left"
                              >
                                <QrCode className="w-4 h-4 text-slate-500" />
                                <span>Print Device Label &amp; QR</span>
                              </button>
                              <div className="my-1 border-t border-slate-100" />
                              <button
                                type="button"
                                onClick={() => {
                                  setIssueModalAsset(asset);
                                  setOpenMenuAssetId(null);
                                  setMenuPosition(null);
                                }}
                                className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-semibold text-[#0c4228] hover:bg-emerald-50 transition-colors cursor-pointer text-left"
                              >
                                <UserCheck className="w-4 h-4 text-[#0c4228]" />
                                <span>Issue Device to Employee</span>
                              </button>
                              {currentRole === 'Admin' && onDeleteAsset && (
                                <>
                                  <div className="my-1 border-t border-slate-100" />
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setDeleteAssetError(null);
                                      setDeleteTargetAsset(asset);
                                      setOpenMenuAssetId(null);
                                      setMenuPosition(null);
                                    }}
                                    className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 transition-colors cursor-pointer text-left"
                                  >
                                    <Trash2 className="w-4 h-4 text-rose-600" />
                                    <span>Delete Device</span>
                                  </button>
                                </>
                              )}
                            </div>,
                            document.body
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
      </div>

      {/* Pagination Controls */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="text-slate-600">
            Page {currentPage} of {totalPages}
          </span>
          <div className="flex items-center gap-1">
            <button
              disabled={currentPage <= 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              className={`px-3 py-1 rounded border transition cursor-pointer ${currentPage <= 1 ? 'opacity-40 text-slate-400 border-slate-200' : 'border-slate-300 text-slate-700 bg-white hover:bg-slate-50'}`}
            >
              Previous
            </button>
            <button
              disabled={currentPage >= totalPages}
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              className={`px-3 py-1 rounded border transition cursor-pointer ${currentPage >= totalPages ? 'opacity-40 text-slate-400 border-slate-200' : 'border-slate-300 text-slate-700 bg-white hover:bg-slate-50'}`}
            >
              Next
            </button>
          </div>
        </div>
      )}

      {/* Device Detail & Specifications Modal */}
      {inspectAsset && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-xl border border-slate-200 max-w-2xl w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between border-b border-slate-100 pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-bold text-sm bg-slate-900 text-white px-2.5 py-0.5 rounded">
                    Device #{getDeviceNumber(inspectAsset, assets)}
                  </span>
                  <h3 className="text-base font-bold text-slate-900">{inspectAsset.model}</h3>

                  {/* Online / Offline Status Badge */}
                  {inspectAsset.liveStatus === 'Online' ? (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                      <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                      Online
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-orange-50 text-orange-700 border border-orange-200">
                      <span className="w-2 h-2 rounded-full bg-orange-500" />
                      Offline
                    </span>
                  )}
                </div>
                <div className="text-xs text-slate-600 font-mono mt-1 font-semibold">
                  Serial Number: <span className="text-slate-900">{inspectAsset.serialNumber}</span> · Category: {inspectAsset.category}
                </div>
              </div>
              <button
                onClick={() => setInspectAsset(null)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* General & Location Information */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
              <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                <span className="text-slate-400 block text-[10px] uppercase font-semibold">Plant & Department</span>
                <span className="font-semibold text-slate-800">{inspectAsset.plantId}</span>
                <span className="text-[11px] text-slate-500 block">{inspectAsset.locationRoom}</span>
              </div>
              <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                <span className="text-slate-400 block text-[10px] uppercase font-semibold">Book Value</span>
                <span className="font-mono font-bold text-slate-900">{formatPKR(inspectAsset.costPKR)}</span>
                <span className="text-[11px] text-slate-500 block">Warranty to {inspectAsset.warrantyEnd}</span>
              </div>
              <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                <span className="text-slate-400 block text-[10px] uppercase font-semibold">Lifecycle &amp; Holder</span>
                <span className="font-semibold text-slate-800">{inspectAsset.status}</span>
                <span className="text-[11px] text-emerald-700 font-semibold block">
                  Holder: {employees.find((e) => e.id === inspectAsset.assignedEmployeeId)?.name || inspectAsset.assignedTo || 'Unassigned Pool'}
                </span>
              </div>
            </div>

            {/* Technical Hardware Details */}
            <div className="pt-2">
              <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                <Server className="w-3.5 h-3.5 text-slate-600" />
                <span>Technical Specifications</span>
              </h4>

              <div className="bg-slate-900 rounded-lg p-3.5 text-slate-200 font-mono text-xs space-y-1.5">
                {inspectAsset.customSpecs.cpu && (
                  <div><span className="text-slate-400">Processor (CPU):</span> {inspectAsset.customSpecs.cpu}</div>
                )}
                {inspectAsset.customSpecs.ramGb && (
                  <div><span className="text-slate-400">RAM:</span> {inspectAsset.customSpecs.ramGb} GB</div>
                )}
                {inspectAsset.customSpecs.storageGb && (
                  <div><span className="text-slate-400">Storage:</span> {inspectAsset.customSpecs.storageGb} GB</div>
                )}
                {inspectAsset.customSpecs.os && (
                  <div><span className="text-slate-400">Operating System:</span> {inspectAsset.customSpecs.os}</div>
                )}
                {!inspectAsset.customSpecs.cpu &&
                  !inspectAsset.customSpecs.ramGb &&
                  !inspectAsset.customSpecs.storageGb &&
                  !inspectAsset.customSpecs.os && (
                    <div className="text-slate-400 italic">No processor/memory/storage specifications recorded.</div>
                  )}
              </div>
            </div>

            {/* Quick Testing Controls (Replaces separate monitoring screen cleanly) */}
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
              <span className="text-xs font-bold text-slate-800 block mb-2">Device Status Controls</span>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (onSimulateHeartbeat) onSimulateHeartbeat(inspectAsset.id);
                    setInspectAsset({ ...inspectAsset, liveStatus: 'Online' });
                  }}
                  className="px-3 py-1.5 text-xs font-semibold rounded bg-emerald-600 hover:bg-emerald-700 text-white flex items-center gap-1.5 cursor-pointer"
                >
                  <span className="w-2 h-2 rounded-full bg-white" />
                  Set Online (Green)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (onSimulateDisconnect) onSimulateDisconnect(inspectAsset.id);
                    setInspectAsset({ ...inspectAsset, liveStatus: 'Offline' });
                  }}
                  className="px-3 py-1.5 text-xs font-semibold rounded bg-orange-600 hover:bg-orange-700 text-white flex items-center gap-1.5 cursor-pointer"
                >
                  <span className="w-2 h-2 rounded-full bg-white" />
                  Set Offline (Orange)
                </button>
              </div>
            </div>

            {/* Lifecycle Status Modification */}
            <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-600 font-medium">Update Lifecycle:</span>
                <select
                  value={inspectAsset.status}
                  onChange={(e) => {
                    onUpdateAssetStatus(inspectAsset.id, e.target.value as AssetLifecycleStatus);
                    setInspectAsset({ ...inspectAsset, status: e.target.value as AssetLifecycleStatus });
                  }}
                  className="text-xs border border-slate-300 rounded px-2.5 py-1 font-medium bg-white"
                >
                  <option value="In Use">In Use</option>
                  <option value="Spare">Spare</option>
                  <option value="In Repair">In Repair</option>
                  <option value="Decommissioned">Decommissioned</option>
                  <option value="Scrapped">Scrapped</option>
                </select>
              </div>

              <button
                onClick={() => setInspectAsset(null)}
                className="px-4 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* QR Code Printable Label Modal */}
      {qrModalAsset && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-xl border border-slate-200 max-w-sm w-full p-5 space-y-4">
            <div className="flex items-start justify-between border-b border-slate-100 pb-2">
              <h3 className="text-sm font-bold text-slate-900">Device Hardware Label</h3>
              <button
                onClick={() => setQrModalAsset(null)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="p-4 border-2 border-dashed border-slate-300 rounded-lg bg-slate-50 text-center space-y-2">
              <span className="text-[10px] font-mono uppercase tracking-widest text-slate-500 block">
                FAUJI CEMENT CO. LTD. — IT INFRASTRUCTURE
              </span>

              {/* QR Code matrix in SVG */}
              <div className="mx-auto w-32 h-32 bg-white p-2 border border-slate-200 rounded shadow-sm flex items-center justify-center">
                <svg className="w-28 h-28" viewBox="0 0 100 100">
                  <rect x="0" y="0" width="100" height="100" fill="#ffffff" />
                  <rect x="10" y="10" width="25" height="25" fill="#0f172a" />
                  <rect x="15" y="15" width="15" height="15" fill="#ffffff" />
                  <rect x="18" y="18" width="9" height="9" fill="#0f172a" />

                  <rect x="65" y="10" width="25" height="25" fill="#0f172a" />
                  <rect x="70" y="15" width="15" height="15" fill="#ffffff" />
                  <rect x="73" y="18" width="9" height="9" fill="#0f172a" />

                  <rect x="10" y="65" width="25" height="25" fill="#0f172a" />
                  <rect x="15" y="70" width="15" height="15" fill="#ffffff" />
                  <rect x="18" y="73" width="9" height="9" fill="#0f172a" />

                  <rect x="45" y="15" width="8" height="8" fill="#0f172a" />
                  <rect x="42" y="42" width="16" height="16" fill="#0f172a" />
                  <rect x="65" y="45" width="6" height="12" fill="#0f172a" />
                  <rect x="45" y="65" width="10" height="8" fill="#0f172a" />
                  <rect x="70" y="70" width="12" height="12" fill="#0f172a" />
                </svg>
              </div>

              <div className="font-bold text-base text-slate-900 tracking-wide">
                Device #{getDeviceNumber(qrModalAsset, assets)}
              </div>
              <div className="font-mono font-semibold text-xs text-slate-800">
                SN: {qrModalAsset.serialNumber}
              </div>
              <p className="text-[11px] text-slate-600 line-clamp-1">{qrModalAsset.model}</p>
              <div className="text-[10px] text-slate-400 font-mono">
                Plant: {qrModalAsset.plantId} · Room: {qrModalAsset.locationRoom}
              </div>
            </div>

            <div className="pt-2 flex justify-end gap-2">
              <button
                onClick={() => setQrModalAsset(null)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 text-slate-700 text-xs font-medium hover:bg-slate-100 cursor-pointer"
              >
                Close
              </button>
              <button
                onClick={() => {
                  window.print();
                }}
                className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 cursor-pointer"
              >
                Print Label
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          Form F-03: Register Device Modal (Manual Entry + PO Mode)
          ========================================================================= */}
      <RegisterDeviceModal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        completedPOs={completedPOs}
        vendors={vendors}
        itemCategories={itemCategories}
        existingAssets={assets}
        auditLogs={auditLogs}
        onRegisterAsset={onAddAsset}
        onUpdateAsset={onUpdateAsset}
        onOpenCreateCategory={(editCode) => {
          setEditingCategoryCode(editCode);
          setIsCategoryModalOpen(true);
        }}
      />

      {/* =========================================================================
          Form F-02: Create Item Category Modal
          ========================================================================= */}
      <CreateItemCategoryModal
        isOpen={isCategoryModalOpen}
        onClose={() => {
          setIsCategoryModalOpen(false);
          setEditingCategoryCode(undefined);
        }}
        existingCategories={itemCategories}
        initialSelectedCode={editingCategoryCode}
        auditLogs={auditLogs}
        onSaveCategory={(cat, origCode) => {
          if (onSaveCategory) return onSaveCategory(cat, origCode);
        }}
      />

      {/* CSV Import Modal */}
      {isImportModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-xl border border-slate-200 max-w-md w-full p-5 space-y-4">
            <div className="flex items-start justify-between border-b border-slate-100 pb-2">
              <h3 className="text-sm font-bold text-slate-900">Import Device Inventory</h3>
              <button
                onClick={() => {
                  setIsImportModalOpen(false);
                  setImportFile(null);
                  setImportResult(null);
                  setImportError(null);
                }}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <p className="text-xs text-slate-600">
              Upload existing equipment CSV spreadsheets (columns: <span className="font-mono">Model, SerialNumber, AssetTag, Type, Brand, Location, Vendor, PurchaseCost, Status</span>).
            </p>

            <label className="block p-4 border-2 border-dashed border-slate-300 hover:border-[#0c4228] rounded-lg text-center bg-slate-50 cursor-pointer transition">
              <input
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={(e) => {
                  setImportFile(e.target.files?.[0] || null);
                  setImportError(null);
                  setImportResult(null);
                }}
              />
              <FileSpreadsheet className="w-8 h-8 mx-auto text-slate-400 mb-2" />
              <span className="text-xs text-slate-700 font-semibold block">
                {importFile ? `Selected: ${importFile.name}` : 'Click to upload .csv'}
              </span>
              <span className="text-[11px] text-slate-400 mt-1 block">Validates required columns, costs, and tags before saving</span>
            </label>

            {importError && (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-800 font-semibold">
                {importError}
              </div>
            )}

            {importResult && (
              <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900 space-y-1">
                <div className="font-semibold flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                  Imported {importResult.importedCount} of {importResult.totalRows} row(s)
                  {importResult.skippedCount > 0 ? ` (${importResult.skippedCount} skipped)` : ''}
                </div>
                {importResult.errors.slice(0, 3).map((er, i) => (
                  <p key={i} className="text-[11px] text-amber-800">
                    Row {er.row} ({er.field}): {er.message}
                  </p>
                ))}
              </div>
            )}

            <div className="pt-2 flex justify-end gap-2">
              <button
                onClick={() => {
                  setIsImportModalOpen(false);
                  setImportFile(null);
                  setImportResult(null);
                  setImportError(null);
                }}
                className="px-3 py-1.5 rounded-lg border border-slate-300 text-slate-700 text-xs font-medium hover:bg-slate-100 cursor-pointer"
              >
                Close
              </button>
              <button
                disabled={!importFile || isImporting}
                onClick={async () => {
                  if (!importFile) return;
                  setIsImporting(true);
                  setImportError(null);
                  try {
                    const res = await bulkImportAssetsApi(importFile);
                    setImportResult(res);
                    if (res.importedCount > 0 && onAssetsImported) {
                      await onAssetsImported();
                    }
                  } catch (err) {
                    setImportError(err instanceof Error ? err.message : 'Failed to import CSV file.');
                  } finally {
                    setIsImporting(false);
                  }
                }}
                className="px-3.5 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
              >
                {isImporting ? 'Importing...' : 'Confirm Ingestion'}
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        isOpen={deleteTargetAsset !== null}
        title="Delete Asset"
        message={
          deleteAssetError
            ? deleteAssetError
            : `Delete device "${deleteTargetAsset?.model}" (${deleteTargetAsset?.assetTag}) from the database?`
        }
        confirmLabel="Delete"
        dismissLabel="Cancel"
        variant="warning"
        isProcessing={isDeletingAsset}
        onConfirm={async () => {
          if (!deleteTargetAsset || !onDeleteAsset) return;
          setIsDeletingAsset(true);
          setDeleteAssetError(null);
          try {
            await onDeleteAsset(deleteTargetAsset.id);
            setDeleteTargetAsset(null);
          } catch (err) {
            setDeleteAssetError(err instanceof Error ? err.message : 'Failed to delete device.');
          } finally {
            setIsDeletingAsset(false);
          }
        }}
        onDismiss={() => {
          setDeleteTargetAsset(null);
          setDeleteAssetError(null);
        }}
      />

      {/* Form F-04B: Issue Device to Employee Modal */}
      <IssueDeviceModal
        isOpen={!!issueModalAsset}
        onClose={() => setIssueModalAsset(null)}
        asset={issueModalAsset}
        employees={employees}
        plants={plants}
        onIssue={async (assetId, empId, notes) => {
          await onAssignAsset(assetId, empId);
          setIssueModalAsset(null);
        }}
      />
    </div>
  );
};
