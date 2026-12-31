import React, { useState } from 'react';
import {
  WorkOrder,
  WorkOrderStatus,
  Asset,
  Plant,
  PlantId,
  ItemCategory,
  Employee,
  Vendor,
  AuditLog,
  UserRole,
} from '../types/inventory.ts';
import { CreateWorkOrderModal, CreateItemCategoryModal, ConfirmDialog } from './forms/index.ts';
import { formatPKT, getDeviceNumber } from '../utils/inventoryRules.ts';
import {
  Wrench,
  Plus,
  CheckCircle2,
  Clock,
  AlertTriangle,
  User,
  Filter,
  Search,
  Trash2,
} from 'lucide-react';

interface WorkOrdersViewProps {
  workOrders: WorkOrder[];
  assets: Asset[];
  plants: Plant[];
  selectedPlant: PlantId | 'all';
  onAddWorkOrder: (order: Omit<WorkOrder, 'id' | 'workOrderNumber' | 'createdAt'> & { code?: string }) => void;
  onUpdateStatus: (orderId: string, status: WorkOrderStatus) => void;
  onDeleteWorkOrder?: (orderId: string) => Promise<void> | void;
  currentRole?: UserRole;
  itemCategories?: ItemCategory[];
  employees?: Employee[];
  vendors?: Vendor[];
  auditLogs?: AuditLog[];
  onSaveCategory?: (cat: ItemCategory, originalCode?: string) => Promise<void> | void;
}

