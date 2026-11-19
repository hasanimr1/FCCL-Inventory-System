import { AssetDTO, CreateAssetDTO, UpdateAssetDTO } from '../DTOs/AssetDTO';

export interface IAssetService {
  registerAsset(dto: CreateAssetDTO): Promise<AssetDTO>;
  searchAssets(filters: Partial<AssetDTO>): Promise<AssetDTO[]>;
  getAssetById(assetTag: string): Promise<AssetDTO | null>;
  editAsset(assetTag: string, dto: UpdateAssetDTO): Promise<AssetDTO>;
  changeAssetStatus(assetTag: string, status: string): Promise<AssetDTO>;
  assignEmployee(assetTag: string, employeeId: string): Promise<AssetDTO>;
  unassignEmployee(assetTag: string): Promise<AssetDTO>;
  getAssetHistory(assetTag: string): Promise<any[]>;
  archiveAsset(assetTag: string): Promise<AssetDTO>;
  requestDisposal(assetTag: string, reason: string): Promise<void>;
}
