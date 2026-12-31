import React, { useState, useEffect, useRef, useMemo } from 'react';
import { FormModalWindow } from './FormModalWindow.tsx';
import { ConfirmDialog } from './ConfirmDialog.tsx';
import { EntityLookupModal } from './EntityLookupModal.tsx';
import { EntityAuditModal } from './EntityAuditModal.tsx';
import { CheckCircle2, Send, Search, FolderTree } from 'lucide-react';
import { validateField } from '../../utils/validation.ts';
import {
  WorkOrder,
  Asset,
  WorkOrderPriority,
  WorkOrderStatus,
  ItemCategory,
  Employee,
  Vendor,
  AuditLog,
  UserRole,
} from '../../types/inventory.ts';

interface CreateWorkOrderModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentRole?: UserRole;
  unapprovedOrders: WorkOrder[];
  assets: Asset[];
  itemCategories: ItemCategory[];
  employees?: Employee[];
  vendors?: Vendor[];
  auditLogs?: AuditLog[];
  onSaveWorkOrder: (
    order: Omit<WorkOrder, 'id' | 'workOrderNumber' | 'createdAt'> & { code?: string; status?: WorkOrderStatus }
  ) => Promise<void> | void;
  onOpenCreateCategory?: () => void;
}

const DEFAULT_TECHNICIANS = [
  'Muhammad Tariq',
  'Imran Ashraf',
  'Shahbaz Khan',
  'Zahid Mehmood',
  'Waqas Ahmed',
];

const DEFAULT_COMPANIES = [
  'Dell Technologies Pakistan',
  'Cisco Systems Commercial PK',
  'Schneider Electric / APC PK',
  'Hewlett Packard Enterprise',
  'Internal FCCL Maintenance',
];

const BUILTIN_CATEGORIES: ItemCategory[] = [
  { code: 'CAT-SRV', name: 'Server', description: 'Enterprise rack and tower compute servers' },
  { code: 'CAT-NET', name: 'Network Switch', description: 'Managed L2/L3 network switching hardware' },
  { code: 'CAT-WKS', name: 'Workstation PC', description: 'Desktop workstations' },
  { code: 'CAT-LPT', name: 'Industrial Laptop', description: 'Field and ruggedized laptops' },
  { code: 'CAT-RCK', name: 'Rack Cabinet', description: 'Datacenter enclosures' },
  { code: 'CAT-UPS', name: 'UPS System', description: 'Power backup units' },
  { code: 'CAT-SAN', name: 'SAN Storage', description: 'Storage arrays' },
  { code: 'CAT-RTR', name: 'Core Router', description: 'Core routing infrastructure' },
];

