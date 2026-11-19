import { SparePartDTO } from "../DTOs/SparePartDTO";

export interface ISparePartService {
  getAllSpareParts(): Promise<SparePartDTO[]>;
  getSparePartById(id: string): Promise<SparePartDTO | null>;
  restock(id: string, quantity: number, actor: string, reason: string): Promise<SparePartDTO>;
  issue(id: string, quantity: number, actor: string, reason: string): Promise<SparePartDTO>;
  return(id: string, quantity: number, actor: string, reason: string): Promise<SparePartDTO>;
  transfer(id: string, quantity: number, targetPlant: string, actor: string, reason: string): Promise<SparePartDTO>;
}
