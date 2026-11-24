import React, { useState, useId } from 'react';
import { FormModalWindow } from './FormModalWindow.tsx';
import { Asset, Employee, Plant } from '../../types/inventory.ts';
import { Search, UserCheck, CheckCircle2, Shield, Building2, Laptop, Calendar, User } from 'lucide-react';

interface IssueDeviceModalProps {
  isOpen: boolean;
  onClose: () => void;
  asset: Asset | null;
  employees: Employee[];
  plants: Plant[];
  onIssue: (assetId: string, employeeId: string, notes?: string) => void;
}

export const IssueDeviceModal: React.FC<IssueDeviceModalProps> = ({
  isOpen,
  onClose,
  asset,
  employees,
  plants,
  onIssue,
}) => {
  const formId = useId();
  const [selectedEmpId, setSelectedEmpId] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('all');
  const [handoverDate, setHandoverDate] = useState(new Date().toISOString().split('T')[0]);
  const [purpose, setPurpose] = useState('Standard Operations & Field Duty');
  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!asset) return null;

  const plant = plants.find((p) => p.id === asset.plantId);
  const selectedEmp = employees.find((e) => e.id === selectedEmpId);

  // Departments list for filtering
  const departments = Array.from(new Set(employees.map((e) => e.department).filter(Boolean)));

  const filteredEmployees = employees.filter((emp) => {
    const matchesSearch =
      emp.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      emp.employeeNumber.toLowerCase().includes(searchQuery.toLowerCase()) ||
      emp.designation.toLowerCase().includes(searchQuery.toLowerCase()) ||
      emp.department.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesDept = departmentFilter === 'all' || emp.department === departmentFilter;
    return matchesSearch && matchesDept;
  });

  const handleConfirmIssue = async () => {
    if (!selectedEmpId) {
      setError('Please select an employee to whom the device will be issued.');
      return;
    }

    setError(null);
    setIsSubmitting(true);

    try {
      const fullNotes = `Purpose: ${purpose}. Handover: ${handoverDate}. Remarks: ${notes || 'None'}`;
      await onIssue(asset.id, selectedEmpId, fullNotes);
      setSuccessMessage(`Device ${asset.assetTag} successfully issued to ${selectedEmp?.name || 'employee'}!`);
      setTimeout(() => {
        setIsSubmitting(false);
        setSuccessMessage(null);
        setSelectedEmpId('');
        onClose();
      }, 1200);
    } catch (err: any) {
      setError(err?.message || 'Failed to issue device');
      setIsSubmitting(false);
    }
  };

  return (
    <FormModalWindow
      isOpen={isOpen}
      onClose={onClose}
      title="Issue Device to Employee"
      badgeText="Custody Transfer & Asset Handover"
      badgeType="green"
      maxWidthClass="max-w-4xl"
      primaryActionLabel={isSubmitting ? 'Processing...' : 'Confirm & Issue Device'}
      onPrimaryAction={handleConfirmIssue}
      primaryActionIcon={<UserCheck className="w-4 h-4" />}
      isSubmitting={isSubmitting}
    >
      {successMessage && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-300 text-emerald-800 text-xs font-semibold rounded-lg flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{successMessage}</span>
        </div>
      )}

      {error && (
        <div className="p-3 bg-red-50 border border-red-300 text-red-800 text-xs font-semibold rounded-lg">
          {error}
        </div>
      )}

      {/* Target Asset Information Banner */}
      <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-[#0c4228] text-white flex items-center justify-center font-bold">
            <Laptop className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-sm font-bold text-slate-900 bg-white px-2 py-0.5 rounded border border-slate-300">
                {asset.assetTag}
              </span>
              <span className="text-xs font-semibold text-slate-700">{asset.model}</span>
              <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-200 text-slate-700 font-medium">
                {asset.category}
              </span>
            </div>
            <div className="text-xs text-slate-500 mt-1 flex items-center gap-3">
              <span>Facility: {plant?.name || asset.plantId}</span>
              <span>•</span>
              <span>Room: {asset.locationRoom}</span>
              <span>•</span>
              <span>Current Status: <strong className="text-slate-700">{asset.status}</strong></span>
            </div>
          </div>
        </div>

        <div className="text-right text-xs">
          <div className="text-slate-400">Current Assigned Custody</div>
          <div className="font-semibold text-slate-800">{asset.assignedTo || 'Unassigned (In-Stock Pool)'}</div>
        </div>
      </div>

      {/* Employee Search & Selection Grid */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <label className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
            <User className="w-3.5 h-3.5 text-[#0c4228]" />
            Select Employee Recipient <span className="text-red-500">*</span>
          </label>
          <span className="text-xs text-slate-500">
            {filteredEmployees.length} employee(s) available
          </span>
        </div>

        {/* Filter controls */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div className="relative sm:col-span-2">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by employee name, ID, or designation..."
              className="w-full pl-9 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-[#0c4228]"
            />
          </div>
          <select
            value={departmentFilter}
            onChange={(e) => setDepartmentFilter(e.target.value)}
            className="text-xs border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white text-slate-700 focus:outline-none focus:border-[#0c4228]"
          >
            <option value="all">All Departments</option>
            {departments.map((dept) => (
              <option key={dept} value={dept}>
                {dept}
              </option>
            ))}
          </select>
        </div>

        {/* Employee Cards List */}
        <div className="max-h-52 overflow-y-auto border border-slate-200 rounded-xl divide-y divide-slate-100 bg-white">
          {filteredEmployees.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-400">
              No employees matched the query. Try adjusting your filters.
            </div>
          ) : (
            filteredEmployees.map((emp) => {
              const isSelected = selectedEmpId === emp.id;
              const empPlant = plants.find((p) => p.id === emp.plantId);

              return (
                <div
                  key={emp.id}
                  onClick={() => setSelectedEmpId(emp.id)}
                  className={`p-3 flex items-center justify-between cursor-pointer transition-colors ${
                    isSelected
                      ? 'bg-emerald-50/80 border-l-4 border-l-[#0c4228]'
                      : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div
                      className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-xs ${
                        isSelected
                          ? 'bg-[#0c4228] text-white shadow-xs'
                          : 'bg-slate-100 text-slate-600 border border-slate-200'
                      }`}
                    >
                      {emp.name.charAt(0)}
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-xs text-slate-900">{emp.name}</span>
                        <span className="font-mono text-[10px] text-slate-500 bg-slate-100 px-1.5 py-0.2 rounded border border-slate-200">
                          {emp.employeeNumber}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {emp.designation} · <strong className="text-slate-700">{emp.department}</strong>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 text-right">
                    <div className="text-[11px] text-slate-500">
                      <div>{empPlant?.name || emp.plantId}</div>
                      <div className="text-slate-400">
                        {emp.assignedAssetTags?.length || 0} active device(s)
                      </div>
                    </div>
                    <div
                      className={`w-4 h-4 rounded-full border flex items-center justify-center ${
                        isSelected
                          ? 'border-[#0c4228] bg-[#0c4228] text-white'
                          : 'border-slate-300'
                      }`}
                    >
                      {isSelected && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Selected Employee Summary & Issuance Details */}
      {selectedEmp && (
        <div className="bg-emerald-50/50 border border-emerald-200 rounded-xl p-3.5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-emerald-950 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-700" />
              Selected Recipient: {selectedEmp.name} ({selectedEmp.employeeNumber})
            </span>
            <span className="text-[11px] text-emerald-800">
              Department: {selectedEmp.department} · {selectedEmp.email}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div>
              <label htmlFor={`${formId}-handover-date`} className="block text-xs font-bold text-slate-700 mb-1">
                Handover Date <span className="text-red-500">*</span>
              </label>
              <input
                id={`${formId}-handover-date`}
                type="date"
                value={handoverDate}
                onChange={(e) => setHandoverDate(e.target.value)}
                className="w-full text-xs border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white text-slate-800 focus:outline-none focus:border-[#0c4228]"
              />
            </div>

            <div>
              <label htmlFor={`${formId}-issuance-purpose`} className="block text-xs font-bold text-slate-700 mb-1">
                Issuance Purpose
              </label>
              <select
                id={`${formId}-issuance-purpose`}
                value={purpose}
                onChange={(e) => setPurpose(e.target.value)}
                className="w-full text-xs border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white text-slate-800 focus:outline-none focus:border-[#0c4228]"
              >
                <option value="Standard Operations & Field Duty">Standard Operations & Field Duty</option>
                <option value="Executive Management Duty">Executive Management Duty</option>
                <option value="SCADA / Production Control Room">SCADA / Production Control Room</option>
                <option value="IT Infrastructure & Network Diagnostics">IT Infrastructure & Network Diagnostics</option>
                <option value="Temporary Replacement Unit">Temporary Replacement Unit</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor={`${formId}-remarks-notes`} className="block text-xs font-bold text-slate-700 mb-1">
              Handover Remarks / Asset Condition Notes
            </label>
            <input
              id={`${formId}-remarks-notes`}
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Device handed over with original charger and carry case in optimal working condition."
              className="w-full text-xs border border-slate-300 rounded-lg px-3 py-1.5 bg-white text-slate-800 focus:outline-none focus:border-[#0c4228]"
            />
          </div>
        </div>
      )}
    </FormModalWindow>
  );
};
