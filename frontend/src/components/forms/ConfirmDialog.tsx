import React, { useEffect, useRef, useId } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, CheckCircle2, X } from 'lucide-react';

export interface ConfirmDialogProps {
  isOpen: boolean;
  title?: string;
  message: string;
  confirmLabel?: string;
  dismissLabel?: string;
  variant?: 'default' | 'danger' | 'warning';
  isProcessing?: boolean;
  onConfirm: () => void;
  onDismiss: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  isOpen,
  title = 'Confirm Action',
  message,
  confirmLabel = 'Yes',
  dismissLabel = 'Dismiss',
  variant = 'default',
  isProcessing = false,
  onConfirm,
  onDismiss,
}) => {
  const titleId = useId();
  const dismissBtnRef = useRef<HTMLButtonElement>(null);
  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;

  useEffect(() => {
    if (!isOpen) return;

    const timer = setTimeout(() => {
      dismissBtnRef.current?.focus();
    }, 10);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isProcessing) {
        e.stopPropagation();
        onDismissRef.current();
      }
    };

    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [isOpen, isProcessing]);

  if (!isOpen) return null;

  const confirmBtnStyle =
    variant === 'danger'
      ? 'bg-red-600 hover:bg-red-700 text-white'
      : variant === 'warning'
        ? 'bg-amber-600 hover:bg-amber-700 text-white'
        : 'bg-[#0c4228] hover:bg-[#08301d] text-white';

  const iconBoxStyle =
    variant === 'danger'
      ? 'bg-red-50 text-red-600 border-red-200'
      : variant === 'warning'
        ? 'bg-amber-50 text-amber-600 border-amber-200'
        : 'bg-emerald-50 text-[#0c4228] border-emerald-200';

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs"
      onClick={() => !isProcessing && onDismiss()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden animate-in fade-in zoom-in-95 duration-150"
      >
        <div className="bg-[#0c4228] text-white px-4 py-2.5 flex items-center justify-between">
          <span id={titleId} className="text-xs font-bold tracking-wide uppercase">
            {title}
          </span>
          <button
            type="button"
            disabled={isProcessing}
            onClick={onDismiss}
            aria-label="Close confirmation dialog"
            className="text-white/75 hover:text-white p-1 rounded hover:bg-white/10 transition cursor-pointer disabled:opacity-50"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="p-5 flex items-start gap-3.5">
          <div className={`w-10 h-10 rounded-full border flex items-center justify-center shrink-0 ${iconBoxStyle}`}>
            {variant === 'default' ? (
              <CheckCircle2 className="w-5 h-5" />
            ) : (
              <AlertTriangle className="w-5 h-5" />
            )}
          </div>
          <div className="flex-1">
            <p className="text-sm font-semibold text-slate-800 leading-relaxed">{message}</p>
          </div>
        </div>

        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2.5">
          <button
            ref={dismissBtnRef}
            type="button"
            disabled={isProcessing}
            onClick={onDismiss}
            className="px-4 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold transition cursor-pointer disabled:opacity-50"
          >
            {dismissLabel}
          </button>
          <button
            type="button"
            disabled={isProcessing}
            onClick={onConfirm}
            className={`px-4 py-1.5 rounded-lg text-xs font-bold shadow-xs transition cursor-pointer disabled:opacity-50 ${confirmBtnStyle}`}
          >
            {isProcessing ? 'Processing...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
