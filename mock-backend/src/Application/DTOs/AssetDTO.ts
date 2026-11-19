export interface AssetDTO {
  assetTag: string;
  serialNumber: string;
  assetType: string;
  brand: string;
  model: string;
  lifecycleStatus: string;
  plant: string;
  location: string;
  assignedEmployeeId?: string;
  vendorId?: string;
  purchaseDate: Date;
  purchaseCost: number;
  warrantyStartDate?: Date;
  warrantyEndDate?: Date;
  macAddress?: string;
  hostname?: string;
  ipAddress?: string;
  customSpecifications?: Record<string, any>;
  notes?: string;
  supportingDocuments?: string[];
}

export interface CreateAssetDTO extends Omit<AssetDTO, 'lifecycleStatus'> {
  // initial status might be set by default
}

export interface UpdateAssetDTO extends Partial<Omit<AssetDTO, 'assetTag'>> {}
