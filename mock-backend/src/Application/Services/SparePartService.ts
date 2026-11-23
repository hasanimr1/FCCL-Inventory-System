import { ISparePartService } from '../Interfaces/ISparePartService';
import { SparePartDTO } from '../DTOs/SparePartDTO';

export class SparePartService implements ISparePartService {
  private spareParts: SparePartDTO[];

  constructor(spareParts: SparePartDTO[] = []) {
    this.spareParts = spareParts;
  }

  async getAllSpareParts(): Promise<SparePartDTO[]> {
    return this.spareParts;
  }

  async getSparePartById(id: string): Promise<SparePartDTO | null> {
    return this.spareParts.find(sp => sp.id === id) || null;
  }

  async restock(id: string, quantity: number, actor: string, reason: string): Promise<SparePartDTO> {
    const sp = this.spareParts.find(sp => sp.id === id);
    if (!sp) throw new Error('Spare part not found');

    sp.quantity += quantity;
    sp.lastRestockedDate = new Date();
    // Update status logic here if needed
    return sp;
  }

  async issue(id: string, quantity: number, actor: string, reason: string): Promise<SparePartDTO> {
    const sp = this.spareParts.find(sp => sp.id === id);
    if (!sp) throw new Error('Spare part not found');
    if (sp.quantity < quantity) throw new Error('Insufficient stock');

    sp.quantity -= quantity;
    // Update status logic here if needed
    return sp;
  }

  async return(id: string, quantity: number, actor: string, reason: string): Promise<SparePartDTO> {
    const sp = this.spareParts.find(sp => sp.id === id);
    if (!sp) throw new Error('Spare part not found');

    sp.quantity += quantity;
    // Update status logic here if needed
    return sp;
  }

  async transfer(id: string, quantity: number, targetPlant: string, actor: string, reason: string): Promise<SparePartDTO> {
    const sp = this.spareParts.find(sp => sp.id === id);
    if (!sp) throw new Error('Spare part not found');
    if (sp.quantity < quantity) throw new Error('Insufficient stock');

    // In a real system, this might create a new record for the target plant if not exist
    sp.quantity -= quantity;

    // Simplification for now
    return sp;
  }
}
