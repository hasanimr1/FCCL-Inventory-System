import React, { useState, useEffect, useRef } from 'react';
import { FormModalWindow } from './FormModalWindow.tsx';
import { EntityLookupModal } from './EntityLookupModal.tsx';
import { EntityAuditModal } from './EntityAuditModal.tsx';
import { ConfirmDialog } from './ConfirmDialog.tsx';
import { Plus, Trash2, Send, Save, Search } from 'lucide-react';
import { validateField } from '../../utils/validation.ts';
import {
  PlantId,
  AssetCategory,
  PurchaseRequest,
  PurchaseOrder,
  Vendor,
  UserRole,
  PRPriority,
  TechSpecsInput,
  AuditLog,
} from '../../types/inventory.ts';

export interface RequisitionItemRow {
  id: string;
  category: AssetCategory;
  description: string;
  qty: number;
  unitPrice: number;
  techSpecs?: TechSpecsInput;
}

const CATEGORIES_WITH_TECH_SPECS: AssetCategory[] = [
  'Workstation PC',
  'Industrial Laptop',
  'Server',
];

interface CreatePurchaseRequestModalProps {
  isOpen: boolean;
  onClose: () => void;
  pendingPOs: PurchaseOrder[];
  vendors: Vendor[];
  currentRole: UserRole;
  currentUserName: string;
  onSubmitPR: (pr: PurchaseRequest) => Promise<void> | void;
  onUpdatePendingPO?: (po: PurchaseOrder) => Promise<void> | void;
  auditLogs?: AuditLog[];
  initialSupplierName?: string;
  initialTitle?: string;
  initialPlantId?: PlantId;
  initialJustification?: string;
  initialItems?: RequisitionItemRow[];
}

