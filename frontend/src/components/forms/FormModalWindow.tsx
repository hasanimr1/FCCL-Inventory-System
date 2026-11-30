import React, { useState, useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X, Minus, Square, FileText, Maximize2, Minimize2 } from 'lucide-react';

/* ==========================================================================
   Global Minimized Tabs Store & Dock
   ========================================================================== */

export interface MinimizedTabItem {
  id: string;
  title: string;
  badgeText: string;
  restore: () => void;
  close: () => void;
}

type Listener = () => void;

class MinimizedTabsStore {
  private tabs: MinimizedTabItem[] = [];
  private listeners: Set<Listener> = new Set();

  getTabs(): MinimizedTabItem[] {
    return this.tabs;
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  register(tab: MinimizedTabItem): void {
    this.tabs = [...this.tabs.filter((t) => t.id !== tab.id), tab];
    this.notify();
  }

  unregister(id: string): void {
    const next = this.tabs.filter((t) => t.id !== id);
    if (next.length !== this.tabs.length) {
      this.tabs = next;
      this.notify();
    }
  }

  private notify(): void {
    this.listeners.forEach((l) => l());
  }
}

export const minimizedTabsStore = new MinimizedTabsStore();

export function useMinimizedTabs(): MinimizedTabItem[] {
  const [tabs, setTabs] = useState<MinimizedTabItem[]>(() => minimizedTabsStore.getTabs());

  useEffect(() => {
    return minimizedTabsStore.subscribe(() => {
      setTabs(minimizedTabsStore.getTabs());
    });
  }, []);

  return tabs;
}

/**
 * Minimized Tabs Dock:
 * - Resting state: Neatly stacked deck/pile in bottom-left corner with indicator badge
 * - Hover state: Smooth animated transition where tabs scatter/fan out in an organized horizontal line/rack
 */
export const MinimizedTabsDock: React.FC = () => {
  const tabs = useMinimizedTabs();
  const [isHovered, setIsHovered] = useState(false);

  if (tabs.length === 0) return null;

  return (
    <div
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      className="fixed bottom-4 left-4 z-50 select-none group pointer-events-auto"
    >
      {/* Resting state pill indicator */}
      {!isHovered && tabs.length > 1 && (
        <div className="absolute -top-7 left-2 bg-slate-900/90 text-white text-[10px] font-semibold px-2.5 py-0.5 rounded-full shadow-md flex items-center gap-1.5 backdrop-blur-xs animate-pulse">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
          <span>{tabs.length} Minimized Forms · Hover to browse shelf</span>
        </div>
      )}

      {/* Tabs Container: Pile when resting, organized vertical shelf when hovered */}
      <div
        className={`transition-all duration-300 ease-out flex ${isHovered
            ? 'flex-col-reverse gap-2.5 p-3 bg-slate-900/70 rounded-xl backdrop-blur-md shadow-2xl border border-white/20 max-h-[80vh] overflow-y-auto'
            : 'relative h-14 w-80'
          }`}
      >
        {tabs.map((tab, idx) => {
          const stackStyle: React.CSSProperties = isHovered
            ? { transform: 'none', position: 'relative' }
            : {
              position: 'absolute',
              bottom: `${idx * 6}px`,
              left: `${idx * 6}px`,
              zIndex: 10 + idx,
            };

          return (
            <div
              key={tab.id}
              style={stackStyle}
              onClick={tab.restore}
              className={`w-80 h-13 bg-white rounded-lg shadow-xl border border-slate-300 flex items-center justify-between px-3.5 cursor-pointer transition-all duration-200 ${isHovered
                  ? 'hover:translate-x-2 hover:shadow-2xl hover:border-[#0c4228] bg-white'
                  : 'hover:shadow-2xl'
                }`}
            >
              <div className="flex items-center gap-2.5 overflow-hidden">
                <div className="w-7 h-7 rounded-md bg-[#0c4228] text-white flex items-center justify-center shrink-0 shadow-2xs">
                  <FileText className="w-4 h-4" />
                </div>
                <div className="overflow-hidden">
                  <div className="text-xs font-bold text-slate-800 truncate" title={tab.title}>
                    {tab.title}
                  </div>
                  <div className="text-[10px] text-slate-500 truncate font-medium">
                    {tab.badgeText}
                  </div>
                </div>
              </div>

              <div
                className="flex items-center gap-1 shrink-0 ml-2"
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={tab.restore}
                  className="p-1.5 rounded text-slate-500 hover:text-[#0c4228] hover:bg-slate-100 transition cursor-pointer"
                  title="Restore window"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={tab.close}
                  className="p-1.5 rounded text-slate-400 hover:text-white hover:bg-red-600 transition cursor-pointer"
                  title="Close form"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

/* ==========================================================================
   FormModalWindow Component
   ========================================================================== */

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
  onRequestCancel?: () => void;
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
  onRequestCancel,
}) => {
  const modalId = useId();
  const titleId = useId();
  const [size, setSize] = useState<'normal' | 'minimized' | 'maximized'>('normal');
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const onRequestCancelRef = useRef(onRequestCancel);
  onRequestCancelRef.current = onRequestCancel;

  // Strictly ensure size resets to 'normal' whenever modal opens or closes
  useEffect(() => {
    setSize('normal');
    if (!isOpen) {
      minimizedTabsStore.unregister(modalId);
    }
  }, [isOpen, modalId]);

  // Synchronize minimized state with global MinimizedTabsStore
  useEffect(() => {
    if (size === 'minimized' && isOpen) {
      minimizedTabsStore.register({
        id: modalId,
        title,
        badgeText,
        restore: () => setSize('normal'),
        close: () => {
          setSize('normal');
          onCloseRef.current();
        },
      });
    } else {
      minimizedTabsStore.unregister(modalId);
    }

    return () => {
      minimizedTabsStore.unregister(modalId);
    };
  }, [size, isOpen, modalId, title, badgeText]);

  // Guaranteed safe close that resets state to 'normal'
  const handleClose = () => {
    if (onRequestCancelRef.current) {
      onRequestCancelRef.current();
      return;
    }
    setSize('normal');
    minimizedTabsStore.unregister(modalId);
    onCloseRef.current();
  };

  useEffect(() => {
    if (!isOpen || size === 'minimized') return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) {
        if (onRequestCancelRef.current) {
          onRequestCancelRef.current();
        } else {
          setSize('normal');
          minimizedTabsStore.unregister(modalId);
          onCloseRef.current();
        }
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, size, isSubmitting, modalId]);

  if (!isOpen) return null;

  // If minimized, its representation is rendered in MinimizedTabsDock!
  if (size === 'minimized') {
    return null;
  }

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

  const containerClass =
    size === 'maximized'
      ? 'fixed inset-0 z-50 bg-white w-full h-full flex flex-col'
      : 'fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-xs overflow-y-auto';

  const innerClass =
    size === 'maximized'
      ? 'bg-white w-full h-full flex flex-col overflow-hidden transition-all'
      : `bg-white rounded-xl shadow-2xl border border-slate-300 w-full ${maxWidthClass} overflow-hidden flex flex-col my-auto transition-all animate-in fade-in zoom-in-95 duration-150`;

  return createPortal(
    <div className={containerClass}>
      <div className={innerClass} role="dialog" aria-modal="true" aria-labelledby={titleId}>
        {/* Dark Green Windows-Style Title Bar */}
        <div className="bg-[#0c4228] text-white px-4 py-2.5 flex items-center justify-between select-none">
          <div className="flex items-center gap-2.5">
            <div className="w-5 h-5 rounded border border-white/30 flex items-center justify-center bg-white/10">
              <FileText className="w-3.5 h-3.5 text-white" />
            </div>
            <span id={titleId} className="text-sm font-semibold tracking-wide text-white">{title}</span>
          </div>

          {/* Windows-style control buttons */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSize('minimized')}
              className="text-slate-300 hover:text-white p-1 rounded hover:bg-white/10 transition cursor-pointer"
              title="Minimize to dock"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setSize(size === 'maximized' ? 'normal' : 'maximized')}
              className="text-slate-300 hover:text-white p-1 rounded hover:bg-white/10 transition cursor-pointer"
              title={size === 'maximized' ? 'Restore' : 'Maximize'}
            >
              {size === 'maximized' ? <Minimize2 className="w-3.5 h-3.5" /> : <Square className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={handleClose}
              className="bg-[#c62827] hover:bg-[#b71c1c] text-white p-1 rounded transition flex items-center justify-center ml-1 shadow-xs cursor-pointer"
              title="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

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

        {/* Modal Footer / Form Actions */}
        <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 select-none">
          <div className="flex items-center gap-2">
            {onAddNew && (
              <button
                type="button"
                onClick={onAddNew}
                className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold shadow-2xs transition cursor-pointer"
              >
                {addNewLabel}
              </button>
            )}
            {canEdit && onEdit && (
              <button
                type="button"
                onClick={onEdit}
                className="px-3 py-1.5 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-semibold shadow-2xs transition cursor-pointer"
              >
                Edit
              </button>
            )}
            {canViewAudit && onViewAudit && (
              <button
                type="button"
                onClick={onViewAudit}
                className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-600 text-xs font-semibold shadow-2xs transition cursor-pointer"
              >
                Audit Trail
              </button>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            {onSecondaryAction ? (
              <button
                type="button"
                onClick={onSecondaryAction}
                disabled={isSubmitting}
                className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold transition cursor-pointer disabled:opacity-50"
              >
                {secondaryActionIcon}
                <span>{secondaryActionLabel || 'Cancel'}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleClose}
                disabled={isSubmitting}
                className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold transition cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
            )}
            <button
              type="button"
              onClick={onPrimaryAction}
              disabled={isSubmitting}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0c4228] hover:bg-[#08301d] text-white text-xs font-bold shadow-xs transition cursor-pointer disabled:opacity-50"
            >
              {primaryActionIcon}
              <span>{primaryActionLabel}</span>
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
