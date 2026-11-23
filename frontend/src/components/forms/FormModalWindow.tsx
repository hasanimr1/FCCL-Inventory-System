import React, { useState, useEffect } from 'react';
import { X, Minus, Square, FileText, Maximize2, Minimize2 } from 'lucide-react';

export interface FormModalWindowProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  badgeText: string;
  badgeType?: 'green' | 'amber' | 'blue';
  topRightControl?: React.ReactNode;
  children: React.ReactNode;
  maxWidthClass?: string;
  // Footer props
  onAddNew?: () => void;
  addNewLabel?: string;
  onEdit?: () => void;
  canEdit?: boolean;
  onViewAudit?: () => void;
  canViewAudit?: boolean;
  primaryActionLabel: string;
  onPrimaryAction: () => void;
  primaryActionIcon?: React.ReactNode;
  secondaryActionLabel?: string;
  onSecondaryAction?: () => void;
  secondaryActionIcon?: React.ReactNode;
  isSubmitting?: boolean;
}

export const FormModalWindow: React.FC<FormModalWindowProps> = ({
  isOpen,
  onClose,
  title,
  badgeText,
  badgeType = 'green',
  topRightControl,
  children,
  maxWidthClass = 'max-w-3xl',
  onAddNew,
  addNewLabel = 'Add New',
  onEdit,
  canEdit = false,
  onViewAudit,
  canViewAudit = false,
  primaryActionLabel,
  onPrimaryAction,
  primaryActionIcon,
  secondaryActionLabel,
  onSecondaryAction,
  secondaryActionIcon,
  isSubmitting = false,
}) => {
  const [size, setSize] = useState<'normal' | 'minimized' | 'maximized'>('normal');

  // Reset size to normal when modal is opened
  useEffect(() => {
    if (isOpen) {
      setSize('normal');
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const badgeStyles = {
    green: 'bg-emerald-50 text-emerald-800 border-emerald-300',
    amber: 'bg-amber-50 text-amber-800 border-amber-300',
    blue: 'bg-blue-50 text-blue-800 border-blue-300',
  };

  const dotStyles = {
    green: 'bg-emerald-500',
    amber: 'bg-amber-500',
    blue: 'bg-blue-500',
  };

  // Container classes based on size
  const containerClass = size === 'maximized'
    ? 'fixed inset-0 z-50 bg-white w-full h-full flex flex-col'
    : size === 'minimized'
    ? 'fixed bottom-4 left-4 z-50 w-72 h-12 bg-white rounded-lg shadow-2xl border border-slate-300 flex flex-col overflow-hidden animate-in slide-in-from-bottom-10 duration-200'
    : 'fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-xs overflow-y-auto';

  const innerClass = size === 'maximized'
    ? 'bg-white w-full h-full flex flex-col overflow-hidden transition-all'
    : size === 'minimized'
    ? 'flex flex-col h-full'
    : `bg-white rounded-xl shadow-2xl border border-slate-300 w-full ${maxWidthClass} overflow-hidden flex flex-col my-auto transition-all animate-in fade-in zoom-in-95 duration-150`;

  return (
    <div className={containerClass}>
      <div
        className={innerClass}
        role="dialog"
        aria-modal="true"
      >
        {/* Dark Green Windows-Style Title Bar */}
        <div className="bg-[#0c4228] text-white px-4 py-2.5 flex items-center justify-between select-none">
          <div className="flex items-center gap-2.5" onClick={() => size === 'minimized' && setSize('normal')}>
            <div className="w-5 h-5 rounded border border-white/30 flex items-center justify-center bg-white/10">
              <FileText className="w-3.5 h-3.5 text-white" />
            </div>
            <span className="text-sm font-semibold tracking-wide text-white">{title}</span>
          </div>
          {/* Windows-style control buttons */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSize(size === 'minimized' ? 'normal' : 'minimized')}
              className="text-slate-300 hover:text-white p-1 rounded hover:bg-white/10 transition"
              title={size === 'minimized' ? 'Restore' : 'Minimize'}
            >
              {size === 'minimized' ? <Maximize2 className="w-3.5 h-3.5" /> : <Minus className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => setSize(size === 'maximized' ? 'normal' : 'maximized')}
              className="text-slate-300 hover:text-white p-1 rounded hover:bg-white/10 transition"
              title={size === 'maximized' ? 'Restore' : 'Maximize'}
            >
              {size === 'maximized' ? <Minimize2 className="w-3.5 h-3.5" /> : <Square className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="bg-[#c62827] hover:bg-[#b71c1c] text-white p-1 rounded transition flex items-center justify-center ml-1 shadow-xs cursor-pointer"
              title="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {size !== 'minimized' && (
          <>
            {/* Subheader: Status Badge & Optional Right Controls */}
            <div className="px-6 pt-4 pb-3 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border ${badgeStyles[badgeType]}`}
                >
                  <span className={`w-2 h-2 rounded-full ${dotStyles[badgeType]} animate-pulse`} />
                  <span>{badgeText}</span>
                </div>
              </div>
              {topRightControl && <div className="flex items-center gap-2">{topRightControl}</div>}
            </div>

            {/* Modal Body */}
            <div className="px-6 py-5 max-h-[75vh] overflow-y-auto space-y-4 text-slate-800 text-sm">
              {children}
            </div>

            {/* Standard Footer with Action Buttons */}
            <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
              {/* Left group */}
              <div className="flex items-center gap-2">
                {onAddNew && (
                  <button
                    type="button"
                    onClick={onAddNew}
                    className="px-3.5 py-1.5 bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-xs font-semibold rounded-lg shadow-2xs transition cursor-pointer"
                  >
                    {addNewLabel}
                  </button>
                )}
                <button
                  type="button"
                  onClick={onEdit}
                  disabled={!canEdit}
                  className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg border transition ${
                    canEdit
                      ? 'bg-white hover:bg-slate-100 border-slate-300 text-slate-700 cursor-pointer'
                      : 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed'
                  }`}
                >
                  Edit
                </button>
                <button
                  type="button"
                  onClick={onViewAudit}
                  disabled={!canViewAudit}
                  className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg border transition ${
                    canViewAudit
                      ? 'bg-white hover:bg-slate-100 border-slate-300 text-slate-700 cursor-pointer'
                      : 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed'
                  }`}
                >
                  View Audit
                </button>
              </div>

              {/* Right group */}
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-xs font-semibold rounded-lg shadow-2xs transition cursor-pointer"
                >
                  Cancel
                </button>

                {secondaryActionLabel && onSecondaryAction && (
                  <button
                    type="button"
                    onClick={onSecondaryAction}
                    disabled={isSubmitting}
                    className="px-4 py-2 bg-white hover:bg-emerald-50 border border-[#0c4228] text-[#0c4228] text-xs font-bold rounded-lg shadow-2xs transition flex items-center gap-1.5 cursor-pointer"
                  >
                    {secondaryActionIcon}
                    <span>{secondaryActionLabel}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={onPrimaryAction}
                  disabled={isSubmitting}
                  className="px-5 py-2 bg-[#0c4228] hover:bg-[#08301d] text-white text-xs font-bold rounded-lg shadow-xs transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {primaryActionIcon}
                  <span>{primaryActionLabel}</span>
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
