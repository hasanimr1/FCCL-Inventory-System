import React, { useState, useEffect } from 'react';
import { FormModalWindow } from './FormModalWindow.tsx';
import { PurchaseOrderSelectorModal } from './PurchaseOrderSelectorModal.tsx';
import { Minus, Plus, Lock, Search } from 'lucide-react';
import {
  PlantId,
  AssetCategory,
  Asset,
  PurchaseOrder,
  Vendor,
  ItemCategory,
} from '../../types/inventory.ts';

interface RegisterDeviceModalProps {
  isOpen: boolean;
  onClose: () => void;
  completedPOs: PurchaseOrder[];
  vendors: Vendor[];
  itemCategories: ItemCategory[];
  onRegisterAsset: (asset: Omit<Asset, 'id' | 'liveStatus'>) => void;
  onOpenCreateCategory?: () => void;
  initialPoNo?: string;
  onPOCompleted?: (poId: string) => void;
}

const CATEGORIES_WITH_TECH_SPECS: AssetCategory[] = [
  'Workstation PC',
  'Industrial Laptop',
  'Server',
];

interface POUnitEntry {
  itemCode: string;
  serialNumber: string;
  location: string;
  department: string;
  model: string;
  category: AssetCategory;
  costPKR: number;
  warrantyEnd: string;
  cpu: string;
  ramGb: string;
  storageGb: string;
  os: string;
}

