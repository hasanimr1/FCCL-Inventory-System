import { Request, Response } from 'express';
import { ISparePartService } from '../../Application/Interfaces/ISparePartService';

export class SparePartsController {
  private sparePartService: ISparePartService;

  constructor(sparePartService: ISparePartService) {
    this.sparePartService = sparePartService;
  }

  async getAllSpareParts(req: Request, res: Response) {
    try {
      const spareParts = await this.sparePartService.getAllSpareParts();
      res.json(spareParts);
    } catch (error: any) {
      res.status(400).json({ error: error.message });
    }
  }

  async getSparePart(req: Request, res: Response) {
    try {
      const sparePart = await this.sparePartService.getSparePartById(req.params.id);
      if (!sparePart) return res.status(404).json({ error: 'Spare part not found' });
      res.json(sparePart);
    } catch (error: any) {
      res.status(400).json({ error: error.message });
    }
  }

  async restock(req: Request, res: Response) {
    try {
      const { quantity, actor, reason } = req.body;
      const sparePart = await this.sparePartService.restock(req.params.id, quantity, actor, reason);
      res.json(sparePart);
    } catch (error: any) {
      res.status(400).json({ error: error.message });
    }
  }

  async issue(req: Request, res: Response) {
    try {
      const { quantity, actor, reason } = req.body;
      const sparePart = await this.sparePartService.issue(req.params.id, quantity, actor, reason);
      res.json(sparePart);
    } catch (error: any) {
      res.status(400).json({ error: error.message });
    }
  }
}
