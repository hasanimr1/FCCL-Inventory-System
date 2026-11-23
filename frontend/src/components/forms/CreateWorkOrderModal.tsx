import React, { useState, useEffect } from 'react';
import { FormModalWindow } from './FormModalWindow.tsx';
import { CheckCircle2, Send, ShieldAlert } from 'lucide-react';
import {
  WorkOrder,
  Asset,
  WorkOrderPriority,
  WorkOrderStatus,
  PlantId,
  ItemCategory,
} from '../../types/inventory.ts';

interface CreateWorkOrderModalProps {
  isOpen: boolean;
  onClose: () => void;
  unapprovedOrders: WorkOrder[];
  assets: Asset[];
  itemCategories: ItemCategory[];
  onSaveWorkOrder: (order: Omit<WorkOrder, 'id' | 'workOrderNumber' | 'createdAt'> & { code?: string; status?: WorkOrderStatus }) => void;
  onOpenCreateCategory?: () => void;
}

export const CreateWorkOrderModal: React.FC<CreateWorkOrderModalProps> = ({
  isOpen,
  onClose,
  unapprovedOrders,
  assets,
  itemCategories,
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
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isEditMode, setIsEditMode] = useState(false);
  const [isAuditOpen, setIsAuditOpen] = useState(false);

  // If selecting an unapproved order, populate form
  useEffect(() => {
    if (selectedOrderCode) {
      const order = unapprovedOrders.find((o) => o.workOrderNumber === selectedOrderCode || o.id === selectedOrderCode);
      if (order) {
        setTitle(order.title);
        setPriority(order.priority);
        const asset = assets.find((a) => a.id === order.assetId || a.assetTag === order.assetTag);
        if (asset) {
          setSelectedCategory(asset.category);
          setTargetDeviceId(asset.id);
        }
        setTechnician(order.technicianName || 'Muhammad Tariq');
        setCompanyName(order.notes?.includes('Company:') ? order.notes.split('Company:')[1].trim() : 'Dell Technologies Pakistan');
        setInstructions(order.workPerformed || order.notes || '');
        setIsEditMode(true);
      }
    } else {
      setIsEditMode(false);
    }
  }, [selectedOrderCode, unapprovedOrders, assets]);

  // When category changes, reset target device if it doesn't match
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
    setErrors({});
    setIsEditMode(false);
  };

  const validate = () => {
    const errs: Record<string, string> = {};
    if (!title.trim()) errs.title = 'Work Order Title is mandatory.';
    if (!instructions.trim()) errs.instructions = 'Maintenance Instructions are mandatory.';
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = (authorizeImmediate: boolean) => {
    if (!validate()) return;

    if (!window.confirm(authorizeImmediate ? 'Authorize and approve this work order?' : 'Route work order to Admin Dashboard for approval?')) {
      return;
    }

    const selectedAsset = assets.find((a) => a.id === targetDeviceId);
    const newStatus: WorkOrderStatus = authorizeImmediate ? 'Approved' : 'New';

    onSaveWorkOrder({
      code: isEditMode ? selectedOrderCode : undefined,
      title: title.trim(),
      priority,
      assetId: selectedAsset?.id,
      assetTag: selectedAsset?.assetTag || 'Unspecified Asset',
      technicianName: technician,
      plantId: selectedAsset?.plantId || 'plant-1',
      locationRoom: selectedAsset?.locationRoom || 'Plant Facility',
      status: newStatus,
      workPerformed: instructions,
      notes: `Company: ${companyName}. Instructions: ${instructions}`,
    });

    alert(authorizeImmediate ? 'Work order authorized successfully!' : 'Work order routed to Admin Dashboard!');
    onClose();
    handleClear();
  };

  return (
    <FormModalWindow
      isOpen={isOpen}
      onClose={onClose}
      title="Create Work Order"
      badgeText={isEditMode ? 'Editing · Not approved yet' : 'New work order'}
      badgeType={isEditMode ? 'amber' : 'green'}
      maxWidthClass="max-w-3xl"
      topRightControl={
        <div className="flex items-center gap-2">
          <label className="text-xs text-slate-500 font-medium whitespace-nowrap">Work Order Code (Optional)</label>
          <select
            value={selectedOrderCode}
            onChange={(e) => setSelectedOrderCode(e.target.value)}
            className="text-xs border border-slate-300 rounded-lg px-2.5 py-1 bg-white text-slate-700 focus:outline-none focus:border-[#0c4228]"
          >
            <option value="">Select a work order not yet approved...</option>
            {unapprovedOrders.map((wo) => (
              <option key={wo.id} value={wo.workOrderNumber}>
                {wo.workOrderNumber} — {wo.title.slice(0, 30)}
              </option>
            ))}
          </select>
        </div>
      }
      onAddNew={handleClear}
      addNewLabel="+ Create New"
      onViewAudit={() => setIsAuditOpen(true)}
      canViewAudit={isEditMode}
      secondaryActionLabel="Route to Admin Dashboard"
      secondaryActionIcon={<Send className="w-3.5 h-3.5" />}
      onSecondaryAction={() => handleSubmit(false)}
      primaryActionLabel="Authorize Order"
      primaryActionIcon={<CheckCircle2 className="w-3.5 h-3.5" />}
      onPrimaryAction={() => handleSubmit(true)}
    >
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
          <select
            value={selectedCategory}
            onChange={(e) => handleCategoryChange(e.target.value)}
            className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-800 bg-white focus:outline-none focus:border-[#0c4228]"
          >
            <option value="">Select or type category</option>
            <option value="Server">Server</option>
            <option value="Network Switch">Network Switch</option>
            <option value="Workstation PC">Workstation PC</option>
            <option value="Industrial Laptop">Industrial Laptop</option>
            <option value="Rack Cabinet">Rack Cabinet</option>
            <option value="UPS System">UPS System</option>
            <option value="SAN Storage">SAN Storage</option>
            <option value="Core Router">Core Router</option>
            {itemCategories.map((c) => (
              <option key={c.code} value={c.name}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">Target Device</label>
          <select
            value={targetDeviceId}
            onChange={(e) => setTargetDeviceId(e.target.value)}
            disabled={!selectedCategory}
            className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-800 bg-white focus:outline-none focus:border-[#0c4228] disabled:bg-slate-100 disabled:text-slate-400"
          >
            <option value="">
              {!selectedCategory ? 'Select a category first' : 'Select target device...'}
            </option>
            {filteredAssets.map((asset) => (
              <option key={asset.id} value={asset.id}>
                Device #{asset.deviceNumber || asset.assetTag} (SN: {asset.serialNumber})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Row 3: Technician & Company Name */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">Technician</label>
          <input
            type="text"
            list="tech-list"
            value={technician}
            onChange={(e) => setTechnician(e.target.value)}
            placeholder="Select or type technician"
            className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-800 focus:outline-none focus:border-[#0c4228]"
          />
          <datalist id="tech-list">
            <option value="Muhammad Tariq" />
            <option value="Imran Ashraf" />
            <option value="Shahbaz Khan" />
            <option value="Zahid Mehmood" />
            <option value="Waqas Ahmed" />
          </datalist>
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">Company Name</label>
          <input
            type="text"
            list="company-list"
            value={companyName}
            onChange={(e) => setCompanyName(e.target.value)}
            placeholder="Select or type company"
            className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-800 focus:outline-none focus:border-[#0c4228]"
          />
          <datalist id="company-list">
            <option value="Dell Technologies Pakistan" />
            <option value="Cisco Systems Commercial PK" />
            <option value="Schneider Electric / APC PK" />
            <option value="Hewlett Packard Enterprise" />
            <option value="Internal FCCL Maintenance" />
          </datalist>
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

      {isAuditOpen && (
        <div className="p-3 bg-slate-100 border border-slate-300 rounded-lg text-xs space-y-1">
          <div className="flex justify-between items-center font-bold text-slate-700">
            <span>Work Order Audit Trail</span>
            <button type="button" onClick={() => setIsAuditOpen(false)} className="text-slate-500 hover:text-slate-800">
              Close
            </button>
          </div>
          <p className="text-slate-600">Created: 2026-11-01. Status: Not approved yet. Last modified by System Admin.</p>
        </div>
      )}
    </FormModalWindow>
  );
};
