import React, { useState, useEffect } from 'react';
import { FormModalWindow } from './FormModalWindow.tsx';
import { PurchaseOrderSelectorModal } from './PurchaseOrderSelectorModal.tsx';
import { Minus, Plus, Lock, Search } from 'lucide-react';
import { StockItem, PurchaseOrder, PlantId, Vendor, ItemCategory } from '../../types/inventory.ts';

interface RegisterSparePartModalProps {
  isOpen: boolean;
  onClose: () => void;
  completedPOs: PurchaseOrder[];
  vendors: Vendor[];
  itemCategories: ItemCategory[];
  onRegisterSparePart: (item: Omit<StockItem, 'id' | 'status' | 'lastRestocked'>) => void;
  onOpenCreateCategory?: () => void;
}

interface POSpareEntry {
  partCode: string;
  name: string;
  category: string;
  qty: number;
  unitPrice: number;
  minThreshold: number;
}

export const RegisterSparePartModal: React.FC<RegisterSparePartModalProps> = ({
  isOpen,
  onClose,
  completedPOs,
  vendors,
  itemCategories,
  onRegisterSparePart,
  onOpenCreateCategory,
}) => {
  const [selectedPoNo, setSelectedPoNo] = useState<string>('');
  const [isPoMode, setIsPoMode] = useState(false);
  const [isPOSelectorOpen, setIsPOSelectorOpen] = useState(false);

  // Manual Mode State
  const [partModelNo, setPartModelNo] = useState('SP-1021');
  const [selectedCategory, setSelectedCategory] = useState('Memory (RAM)');
  const [partDescription, setPartDescription] = useState('');
  const [location, setLocation] = useState('Bay A-03 / Drawer 2');
  const [department, setDepartment] = useState('IT Operations');
  const [qty, setQty] = useState(1);
  const [costPKR, setCostPKR] = useState<number>(0);
  const [minThreshold, setMinThreshold] = useState<number>(1);
  const [errors, setErrors] = useState<Record<string, string>>({});

  // PO Mode State
  const [activePO, setActivePO] = useState<PurchaseOrder | null>(null);
  const [poSpares, setPoSpares] = useState<POSpareEntry[]>([]);

  const generateNewPartNo = () => `SP-${Math.floor(1000 + Math.random() * 9000)}`;

  useEffect(() => {
    if (isOpen) {
      setPartModelNo(generateNewPartNo());
    }
  }, [isOpen]);

  useEffect(() => {
    if (selectedPoNo) {
      const foundPO = completedPOs.find((p) => p.orderNo === selectedPoNo || p.id === selectedPoNo);
      if (foundPO) {
        setActivePO(foundPO);
        setIsPoMode(true);
        let startCode = 1021;
        const spares: POSpareEntry[] = foundPO.items.map((it) => ({
          partCode: `SP-${startCode++}`,
          name: it.description,
          category: it.category,
          qty: it.qty,
          unitPrice: it.price,
          minThreshold: Math.max(1, Math.floor(it.qty * 0.4)),
        }));
        setPoSpares(spares);
      }
    } else {
      setIsPoMode(false);
      setActivePO(null);
      setPoSpares([]);
    }
  }, [selectedPoNo, completedPOs]);

  const handleClear = () => {
    setSelectedPoNo('');
    setIsPoMode(false);
    setActivePO(null);
    setPoSpares([]);
    setPartModelNo(generateNewPartNo());
    setPartDescription('');
    setQty(1);
    setCostPKR(0);
    setMinThreshold(1);
    setErrors({});
  };

  const validateManual = () => {
    const errs: Record<string, string> = {};
    if (qty <= 0) errs.qty = 'Qty must start at 1.';
    if (costPKR <= 0) errs.costPKR = 'Cost is mandatory.';
    if (minThreshold < 1) errs.minThreshold = 'Minimum threshold must be 1 or more.';
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleRegisterManual = () => {
    if (!validateManual()) return;

    if (!window.confirm('Save and register spare part?')) return;

    onRegisterSparePart({
      sku: partModelNo,
      name: partDescription.trim() || `${selectedCategory} Component`,
      category: selectedCategory,
      plantId: 'plant-1',
      vendorId: vendors[0]?.id || 'ven-1',
      currentStock: qty,
      minThreshold,
      reorderPoint: minThreshold * 2,
      unitPricePKR: costPKR,
      leadTimeDays: 7,
      shelfLocation: location,
    });

    alert(`Spare part ${partModelNo} registered successfully!`);
    onClose();
    handleClear();
  };

  const handleRegisterPOSpares = () => {
    if (!window.confirm(`Register ${poSpares.length} spare part(s) into inventory?`)) return;

    poSpares.forEach((sp) => {
      onRegisterSparePart({
        sku: sp.partCode,
        name: sp.name,
        category: sp.category,
        plantId: activePO?.plantId || 'plant-1',
        vendorId: activePO?.vendorId || 'ven-1',
        currentStock: sp.qty,
        minThreshold: sp.minThreshold,
        reorderPoint: sp.minThreshold * 2,
        unitPricePKR: sp.unitPrice,
        leadTimeDays: 7,
        shelfLocation: 'Bay A-04 / Secure Safe 1',
      });
    });

    alert(`Successfully registered ${poSpares.length} spare parts from PO ${activePO?.orderNo}!`);
    onClose();
    handleClear();
  };

  const updateThreshold = (index: number, newThresh: number) => {
    setPoSpares((prev) =>
      prev.map((s, idx) => (idx === index ? { ...s, minThreshold: Math.max(0, newThresh) } : s))
    );
  };

  return (
    <FormModalWindow
      isOpen={isOpen}
      onClose={onClose}
      title="Register New Spare Part"
      badgeText={isPoMode ? `Linked to PO · ${poSpares.length} spare parts` : 'Manual entry'}
      badgeType="green"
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
      primaryActionLabel={isPoMode ? `Register ${poSpares.length} Spare Parts` : 'Register Spare Part'}
      onPrimaryAction={isPoMode ? handleRegisterPOSpares : handleRegisterManual}
    >
      <PurchaseOrderSelectorModal
        isOpen={isPOSelectorOpen}
        onClose={() => setIsPOSelectorOpen(false)}
        completedPOs={completedPOs}
        onSelectPO={(po) => setSelectedPoNo(po.orderNo)}
      />
      {!isPoMode ? (
        /* Manual Mode */
        <div className="space-y-4">
          {/* Row 1: Part/Model No & Item Category */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Part/Model No</label>
              <input
                type="text"
                value={partModelNo}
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
                onChange={(e) => setSelectedCategory(e.target.value)}
                className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-800 bg-white focus:outline-none focus:border-[#0c4228]"
              >
                <option value="Memory (RAM)">Memory (RAM)</option>
                <option value="Storage Disks">Storage Disks</option>
                <option value="Network Cables">Network Cables &amp; Patch Cords</option>
                <option value="Power Supplies">Power Supplies &amp; Adapters</option>
                <option value="Cooling Fans">Cooling Fans &amp; Heatsinks</option>
                <option value="Peripherals">Keyboards &amp; Mice</option>
                {itemCategories.map((c) => (
                  <option key={c.code} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Row 2: Part Description */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Part Description (Optional)</label>
            <input
              type="text"
              value={partDescription}
              onChange={(e) => setPartDescription(e.target.value)}
              placeholder="Describe the spare part"
              className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-800 placeholder-slate-400 focus:outline-none focus:border-[#0c4228]"
            />
          </div>

          {/* Row 3: Location & Department */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Location</label>
              <select
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-800 bg-white focus:outline-none focus:border-[#0c4228]"
              >
                <option value="Bay A-03 / Drawer 2">Bay A-03 / Drawer 2</option>
                <option value="Bay A-04 / Secure Safe 1">Bay A-04 / Secure Safe 1</option>
                <option value="Bay B-01 / Storage Rack">Bay B-01 / Storage Rack</option>
                <option value="Central IT Stores">Central IT Stores</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Department</label>
              <select
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-800 bg-white focus:outline-none focus:border-[#0c4228]"
              >
                <option value="IT Operations">IT Operations</option>
                <option value="Infrastructure">Infrastructure</option>
                <option value="SCADA & Telemetry">SCADA &amp; Telemetry</option>
                <option value="Store Room">Store Room</option>
              </select>
            </div>
          </div>

          {/* Row 4: Qty Stepper & Cost (PKR) */}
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

          {/* Row 5: Minimum Threshold Stepper */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Minimum Threshold <span className="text-red-500">*</span>
            </label>
            <div className="flex items-center gap-1 max-w-xs">
              <button
                type="button"
                onClick={() => setMinThreshold(Math.max(1, minThreshold - 1))}
                className="w-9 h-9 border border-slate-300 rounded-lg bg-slate-50 hover:bg-slate-100 flex items-center justify-center text-slate-700 font-bold transition cursor-pointer"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <input
                type="number"
                min="1"
                value={minThreshold}
                onChange={(e) => setMinThreshold(Math.max(1, parseInt(e.target.value, 10) || 1))}
                className="flex-1 text-center text-xs border border-slate-300 rounded-lg py-2 text-slate-800 font-semibold focus:outline-none focus:border-[#0c4228]"
              />
              <button
                type="button"
                onClick={() => setMinThreshold(minThreshold + 1)}
                className="w-9 h-9 border border-slate-300 rounded-lg bg-slate-50 hover:bg-slate-100 flex items-center justify-center text-slate-700 font-bold transition cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
            <p className="text-[11px] text-slate-400 mt-1">Low-stock alert level. Must be 1 or more.</p>
          </div>
        </div>
      ) : (
        /* PO Mode */
        <div className="space-y-4">
          <div className="flex items-center justify-between border-b border-slate-200 pb-2">
            <div>
              <h4 className="text-xs font-bold text-slate-900">Items from {activePO?.orderNo}</h4>
            </div>
            <div className="text-[11px] text-slate-500 font-medium">
              {activePO?.vendorName} · {activePO?.items.length} line items · {poSpares.length} units in stock
            </div>
          </div>

          <div className="space-y-3">
            {poSpares.map((spare, idx) => (
              <div key={idx} className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-3">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] border-b border-slate-200/80 pb-2">
                  <div>
                    <span className="text-slate-400 font-semibold block uppercase tracking-wider text-[9px] flex items-center gap-1">
                      <Lock className="w-2.5 h-2.5" /> Part Description from PO
                    </span>
                    <span className="font-bold text-slate-800 line-clamp-1">{spare.name}</span>
                  </div>

                  <div>
                    <span className="text-slate-400 font-semibold block uppercase tracking-wider text-[9px] flex items-center gap-1">
                      <Lock className="w-2.5 h-2.5" /> Category
                    </span>
                    <span className="font-bold text-slate-800">{spare.category}</span>
                  </div>

                  <div>
                    <span className="text-slate-400 font-semibold block uppercase tracking-wider text-[9px] flex items-center gap-1">
                      <Lock className="w-2.5 h-2.5" /> Initial Stock
                    </span>
                    <span className="font-bold text-slate-800">{spare.qty}</span>
                  </div>

                  <div>
                    <span className="text-slate-400 font-semibold block uppercase tracking-wider text-[9px] flex items-center gap-1">
                      <Lock className="w-2.5 h-2.5" /> Unit Price
                    </span>
                    <span className="font-bold text-slate-800">PKR {spare.unitPrice.toLocaleString()}</span>
                  </div>
                </div>

                <div className="flex flex-wrap sm:flex-nowrap items-center gap-3">
                  <div className="w-36">
                    <label className="text-[10px] text-slate-400 font-bold block mb-0.5">Part/Model No</label>
                    <input
                      type="text"
                      value={spare.partCode}
                      disabled
                      className="w-full text-xs bg-slate-100 border border-slate-200 rounded px-2 py-1 font-mono text-slate-600"
                    />
                  </div>

                  <div className="flex-1">
                    <label className="text-[10px] text-slate-700 font-bold block mb-0.5">
                      Minimum Threshold <span className="text-red-500">*</span>
                    </label>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => updateThreshold(idx, spare.minThreshold - 1)}
                        className="w-7 h-7 border border-slate-300 rounded bg-white hover:bg-slate-100 flex items-center justify-center text-slate-700 font-bold"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <input
                        type="number"
                        min="0"
                        value={spare.minThreshold}
                        onChange={(e) => updateThreshold(idx, parseInt(e.target.value, 10) || 0)}
                        className="w-16 text-center text-xs border border-slate-300 rounded py-1 font-semibold"
                      />
                      <button
                        type="button"
                        onClick={() => updateThreshold(idx, spare.minThreshold + 1)}
                        className="w-7 h-7 border border-slate-300 rounded bg-white hover:bg-slate-100 flex items-center justify-center text-slate-700 font-bold"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                      <span className="text-[11px] text-slate-400 ml-2">Alert when stock falls to this level</span>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </FormModalWindow>
  );
};