export const CreateWorkOrderModal: React.FC<CreateWorkOrderModalProps> = ({
  isOpen,
  onClose,
  currentRole = 'Admin',
  unapprovedOrders,
  assets,
  itemCategories,
  employees = [],
  vendors = [],
  auditLogs = [],
  onSaveWorkOrder,
  onOpenCreateCategory,
}) => {
  const [selectedOrderCode, setSelectedOrderCode] = useState<string>('');
  const [title, setTitle] = useState('');
  const [priority, setPriority] = useState<WorkOrderPriority>('Medium');
  const [selectedCategory, setSelectedCategory] = useState<string>('');
  const [targetDeviceId, setTargetDeviceId] = useState<string>('');
  const [technician, setTechnician] = useState('Muhammad Tariq');
  const [companyName, setCompanyName] = useState('Dell Technologies Pakistan');
  const [instructions, setInstructions] = useState('');
  const [hardwareChanges, setHardwareChanges] = useState<{ component: string; oldValue: string; newValue: string }[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isEditMode, setIsEditMode] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Lookup & Audit Modals
  const [isWOLookupOpen, setIsWOLookupOpen] = useState(false);
  const [isCategoryLookupOpen, setIsCategoryLookupOpen] = useState(false);
  const [isDeviceLookupOpen, setIsDeviceLookupOpen] = useState(false);
  const [isAuditOpen, setIsAuditOpen] = useState(false);
  const [auditTargetCode, setAuditTargetCode] = useState('');

  // Confirmations: 'authorize' | 'route' | 'cancel' | null
  const [confirmAction, setConfirmAction] = useState<'authorize' | 'route' | 'cancel' | null>(null);

  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    };
  }, []);

  const technicianOptions = useMemo(() => {
    const set = new Set<string>(DEFAULT_TECHNICIANS);
    employees.forEach((e) => {
      if (e.name?.trim()) set.add(e.name.trim());
    });
    return Array.from(set);
  }, [employees]);

  const companyOptions = useMemo(() => {
    const set = new Set<string>(DEFAULT_COMPANIES);
    vendors.forEach((v) => {
      if (v.name?.trim()) set.add(v.name.trim());
    });
    return Array.from(set);
  }, [vendors]);

  const allCategories = useMemo(() => {
    const map = new Map<string, ItemCategory>();
    BUILTIN_CATEGORIES.forEach((c) => map.set(c.name.toLowerCase(), c));
    itemCategories.forEach((c) => map.set(c.name.toLowerCase(), c));
    return Array.from(map.values());
  }, [itemCategories]);

  useEffect(() => {
    if (!selectedOrderCode) {
      setIsEditMode(false);
      return;
    }
    const order = unapprovedOrders.find(
      (o) => o.workOrderNumber === selectedOrderCode || o.id === selectedOrderCode
    );
    if (order) {
      setTitle(order.title);
      setPriority(order.priority);
      const asset = assets.find((a) => a.id === order.assetId || a.assetTag === order.assetTag);
      if (asset) {
        setSelectedCategory(asset.category);
        setTargetDeviceId(asset.id);
      }
      setTechnician(order.technicianName || 'Muhammad Tariq');
      const extractedCompany = order.notes?.includes('Company:')
        ? order.notes.split('Company:')[1].split('.')[0].trim()
        : 'Dell Technologies Pakistan';
      setCompanyName(extractedCompany || 'Dell Technologies Pakistan');
      setInstructions(order.workPerformed || order.notes || '');
      // Parse plannedChangesJson if present
      if (order.plannedChangesJson) {
        try {
          setHardwareChanges(JSON.parse(order.plannedChangesJson));
        } catch (e) {
          console.error('Failed to parse plannedChangesJson', e);
        }
      } else {
        setHardwareChanges([]);
      }
      setIsEditMode(true);
    }
  }, [selectedOrderCode, unapprovedOrders, assets]);

  const handleCategoryChange = (cat: string) => {
    setSelectedCategory(cat);
    setTargetDeviceId('');
  };

  const filteredAssets = selectedCategory
    ? assets.filter((a) => a.category === selectedCategory)
    : [];

  const handleClear = () => {
    setSelectedOrderCode('');
    setTitle('');
    setPriority('Medium');
    setSelectedCategory('');
    setTargetDeviceId('');
    setTechnician('Muhammad Tariq');
    setCompanyName('Dell Technologies Pakistan');
    setInstructions('');
    setHardwareChanges([]);
    setErrors({});
    setSubmitError(null);
    setSuccessMessage(null);
    setIsEditMode(false);
  };

  const validate = () => {
    const errs: Record<string, string> = {};
    const tErr = validateField(title, { required: true });
    if (tErr) errs.title = tErr;

    const iErr = validateField(instructions, { required: true });
    if (iErr) errs.instructions = iErr;

    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleRequestSubmit = (authorizeImmediate: boolean) => {
    setSubmitError(null);
    if (!validate()) return;
    setConfirmAction(authorizeImmediate ? 'authorize' : 'route');
  };

  const executeConfirmedAction = async () => {
    const action = confirmAction;
    setConfirmAction(null);
    if (!action) return;

    if (action === 'cancel') {
      handleClear();
      onClose();
      return;
    }

    const authorizeImmediate = action === 'authorize';
    setIsSubmitting(true);
    setSubmitError(null);

    try {
      const selectedAsset = assets.find((a) => a.id === targetDeviceId);
      const newStatus: WorkOrderStatus = authorizeImmediate ? 'Approved' : 'New';

      await onSaveWorkOrder({
        code: isEditMode ? selectedOrderCode : undefined,
        title: title.trim(),
        priority,
        assetId: selectedAsset?.id,
        assetTag: selectedAsset?.assetTag || 'Unspecified Asset',
        technicianName: technician,
        plantId: selectedAsset?.plantId || 'plant-1',
        locationRoom: selectedAsset?.locationRoom || 'Plant Facility',
        status: newStatus,
        workPerformed: instructions.trim(),
        plannedChangesJson: JSON.stringify(hardwareChanges),
        notes: `Company: ${companyName}. Instructions: ${instructions.trim()}`,
      });

      setSuccessMessage(
        authorizeImmediate
          ? 'Work order authorized and saved successfully!'
          : 'Work order routed to Admin Dashboard successfully!'
      );
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
      closeTimerRef.current = setTimeout(() => {
        handleClear();
        onClose();
      }, 900);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Failed to save work order.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const confirmDialogConfig = useMemo(() => {
    if (confirmAction === 'authorize') {
      let changes;
      try {
        changes = JSON.parse(JSON.stringify(hardwareChanges));
      } catch { changes = []; }

      const changesList = changes.length > 0
        ? `\n\nProposed Hardware Changes:\n${changes.map((c: any) => `- ${c.component}: ${c.oldValue} -> ${c.newValue}`).join('\n')}`
        : '';

      return {
        title: 'Confirm Authorization',
        message: `Are you sure you want to authorize and approve this work order?${changesList}`,
        variant: 'default' as const,
      };
    }
    if (confirmAction === 'route') {
      return {
        title: 'Confirm Save & Route',
        message: 'Are you sure you want to save and route this work order to the Admin Dashboard?',
        variant: 'default' as const,
      };
    }
    return {
      title: 'Confirm Cancel',
      message: 'Are you sure you want to cancel or exit?',
      variant: 'warning' as const,
    };
  }, [confirmAction]);

  return (
    <>
      <FormModalWindow
        isOpen={isOpen}
        onClose={onClose}
        onRequestCancel={() => setConfirmAction('cancel')}
        title="Create Work Order"
        badgeText={isEditMode ? 'Editing · Not approved yet' : 'New work order'}
        badgeType={isEditMode ? 'amber' : 'green'}
        maxWidthClass="max-w-3xl"
        isSubmitting={isSubmitting}
        topRightControl={
          <div className="flex items-center gap-2">
            <label className="text-xs text-slate-500 font-medium whitespace-nowrap">Works Order</label>
            <select
              value={selectedOrderCode}
              onChange={(e) => setSelectedOrderCode(e.target.value)}
              className="text-xs border border-slate-300 rounded-lg px-2.5 py-1 bg-white text-slate-700 focus:outline-none focus:border-[#0c4228]"
            >
              <option value="">Select pending work order...</option>
              {unapprovedOrders.map((wo) => (
                <option key={wo.id} value={wo.workOrderNumber}>
                  {wo.workOrderNumber} — {wo.title.slice(0, 28)}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setIsWOLookupOpen(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold transition cursor-pointer"
              title="Browse Pending Work Orders"
            >
              <Search className="w-3.5 h-3.5 text-[#0c4228]" />
              <span>Pending</span>
            </button>
          </div>
        }
        onAddNew={handleClear}
        addNewLabel="+ Create New"
        onViewAudit={() => {
          setAuditTargetCode(selectedOrderCode);
          setIsAuditOpen(true);
        }}
        canViewAudit={isEditMode}
        secondaryActionLabel={currentRole && currentRole === 'Admin' ? 'Route to Admin Dashboard' : undefined}
        secondaryActionIcon={currentRole === 'Admin' ? <Send className="w-3.5 h-3.5" /> : undefined}
        onSecondaryAction={currentRole === 'Admin' ? () => handleRequestSubmit(false) : undefined}
        primaryActionLabel={
          isSubmitting
            ? 'Saving...'
            : currentRole === 'Admin'
              ? 'Authorize Order'
              : 'Save & Route to Admin Dashboard'
        }
        primaryActionIcon={currentRole === 'Admin' ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Send className="w-3.5 h-3.5" />}
        onPrimaryAction={() => handleRequestSubmit(currentRole === 'Admin')}
      >
        {submitError && (
          <div className="p-3 bg-red-50 border border-red-300 text-red-800 text-xs font-semibold rounded-lg">
            {submitError}
          </div>
        )}

        {successMessage && (
          <div className="p-3 bg-emerald-50 border border-emerald-300 text-emerald-800 text-xs font-semibold rounded-lg">
            {successMessage}
          </div>
        )}

        {/* Row 1: Work Order Title & Priority */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Work Order Title <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Server RAM upgrade for analytics VM"
              className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-800 placeholder-slate-400 focus:outline-none focus:border-[#0c4228]"
            />
            {errors.title && <p className="text-[11px] text-red-600 mt-0.5">{errors.title}</p>}
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Priority</label>
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as WorkOrderPriority)}
              className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-800 bg-white focus:outline-none focus:border-[#0c4228]"
            >
              <option value="Low">Low</option>
              <option value="Medium">Medium</option>
              <option value="High">High</option>
              <option value="Critical">Critical</option>
            </select>
          </div>
        </div>

        {/* Row 2: Item Category & Target Device */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <div className="flex justify-between items-center mb-1">
              <label className="text-xs font-bold text-slate-700">Item Category</label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsCategoryLookupOpen(true)}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 hover:text-[#0c4228] cursor-pointer"
                >
                  <FolderTree className="w-3 h-3" />
                  <span>Browse</span>
                </button>
                {onOpenCreateCategory && (
                  <button
                    type="button"
                    onClick={onOpenCreateCategory}
                    className="text-[11px] font-bold text-[#0c4228] hover:underline cursor-pointer"
                  >
                    + Add New Category
                  </button>
                )}
              </div>
            </div>
            <select
              value={selectedCategory}
              onChange={(e) => handleCategoryChange(e.target.value)}
              className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-800 bg-white focus:outline-none focus:border-[#0c4228]"
            >
              <option value="">Select category...</option>
              {allCategories.map((c) => (
                <option key={c.code} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Target Device</label>
            <button
              type="button"
              onClick={() => setIsDeviceLookupOpen(true)}
              className="w-full flex items-center justify-between text-xs border border-slate-300 rounded-lg px-3 py-2 text-left bg-white hover:border-[#0c4228] transition cursor-pointer"
            >
              <span className={targetDeviceId ? 'text-slate-900 font-semibold truncate' : 'text-slate-400'}>
                {(() => {
                  const chosen = assets.find((a) => a.id === targetDeviceId);
                  if (!chosen) return selectedCategory ? `Select ${selectedCategory} device...` : 'Click to choose target device...';
                  return `${chosen.model || chosen.assetTag} — ${chosen.category} (${chosen.serialNumber || chosen.assetTag})`;
                })()}
              </span>
              <Search className="w-3.5 h-3.5 text-[#0c4228] shrink-0 ml-2" />
            </button>
          </div>
        </div>

        {/* Row 3: Technician & Company Name Dropdowns */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Technician</label>
            <select
              value={technician}
              onChange={(e) => setTechnician(e.target.value)}
              className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-800 bg-white focus:outline-none focus:border-[#0c4228]"
            >
              {technicianOptions.map((tech) => (
                <option key={tech} value={tech}>
                  {tech}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Company Name</label>
            <select
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-800 bg-white focus:outline-none focus:border-[#0c4228]"
            >
              {companyOptions.map((comp) => (
                <option key={comp} value={comp}>
                  {comp}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Row 4: Maintenance Instructions */}
        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">
            Maintenance Instructions <span className="text-red-500">*</span>
          </label>
          <textarea
            rows={4}
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
            placeholder="Describe exactly what the technician must do, the tools or parts needed and any safety steps..."
            className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-800 placeholder-slate-400 focus:outline-none focus:border-[#0c4228] resize-none"
          />
          {errors.instructions && <p className="text-[11px] text-red-600 mt-0.5">{errors.instructions}</p>}
        </div>

        {/* Row 5: Hardware Changes */}
        <div>
          <label className="block text-xs font-bold text-slate-700 mb-2">Planned Hardware Changes</label>
          {hardwareChanges.map((change, idx) => (
            <div key={idx} className="grid grid-cols-3 gap-2 mb-2">
              <input
                type="text"
                placeholder="Component (e.g. RAM)"
                value={change.component}
                onChange={(e) => {
                  const newChanges = [...hardwareChanges];
                  newChanges[idx].component = e.target.value;
                  setHardwareChanges(newChanges);
                }}
                className="text-xs border border-slate-300 rounded-lg px-2 py-1.5"
              />
              <input
                type="text"
                placeholder="Old Value"
                value={change.oldValue}
                onChange={(e) => {
                  const newChanges = [...hardwareChanges];
                  newChanges[idx].oldValue = e.target.value;
                  setHardwareChanges(newChanges);
                }}
                className="text-xs border border-slate-300 rounded-lg px-2 py-1.5"
              />
              <div className="flex gap-1">
                <input
                  type="text"
                  placeholder="New Value"
                  value={change.newValue}
                  onChange={(e) => {
                    const newChanges = [...hardwareChanges];
                    newChanges[idx].newValue = e.target.value;
                    setHardwareChanges(newChanges);
                  }}
                  className="flex-grow text-xs border border-slate-300 rounded-lg px-2 py-1.5"
                />
                <button
                  type="button"
                  onClick={() => setHardwareChanges(hardwareChanges.filter((_, i) => i !== idx))}
                  className="text-red-600 font-bold"
                >
                  ×
                </button>
              </div>
            </div>
          ))}
          <button
            type="button"
            onClick={() => setHardwareChanges([...hardwareChanges, { component: '', oldValue: '', newValue: '' }])}
            className="text-xs font-bold text-[#0c4228] hover:underline"
          >
            + Add Hardware Change
          </button>
        </div>
      </FormModalWindow>

      {/* Pending Work Orders Lookup Modal */}
      <EntityLookupModal
        isOpen={isWOLookupOpen}
        onClose={() => setIsWOLookupOpen(false)}
        title="Pending Work Orders"
        subtitle="Select a pending work order to edit, authorize, or inspect its Audit Trail"
        items={unapprovedOrders}
        getKey={(wo) => wo.id}
        getSearchText={(wo) =>
          `${wo.workOrderNumber} ${wo.title} ${wo.priority} ${wo.technicianName || ''} ${wo.assetTag || ''} ${wo.status}`
        }
        searchPlaceholder="Search work orders by number, title, technician, or asset..."
        selectLabel="Select & Edit"
        onSelect={(wo) => setSelectedOrderCode(wo.workOrderNumber)}
        onEdit={(wo) => setSelectedOrderCode(wo.workOrderNumber)}
        onViewAudit={(wo) => {
          setAuditTargetCode(wo.workOrderNumber || wo.id);
          setIsAuditOpen(true);
        }}
        onCreateNew={handleClear}
        createNewLabel="New Work Order"
        columns={[
          {
            key: 'woNo',
            header: 'Order #',
            render: (wo) => <span className="font-mono font-bold text-[#0c4228]">{wo.workOrderNumber}</span>,
          },
          {
            key: 'title',
            header: 'Title',
            render: (wo) => (
              <div>
                <div className="font-semibold text-slate-900">{wo.title}</div>
                <div className="text-[11px] text-slate-500">{wo.assetTag || 'General'}</div>
              </div>
            ),
          },
          {
            key: 'tech',
            header: 'Technician',
            render: (wo) => <span>{wo.technicianName || 'Unassigned'}</span>,
          },
          {
            key: 'status',
            header: 'Status',
            render: (wo) => (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                {wo.status}
              </span>
            ),
          },
        ]}
      />

      {/* Category Picker Modal */}
      <EntityLookupModal
        isOpen={isCategoryLookupOpen}
        onClose={() => setIsCategoryLookupOpen(false)}
        title="Select Item Category"
        subtitle="Choose an item category for this work order"
        items={allCategories}
        getKey={(c) => c.code}
        getSearchText={(c) => `${c.code} ${c.name} ${c.description}`}
        searchPlaceholder="Search categories by code, name, or description..."
        selectLabel="Select Category"
        onSelect={(cat) => handleCategoryChange(cat.name)}
        columns={[
          {
            key: 'code',
            header: 'Code',
            render: (c) => <span className="font-mono font-bold text-[#0c4228]">{c.code}</span>,
          },
          {
            key: 'name',
            header: 'Category Name',
            render: (c) => <span className="font-semibold text-slate-900">{c.name}</span>,
          },
          {
            key: 'desc',
            header: 'Description',
            render: (c) => <span className="text-slate-600">{c.description}</span>,
          },
        ]}
      />

      {/* Target Device Lookup Modal (filterable by category) */}
      <EntityLookupModal<Asset>
        isOpen={isDeviceLookupOpen}
        onClose={() => setIsDeviceLookupOpen(false)}
        title={selectedCategory ? `Select Target Device — ${selectedCategory}` : 'Select Target Device'}
        items={selectedCategory ? filteredAssets : assets}
        getKey={(a) => a.id}
        getSearchText={(a) => `${a.category || ''} ${a.model || ''} ${a.serialNumber || ''} ${a.assetTag || ''} ${a.locationRoom || ''}`}
        searchPlaceholder="Search by category, model, serial number, or asset tag..."
        selectLabel="Select Device"
        columns={[
          { key: 'category', header: 'Category', render: (a) => <span className="font-semibold text-[#0c4228]">{a.category}</span> },
          { key: 'model', header: 'Model / Name', render: (a) => a.model || a.assetTag },
          { key: 'tag', header: 'Asset Tag', render: (a) => <span className="font-mono text-xs">{a.assetTag}</span> },
          { key: 'sn', header: 'Serial Number', render: (a) => <span className="font-mono text-xs">{a.serialNumber || '—'}</span> },
          { key: 'loc', header: 'Location', render: (a) => a.locationRoom || '—' },
        ]}
        onSelect={(a) => {
          setSelectedCategory(a.category);
          setTargetDeviceId(a.id);
          setIsDeviceLookupOpen(false);
        }}
      />

      {/* Work Order Audit Trail Modal */}
      <EntityAuditModal
        isOpen={isAuditOpen}
        onClose={() => setIsAuditOpen(false)}
        title="Work Order Audit Trail"
        entityId={auditTargetCode}
        entityType="WorkOrder"
        localLogs={auditLogs}
      />

      {/* Action Confirmation Dialog */}
      <ConfirmDialog
        isOpen={confirmAction !== null}
        title={confirmDialogConfig.title}
        message={confirmDialogConfig.message}
        confirmLabel="Yes"
        dismissLabel="Dismiss"
        variant={confirmDialogConfig.variant}
        isProcessing={isSubmitting}
        onConfirm={executeConfirmedAction}
        onDismiss={() => setConfirmAction(null)}
      />
    </>
  );
};
