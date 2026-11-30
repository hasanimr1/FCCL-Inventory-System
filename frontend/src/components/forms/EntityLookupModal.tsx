import React, { useEffect, useState, useId, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  Search,
  X,
  Plus,
  Edit3,
  History,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Loader2,
} from 'lucide-react';
import { useDebouncedValue } from '../../utils/useDebouncedValue.ts';
import type { PaginatedResponse } from '../../utils/apiService.ts';

export interface LookupColumn<T> {
  key: string;
  header: string;
  render: (item: T) => React.ReactNode;
  className?: string;
}

export interface EntityLookupModalProps<T> {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  items: T[];
  getKey: (item: T) => string;
  getSearchText: (item: T) => string;
  columns: LookupColumn<T>[];
  searchPlaceholder?: string;
  emptyMessage?: string;
  onSelect: (item: T) => void;
  selectLabel?: string;
  onEdit?: (item: T) => void;
  onViewAudit?: (item: T) => void;
  onCreateNew?: () => void;
  createNewLabel?: string;
  maxWidthClass?: string;
  defaultPageSize?: number;
  /** Optional server-side paginated fetcher */
  fetchPage?: (
    params: { page: number; pageSize: number; search: string },
    signal: AbortSignal
  ) => Promise<PaginatedResponse<T>>;
}