export const RegisterDeviceModal: React.FC<RegisterDeviceModalProps> = ({
  isOpen,
  onClose,
  completedPOs,
  vendors,
  itemCategories,
  onRegisterAsset,
  onOpenCreateCategory,
  initialPoNo,
  onPOCompleted,
}) => {
  const [selectedPoNo, setSelectedPoNo] = useState<string>('');
  const [isPoMode, setIsPoMode] = useState(false);
  const [isPOSelectorOpen, setIsPOSelectorOpen] = useState(false);

  // Manual Mode State
  const [itemCode, setItemCode] = useState('ITM-1013');
  const [selectedCategory, setSelectedCategory] = useState<AssetCategory>('Server');
  const [modelName, setModelName] = useState('');
  const [serialNumber, setSerialNumber] = useState('');
  const [qty, setQty] = useState(1);
  const [costPKR, setCostPKR] = useState<number>(0);
  const [warrantyEndDate, setWarrantyEndDate] = useState('');
  const [plantSite, setPlantSite] = useState<PlantId>('plant-1');
  const [locationRoom, setLocationRoom] = useState('Server Room 101');
  const [manualCpu, setManualCpu] = useState('');
  const [manualRamGb, setManualRamGb] = useState('');
  const [manualStorageGb, setManualStorageGb] = useState('');
  const [manualOs, setManualOs] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  // PO Mode State
  const [activePO, setActivePO] = useState<PurchaseOrder | null>(null);
  const [poUnits, setPoUnits] = useState<POUnitEntry[]>([]);

  // Auto-generate item code on mount or reset
  const generateNewItemCode = () => {
    return `ITM-${Math.floor(1000 + Math.random() * 9000)}`;
  };

  useEffect(() => {
    if (isOpen) {
      setItemCode(generateNewItemCode());
      if (initialPoNo) {
        setSelectedPoNo(initialPoNo);
      }
    }
  }, [isOpen, initialPoNo]);

  // Handle PO selection
  useEffect(() => {
    if (selectedPoNo) {
      const foundPO = completedPOs.find((p) => p.orderNo === selectedPoNo || p.id === selectedPoNo);
      if (foundPO) {
        setActivePO(foundPO);
        setIsPoMode(true);

        // Build units from PO items
        const units: POUnitEntry[] = [];
        let runningCode = 1013;
        foundPO.items.forEach((item) => {
          for (let i = 0; i < item.qty; i++) {
            units.push({
              itemCode: `ITM-${runningCode++}`,
              serialNumber: '',
              location: foundPO.plantId === 'plant-1' ? 'Plant 1 — Hattar' : 'Plant Site',
              department: 'IT Infrastructure',
              model: item.suggestedModel || item.description,
              category: item.category,
              costPKR: item.price,
              warrantyEnd: foundPO.deliveryDate || '2029-11-15',
              cpu: item.techSpecs?.cpu || '',
              ramGb: item.techSpecs?.ram?.replace(/\D/g, '') || '',
              storageGb: item.techSpecs?.storage?.replace(/\D/g, '') || '',
              os: item.techSpecs?.os || '',
            });
          }
        });
        setPoUnits(units);
      }
    } else {
      setIsPoMode(false);
      setActivePO(null);
      setPoUnits([]);
    }
  }, [selectedPoNo, completedPOs]);

  const handleClear = () => {
    setSelectedPoNo('');
    setIsPoMode(false);
    setActivePO(null);
    setPoUnits([]);
    setItemCode(generateNewItemCode());
    setModelName('');
    setSerialNumber('');
    setQty(1);
    setCostPKR(0);
    setWarrantyEndDate('');
    setErrors({});
  };

  const validateManual = () => {
    const errs: Record<string, string> = {};
    if (!modelName.trim()) errs.modelName = 'Model Name is mandatory.';
    if (!serialNumber.trim()) errs.serialNumber = 'Serial Number is mandatory.';
    if (qty <= 0) errs.qty = 'Quantity must be at least 1.';
    if (costPKR <= 0) errs.costPKR = 'Cost is mandatory.';
    if (!warrantyEndDate) errs.warrantyEndDate = 'Warranty End Date is mandatory.';
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleRegisterManual = () => {
    if (!validateManual()) return;

    if (!window.confirm('Save and register device into inventory?')) {
      return;
    }

    const nextTag = `EQP:${Math.floor(100 + Math.random() * 900)}`;
    onRegisterAsset({
      assetTag: nextTag,
      serialNumber: serialNumber.trim(),
      model: modelName.trim(),
      category: selectedCategory,
      vendorId: vendors[0]?.id || 'ven-1',
      plantId: plantSite,
      locationRoom: locationRoom,
      status: 'Spare',
      purchaseDate: new Date().toISOString().split('T')[0],
      warrantyEnd: warrantyEndDate,
      costPKR: Number(costPKR),
      monitoringEnabled: true,
      customSpecs: CATEGORIES_WITH_TECH_SPECS.includes(selectedCategory)
        ? {
            cpu: manualCpu || undefined,
            ramGb: manualRamGb ? parseInt(manualRamGb, 10) || undefined : undefined,
            storageGb: manualStorageGb ? parseInt(manualStorageGb, 10) || undefined : undefined,
            os: manualOs || undefined,
          }
        : {},
    });

    alert(`Device ${nextTag} registered successfully!`);
    onClose();
    handleClear();
  };

  const handleRegisterPODevices = () => {
    // Validate that all serial numbers are provided
    const missingSN = poUnits.some((u) => !u.serialNumber.trim());
    if (missingSN) {
      alert('Please enter a Serial Number for each device before registering.');
      return;
    }

    if (!window.confirm(`Register all ${poUnits.length} device(s) into inventory?`)) {
      return;
    }

    poUnits.forEach((unit, idx) => {
      onRegisterAsset({
        assetTag: `EQP:${Math.floor(200 + Math.random() * 800) + idx}`,
        serialNumber: unit.serialNumber.trim(),
        model: unit.model,
        category: unit.category,
        vendorId: activePO?.vendorId || 'ven-1',
        plantId: activePO?.plantId || 'plant-1',
        locationRoom: unit.location,
        department: unit.department,
        status: 'Spare',
        purchaseDate: activePO?.date || new Date().toISOString().split('T')[0],
        warrantyEnd: unit.warrantyEnd,
        costPKR: unit.costPKR,
        monitoringEnabled: true,
        customSpecs: CATEGORIES_WITH_TECH_SPECS.includes(unit.category)
          ? {
              cpu: unit.cpu || undefined,
              ramGb: unit.ramGb ? parseInt(unit.ramGb, 10) || undefined : undefined,
              storageGb: unit.storageGb ? parseInt(unit.storageGb, 10) || undefined : undefined,
              os: unit.os || undefined,
            }
          : {},
      });
    });

    if (activePO && onPOCompleted) {
      onPOCompleted(activePO.id);
    }

    alert(`Successfully registered ${poUnits.length} devices from PO ${activePO?.orderNo}!`);
    onClose();
    handleClear();
  };

  const updatePOUnit = (index: number, field: keyof POUnitEntry, value: string) => {
    setPoUnits((prev) =>
      prev.map((unit, idx) => (idx === index ? { ...unit, [field]: value } : unit))
    );
  };

  return (
    <FormModalWindow
      isOpen={isOpen}
      onClose={onClose}
      title="Register Device"
      badgeText={isPoMode ? `Linked to PO · ${poUnits.length} devices` : 'Manual entry'}
      badgeType={isPoMode ? 'green' : 'green'}
      maxWidthClass="max-w-3xl"
      topRightControl={
        <div className="flex items-center gap-2">
          <label className="text-xs text-slate-500 font-medium">PO No#</label>
          <button
            type="button"
            onClick={() => setIsPOSelectorOpen(true)}
            className="flex items-center gap-1.5 px-3 py-1 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            {selectedPoNo || 'Select PO...'}
            <Search className="w-3 h-3 text-slate-400" />
          </button>
        </div>
      }
      onAddNew={handleClear}
      addNewLabel="Create New"
      primaryActionLabel={isPoMode ? `Register ${poUnits.length} Devices` : 'Register Device'}
      onPrimaryAction={isPoMode ? handleRegisterPODevices : handleRegisterManual}
    >
      <PurchaseOrderSelectorModal
        isOpen={isPOSelectorOpen}
        onClose={() => setIsPOSelectorOpen(false)}
        completedPOs={completedPOs}
        onSelectPO={(po) => setSelectedPoNo(po.orderNo)}
      />
      {!isPoMode ? (
        /* Manual Entry Mode */
        <div className="space-y-4">
          {/* Row 1: Item Code & Item Category */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Item Code</label>
              <input
                type="text"
                value={itemCode}
                disabled
                className="w-full text-xs border border-slate-200 bg-slate-100 rounded-lg px-3 py-2 text-slate-600 font-mono"
              />
              <p className="text-[11px] text-slate-400 mt-1">Automatically generated</p>
            </div>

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
                onChange={(e) => setSelectedCategory(e.target.value as AssetCategory)}
                className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-800 bg-white focus:outline-none focus:border-[#0c4228]"
              >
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
          </div>

          {/* Row 2: Model Name & Serial Number */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Model Name <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                value={modelName}
                onChange={(e) => setModelName(e.target.value)}
                placeholder="Select or type model name"
                className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-800 placeholder-slate-400 focus:outline-none focus:border-[#0c4228]"
              />
              {errors.modelName && <p className="text-[11px] text-red-600 mt-0.5">{errors.modelName}</p>}
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Serial Number <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                value={serialNumber}
                onChange={(e) => setSerialNumber(e.target.value)}
                placeholder="e.g. SRV-DL-889421"
                className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-800 placeholder-slate-400 focus:outline-none focus:border-[#0c4228] font-mono"
              />
              {errors.serialNumber && <p className="text-[11px] text-red-600 mt-0.5">{errors.serialNumber}</p>}
            </div>
          </div>

          {/* Row 3: Qty Stepper & Cost (PKR) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Qty <span className="text-red-500">*</span>
              </label>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setQty(Math.max(1, qty - 1))}
                  className="w-9 h-9 border border-slate-300 rounded-lg bg-slate-50 hover:bg-slate-100 flex items-center justify-center text-slate-700 font-bold transition cursor-pointer"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <input
                  type="number"
                  min="1"
                  value={qty}
                  onChange={(e) => setQty(Math.max(1, parseInt(e.target.value, 10) || 1))}
                  className="flex-1 text-center text-xs border border-slate-300 rounded-lg py-2 text-slate-800 font-semibold focus:outline-none focus:border-[#0c4228]"
                />
                <button
                  type="button"
                  onClick={() => setQty(qty + 1)}
                  className="w-9 h-9 border border-slate-300 rounded-lg bg-slate-50 hover:bg-slate-100 flex items-center justify-center text-slate-700 font-bold transition cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Cost (PKR) <span className="text-red-500">*</span>
              </label>
              <input
                type="number"
                min="0"
                value={costPKR || ''}
                onChange={(e) => setCostPKR(parseFloat(e.target.value) || 0)}
                placeholder="0.00"
                className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-800 placeholder-slate-400 focus:outline-none focus:border-[#0c4228]"
              />
              {errors.costPKR && <p className="text-[11px] text-red-600 mt-0.5">{errors.costPKR}</p>}
            </div>
          </div>

          {/* Row 4: Warranty End Date */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Warranty End Date <span className="text-red-500">*</span>
            </label>
            <input
              type="date"
              value={warrantyEndDate}
              onChange={(e) => setWarrantyEndDate(e.target.value)}
              className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-800 focus:outline-none focus:border-[#0c4228]"
            />
            {errors.warrantyEndDate && (
              <p className="text-[11px] text-red-600 mt-0.5">{errors.warrantyEndDate}</p>
            )}
          </div>

          {/* Technical Specifications (Only for Workstation PC, Industrial Laptop, Server) */}
          {CATEGORIES_WITH_TECH_SPECS.includes(selectedCategory) && (
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
              <span className="text-xs font-bold text-slate-800 block">
                Technical Specifications ({selectedCategory})
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-0.5">Processor (CPU)</label>
                  <input
                    type="text"
                    value={manualCpu}
                    onChange={(e) => setManualCpu(e.target.value)}
                    placeholder="e.g. Intel Xeon Gold 6430"
                    className="w-full text-xs border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white text-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-0.5">RAM (GB)</label>
                  <input
                    type="text"
                    value={manualRamGb}
                    onChange={(e) => setManualRamGb(e.target.value)}
                    placeholder="e.g. 64"
                    className="w-full text-xs border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white text-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-0.5">Storage (GB)</label>
                  <input
                    type="text"
                    value={manualStorageGb}
                    onChange={(e) => setManualStorageGb(e.target.value)}
                    placeholder="e.g. 1920"
                    className="w-full text-xs border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white text-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-0.5">Operating System</label>
                  <input
                    type="text"
                    value={manualOs}
                    onChange={(e) => setManualOs(e.target.value)}
                    placeholder="e.g. Windows 11 Pro / RHEL 9"
                    className="w-full text-xs border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white text-slate-800"
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      ) : (
        /* PO Mode: Items fetched from completed PO */
        <div className="space-y-4">
          <div className="flex items-center justify-between border-b border-slate-200 pb-2">
            <div>
              <h4 className="text-xs font-bold text-slate-900">Items from {activePO?.orderNo}</h4>
            </div>
            <div className="text-[11px] text-slate-500 font-medium">
              {activePO?.vendorName} · {activePO?.items.length} line items · {poUnits.length} devices
            </div>
          </div>

          <div className="space-y-4">
            {activePO?.items.map((lineItem, lineIdx) => {
              const matchingUnits = poUnits.filter((u) => u.category === lineItem.category);
              return (
                <div key={lineIdx} className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-3">
                  {/* Line Item Header with lock badges */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] border-b border-slate-200/80 pb-2">
                    <div>
                      <span className="text-slate-400 font-semibold block uppercase tracking-wider text-[9px] flex items-center gap-1">
                        <Lock className="w-2.5 h-2.5" /> Model Name from PO
                      </span>
                      <span className="font-bold text-slate-800 line-clamp-1">{lineItem.suggestedModel || lineItem.description}</span>
                    </div>

                    <div>
                      <span className="text-slate-400 font-semibold block uppercase tracking-wider text-[9px] flex items-center gap-1">
                        <Lock className="w-2.5 h-2.5" /> Category
                      </span>
                      <span className="font-bold text-slate-800">{lineItem.category}</span>
                    </div>

                    <div>
                      <span className="text-slate-400 font-semibold block uppercase tracking-wider text-[9px] flex items-center gap-1">
                        <Lock className="w-2.5 h-2.5" /> Qty
                      </span>
                      <span className="font-bold text-slate-800">{lineItem.qty}</span>
                    </div>

                    <div>
                      <span className="text-slate-400 font-semibold block uppercase tracking-wider text-[9px] flex items-center gap-1">
                        <Lock className="w-2.5 h-2.5" /> Warranty End
                      </span>
                      <span className="font-bold text-slate-800">15/11/2029</span>
                    </div>
                  </div>

                  {/* Individual unit serial number and location inputs */}
                  <div className="space-y-2">
                    {matchingUnits.map((unit, unitIdx) => {
                      const globalIdx = poUnits.findIndex((u) => u.itemCode === unit.itemCode);
                      return (
                        <div key={unit.itemCode} className="grid grid-cols-1 sm:grid-cols-4 gap-2 items-center bg-white p-2 rounded border border-slate-200">
                          <div>
                            <label className="text-[10px] text-slate-400 font-bold block mb-0.5">Item Code</label>
                            <input
                              type="text"
                              value={unit.itemCode}
                              disabled
                              className="w-full text-xs bg-slate-100 border border-slate-200 rounded px-2 py-1 font-mono text-slate-600"
                            />
                          </div>

                          <div>
                            <label className="text-[10px] text-slate-700 font-bold block mb-0.5">
                              Serial Number <span className="text-red-500">*</span>
                            </label>
                            <input
                              type="text"
                              value={unit.serialNumber}
                              onChange={(e) => updatePOUnit(globalIdx, 'serialNumber', e.target.value)}
                              placeholder="Enter serial number"
                              className="w-full text-xs border border-slate-300 rounded px-2 py-1 font-mono focus:outline-none focus:border-[#0c4228]"
                            />
                          </div>

                          <div>
                            <label className="text-[10px] text-slate-700 font-bold block mb-0.5">
                              Location <span className="text-red-500">*</span>
                            </label>
                            <select
                              value={unit.location}
                              onChange={(e) => updatePOUnit(globalIdx, 'location', e.target.value)}
                              className="w-full text-xs border border-slate-300 rounded px-2 py-1 bg-white focus:outline-none focus:border-[#0c4228]"
                            >
                              <option value="Plant 1 — Hattar">Plant 1 — Hattar</option>
                              <option value="Plant 2 — Wah">Plant 2 — Wah</option>
                              <option value="Plant 3 — Dera Ghazi Khan">Plant 3 — Dera Ghazi Khan</option>
                              <option value="Plant 4 — Nizampur">Plant 4 — Nizampur</option>
                              <option value="Server Room 101">Server Room 101</option>
                            </select>
                          </div>

                          <div>
                            <label className="text-[10px] text-slate-700 font-bold block mb-0.5">
                              Department <span className="text-red-500">*</span>
                            </label>
                            <select
                              value={unit.department}
                              onChange={(e) => updatePOUnit(globalIdx, 'department', e.target.value)}
                              className="w-full text-xs border border-slate-300 rounded px-2 py-1 bg-white focus:outline-none focus:border-[#0c4228]"
                            >
                              <option value="IT Infrastructure">IT Infrastructure</option>
                              <option value="Plant Operations">Plant Operations</option>
                              <option value="SCADA & Telemetry">SCADA &amp; Telemetry</option>
                              <option value="Security Systems">Security Systems</option>
                            </select>
                          </div>

                          {CATEGORIES_WITH_TECH_SPECS.includes(unit.category) && (
                            <div className="sm:col-span-4 grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 mt-1 border-t border-slate-100">
                              <div>
                                <label className="text-[10px] text-slate-600 font-semibold block mb-0.5">Processor</label>
                                <input
                                  type="text"
                                  value={unit.cpu}
                                  onChange={(e) => updatePOUnit(globalIdx, 'cpu', e.target.value)}
                                  placeholder="e.g. Xeon Gold"
                                  className="w-full text-[11px] border border-slate-300 rounded px-2 py-1 bg-white"
                                />
                              </div>
                              <div>
                                <label className="text-[10px] text-slate-600 font-semibold block mb-0.5">RAM (GB)</label>
                                <input
                                  type="text"
                                  value={unit.ramGb}
                                  onChange={(e) => updatePOUnit(globalIdx, 'ramGb', e.target.value)}
                                  placeholder="e.g. 64"
                                  className="w-full text-[11px] border border-slate-300 rounded px-2 py-1 bg-white"
                                />
                              </div>
                              <div>
                                <label className="text-[10px] text-slate-600 font-semibold block mb-0.5">Storage (GB)</label>
                                <input
                                  type="text"
                                  value={unit.storageGb}
                                  onChange={(e) => updatePOUnit(globalIdx, 'storageGb', e.target.value)}
                                  placeholder="e.g. 1920"
                                  className="w-full text-[11px] border border-slate-300 rounded px-2 py-1 bg-white"
                                />
                              </div>
                              <div>
                                <label className="text-[10px] text-slate-600 font-semibold block mb-0.5">Operating System</label>
                                <input
                                  type="text"
                                  value={unit.os}
                                  onChange={(e) => updatePOUnit(globalIdx, 'os', e.target.value)}
                                  placeholder="e.g. RHEL 9 / Win 11"
                                  className="w-full text-[11px] border border-slate-300 rounded px-2 py-1 bg-white"
                                />
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </FormModalWindow>
  );
};
