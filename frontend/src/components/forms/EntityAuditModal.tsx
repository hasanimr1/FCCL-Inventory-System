import React, { useEffect, useState, useId, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { X, History, User, Clock, FileText, Search, Loader2 } from 'lucide-react';
import { AuditLog } from '../../types/inventory.ts';
import { fetchAuditLogsFromApi } from '../../utils/apiService.ts';
import { formatPKT } from '../../utils/inventoryRules.ts';
import { useDebouncedValue } from '../../utils/useDebouncedValue.ts';

export interface EntityAuditModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  entityId?: string;
  entityType?: string;
  localLogs?: AuditLog[];
}

export const EntityAuditModal: React.FC<EntityAuditModalProps> = ({
  isOpen,
  onClose,
  title,
  entityId,
  entityType,
  localLogs = [],
}) => {
  const titleId = useId();
  const [remoteLogs, setRemoteLogs] = useState<AuditLog[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const debouncedSearch = useDebouncedValue(searchTerm, 150);

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCloseRef.current();
      }
    };
    document.addEventListener('keydown', handleKeyDown, true);

    const controller = new AbortController();
    setIsLoading(true);
    setError(null);

    fetchAuditLogsFromApi(
      {
        entityId: entityId || undefined,
        entityTypes: entityType || undefined,
      },
      controller.signal
    )
      .then((logs) => {
        if (!controller.signal.aborted) {
          setRemoteLogs(Array.isArray(logs) ? logs : []);
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setError(err instanceof Error ? err.message : 'Could not fetch audit records.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      });

    return () => {
      controller.abort();
      document.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [isOpen, entityId, entityType]);

  const combinedLogs = useMemo(() => {
    const mergedMap = new Map<string, AuditLog>();
    const addIfMatch = (log: AuditLog | null | undefined) => {
      if (!log) return;
      const logEntityId = (log.entityId ?? '').toLowerCase();
      const logSummary = (log.changesSummary ?? '').toLowerCase();
      const logType = (log.entityType ?? '').toLowerCase();
      const targetId = (entityId ?? '').toLowerCase();
      const targetType = (entityType ?? '').toLowerCase();

      const idMatch = !targetId || logEntityId === targetId || logSummary.includes(targetId);
      const typeMatch = !targetType || logType === targetType;
      if (idMatch && typeMatch) {
        const key = log.id || `${log.sequence ?? 0}-${log.timestampUtc ?? ''}`;
        mergedMap.set(key, log);
      }
    };

    if (Array.isArray(localLogs)) localLogs.forEach(addIfMatch);
    if (Array.isArray(remoteLogs)) remoteLogs.forEach(addIfMatch);

    return Array.from(mergedMap.values()).sort(
      (a, b) =>
        new Date(b.timestampUtc || 0).getTime() - new Date(a.timestampUtc || 0).getTime()
    );
  }, [localLogs, remoteLogs, entityId, entityType]);

  const filtered = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    if (!q) return combinedLogs;
    return combinedLogs.filter((log) => {
      return (
        (log.actor ?? '').toLowerCase().includes(q) ||
        (log.actorRole ?? '').toLowerCase().includes(q) ||
        (log.action ?? '').toLowerCase().includes(q) ||
        (log.changesSummary ?? '').toLowerCase().includes(q) ||
        (log.entityId ?? '').toLowerCase().includes(q)
      );
    });
  }, [combinedLogs, debouncedSearch]);

  if (!isOpen) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-xl shadow-2xl border border-slate-300 w-full max-w-3xl overflow-hidden flex flex-col max-h-[85vh]"
      >
        {/* Header */}
        <div className="bg-[#0c4228] text-white px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-emerald-300" />
            <h2 id={titleId} className="text-sm font-semibold tracking-wide">
              {title}
            </h2>
            {entityId && (
              <span className="text-[11px] font-mono bg-white/15 px-2 py-0.5 rounded text-emerald-100">
                {entityId}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close audit trail modal"
            className="text-white/80 hover:text-white p-1 rounded hover:bg-white/10 transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search & Filter */}
        <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Filter audit entries by actor, action, or change summary..."
              className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-800 focus:outline-none focus:border-[#0c4228]"
            />
          </div>
          <span className="text-[11px] font-semibold text-slate-500 whitespace-nowrap">
            {filtered.length} {filtered.length === 1 ? 'entry' : 'entries'}
          </span>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto flex-1 space-y-3">
          {error && (
            <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs">
              Note: {error} Showing cached session records.
            </div>
          )}

          {isLoading && filtered.length === 0 ? (
            <div className="py-12 flex flex-col items-center justify-center text-slate-500 text-xs gap-2">
              <Loader2 className="w-5 h-5 animate-spin text-[#0c4228]" />
              <span>Loading audit trail...</span>
            </div>
          ) : filtered.length === 0 ? (
            <div className="py-12 text-center border border-dashed border-slate-200 rounded-xl bg-slate-50/50">
              <FileText className="w-7 h-7 text-slate-300 mx-auto mb-2" />
              <p className="text-xs font-semibold text-slate-600">No audit trail entries recorded yet.</p>
              <p className="text-[11px] text-slate-400 mt-1">
                Changes made to this record will appear here with actor, timestamp, and summary.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {filtered.map((log) => (
                <div
                  key={log.id || `${log.sequence}-${log.timestampUtc}`}
                  className="p-3.5 rounded-lg border border-slate-200 bg-white hover:border-slate-300 transition shadow-2xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-bold">
                        {log.action}
                      </span>
                      <span className="text-[11px] font-mono text-slate-500">
                        {log.entityType} · {log.entityId}
                      </span>
                    </div>
                    <div className="flex items-center gap-1 text-[11px] font-mono text-slate-500">
                      <Clock className="w-3 h-3 text-slate-400" />
                      <span>{formatPKT(log.timestampUtc)}</span>
                    </div>
                  </div>
                  <p className="text-xs text-slate-700 leading-relaxed">{log.changesSummary}</p>
                  <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
                    <span className="inline-flex items-center gap-1 font-medium text-slate-700">
                      <User className="w-3 h-3 text-slate-400" />
                      {log.actor} ({log.actorRole})
                    </span>
                    {log.recordHash && (
                      <span className="font-mono text-[10px] text-slate-400">Hash: {log.recordHash}</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-[#0c4228] hover:bg-[#08301d] text-white text-xs font-bold transition cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
