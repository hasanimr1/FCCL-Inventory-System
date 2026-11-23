import { IAssetService } from '../Interfaces/IAssetService';
import { AssetDTO, CreateAssetDTO, UpdateAssetDTO } from '../DTOs/AssetDTO';

export class AssetService implements IAssetService {
  private assets: AssetDTO[];

  constructor(assets: AssetDTO[]) {
    this.assets = assets;
  }

  async registerAsset(dto: CreateAssetDTO): Promise<AssetDTO> {
    const asset: AssetDTO = {
      ...dto,
      lifecycleStatus: 'In Use', // Default status
    };
    this.assets.push(asset);
    return asset;
  }

  async searchAssets(filters: Partial<AssetDTO>): Promise<AssetDTO[]> {
    return this.assets.filter(asset => {
      return Object.entries(filters).every(([key, value]) => (asset as any)[key] === value);
    });
  }

  async getAssetById(assetTag: string): Promise<AssetDTO | null> {
    return this.assets.find(a => a.assetTag === assetTag) || null;
  }

  async editAsset(assetTag: string, dto: UpdateAssetDTO): Promise<AssetDTO> {
    const index = this.assets.findIndex(a => a.assetTag === assetTag);
    if (index === -1) throw new Error('Asset not found');
    this.assets[index] = { ...this.assets[index], ...dto };
    return this.assets[index];
  }

  async changeAssetStatus(assetTag: string, status: string): Promise<AssetDTO> {
    return this.editAsset(assetTag, { lifecycleStatus: status });
  }

  async assignEmployee(assetTag: string, employeeId: string): Promise<AssetDTO> {
    return this.editAsset(assetTag, { assignedEmployeeId: employeeId });
  }

  async unassignEmployee(assetTag: string): Promise<AssetDTO> {
    return this.editAsset(assetTag, { assignedEmployeeId: undefined });
  }

  async getAssetHistory(assetTag: string): Promise<any[]> {
    // Implementation for history tracking
    return [];
  }

  async archiveAsset(assetTag: string): Promise<AssetDTO> {
    return this.changeAssetStatus(assetTag, 'Decommissioned');
  }

  async requestDisposal(assetTag: string, reason: string): Promise<void> {
    // Logic for disposal request
  }
}
