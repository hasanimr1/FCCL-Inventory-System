import { Request, Response } from 'express';
import { IAssetService } from '../../Application/Interfaces/IAssetService';

export class AssetController {
  private assetService: IAssetService;

  constructor(assetService: IAssetService) {
    this.assetService = assetService;
  }

  async registerAsset(req: Request, res: Response) {
    try {
      const asset = await this.assetService.registerAsset(req.body);
      res.status(201).json(asset);
    } catch (error: any) {
      res.status(400).json({ error: error.message });
    }
  }

  async searchAssets(req: Request, res: Response) {
    try {
      const assets = await this.assetService.searchAssets(req.query);
      res.json(assets);
    } catch (error: any) {
      res.status(400).json({ error: error.message });
    }
  }

  async getAsset(req: Request, res: Response) {
    try {
      const asset = await this.assetService.getAssetById(req.params.id);
      if (!asset) return res.status(404).json({ error: 'Asset not found' });
      res.json(asset);
    } catch (error: any) {
      res.status(400).json({ error: error.message });
    }
  }

  async updateAsset(req: Request, res: Response) {
    try {
      const asset = await this.assetService.editAsset(req.params.id, req.body);
      res.json(asset);
    } catch (error: any) {
      res.status(400).json({ error: error.message });
    }
  }
}