export function EntityLookupModal<T>({
  isOpen,
  onClose,
  title,
  subtitle,
  items,
  getKey,
  getSearchText,
  columns,
  searchPlaceholder = 'Search records...',
  emptyMessage = 'No matching records found.',
  onSelect,
  selectLabel = 'Select',
  onEdit,
  onViewAudit,
  onCreateNew,
  createNewLabel = 'Create New',
  maxWidthClass = 'max-w-4xl',
  defaultPageSize = 25,
  fetchPage,
}: EntityLookupModalProps<T>) {
  const titleId = useId();
  const [searchQuery, setSearchQuery] = useState('');
  const debouncedQuery = useDebouncedValue(searchQuery, 150);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(defaultPageSize);

  const [serverData, setServerData] = useState<PaginatedResponse<T> | null>(null);
  const [isLoadingPage, setIsLoadingPage] = useState(false);

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const getSearchTextRef = useRef(getSearchText);
  getSearchTextRef.current = getSearchText;
  const fetchPageRef = useRef(fetchPage);
  fetchPageRef.current = fetchPage;

  useEffect(() => {
    if (!isOpen) {
      setSearchQuery('');
      setPage(1);
      return;
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCloseRef.current();
      }
    };
    document.addEventListener('keydown', handleKeyDown, true);
    return () => document.removeEventListener('keydown', handleKeyDown, true);
  }, [isOpen]);

  // Reset to page 1 when search query or pageSize changes
  useEffect(() => {
    setPage(1);
  }, [debouncedQuery, pageSize]);

  // Server-side paginated fetch if fetchPage prop is provided
  useEffect(() => {
    if (!isOpen || !fetchPageRef.current) return;
    const controller = new AbortController();
    setIsLoadingPage(true);

    fetchPageRef.current({ page, pageSize, search: debouncedQuery }, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setServerData(res);
        }
      })
      .catch(() => {
        // Fallback to local items if server fetch fails
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoadingPage(false);
        }
      });

    return () => controller.abort();
  }, [isOpen, page, pageSize, debouncedQuery]);

  const safeItems = useMemo(() => (Array.isArray(items) ? items : []), [items]);

  const filteredItems = useMemo(() => {
    const q = debouncedQuery.trim().toLowerCase();
    if (!q) return safeItems;
    return safeItems.filter((item) => (getSearchTextRef.current(item) ?? '').toLowerCase().includes(q));
  }, [safeItems, debouncedQuery]);

  const totalCount = serverData ? serverData.totalCount : filteredItems.length;
  const totalPages = serverData
    ? Math.max(1, serverData.totalPages)
    : Math.max(1, Math.ceil(filteredItems.length / pageSize));
  const safePage = Math.min(page, totalPages);

  const visibleItems = useMemo(() => {
    if (serverData) return serverData.items;
    const start = (safePage - 1) * pageSize;
    return filteredItems.slice(start, start + pageSize);
  }, [serverData, filteredItems, safePage, pageSize]);

  if (!isOpen) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[85] flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-xs"
      onClick={() => onCloseRef.current()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(e) => e.stopPropagation()}
        className={`bg-white rounded-xl shadow-2xl border border-slate-300 w-full ${maxWidthClass} overflow-hidden flex flex-col max-h-[85vh]`}
      >
        {/* Header */}
        <div className="bg-[#0c4228] text-white px-4 py-3 flex items-center justify-between">
          <div>
            <h2 id={titleId} className="text-sm font-semibold tracking-wide">
              {title}
            </h2>
            {subtitle && <p className="text-[11px] text-emerald-100/80 mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={() => onCloseRef.current()}
            aria-label="Close lookup modal"
            className="text-white/80 hover:text-white p-1 rounded hover:bg-white/10 transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search & Toolbar */}
        <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={searchPlaceholder}
              autoFocus
              className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-slate-800 focus:outline-none focus:border-[#0c4228]"
            />
          </div>

          <div className="flex items-center gap-2">
            {isLoadingPage && <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0c4228]" />}
            <span className="text-[11px] font-semibold text-slate-500">
              {totalCount} record{totalCount === 1 ? '' : 's'}
            </span>
            {onCreateNew && (
              <button
                type="button"
                onClick={() => {
                  onCloseRef.current();
                  onCreateNew();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0c4228] hover:bg-[#08301d] text-white text-xs font-bold shadow-2xs transition cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{createNewLabel}</span>
              </button>
            )}
          </div>
        </div>

        {/* Table Content (Paginated / Windowed) */}
        <div className="overflow-auto flex-1">
          {visibleItems.length === 0 ? (
            <div className="py-12 px-6 text-center text-xs text-slate-500">{emptyMessage}</div>
          ) : (
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-slate-50 border-b border-slate-200 sticky top-0 z-10">
                <tr className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                  {columns.map((col) => (
                    <th key={col.key} className={`py-2.5 px-4 ${col.className || ''}`}>
                      {col.header}
                    </th>
                  ))}
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleItems.map((item) => (
                  <tr
                    key={getKey(item)}
                    className="hover:bg-emerald-50/40 transition-colors"
                  >
                    {columns.map((col) => (
                      <td key={col.key} className={`py-2.5 px-4 text-slate-700 ${col.className || ''}`}>
                        {col.render(item)}
                      </td>
                    ))}
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {onViewAudit && (
                          <button
                            type="button"
                            onClick={() => onViewAudit(item)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-[11px] font-semibold transition cursor-pointer"
                            title="View Audit Trail"
                          >
                            <History className="w-3 h-3" />
                            <span>Audit</span>
                          </button>
                        )}
                        {onEdit && (
                          <button
                            type="button"
                            onClick={() => {
                              onEdit(item);
                              onCloseRef.current();
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-800 text-[11px] font-semibold transition cursor-pointer"
                            title="Edit Record"
                          >
                            <Edit3 className="w-3 h-3" />
                            <span>Edit</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            onSelect(item);
                            onCloseRef.current();
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#0c4228] hover:bg-[#08301d] text-white text-[11px] font-bold transition cursor-pointer"
                        >
                          <CheckCircle2 className="w-3 h-3" />
                          <span>{selectLabel}</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Footer with Pagination Controls */}
        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-[11px] text-slate-600">
            <span>Rows per page:</span>
            <select
              aria-label="Rows per page"
              value={pageSize}
              onChange={(e) => setPageSize(Number(e.target.value))}
              className="border border-slate-300 rounded px-2 py-1 bg-white text-xs font-semibold text-slate-700 focus:outline-none focus:border-[#0c4228]"
            >
              <option value={25}>25</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
            </select>
            <span className="ml-2 font-medium">
              Page {safePage} of {totalPages}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={safePage <= 1 || isLoadingPage}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>Prev</span>
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages || isLoadingPage}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold disabled:opacity-40 cursor-pointer"
            >
              <span>Next</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onCloseRef.current()}
              className="ml-2 px-4 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold transition cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
