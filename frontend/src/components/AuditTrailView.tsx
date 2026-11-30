import React, { useState, useMemo, Component } from 'react';
import { AuditLog } from '../types/inventory.ts';
import { formatPKT, verifyAuditHashChain } from '../utils/inventoryRules.ts';
import { useDebouncedValue } from '../utils/useDebouncedValue.ts';
import {
  ShieldCheck,
  ShieldAlert,
  Lock,
  Search,
  Filter,
  RotateCcw,
  AlertCircle,
} from 'lucide-react';

/* ------------------------------------------------------------------ */
/* Error Boundary — prevents blank screen on unexpected render errors  */
/* ------------------------------------------------------------------ */
interface EBState { hasError: boolean; message: string }
class AuditErrorBoundary extends Component<{ children: React.ReactNode }, EBState> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }
  static getDerivedStateFromError(err: unknown): EBState {
    return { hasError: true, message: err instanceof Error ? err.message : String(err) };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="p-8 flex flex-col items-center gap-3 text-center">
          <AlertCircle className="w-10 h-10 text-rose-400" />
          <p className="text-sm font-semibold text-slate-700">Audit Trail encountered an error.</p>
          <p className="text-xs text-slate-500 max-w-sm">{this.state.message}</p>
          <button
            type="button"
            onClick={() => this.setState({ hasError: false, message: '' })}
            className="mt-2 px-4 py-1.5 rounded-lg bg-[#0c4228] text-white text-xs font-bold hover:bg-[#08301d] transition cursor-pointer"
          >
            Retry
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

interface AuditTrailViewProps {
  auditLogs: AuditLog[];
  onSimulateTamper: () => void;
  onRestoreChain: () => void;
}

const MODULE_OPTIONS: { id: string; label: string }[] = [
  { id: 'Asset', label: 'Devices / Assets' },
  { id: 'Assignment', label: 'Custody & Assignments' },
  { id: 'StockItem', label: 'Spare Parts' },
  { id: 'WorkOrder', label: 'Work Orders' },
  { id: 'PurchaseRequest', label: 'Purchase Requests' },
  { id: 'PurchaseOrder', label: 'Purchase Orders' },
  { id: 'Vendor', label: 'Vendors' },
  { id: 'Employee', label: 'Employees' },
  { id: 'Category', label: 'Item Categories' },
  { id: 'Rack', label: 'Racks' },
];

type AuditCategoryFilter =
  | 'all'
  | 'creation'
  | 'updates'
  | 'custody'
  | 'approvals'
  | 'procurement'
  | 'security';

const AUDIT_CATEGORY_OPTIONS: { value: AuditCategoryFilter; label: string }[] = [
  { value: 'all', label: 'All Audit Categories' },
  { value: 'creation', label: 'Creation & Registration' },
  { value: 'updates', label: 'Updates & Edits' },
  { value: 'custody', label: 'Assignments & Custody' },
  { value: 'approvals', label: 'Approvals & Authorizations' },
  { value: 'procurement', label: 'Procurement & Stock' },
  { value: 'security', label: 'Security & Tamper Events' },
];

function matchesAuditCategory(log: AuditLog, category: AuditCategoryFilter): boolean {
  if (category === 'all') return true;
  // Guard: treat missing fields as empty string — never throw
  const action = (log.action ?? '').toLowerCase();
  const summary = (log.changesSummary ?? '').toLowerCase();
  const text = `${action} ${summary}`;

  switch (category) {
    case 'creation':
      return /creat|regist|add|new|induct/.test(text);
    case 'updates':
      return /updat|edit|modif|chang|status/.test(text);
    case 'custody':
      return /issu|assign|custod|transfer|return/.test(text);
    case 'approvals':
      return /approv|authoriz|reject|confirm/.test(text);
    case 'procurement':
      return /purchase|po |pr |restock|stock|spare/.test(text);
    case 'security':
      return /tamper|restor|lock|auth|audit|hash|login|scan/.test(text);
    default:
      return true;
  }
}

const AuditTrailViewInner: React.FC<AuditTrailViewProps> = ({
  auditLogs,
  onSimulateTamper,
  onRestoreChain,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const debouncedSearch = useDebouncedValue(searchQuery, 150);
  const [selectedModules, setSelectedModules] = useState<string[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<AuditCategoryFilter>('all');

  // Normalise logs: defend against null/undefined entries in the array
  const safeLogs = useMemo(
    () => (Array.isArray(auditLogs) ? auditLogs.filter(Boolean) : []),
    [auditLogs]
  );

  // Memoise expensive hash-chain verification so it doesn't re-run every keystroke
  const verificationResult = useMemo(() => verifyAuditHashChain(safeLogs), [safeLogs]);

  const toggleModule = (modId: string) => {
    setSelectedModules((prev) =>
      prev.includes(modId) ? prev.filter((m) => m !== modId) : [...prev, modId]
    );
  };

  const resetFilters = () => {
    setSearchQuery('');
    setSelectedModules([]);
    setSelectedCategory('all');
  };

  const filteredLogs = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return safeLogs.filter((log) => {
      // Single or multi-module filter
      if (selectedModules.length > 0) {
        const typeMatch = selectedModules.some(
          (m) => m.toLowerCase() === (log.entityType ?? '').toLowerCase()
        );
        if (!typeMatch) return false;
      }

      // Audit category filter
      if (!matchesAuditCategory(log, selectedCategory)) {
        return false;
      }

      // Search query filter — guard every field against undefined
      if (!q) return true;
      return (
        (log.actor ?? '').toLowerCase().includes(q) ||
        (log.actorRole ?? '').toLowerCase().includes(q) ||
        (log.action ?? '').toLowerCase().includes(q) ||
        (log.entityId ?? '').toLowerCase().includes(q) ||
        (log.entityType ?? '').toLowerCase().includes(q) ||
        (log.recordHash ?? '').toLowerCase().includes(q) ||
        (log.changesSummary ?? '').toLowerCase().includes(q)
      );
    });
  }, [safeLogs, debouncedSearch, selectedModules, selectedCategory]);

  const hasActiveFilters =
    searchQuery.trim() !== '' || selectedModules.length > 0 || selectedCategory !== 'all';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 uppercase tracking-wider">
            <span>Cryptographic Security &amp; Compliance</span>
            <span aria-hidden="true">·</span>
            <span>Section 11 Append-Only Ledger</span>
          </div>
          <h1 className="text-xl md:text-2xl font-bold text-slate-900 tracking-tight mt-1">
            Tamper-Evident Hash-Chained Audit Trail
          </h1>
          <p className="text-xs text-slate-600 mt-1 max-w-3xl">
            Append-only record of every create, update, assignment, and decommissioning action with cryptographic previous-block hash linkage.
          </p>
        </div>

        {/* Cryptographic Verification Status Banner */}
        <div className="flex items-center gap-2">
          {verificationResult.isValid ? (
            <div className="flex items-center gap-2 px-3.5 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold shadow-xs">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              <span>Chain Integrity: 100% Verified</span>
            </div>
          ) : (
            <div className="flex items-center gap-2 px-3.5 py-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold shadow-xs">
              <ShieldAlert className="w-4 h-4 text-rose-600 animate-pulse" />
              <span>Tampering Detected at Block #{verificationResult.brokenAtSequence}</span>
            </div>
          )}

          {verificationResult.isValid ? (
            <button
              type="button"
              onClick={onSimulateTamper}
              className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
              title="Test tamper detection by injecting an unauthorized mutation into block #2"
            >
              Simulate DB Tamper
            </button>
          ) : (
            <button
              type="button"
              onClick={onRestoreChain}
              className="px-3 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
            >
              Restore Hash Chain
            </button>
          )}
        </div>
      </div>

      {/* Search, Category Filter & Multi-Module Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm space-y-3">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search audit trail by user, action, target ID, or change description..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-[#0c4228] bg-slate-50/50"
            />
          </div>

          <div className="flex items-center gap-2">
            <div className="relative flex items-center">
              <Filter className="w-3.5 h-3.5 absolute left-2.5 text-slate-400 pointer-events-none" />
              <select
                aria-label="Filter by audit category"
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value as AuditCategoryFilter)}
                className="pl-8 pr-3 py-2 text-xs font-semibold border border-slate-200 rounded-lg bg-white text-slate-700 focus:outline-none focus:ring-1 focus:ring-[#0c4228]"
              >
                {AUDIT_CATEGORY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition cursor-pointer"
                title="Clear all filters"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>

        {/* Single & Combined Multi-Module Filter Chips */}
        <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-100">
          <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider mr-1">
            Modules:
          </span>
          <button
            type="button"
            onClick={() => setSelectedModules([])}
            className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition cursor-pointer ${selectedModules.length === 0
                ? 'bg-[#0c4228] text-white border-[#0c4228]'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
          >
            All Modules
          </button>
          {MODULE_OPTIONS.map((mod) => {
            const active = selectedModules.includes(mod.id);
            return (
              <button
                key={mod.id}
                type="button"
                onClick={() => toggleModule(mod.id)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition cursor-pointer ${active
                    ? 'bg-emerald-50 text-[#0c4228] border-[#0c4228] ring-1 ring-[#0c4228]/20'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
              >
                {mod.label}
              </button>
            );
          })}
          <span className="ml-auto text-[11px] font-medium text-slate-500">
            Showing {filteredLogs.length} of {safeLogs.length}
          </span>
        </div>
      </div>

      {/* Audit Log Table */}
      <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold uppercase tracking-wider">
                <th className="py-3 px-4">Seq #</th>
                <th className="py-3 px-4">Timestamp (PKT)</th>
                <th className="py-3 px-4">Actor &amp; Role</th>
                <th className="py-3 px-4">Module</th>
                <th className="py-3 px-4">Action</th>
                <th className="py-3 px-4">Target Entity</th>
                <th className="py-3 px-4">Block Hash (Chained)</th>
                <th className="py-3 px-4">Changes &amp; Before/After</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 px-4 text-center text-slate-500">
                    No audit log entries match the selected module/category filters.
                  </td>
                </tr>
              ) : (
                filteredLogs.map((log) => {
                  const isTamperedRow =
                    !verificationResult.isValid && log.sequence === verificationResult.brokenAtSequence;

                  return (
                    <tr
                      key={log.id}
                      className={`transition-colors ${isTamperedRow
                          ? 'bg-rose-50/70 border-l-4 border-rose-500'
                          : 'hover:bg-slate-50/70'
                        }`}
                    >
                      {/* Sequence */}
                      <td className="py-3 px-4 font-mono font-bold text-slate-900">
                        #{log.sequence ?? '—'}
                      </td>

                      {/* Timestamp */}
                      <td className="py-3 px-4 font-mono text-slate-600 whitespace-nowrap">
                        {log.timestampUtc ? formatPKT(log.timestampUtc) : '—'}
                      </td>

                      {/* Actor */}
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{log.actor ?? '—'}</div>
                        <div className="text-[10px] text-slate-400 font-mono">{log.actorRole ?? ''}</div>
                      </td>

                      {/* Module */}
                      <td className="py-3 px-4">
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-bold">
                          {log.entityType ?? '—'}
                        </span>
                      </td>

                      {/* Action */}
                      <td className="py-3 px-4 font-semibold text-slate-800">
                        {log.action ?? '—'}
                      </td>

                      {/* Target */}
                      <td className="py-3 px-4">
                        <span className="font-mono bg-slate-100 px-1.5 py-0.5 rounded text-slate-800 font-medium">
                          {log.entityId ?? '—'}
                        </span>
                      </td>

                      {/* Cryptographic Hashes */}
                      <td className="py-3 px-4 font-mono text-[11px]">
                        <div className="flex items-center gap-1 text-slate-900 font-bold">
                          <Lock className="w-2.5 h-2.5 text-slate-400" />
                          <span>{log.recordHash ?? '—'}</span>
                        </div>
                        <div className="text-slate-400 text-[10px] mt-0.5">
                          Prev: {log.previousHash ?? '—'}
                        </div>
                      </td>

                      {/* Summary */}
                      <td className="py-3 px-4 text-slate-600 max-w-sm">
                        {log.changesSummary ?? '—'}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export const AuditTrailView: React.FC<AuditTrailViewProps> = (props) => (
  <AuditErrorBoundary>
    <AuditTrailViewInner {...props} />
  </AuditErrorBoundary>
);
