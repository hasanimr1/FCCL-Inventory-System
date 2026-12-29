import React, { useState, useEffect, useRef } from 'react';
import { FormModalWindow } from './FormModalWindow.tsx';
import { ConfirmDialog } from './ConfirmDialog.tsx';
import { EntityLookupModal } from './EntityLookupModal.tsx';
import { EntityAuditModal } from './EntityAuditModal.tsx';
import { Search } from 'lucide-react';
import { Vendor, AuditLog } from '../../types/inventory.ts';
import { phoneRegex, emailRegex } from '../../utils/validation.ts';

interface AddVendorModalProps {
  isOpen: boolean;
  onClose: () => void;
  existingVendors: Vendor[];
  onSaveVendor: (vendor: Omit<Vendor, 'id'>, editingId?: string) => Promise<void> | void;
  auditLogs?: AuditLog[];
}

export const AddVendorModal: React.FC<AddVendorModalProps> = ({
  isOpen,
  onClose,
  existingVendors,
  onSaveVendor,
  auditLogs = [],
}) => {
  const [selectedVendorId, setSelectedVendorId] = useState<string>('');
  const [vendorCode, setVendorCode] = useState('');
  const [vendorName, setVendorName] = useState('');
  const [pointOfContact, setPointOfContact] = useState('');
  const [vendorContact, setVendorContact] = useState('');
  const [vendorEmail, setVendorEmail] = useState('');
  const [vendorAddress, setVendorAddress] = useState('Industrial Blue Area, Islamabad, Pakistan');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isEditMode, setIsEditMode] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [isLookupOpen, setIsLookupOpen] = useState(false);
  const [isAuditOpen, setIsAuditOpen] = useState(false);
  const [auditTargetCode, setAuditTargetCode] = useState('');
  const [confirmAction, setConfirmAction] = useState<'save' | 'cancel' | null>(null);

  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    };
  }, []);

  const handleSelectVendor = (id: string) => {
    setSelectedVendorId(id);
    setErrors({});
    setSubmitError(null);
    if (!id) {
      setVendorCode('');
      setVendorName('');
      setPointOfContact('');
      setVendorContact('');
      setVendorEmail('');
      setVendorAddress('Industrial Blue Area, Islamabad, Pakistan');
      setIsEditMode(false);
      return;
    }
    const ven = existingVendors.find((v) => v.id === id);
    if (ven) {
      setVendorCode(ven.code);
      setVendorName(ven.name);
      setPointOfContact(ven.contactPerson || '');
      setVendorContact(ven.phone);
      setVendorEmail(ven.email);
      setVendorAddress(ven.address || 'Industrial Blue Area, Islamabad, Pakistan');
      setIsEditMode(true);
    }
  };

  const handleClear = () => {
    setSelectedVendorId('');
    setVendorCode('');
    setVendorName('');
    setPointOfContact('');
    setVendorContact('');
    setVendorEmail('');
    setVendorAddress('Industrial Blue Area, Islamabad, Pakistan');
    setErrors({});
    setSubmitError(null);
    setSuccessMessage(null);
    setIsEditMode(false);
  };

  const validate = () => {
    const errs: Record<string, string> = {};
    if (!vendorName.trim()) errs.vendorName = 'Vendor Name (Company Name) is mandatory.';
    if (!pointOfContact.trim()) errs.pointOfContact = 'Point of Contact (Focal Person) is mandatory.';

    if (!vendorContact.trim()) {
      errs.vendorContact = 'Contact Number is mandatory.';
    } else if (!phoneRegex.test(vendorContact.trim())) {
      errs.vendorContact = 'Enter a valid phone number (7–15 digits, e.g. +92 300 1234567 or 051-111-222-333).';
    }

    if (vendorEmail.trim() && !emailRegex.test(vendorEmail.trim())) {
      errs.vendorEmail = 'Invalid email format.';
    }

    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSave = () => {
    if (!validate()) return;
    setConfirmAction('save');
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

    setIsSubmitting(true);
    setSubmitError(null);

    try {
      const resolvedCode =
        isEditMode && vendorCode
          ? vendorCode
          : `VND-${vendorName.trim().slice(0, 4).toUpperCase()}-${Math.floor(100 + Math.random() * 900)}`;

      const existing = existingVendors.find((v) => v.id === selectedVendorId);

      await onSaveVendor(
        {
          code: resolvedCode,
          name: vendorName.trim(),
          category: existing?.category || 'Enterprise Hardware & Infrastructure',
          contactPerson: pointOfContact.trim(),
          email: vendorEmail.trim(),
          phone: vendorContact.trim(),
          address: vendorAddress.trim() || 'Industrial Blue Area, Islamabad, Pakistan',
          rating: existing?.rating ?? 4.5,
          activeContracts: existing?.activeContracts ?? 1,
          slaHours: existing?.slaHours ?? 4,
          supportHotline: vendorContact.trim(),
          suppliedCategories: existing?.suppliedCategories ?? ['Server', 'Network Switch'],
          totalSpendPKR: existing?.totalSpendPKR ?? 0,
        },
        isEditMode ? selectedVendorId : undefined
      );

      setSuccessMessage(`Vendor "${vendorName.trim()}" (${resolvedCode}) saved successfully!`);
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
      closeTimerRef.current = setTimeout(() => {
        handleClear();
        onClose();
      }, 900);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Failed to save vendor.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
      <FormModalWindow
        isOpen={isOpen}
        onClose={onClose}
        onRequestCancel={() => setConfirmAction('cancel')}
        title="Add Vendor"
        badgeText={isEditMode ? `Editing vendor · ${vendorCode}` : 'New vendor entry'}
        badgeType={isEditMode ? 'amber' : 'green'}
        maxWidthClass="max-w-2xl"
        isSubmitting={isSubmitting}
        topRightControl={
          <div className="flex items-center gap-2">
            <label className="text-xs text-slate-500 font-medium">Select vendor</label>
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
            <button
              type="button"
              onClick={() => setIsLookupOpen(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold transition cursor-pointer"
              title="Open Vendor Directory Lookup"
            >
              <Search className="w-3.5 h-3.5 text-[#0c4228]" />
              <span>Directory</span>
            </button>
          </div>
        }
        onAddNew={handleClear}
        addNewLabel="+ Add New"
        onEdit={() => setIsEditMode(true)}
        canEdit={!!selectedVendorId && !isEditMode}
        onViewAudit={() => {
          setAuditTargetCode(vendorCode || selectedVendorId);
          setIsAuditOpen(true);
        }}
        canViewAudit={!!selectedVendorId}
        primaryActionLabel={isSubmitting ? 'Saving...' : isEditMode ? 'Update Vendor' : 'Save Vendor'}
        onPrimaryAction={handleSave}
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

        {/* Row 3: Address */}
        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">Office Address</label>
          <input
            type="text"
            value={vendorAddress}
            onChange={(e) => setVendorAddress(e.target.value)}
            placeholder="Industrial Blue Area, Islamabad, Pakistan"
            className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-800 placeholder-slate-400 focus:outline-none focus:border-[#0c4228]"
          />
        </div>
      </FormModalWindow>

      {/* Vendor Directory Lookup Modal */}
      <EntityLookupModal
        isOpen={isLookupOpen}
        onClose={() => setIsLookupOpen(false)}
        title="Vendor Directory & Lookup"
        subtitle="Search across vendor name, code, focal person, phone, email, category, or address"
        items={existingVendors}
        getKey={(v) => v.id}
        getSearchText={(v) =>
          `${v.code} ${v.name} ${v.contactPerson} ${v.phone} ${v.email} ${v.category} ${v.address}`
        }
        searchPlaceholder="Search vendors by any detail..."
        selectLabel="Select & Edit"
        onSelect={(v) => handleSelectVendor(v.id)}
        onEdit={(v) => handleSelectVendor(v.id)}
        onViewAudit={(v) => {
          setAuditTargetCode(v.code || v.id);
          setIsAuditOpen(true);
        }}
        onCreateNew={handleClear}
        createNewLabel="New Vendor"
        columns={[
          {
            key: 'code',
            header: 'Vendor Code',
            render: (v) => <span className="font-mono font-bold text-[#0c4228]">{v.code}</span>,
          },
          {
            key: 'name',
            header: 'Company Name',
            render: (v) => (
              <div>
                <div className="font-semibold text-slate-900">{v.name}</div>
                <div className="text-[11px] text-slate-500">{v.category}</div>
              </div>
            ),
          },
          {
            key: 'poc',
            header: 'Focal Person',
            render: (v) => <span>{v.contactPerson}</span>,
          },
          {
            key: 'contact',
            header: 'Contact',
            render: (v) => (
              <div className="text-[11px]">
                <div className="font-mono text-slate-700">{v.phone}</div>
                <div className="text-slate-500">{v.email}</div>
              </div>
            ),
          },
        ]}
      />

      {/* Vendor Audit Trail Modal */}
      <EntityAuditModal
        isOpen={isAuditOpen}
        onClose={() => setIsAuditOpen(false)}
        title="Vendor Audit Trail"
        entityId={auditTargetCode}
        entityType="Vendor"
        localLogs={auditLogs}
      />

      {/* Cancel / Save Confirmation Dialog */}
      <ConfirmDialog
        isOpen={confirmAction !== null}
        title={confirmAction === 'cancel' ? 'Confirm Exit' : isEditMode ? 'Confirm Update' : 'Confirm Save'}
        message={
          confirmAction === 'cancel'
            ? 'Are you sure you want to cancel or exit?'
            : isEditMode
              ? 'Are you sure you want to update this vendor?'
              : 'Are you sure you want to save changes?'
        }
        confirmLabel="Yes"
        dismissLabel="Dismiss"
        variant={confirmAction === 'cancel' ? 'warning' : 'default'}
        isProcessing={isSubmitting}
        onConfirm={executeConfirmedAction}
        onDismiss={() => setConfirmAction(null)}
      />
    </>
  );
};