export const CreatePurchaseRequestModal: React.FC<CreatePurchaseRequestModalProps> = ({
  isOpen,
  onClose,
  pendingPOs,
  vendors,
  currentRole,
  currentUserName,
  onSubmitPR,
  onUpdatePendingPO,
  auditLogs = [],
  initialSupplierName,
  initialTitle,
  initialPlantId,
  initialJustification,
  initialItems,
}) => {
  const [selectedPoId, setSelectedPoId] = useState<string>('');
  const [requestTitle, setRequestTitle] = useState('');
  const [department, setDepartment] = useState('Plant IT Operations');
  const [plantSite, setPlantSite] = useState<PlantId>('plant-1');
  const [priority, setPriority] = useState<PRPriority>('Medium');
  const [preferredSupplier, setPreferredSupplier] = useState('');
  const [justification, setJustification] = useState('');
  const [items, setItems] = useState<RequisitionItemRow[]>([
    {
      id: 'row-1',
      category: 'Server',
      description: '',
      qty: 1,
      unitPrice: 0,
    },
  ]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isLocked, setIsLocked] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [isPOLookupOpen, setIsPOLookupOpen] = useState(false);
  const [isAuditOpen, setIsAuditOpen] = useState(false);
  const [auditTargetId, setAuditTargetId] = useState('');
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [isCancelConfirmOpen, setIsCancelConfirmOpen] = useState(false);

  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    };
  }, []);

  const isEditingPO = !!selectedPoId;

  useEffect(() => {
    if (isOpen && !selectedPoId) {
      if (initialSupplierName !== undefined) setPreferredSupplier(initialSupplierName);
      if (initialTitle !== undefined) setRequestTitle(initialTitle);
      if (initialPlantId !== undefined) setPlantSite(initialPlantId);
      if (initialJustification !== undefined) setJustification(initialJustification);
      if (initialItems && initialItems.length > 0) setItems(initialItems);
    }
  }, [isOpen, initialSupplierName, initialTitle, initialPlantId, initialJustification, initialItems, selectedPoId]);

  useEffect(() => {
    if (selectedPoId) {
      const po = pendingPOs.find((p) => p.id === selectedPoId);
      if (po) {
        setRequestTitle(`Procurement Order: ${po.orderNo}`);
        setPlantSite(po.plantId);
        setPreferredSupplier(po.vendorName);
        setJustification(po.notes || 'Order placed for equipment maintenance and expansion.');
        setItems(
          po.items.map((item, idx) => ({
            id: `row-${idx}-${item.itemNo || idx}`,
            category: item.category,
            description: item.description,
            qty: item.qty,
            unitPrice: item.price,
          }))
        );
        setIsLocked(false);
      }
    }
  }, [selectedPoId, pendingPOs]);

  const totalCost = items.reduce((sum, item) => sum + (Number(item.qty) || 0) * (Number(item.unitPrice) || 0), 0);

  const handleAddItem = () => {
    if (isLocked) return;
    setItems((prev) => [
      ...prev,
      {
        id: `row-${Date.now()}-${prev.length}`,
        category: 'Server',
        description: '',
        qty: 1,
        unitPrice: 0,
      },
    ]);
  };

  const handleRemoveItem = (id: string) => {
    if (isLocked) return;
    if (items.length <= 1) {
      setSubmitError('At least one line item is required.');
      return;
    }
    setSubmitError(null);
    setItems((prev) => prev.filter((item) => item.id !== id));
  };

  const handleUpdateItem = (id: string, field: keyof RequisitionItemRow, val: unknown) => {
    if (isLocked) return;
    setItems((prev) => prev.map((item) => (item.id === id ? { ...item, [field]: val } : item)));
  };

  const handleReset = () => {
    setSelectedPoId('');
    setRequestTitle('');
    setDepartment('Plant IT Operations');
    setPlantSite('plant-1');
    setPriority('Medium');
    setPreferredSupplier('');
    setJustification('');
    setItems([
      {
        id: `row-${Date.now()}`,
        category: 'Server',
        description: '',
        qty: 1,
        unitPrice: 0,
      },
    ]);
    setErrors({});
    setSubmitError(null);
    setSuccessMessage(null);
    setIsLocked(false);
  };

  const validate = () => {
    const errs: Record<string, string> = {};
    const tErr = validateField(requestTitle, { required: true });
    if (tErr) errs.requestTitle = tErr;

    const dErr = validateField(department, { required: true });
    if (dErr) errs.department = dErr;

    const jErr = validateField(justification, { required: true });
    if (jErr) errs.justification = jErr;

    if (items.length === 0) {
      errs.items = 'At least one line item is required.';
    } else {
      items.forEach((it, idx) => {
        const idErr = validateField(it.description, { required: true });
        if (idErr) errs[`item_desc_${idx}`] = idErr;

        if (it.qty <= 0) {
          errs[`item_qty_${idx}`] = 'Quantity must be 1 or more.';
        }
        if (it.unitPrice < 0) {
          errs[`item_price_${idx}`] = 'Unit price cannot be negative.';
        }
      });
    }
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleRequestSubmit = () => {
    setSubmitError(null);
    if (!validate()) return;
    setIsConfirmOpen(true);
  };

  const executeConfirmedSubmit = async () => {
    setIsConfirmOpen(false);
    setIsSubmitting(true);
    setSubmitError(null);

    try {
      if (isEditingPO) {
        const existingPO = pendingPOs.find((p) => p.id === selectedPoId);
        if (existingPO && onUpdatePendingPO) {
          const updatedPO: PurchaseOrder = {
            ...existingPO,
            plantId: plantSite,
            vendorName: preferredSupplier || existingPO.vendorName,
            notes: justification.trim(),
            totalPKR: totalCost,
            subtotalPKR: totalCost,
            items: items.map((it, idx) => ({
              itemNo: idx + 1,
              description: it.description,
              category: it.category,
              qty: it.qty,
              price: it.unitPrice,
              discount: 0,
              total: it.qty * it.unitPrice,
              suggestedModel: it.description,
            })),
          };
          await onUpdatePendingPO(updatedPO);
          setSuccessMessage(`Purchase Order ${existingPO.orderNo} changes saved successfully!`);
        }
      } else {
        const prNumber = `PR-HTR-2026-${Math.floor(100 + Math.random() * 900)}`;
        const newPR: PurchaseRequest = {
          id: `pr-${Date.now()}`,
          prNumber,
          title: requestTitle.trim(),
          department,
          plantId: plantSite,
          requestedBy: currentUserName,
          requesterRole: currentRole,
          priority,
          justification: justification.trim(),
          requestedDate: new Date().toISOString().split('T')[0],
          items: items.map((it) => ({
            id: it.id,
            description: it.description,
            category: it.category,
            quantity: it.qty,
            estimatedUnitPricePKR: it.unitPrice,
            estimatedTotalPKR: it.qty * it.unitPrice,
            suggestedModel: it.description,
            techSpecs: CATEGORIES_WITH_TECH_SPECS.includes(it.category) ? it.techSpecs : undefined,
          })),
          totalEstimatedCostPKR: totalCost,
          status: 'Pending Approval',
        };

        setIsLocked(true);
        await onSubmitPR(newPR);
        setSuccessMessage(`Request ${prNumber} successfully routed to Admin Dashboard for approval!`);
      }

      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
      closeTimerRef.current = setTimeout(() => {
        handleReset();
        onClose();
      }, 900);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Failed to save purchase request/order.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const selectedPO = pendingPOs.find((p) => p.id === selectedPoId);

  return (
    <>
      <FormModalWindow
        isOpen={isOpen}
        onClose={onClose}
        onRequestCancel={() => setIsCancelConfirmOpen(true)}
        title="Create Purchase Request"
        badgeText={isEditingPO ? 'Editing pending PO' : 'New request'}
        badgeType={isEditingPO ? 'amber' : 'green'}
        maxWidthClass="max-w-4xl"
        isSubmitting={isSubmitting}
        topRightControl={
          currentRole === 'Admin' ? (
          <div className="flex items-center gap-2">
            <label className="text-xs text-slate-500 font-medium whitespace-nowrap">PO No#</label>
            <select
              value={selectedPoId}
              onChange={(e) => setSelectedPoId(e.target.value)}
              className="text-xs border border-slate-300 rounded-lg px-2.5 py-1 bg-white text-slate-700 focus:outline-none focus:border-[#0c4228]"
            >
              <option value="">Select a pending PO No#...</option>
              {pendingPOs.map((po) => (
                <option key={po.id} value={po.id}>
                  {po.orderNo} ({po.vendorName})
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setIsPOLookupOpen(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold transition cursor-pointer"
              title="Browse Pending Purchase Orders"
            >
              <Search className="w-3.5 h-3.5 text-[#0c4228]" />
              <span>Pending POs</span>
            </button>
          </div>
          ) : undefined
        }
        onAddNew={handleReset}
        addNewLabel="+ Add New"
        onEdit={() => setIsLocked(false)}
        canEdit={(isEditingPO || isLocked) && isLocked}
        onViewAudit={() => {
          setAuditTargetId(selectedPO?.orderNo || selectedPoId);
          setIsAuditOpen(true);
        }}
        canViewAudit={isEditingPO}
        primaryActionLabel={
          isSubmitting
            ? 'Saving...'
            : isEditingPO
              ? 'Save PO Changes'
              : 'Route to Admin Dashboard'
        }
        onPrimaryAction={handleRequestSubmit}
        primaryActionIcon={isEditingPO ? <Save className="w-3.5 h-3.5" /> : <Send className="w-3.5 h-3.5" />}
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

        {/* Request Title */}
        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">
            Request Title <span className="text-red-500">*</span>
          </label>
          <input
            type="text"
            value={requestTitle}
            onChange={(e) => setRequestTitle(e.target.value)}
            disabled={isLocked}
            placeholder="e.g. Edge Server telemetry upgrade for CCR"
            className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-800 placeholder-slate-400 focus:outline-none focus:border-[#0c4228] disabled:bg-slate-100"
          />
          {errors.requestTitle && <p className="text-[11px] text-red-600 mt-1">{errors.requestTitle}</p>}
        </div>

        {/* Row: Department, Plant Site, Priority */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Department</label>
            <input
              type="text"
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              disabled={isLocked}
              className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-800 focus:outline-none focus:border-[#0c4228] disabled:bg-slate-100"
            />
            {errors.department && <p className="text-[11px] text-red-600 mt-1">{errors.department}</p>}
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Plant Site</label>
            <select
              value={plantSite}
              onChange={(e) => setPlantSite(e.target.value as PlantId)}
              disabled={isLocked}
              className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-800 focus:outline-none focus:border-[#0c4228] disabled:bg-slate-100"
            >
              <option value="plant-1">Plant 1 — Hattar</option>
              <option value="plant-2">Plant 2 — Wah</option>
              <option value="plant-3">Plant 3 — Dera Ghazi Khan</option>
              <option value="plant-4">Plant 4 — Nizampur</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Priority</label>
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as PRPriority)}
              disabled={isLocked}
              className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-800 focus:outline-none focus:border-[#0c4228] disabled:bg-slate-100"
            >
              <option value="Low">Low</option>
              <option value="Medium">Medium</option>
              <option value="High">High</option>
              <option value="Critical">Critical</option>
            </select>
          </div>
        </div>

        {/* Preferred Supplier */}
        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">Preferred Supplier</label>
          <select
            value={preferredSupplier}
            onChange={(e) => setPreferredSupplier(e.target.value)}
            disabled={isLocked}
            className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-800 focus:outline-none focus:border-[#0c4228] disabled:bg-slate-100"
          >
            <option value="">Select supplier</option>
            {vendors.map((v) => (
              <option key={v.id} value={v.name}>
                {v.name}
              </option>
            ))}
          </select>
        </div>

        {/* Business & Operational Justification */}
        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">
            Business &amp; Operational Justification <span className="text-red-500">*</span>
          </label>
          <textarea
            rows={3}
            value={justification}
            onChange={(e) => setJustification(e.target.value)}
            disabled={isLocked}
            placeholder="Explain operational necessity, risk of downtime, or project requirement..."
            className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-800 placeholder-slate-400 focus:outline-none focus:border-[#0c4228] disabled:bg-slate-100 resize-none"
          />
          {errors.justification && <p className="text-[11px] text-red-600 mt-1">{errors.justification}</p>}
        </div>

        {/* Requisition Line Items */}
        <div className="space-y-2 pt-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-600">
              Requisition Line Items ({items.length})
            </span>
            <button
              type="button"
              onClick={handleAddItem}
              disabled={isLocked}
              className="text-xs font-bold text-[#0c4228] hover:text-[#08301d] flex items-center gap-1 cursor-pointer disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>+ Add Item</span>
            </button>
          </div>

          <div className="space-y-2">
            {items.map((row, idx) => {
              const needsTechSpecs = CATEGORIES_WITH_TECH_SPECS.includes(row.category);
              return (
                <div key={row.id} className="bg-slate-50 p-2.5 rounded-lg border border-slate-200 space-y-2">
                  <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                    <select
                      value={row.category}
                      onChange={(e) => handleUpdateItem(row.id, 'category', e.target.value as AssetCategory)}
                      disabled={isLocked}
                      className="w-full sm:w-44 text-xs border border-slate-300 rounded-md px-2 py-1.5 bg-white text-slate-800"
                    >
                      <option value="Server">Server</option>
                      <option value="Network Switch">Network Switch</option>
                      <option value="Workstation PC">Workstation PC</option>
                      <option value="Industrial Laptop">Industrial Laptop</option>
                      <option value="UPS System">UPS</option>
                      <option value="SAN Storage">SAN Storage</option>
                      <option value="Core Router">Core Router</option>
                      <option value="Memory (RAM)">Memory (RAM)</option>
                      <option value="Storage Disks">Storage Disks</option>
                      <option value="Hardware & Networking">Hardware &amp; Networking</option>
                    </select>

                    <div className="flex-1 min-w-[140px]">
                      <input
                        type="text"
                        value={row.description}
                        onChange={(e) => handleUpdateItem(row.id, 'description', e.target.value)}
                        disabled={isLocked}
                        placeholder="Description / model"
                        className="w-full text-xs border border-slate-300 rounded-md px-2.5 py-1.5 bg-white text-slate-800"
                      />
                      {errors[`item_desc_${idx}`] && (
                        <p className="text-[10px] text-red-600 mt-0.5">{errors[`item_desc_${idx}`]}</p>
                      )}
                    </div>

                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        min="1"
                        value={row.qty}
                        onChange={(e) => handleUpdateItem(row.id, 'qty', parseInt(e.target.value, 10) || 1)}
                        disabled={isLocked}
                        placeholder="Qty"
                        className="w-16 text-xs text-center border border-slate-300 rounded-md px-2 py-1.5 bg-white text-slate-800"
                      />
                      {errors[`item_qty_${idx}`] && (
                        <p className="text-[10px] text-red-600 mt-0.5">{errors[`item_qty_${idx}`]}</p>
                      )}

                      <input
                        type="number"
                        min="0"
                        value={row.unitPrice || ''}
                        onChange={(e) => handleUpdateItem(row.id, 'unitPrice', parseFloat(e.target.value) || 0)}
                        disabled={isLocked}
                        placeholder="Unit price"
                        className="w-24 text-xs text-right border border-slate-300 rounded-md px-2 py-1.5 bg-white text-slate-800"
                      />
                      {errors[`item_price_${idx}`] && (
                        <p className="text-[10px] text-red-600 mt-0.5">{errors[`item_price_${idx}`]}</p>
                      )}

                      <button
                        type="button"
                        onClick={() => handleRemoveItem(row.id)}
                        disabled={isLocked || items.length <= 1}
                        className="p-1.5 text-red-500 hover:text-red-700 hover:bg-red-50 rounded transition cursor-pointer disabled:opacity-30"
                        title="Remove item"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {needsTechSpecs && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-slate-200/80">
                      <div>
                        <label className="block text-[10px] font-bold text-slate-600 mb-0.5">Processor (CPU)</label>
                        <input
                          type="text"
                          value={row.techSpecs?.cpu || ''}
                          onChange={(e) =>
                            handleUpdateItem(row.id, 'techSpecs', { ...row.techSpecs, cpu: e.target.value })
                          }
                          disabled={isLocked}
                          placeholder="e.g. Intel Core i7 / Xeon"
                          className="w-full text-[11px] border border-slate-300 rounded px-2 py-1 bg-white text-slate-800"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-600 mb-0.5">RAM</label>
                        <input
                          type="text"
                          value={row.techSpecs?.ram || ''}
                          onChange={(e) =>
                            handleUpdateItem(row.id, 'techSpecs', { ...row.techSpecs, ram: e.target.value })
                          }
                          disabled={isLocked}
                          placeholder="e.g. 32 GB DDR5"
                          className="w-full text-[11px] border border-slate-300 rounded px-2 py-1 bg-white text-slate-800"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-600 mb-0.5">Storage</label>
                        <input
                          type="text"
                          value={row.techSpecs?.storage || ''}
                          onChange={(e) =>
                            handleUpdateItem(row.id, 'techSpecs', { ...row.techSpecs, storage: e.target.value })
                          }
                          disabled={isLocked}
                          placeholder="e.g. 1 TB NVMe SSD"
                          className="w-full text-[11px] border border-slate-300 rounded px-2 py-1 bg-white text-slate-800"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-600 mb-0.5">Operating System</label>
                        <input
                          type="text"
                          value={row.techSpecs?.os || ''}
                          onChange={(e) =>
                            handleUpdateItem(row.id, 'techSpecs', { ...row.techSpecs, os: e.target.value })
                          }
                          disabled={isLocked}
                          placeholder="e.g. Windows 11 Pro / RHEL 9"
                          className="w-full text-[11px] border border-slate-300 rounded px-2 py-1 bg-white text-slate-800"
                        />
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Total Estimated Procurement Cost Banner */}
        <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3 flex items-center justify-between text-xs font-bold text-emerald-900">
          <span>Total Estimated Procurement Cost:</span>
          <span className="text-sm font-mono font-extrabold text-emerald-950">
            PKR {totalCost.toLocaleString()}
          </span>
        </div>
      </FormModalWindow>

      {/* Pending Purchase Orders Lookup Modal */}
      <EntityLookupModal
        isOpen={isPOLookupOpen}
        onClose={() => setIsPOLookupOpen(false)}
        title="Pending Purchase Orders"
        subtitle="Select a pending PO to edit its details or inspect its Audit Trail"
        items={pendingPOs}
        getKey={(po) => po.id}
        getSearchText={(po) => `${po.orderNo} ${po.vendorName} ${po.plantId} ${po.notes || ''} ${po.orderStatus}`}
        searchPlaceholder="Search pending POs by Order No, Vendor, or Notes..."
        selectLabel="Select & Edit"
        onSelect={(po) => setSelectedPoId(po.id)}
        onEdit={(po) => setSelectedPoId(po.id)}
        onViewAudit={(po) => {
          setAuditTargetId(po.orderNo || po.id);
          setIsAuditOpen(true);
        }}
        onCreateNew={handleReset}
        createNewLabel="New Request"
        columns={[
          {
            key: 'orderNo',
            header: 'PO Number',
            render: (po) => <span className="font-mono font-bold text-[#0c4228]">{po.orderNo}</span>,
          },
          {
            key: 'vendor',
            header: 'Vendor',
            render: (po) => <span className="font-semibold text-slate-900">{po.vendorName}</span>,
          },
          {
            key: 'items',
            header: 'Items',
            render: (po) => <span className="text-slate-600">{po.items.length} line item(s)</span>,
          },
          {
            key: 'total',
            header: 'Total (PKR)',
            render: (po) => <span className="font-mono font-semibold">{po.totalPKR.toLocaleString()}</span>,
          },
          {
            key: 'status',
            header: 'Status',
            render: (po) => (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                {po.orderStatus}
              </span>
            ),
          },
        ]}
      />

      {/* PO Audit Trail Modal */}
      <EntityAuditModal
        isOpen={isAuditOpen}
        onClose={() => setIsAuditOpen(false)}
        title="Purchase Order Audit Trail"
        entityId={auditTargetId}
        entityType="PurchaseOrder"
        localLogs={auditLogs}
      />

      {/* Submit / Save Confirmation Dialog */}
      <ConfirmDialog
        isOpen={isConfirmOpen}
        title={isEditingPO ? 'Confirm PO Update' : 'Confirm Purchase Request'}
        message={
          isEditingPO
            ? 'Are you sure you want to save changes to this Purchase Order?'
            : 'Route this Purchase Request to the Admin Dashboard for approval?'
        }
        confirmLabel="Yes"
        dismissLabel="Dismiss"
        isProcessing={isSubmitting}
        onConfirm={executeConfirmedSubmit}
        onDismiss={() => setIsConfirmOpen(false)}
      />

      {/* Cancel Confirmation Dialog */}
      <ConfirmDialog
        isOpen={isCancelConfirmOpen}
        title="Confirm Exit"
        message="Are you sure you want to cancel or exit?"
        confirmLabel="Yes"
        dismissLabel="Dismiss"
        variant="warning"
        onConfirm={() => {
          setIsCancelConfirmOpen(false);
          onClose();
        }}
        onDismiss={() => setIsCancelConfirmOpen(false)}
      />
    </>
  );
};