export const WorkOrdersView: React.FC<WorkOrdersViewProps> = ({
  workOrders,
  assets,
  plants,
  selectedPlant,
  onAddWorkOrder,
  onUpdateStatus,
  onDeleteWorkOrder,
  currentRole = 'Admin',
  itemCategories = [],
  employees = [],
  vendors = [],
  auditLogs = [],
  onSaveCategory,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
  const [deleteTargetOrder, setDeleteTargetOrder] = useState<WorkOrder | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const isAdmin = currentRole === 'Admin';
  const scopedOrders = workOrders.filter((wo) => {
    if (selectedPlant !== 'all' && wo.plantId !== selectedPlant) return false;
    if (statusFilter !== 'all' && wo.status !== statusFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return (
        wo.workOrderNumber.toLowerCase().includes(q) ||
        wo.title.toLowerCase().includes(q) ||
        (wo.assetTag ?? '').toLowerCase().includes(q) ||
        (wo.assignedResponsiblePerson ?? wo.reporterName ?? '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 uppercase tracking-wider">
            <span>Maintenance &amp; Change Authorization</span>
            <span aria-hidden="true">·</span>
            <span>Technician Attributed Work Orders</span>
          </div>
          <h1 className="text-xl md:text-2xl font-bold text-slate-900 tracking-tight mt-1">
            IT Infrastructure Maintenance Orders
          </h1>
          <p className="text-xs text-slate-600 mt-1">
            Authorize hardware changes to automatically correlate with Go agent hardware detections and suppress false unauthorized alerts.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start md:self-auto">
          <button
            onClick={() => setIsCategoryModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-300 hover:bg-emerald-100 rounded-lg transition-colors shadow-2xs cursor-pointer"
            title="Form F-02: Enter Item categories"
          >
            <span>+ Item Category</span>
          </button>
          <button
            onClick={() => setIsAddModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-[#0c4228] hover:bg-[#08301d] rounded-lg transition-colors shadow-xs cursor-pointer"
            title="Form F-05: Create Work Order"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Create Work Order</span>
          </button>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm space-y-3">
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search work orders by number, title, serial number, technician..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-slate-800 bg-slate-50/50"
            />
          </div>

          <div className="flex items-center gap-2">
            <Filter className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="text-xs border border-slate-200 rounded-lg px-2.5 py-2 bg-white text-slate-700 focus:outline-none"
            >
              <option value="all">All Statuses ({workOrders.length})</option>
              <option value="New">New</option>
              <option value="Approved">Approved</option>
              <option value="Assigned">Assigned</option>
              <option value="In Progress">In Progress</option>
              <option value="On Hold">On Hold</option>
              <option value="Resolved">Resolved</option>
              <option value="Closed">Closed</option>
              <option value="Reopened">Reopened</option>
              <option value="Open">Open (Legacy)</option>
              <option value="Completed">Completed (Legacy)</option>
            </select>
          </div>
        </div>
      </div>

      {/* Orders Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {scopedOrders.length === 0 ? (
          <div className="col-span-full bg-white border border-slate-200 rounded-xl p-12 text-center text-slate-500 text-xs">
            No work orders match the selected filters.
          </div>
        ) : (
          scopedOrders.map((order) => {
            const plant = plants.find((p) => p.id === order.plantId);

            return (
              <div
                key={order.id}
                className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm flex flex-col justify-between hover:border-slate-300 transition-all space-y-3"
              >
                <div>
                  <div className="flex items-start justify-between">
                    <div>
                      <span className="font-mono text-xs font-bold text-slate-900 block">
                        {order.workOrderNumber}
                      </span>
                      <span className="text-[10px] text-slate-400 font-mono">
                        {plant?.name || order.plantId}
                      </span>
                    </div>

                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${order.priority === 'Critical'
                        ? 'bg-rose-50 text-rose-700 border border-rose-200'
                        : order.priority === 'High'
                          ? 'bg-amber-50 text-amber-800 border border-amber-200'
                          : 'bg-slate-100 text-slate-700'
                        }`}
                    >
                      {order.priority}
                    </span>
                  </div>

                  <h3 className="text-sm font-bold text-slate-900 mt-2 line-clamp-2">
                    {order.title}
                  </h3>

                  <div className="mt-2.5 p-2 rounded bg-slate-50 border border-slate-100 text-xs text-slate-700 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-400">Target Device:</span>
                      <span className="font-semibold text-slate-900">
                        {(() => {
                          const target = assets.find((a) => a.id === order.assetId || a.assetTag === order.assetTag);
                          return target ? `Device #${getDeviceNumber(target, assets)} (SN: ${target.serialNumber})` : order.assetTag;
                        })()}
                      </span>
                    </div>
                    {((order as any).authorizedHardwareChange) && (
                      <div className="flex items-center justify-between">
                        <span className="text-slate-400">Authorized Change:</span>
                        <span className="font-semibold text-emerald-800">{(order as any).authorizedHardwareChange}</span>
                      </div>
                    )}
                    <div className="flex items-center justify-between">
                      <span className="text-slate-400">Technician:</span>
                      <span className="font-medium text-slate-800">
                        {order.assignedResponsiblePerson ?? (order as any).technicianName ?? order.reporterName ?? '—'}
                      </span>
                    </div>
                  </div>

                  {((order as any).notes || order.completionNotes) && (
                    <p className="text-xs text-slate-500 mt-2 line-clamp-2 italic">
                      "{(order as any).notes ?? order.completionNotes}"
                    </p>
                  )}
                </div>

                <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
                  <span className="text-[10px] text-slate-400 font-mono">
                    {formatPKT(order.createdAt)}
                  </span>

                  <div className="flex items-center gap-1.5">
                    <select
                      value={order.status}
                      disabled={!isAdmin && order.status === 'Approved'}
                      title={!isAdmin && order.status === 'Approved' ? 'Approved work orders can only be modified by Admin' : 'Update work order status'}
                      onChange={(e) => onUpdateStatus(order.id, e.target.value as WorkOrderStatus)}
                      className="border border-slate-300 rounded px-2 py-1 font-semibold text-xs bg-white text-slate-800 focus:outline-none disabled:bg-slate-100 disabled:text-slate-500"
                    >
                      <option value="New">New</option>
                      <option value="Approved" disabled={!isAdmin}>Approved</option>
                      <option value="Assigned">Assigned</option>
                      <option value="In Progress">In Progress</option>
                      <option value="On Hold">On Hold</option>
                      <option value="Resolved">Resolved</option>
                      <option value="Closed">Closed</option>
                      <option value="Reopened">Reopened</option>
                    </select>
                    {isAdmin && onDeleteWorkOrder && (
                      <button
                        type="button"
                        onClick={() => setDeleteTargetOrder(order)}
                        aria-label={`Delete work order ${order.workOrderNumber}`}
                        className="p-1.5 rounded border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 cursor-pointer"
                        title="Delete work order"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* =========================================================================
          Form F-05: Create Work Order Modal
          ========================================================================= */}
      <CreateWorkOrderModal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        currentRole={currentRole}
        unapprovedOrders={workOrders.filter((w) => w.status === 'New' || w.status === 'Open' || w.status === 'In Progress')}
        assets={assets}
        itemCategories={itemCategories}
        employees={employees}
        vendors={vendors}
        auditLogs={auditLogs}
        onSaveWorkOrder={(orderData) => {
          return onAddWorkOrder(orderData);
        }}
        onOpenCreateCategory={() => setIsCategoryModalOpen(true)}
      />

      {/* =========================================================================
          Form F-02: Create Item Category Modal
          ========================================================================= */}
      <CreateItemCategoryModal
        isOpen={isCategoryModalOpen}
        onClose={() => setIsCategoryModalOpen(false)}
        existingCategories={itemCategories}
        auditLogs={auditLogs}
        onSaveCategory={(cat, origCode) => onSaveCategory && onSaveCategory(cat, origCode)}
      />

      <ConfirmDialog
        isOpen={deleteTargetOrder !== null}
        title="Delete Work Order"
        message={deleteError ? deleteError : `Delete work order ${deleteTargetOrder?.workOrderNumber} ("${deleteTargetOrder?.title}")?`}
        confirmLabel="Delete"
        dismissLabel="Cancel"
        variant="warning"
        isProcessing={isDeleting}
        onConfirm={async () => {
          if (!deleteTargetOrder || !onDeleteWorkOrder) return;
          setIsDeleting(true);
          setDeleteError(null);
          try {
            await onDeleteWorkOrder(deleteTargetOrder.id);
            setDeleteTargetOrder(null);
          } catch (err) {
            setDeleteError(err instanceof Error ? err.message : 'Failed to delete work order.');
          } finally {
            setIsDeleting(false);
          }
        }}
        onDismiss={() => {
          setDeleteTargetOrder(null);
          setDeleteError(null);
        }}
      />
    </div>
  );
};
