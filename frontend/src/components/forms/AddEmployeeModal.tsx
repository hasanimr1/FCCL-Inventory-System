import React, { useState } from 'react';
import { FormModalWindow } from './FormModalWindow.tsx';
import { Employee, PlantId } from '../../types/inventory.ts';

interface AddEmployeeModalProps {
  isOpen: boolean;
  onClose: () => void;
  existingEmployees: Employee[];
  onSaveEmployee: (emp: Omit<Employee, 'id' | 'assignedAssetTags'>) => void;
}

export const AddEmployeeModal: React.FC<AddEmployeeModalProps> = ({
  isOpen,
  onClose,
  existingEmployees,
  onSaveEmployee,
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
  const [isEditMode, setIsEditMode] = useState(false);

  const handleSelectEmployee = (id: string) => {
    setSelectedEmpId(id);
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
    setIsEditMode(false);
  };

  const validate = () => {
    const errs: Record<string, string> = {};
    if (!employeeName.trim()) errs.employeeName = 'Employee Name is mandatory.';
    if (!designation.trim()) errs.designation = 'Designation is mandatory.';
    if (!employeeId.trim()) {
      errs.employeeId = 'Employee ID is mandatory.';
    } else if (
      !isEditMode &&
      existingEmployees.some((e) => e.employeeNumber.toLowerCase() === employeeId.trim().toLowerCase())
    ) {
      errs.employeeId = 'Each Employee ID must be unique. An ID that already exists is not accepted.';
    }
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSave = () => {
    if (!validate()) return;

    onSaveEmployee({
      name: employeeName.trim(),
      designation: designation.trim(),
      employeeNumber: employeeId.trim().toUpperCase(),
      department: department || 'IT Department',
      plantId: plantId || 'plant-1',
      email: email.trim() || `${employeeName.toLowerCase().replace(/\s+/g, '.')}@fccl.com.pk`,
      phone: phone.trim() || '+92 300 0000000',
      status: 'Active',
    });

    alert(`Employee "${employeeName}" (${employeeId}) saved successfully!`);
    onClose();
    handleClear();
  };

  return (
    <FormModalWindow
      isOpen={isOpen}
      onClose={onClose}
      title="Add Employee"
      badgeText={isEditMode ? 'Editing employee' : 'New employee entry'}
      badgeType={isEditMode ? 'amber' : 'green'}
      maxWidthClass="max-w-2xl"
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
        </div>
      }
      onAddNew={handleClear}
      addNewLabel="+ Add New"
      onEdit={() => setIsEditMode(true)}
      canEdit={!!selectedEmpId}
      onViewAudit={() => alert(`Audit log for ${employeeName}: Custody assigned by System Admin.`)}
      canViewAudit={!!selectedEmpId}
      primaryActionLabel="Save Employee"
      onPrimaryAction={handleSave}
    >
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

      {/* Row 2: Employee ID */}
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

      {/* Row 3: Plant & Department (Optional helpers) */}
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
          <label className="block text-xs font-bold text-slate-700 mb-1">Department</label>
          <input
            type="text"
            value={department}
            onChange={(e) => setDepartment(e.target.value)}
            placeholder="IT Infrastructure"
            className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-800 focus:outline-none focus:border-[#0c4228]"
          />
        </div>
      </div>
    </FormModalWindow>
  );
};
