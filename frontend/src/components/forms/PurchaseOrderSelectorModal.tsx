import React, { useState } from 'react';
import { FormModalWindow } from './FormModalWindow.tsx';
import { PurchaseOrder } from '../../types/inventory.ts';
import { Search } from 'lucide-react';

interface PurchaseOrderSelectorModalProps {
  isOpen: boolean;
  onClose: () => void;
  completedPOs: PurchaseOrder[];
  onSelectPO: (po: PurchaseOrder) => void;
}

export const PurchaseOrderSelectorModal: React.FC<PurchaseOrderSelectorModalProps> = ({
  isOpen,
  onClose,
  completedPOs,
  onSelectPO,
}) => {
  const [searchQuery, setSearchQuery] = useState('');

  const filteredPOs = completedPOs.filter((po) =>
    po.orderNo.toLowerCase().includes(searchQuery.toLowerCase()) ||
    po.vendorName.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <FormModalWindow
      isOpen={isOpen}
      onClose={onClose}
      title="Select Purchase Order"
      badgeText="Approved POs"
      maxWidthClass="max-w-4xl"
      primaryActionLabel="Close"
      onPrimaryAction={onClose}
    >
      <div className="space-y-4">
        <div className="relative">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Search by PO# or Vendor..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-[#0c4228]"
          />
        </div>

        <div className="border border-slate-200 rounded-lg overflow-hidden">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50">
              <tr>
                <th className="p-3 font-semibold text-slate-600">PO#</th>
                <th className="p-3 font-semibold text-slate-600">Vendor</th>
                <th className="p-3 font-semibold text-slate-600">Date</th>
                <th className="p-3 font-semibold text-slate-600">Items</th>
                <th className="p-3 font-semibold text-slate-600">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredPOs.map((po) => (
                <tr
                  key={po.id}
                  className="hover:bg-slate-50 cursor-pointer"
                  onClick={() => {
                    onSelectPO(po);
                    onClose();
                  }}
                >
                  <td className="p-3 font-mono font-bold text-[#0c4228]">{po.orderNo}</td>
                  <td className="p-3 font-medium text-slate-800">{po.vendorName}</td>
                  <td className="p-3 font-mono text-slate-600">{po.date}</td>
                  <td className="p-3 font-mono text-slate-600">{po.items.length}</td>
                  <td className="p-3 font-mono font-bold text-slate-900">PKR {po.totalPKR.toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </FormModalWindow>
  );
};
