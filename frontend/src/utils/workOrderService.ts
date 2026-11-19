import { WorkOrder, WorkOrderStatus, WorkOrderPriority, WorkType, PlantId } from '../types/inventory.ts';

export const createWorkOrder = (
  data: Partial<WorkOrder>,
  reporterName: string,
  plantId: PlantId
): WorkOrder => {
  return {
    id: `wo_${Date.now()}`,
    workOrderNumber: `WO-${Date.now().toString().slice(-6)}`,
    title: data.title || 'New Work Order',
    assetId: data.assetId,
    assetTag: data.assetTag,
    plantId: plantId,
    locationRoom: data.locationRoom,
    priority: data.priority || 'Medium',
    reporterName: reporterName,
    createdAt: new Date().toISOString(),
    workType: data.workType || 'Maintenance',
    status: 'New',
    notes: data.notes || '',
  } as WorkOrder;
};

export const updateWorkOrder = (
  workOrder: WorkOrder,
  updates: Partial<WorkOrder>
): WorkOrder => {
  return { ...workOrder, ...updates };
};
