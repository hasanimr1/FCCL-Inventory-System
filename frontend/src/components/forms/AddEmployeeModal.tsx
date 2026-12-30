import React, { useState, useEffect, useRef } from 'react';
import { FormModalWindow } from './FormModalWindow.tsx';
import { ConfirmDialog } from './ConfirmDialog.tsx';
import { EntityLookupModal } from './EntityLookupModal.tsx';
import { EntityAuditModal } from './EntityAuditModal.tsx';
import { Search, Plus, Check } from 'lucide-react';
import { Employee, PlantId, AuditLog } from '../../types/inventory.ts';
import { fetchDepartmentsFromApi, createDepartmentApi } from '../../utils/apiService.ts';
import { phoneRegex, emailRegex, validateField } from '../../utils/validation.ts';

interface AddEmployeeModalProps {
  isOpen: boolean;
  onClose: () => void;
  existingEmployees: Employee[];
  onSaveEmployee: (
    emp: Omit<Employee, 'id' | 'assignedAssetTags'>,
    editingId?: string
  ) => Promise<void> | void;
  auditLogs?: AuditLog[];
}

export const AddEmployeeModal: React.FC<AddEmployeeModalProps> = ({
  isOpen,
  onClose,
  existingEmployees,
  onSaveEmployee,
  auditLogs = [],
}) => {
  const [selectedEmpId, setSelectedEmpId] = useState<string>('');
  const [employeeName, setEmployeeName] = useState('');
  const [designation, setDesignation] = useState('');
  const [employeeId, setEmployeeId] = useState('');
  const [department, setDepartment] = useState('IT Infrastructure');
  const [plantId, setPlantId] = useState<PlantId>('plant-1');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isEditMode, setIsEditMode] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Dynamic departments
  const [departments, setDepartments] = useState<string[]>([
    'IT Infrastructure',
    'IT Operations',
    'Plant Operations',
    'Electrical & Instrumentation',
    'Mechanical Maintenance',
    'Procurement & Supply Chain',
    'Finance & Audit',
    'Human Resources',
  ]);
  const [isAddingDept, setIsAddingDept] = useState(false);
  const [newDeptName, setNewDeptName] = useState('');
  const [isSavingDept, setIsSavingDept] = useState(false);

  // Modals
  const [isLookupOpen, setIsLookupOpen] = useState(false);
  const [isAuditOpen, setIsAuditOpen] = useState(false);
  const [auditTargetId, setAuditTargetId] = useState('');
  const [confirmAction, setConfirmAction] = useState<'save' | 'cancel' | null>(null);

  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    };
  }, []);

  // Load persisted departments when modal opens
  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    fetchDepartmentsFromApi().then((list) => {
      if (!active) return;
      const merged = new Set<string>(list);
      existingEmployees.forEach((e) => {
        if (e.department?.trim()) merged.add(e.department.trim());
      });
      setDepartments(Array.from(merged).sort());
    });
    return () => {
      active = false;
    };
  }, [isOpen, existingEmployees]);

  const handleSelectEmployee = (id: string) => {
    setSelectedEmpId(id);
    setErrors({});
    setSubmitError(null);
    if (!id) {
      setEmployeeName('');
      setDesignation('');
      setEmployeeId('');
      setEmail('');
      setPhone('');
      setIsEditMode(false);
      return;
    }
    const emp = existingEmployees.find((e) => e.id === id);
    if (emp) {
      setEmployeeName(emp.name);
      setDesignation(emp.designation);
      setEmployeeId(emp.employeeNumber);
      setDepartment(emp.department);
      if (emp.department && !departments.includes(emp.department)) {
        setDepartments((prev) => Array.from(new Set([...prev, emp.department])).sort());
      }
      setPlantId(emp.plantId);
      setEmail(emp.email);
      setPhone(emp.phone);
      setIsEditMode(true);
    }
  };

  const handleClear = () => {
    setSelectedEmpId('');
    setEmployeeName('');
    setDesignation('');
    setEmployeeId('');
    setEmail('');
    setPhone('');
    setErrors({});
    setSubmitError(null);
    setSuccessMessage(null);
    setIsEditMode(false);
    setIsAddingDept(false);
    setNewDeptName('');
  };

  const handleAddDepartment = async () => {
    const trimmed = newDeptName.trim();
    if (!trimmed) return;
    setIsSavingDept(true);
    try {
      const persisted = await createDepartmentApi(trimmed);
      setDepartments((prev) => Array.from(new Set([...prev, persisted])).sort());
      setDepartment(persisted);
      setNewDeptName('');
      setIsAddingDept(false);
    } finally {
      setIsSavingDept(false);
    }
  };

  const validate = () => {
    const errs: Record<string, string> = {};
    if (!employeeName.trim()) errs.employeeName = 'Employee Name is mandatory.';
    else {
      const eErr = validateField(employeeName, { required: true });
      if (eErr) errs.employeeName = eErr;
    }
    if (!designation.trim()) errs.designation = 'Designation is mandatory.';
    else {
      const dErr = validateField(designation, { required: true });
      if (dErr) errs.designation = dErr;
    }
    if (!employeeId.trim()) {
      errs.employeeId = 'Employee ID is mandatory.';
    } else if (
      !isEditMode &&
      existingEmployees.some((e) => e.employeeNumber.toLowerCase() === employeeId.trim().toLowerCase())
    ) {
      errs.employeeId = 'Each Employee ID must be unique. An ID that already exists is not accepted.';
    } else {
      const iErr = validateField(employeeId, { required: true });
      if (iErr) errs.employeeId = iErr;
    }
    if (!department.trim()) errs.department = 'Department is mandatory.';
    else {
      const deErr = validateField(department, { required: true });
      if (deErr) errs.department = deErr;
    }
    // Phone validation (optional but format-checked if provided)
    if (phone.trim()) {
      if (!phoneRegex.test(phone.trim())) errs.phone = `Phone number must contain exactly 11 digits (spaces are allowed).`;
    }

    if (email.trim() && !emailRegex.test(email.trim())) {
      errs.email = 'Invalid email format.';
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
      const deptTrimmed = department.trim() || 'IT Infrastructure';
      if (!departments.includes(deptTrimmed)) {
        await createDepartmentApi(deptTrimmed);
        setDepartments((prev) => Array.from(new Set([...prev, deptTrimmed])).sort());
      }

      await onSaveEmployee(
        {
          name: employeeName.trim(),
          designation: designation.trim(),
          employeeNumber: employeeId.trim().toUpperCase(),
          department: deptTrimmed,
          plantId: plantId || 'plant-1',
          email: email.trim() || `${employeeName.trim().toLowerCase().replace(/\s+/g, '.')}@fccl.com.pk`,
          phone: phone.trim() || '+92 300 0000000',
          status: 'Active',
        },
        isEditMode ? selectedEmpId : undefined
      );

      setSuccessMessage(`Employee "${employeeName.trim()}" (${employeeId.trim().toUpperCase()}) saved successfully!`);
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
      closeTimerRef.current = setTimeout(() => {
        handleClear();
        onClose();
      }, 900);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Failed to save employee.');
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
        title="Add Employee"
        badgeText={isEditMode ? 'Editing employee' : 'New employee entry'}
        badgeType={isEditMode ? 'amber' : 'green'}
        maxWidthClass="max-w-2xl"
        isSubmitting={isSubmitting}
        topRightControl={
          <div className="flex items-center gap-2">
            <label className="text-xs text-slate-500 font-medium">Select employee</label>
            <select
              value={selectedEmpId}
              onChange={(e) => handleSelectEmployee(e.target.value)}
              className="text-xs border border-slate-300 rounded-lg px-2.5 py-1 bg-white text-slate-700 focus:outline-none focus:border-[#0c4228]"
            >
              <option value="">New employee entry...</option>
              {existingEmployees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name} ({e.employeeNumber})
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setIsLookupOpen(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold transition cursor-pointer"
              title="Open Employee Directory Lookup"
            >
              <Search className="w-3.5 h-3.5 text-[#0c4228]" />
              <span>Directory</span>
            </button>
          </div>
        }
        onAddNew={handleClear}
        addNewLabel="+ Add New"
        onEdit={() => setIsEditMode(true)}
        canEdit={!!selectedEmpId && !isEditMode}
        onViewAudit={() => {
          setAuditTargetId(employeeId || selectedEmpId);
          setIsAuditOpen(true);
        }}
        canViewAudit={!!selectedEmpId}
        primaryActionLabel={isSubmitting ? 'Saving...' : isEditMode ? 'Update Employee' : 'Save Employee'}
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

        {/* Row 1: Employee Name & Designation */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Employee Name <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={employeeName}
              onChange={(e) => setEmployeeName(e.target.value)}
              placeholder="Muhammad Tariq"
              className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-800 placeholder-slate-400 focus:outline-none focus:border-[#0c4228]"
            />
            {errors.employeeName && <p className="text-[11px] text-red-600 mt-0.5">{errors.employeeName}</p>}
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Designation <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={designation}
              onChange={(e) => setDesignation(e.target.value)}
              placeholder="IT Support Engineer"
              className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-800 placeholder-slate-400 focus:outline-none focus:border-[#0c4228]"
            />
            {errors.designation && <p className="text-[11px] text-red-600 mt-0.5">{errors.designation}</p>}
          </div>
        </div>

        {/* Row 2: Employee ID & Contact Email */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Employee ID <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={employeeId}
              onChange={(e) => setEmployeeId(e.target.value)}
              placeholder="EMP-1042"
              disabled={isEditMode}
              className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-800 placeholder-slate-400 focus:outline-none focus:border-[#0c4228] font-mono uppercase disabled:bg-slate-100"
            />
            <p className="text-[11px] text-slate-400 mt-1">Unique ID, e.g. EMP-1042</p>
            {errors.employeeId && <p className="text-[11px] text-red-600 mt-0.5">{errors.employeeId}</p>}
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Email (Optional)</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@fccl.com.pk"
              className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-800 placeholder-slate-400 focus:outline-none focus:border-[#0c4228]"
            />
            {errors.email && <p className="text-[11px] text-red-600 mt-0.5">{errors.email}</p>}
          </div>
        </div>

        {/* Row 3: Plant & Dynamic Department */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Plant Site</label>
            <select
              value={plantId}
              onChange={(e) => setPlantId(e.target.value as PlantId)}
              className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-800 bg-white focus:outline-none focus:border-[#0c4228]"
            >
              <option value="plant-1">Plant 1 — Hattar</option>
              <option value="plant-2">Plant 2 — Wah</option>
              <option value="plant-3">Plant 3 — Dera Ghazi Khan</option>
              <option value="plant-4">Plant 4 — Nizampur</option>
            </select>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs font-bold text-slate-700">Department</label>
              <button
                type="button"
                onClick={() => setIsAddingDept((prev) => !prev)}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0c4228] hover:underline cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                <span>{isAddingDept ? 'Choose from list' : 'Add new department'}</span>
              </button>
            </div>

            {isAddingDept ? (
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={newDeptName}
                  onChange={(e) => setNewDeptName(e.target.value)}
                  placeholder="Enter new department name..."
                  className="flex-1 text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-800 focus:outline-none focus:border-[#0c4228]"
                />
                <button
                  type="button"
                  disabled={!newDeptName.trim() || isSavingDept}
                  onClick={handleAddDepartment}
                  className="px-2.5 py-2 rounded-lg bg-[#0c4228] hover:bg-[#08301d] text-white text-xs font-bold disabled:opacity-50 cursor-pointer flex items-center gap-1"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Add</span>
                </button>
              </div>
            ) : (
              <select
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-800 bg-white focus:outline-none focus:border-[#0c4228]"
              >
                {departments.map((dept) => (
                  <option key={dept} value={dept}>
                    {dept}
                  </option>
                ))}
              </select>
            )}
            {errors.department && <p className="text-[11px] text-red-600 mt-0.5">{errors.department}</p>}
          </div>
        </div>

        {/* Row 4: Phone */}
        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">Contact Phone (Optional)</label>
          <input
            type="text"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="+92 300 1234567"
            className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-800 placeholder-slate-400 focus:outline-none focus:border-[#0c4228]"
          />
          {errors.phone && <p className="text-[11px] text-red-600 mt-0.5">{errors.phone}</p>}
        </div>
      </FormModalWindow>

      {/* Employee Directory Lookup Modal */}
      <EntityLookupModal
        isOpen={isLookupOpen}
        onClose={() => setIsLookupOpen(false)}
        title="Employee Directory Lookup"
        subtitle="Search by Name, Employee ID, Designation, Department, Plant, Email, or Phone"
        items={existingEmployees}
        getKey={(e) => e.id}
        getSearchText={(e) =>
          `${e.name} ${e.employeeNumber} ${e.designation} ${e.department} ${e.plantId} ${e.email} ${e.phone}`
        }
        searchPlaceholder="Search employees by name or any employee detail..."
        selectLabel="Select & Edit"
        onSelect={(emp) => handleSelectEmployee(emp.id)}
        onViewAudit={(emp) => {
          setAuditTargetId(emp.employeeNumber || emp.id);
          setIsAuditOpen(true);
        }}
        onCreateNew={handleClear}
        createNewLabel="New Employee"
        columns={[
          {
            key: 'empNo',
            header: 'ID',
            render: (e) => <span className="font-mono font-bold text-[#0c4228]">{e.employeeNumber}</span>,
          },
          {
            key: 'name',
            header: 'Name',
            render: (e) => (
              <div>
                <div className="font-semibold text-slate-900">{e.name}</div>
                <div className="text-[11px] text-slate-500">{e.email}</div>
              </div>
            ),
          },
          {
            key: 'designation',
            header: 'Designation',
            render: (e) => <span>{e.designation}</span>,
          },
          {
            key: 'department',
            header: 'Department',
            render: (e) => <span className="font-medium text-slate-700">{e.department}</span>,
          },
          {
            key: 'plant',
            header: 'Plant',
            render: (e) => <span className="font-mono text-[11px] uppercase">{e.plantId}</span>,
          },
        ]}
      />

      {/* Employee Audit Trail Modal */}
      <EntityAuditModal
        isOpen={isAuditOpen}
        onClose={() => setIsAuditOpen(false)}
        title="Employee Audit Trail"
        entityId={auditTargetId}
        entityType="Employee"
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
            ? 'Are you sure you want to update this employee?'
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
