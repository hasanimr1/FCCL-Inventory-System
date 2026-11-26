import React, { useState } from 'react';
import { FormModalWindow } from './FormModalWindow.tsx';
import { Vendor } from '../../types/inventory.ts';

interface AddVendorModalProps {
  isOpen: boolean;
  onClose: () => void;
  existingVendors: Vendor[];
  onSaveVendor: (vendor: Omit<Vendor, 'id'>) => void;
}

export const AddVendorModal: React.FC<AddVendorModalProps> = ({
  isOpen,
  onClose,
  existingVendors,
  onSaveVendor,
}) => {
  const [selectedVendorId, setSelectedVendorId] = useState<string>('');
  const [vendorName, setVendorName] = useState('');
  const [pointOfContact, setPointOfContact] = useState('');
  const [vendorContact, setVendorContact] = useState('');
  const [vendorEmail, setVendorEmail] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isEditMode, setIsEditMode] = useState(false);

  const handleSelectVendor = (id: string) => {
    setSelectedVendorId(id);
    if (!id) {
      setVendorName('');
      setPointOfContact('');
      setVendorContact('');
      setVendorEmail('');
      setIsEditMode(false);
      return;
    }
    const ven = existingVendors.find((v) => v.id === id);
    if (ven) {
      setVendorName(ven.name);
      setPointOfContact(ven.contactPerson || '');
      setVendorContact(ven.phone);
      setVendorEmail(ven.email);
      setIsEditMode(true);
    }
  };

  const handleClear = () => {
    setSelectedVendorId('');
    setVendorName('');
    setPointOfContact('');
    setVendorContact('');
    setVendorEmail('');
    setErrors({});
    setIsEditMode(false);
  };

  const validate = () => {
    const errs: Record<string, string> = {};
    if (!vendorName.trim()) errs.vendorName = 'Vendor Name (Company Name) is mandatory.';
    if (!pointOfContact.trim()) errs.pointOfContact = 'Point of Contact (Focal Person) is mandatory.';
    if (!vendorContact.trim()) errs.vendorContact = 'Contact Number is mandatory.';
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSave = () => {
    if (!validate()) return;

    const vendorCode = `VND-${vendorName.slice(0, 4).toUpperCase()}-${Math.floor(100 + Math.random() * 900)}`;

    onSaveVendor({
      code: vendorCode,
      name: vendorName.trim(),
      category: 'Enterprise Hardware & Infrastructure',
      contactPerson: pointOfContact.trim(),
      email: vendorEmail.trim() || 'info@vendor.com.pk',
      phone: vendorContact.trim(),
      address: 'Industrial Blue Area, Islamabad, Pakistan',
      rating: 4.5,
      activeContracts: 1,
      slaHours: 4,
      supportHotline: vendorContact.trim(),
      suppliedCategories: ['Server', 'Network Switch'],
      totalSpendPKR: 0,
    });

    alert(`Vendor "${vendorName}" saved successfully!`);
    onClose();
    handleClear();
  };

  return (
    <FormModalWindow
      isOpen={isOpen}
      onClose={onClose}
      title="Add Vendor"
      badgeText={isEditMode ? 'Editing vendor' : 'New vendor entry'}
      badgeType={isEditMode ? 'amber' : 'green'}
      maxWidthClass="max-w-2xl"
      topRightControl={
        <div className="flex items-center gap-2">
          <label className="text-xs text-slate-500 font-medium">Select vendor (optional)</label>
          <select
            value={selectedVendorId}
            onChange={(e) => handleSelectVendor(e.target.value)}
            className="text-xs border border-slate-300 rounded-lg px-2.5 py-1 bg-white text-slate-700 focus:outline-none focus:border-[#0c4228]"
          >
            <option value="">New vendor entry...</option>
            {existingVendors.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name} ({v.code})
              </option>
            ))}
          </select>
        </div>
      }
      onAddNew={handleClear}
      addNewLabel="+ Add New"
      onEdit={() => setIsEditMode(true)}
      canEdit={!!selectedVendorId}
      onViewAudit={() => alert(`Audit log for ${vendorName}: Registered by System Admin.`)}
      canViewAudit={!!selectedVendorId}
      primaryActionLabel="Save Vendor"
      onPrimaryAction={handleSave}
    >
      {/* Row 1: Vendor Name (Company Name) & Point of Contact (Focal Person) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">
            Vendor Name (Company Name) <span className="text-red-500">*</span>
          </label>
          <input
            type="text"
            value={vendorName}
            onChange={(e) => setVendorName(e.target.value)}
            placeholder="Dell Technologies Pakistan"
            className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-800 placeholder-slate-400 focus:outline-none focus:border-[#0c4228]"
          />
          {errors.vendorName && <p className="text-[11px] text-red-600 mt-0.5">{errors.vendorName}</p>}
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">
            Point of Contact (Focal Person) <span className="text-red-500">*</span>
          </label>
          <input
            type="text"
            value={pointOfContact}
            onChange={(e) => setPointOfContact(e.target.value)}
            placeholder="e.g. Khurram Shehzad (Account Director)"
            className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-800 placeholder-slate-400 focus:outline-none focus:border-[#0c4228]"
          />
          {errors.pointOfContact && <p className="text-[11px] text-red-600 mt-0.5">{errors.pointOfContact}</p>}
        </div>
      </div>

      {/* Row 2: Contact Details (Number & Email) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">
            Contact Number <span className="text-red-500">*</span>
          </label>
          <input
            type="text"
            value={vendorContact}
            onChange={(e) => setVendorContact(e.target.value)}
            placeholder="+92 300 1234567"
            className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-800 placeholder-slate-400 focus:outline-none focus:border-[#0c4228]"
          />
          {errors.vendorContact && <p className="text-[11px] text-red-600 mt-0.5">{errors.vendorContact}</p>}
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">Contact Email (Optional)</label>
          <input
            type="email"
            value={vendorEmail}
            onChange={(e) => setVendorEmail(e.target.value)}
            placeholder="sales@dell-pk.example.com"
            className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-800 placeholder-slate-400 focus:outline-none focus:border-[#0c4228]"
          />
        </div>
      </div>
    </FormModalWindow>
  );
};
