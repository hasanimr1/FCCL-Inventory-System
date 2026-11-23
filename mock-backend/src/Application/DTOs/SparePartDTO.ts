export interface SparePartDTO {
  id: string;
  name: string;
  sku: string;
  category: string;
  plant: string;
  vendor: string;
  quantity: number;
  minimumThreshold: number;
  reorderPoint?: number;
  unitPrice: number;
  leadTime?: number;
  shelfLocation: string;
  lastRestockedDate: Date;
  status: 'Optimal' | 'Low Stock' | 'Critical Reorder';
}
