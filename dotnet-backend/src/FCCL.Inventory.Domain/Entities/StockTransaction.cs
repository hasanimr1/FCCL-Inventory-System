using FCCL.Inventory.Domain.Interfaces;

namespace FCCL.Inventory.Domain.Entities;

public enum TransactionType
{
    Receipt,
    Issue,
    Return,
    Transfer,
    Adjustment
}

public class StockTransaction : IPlantScoped
{
    public int Id { get; set; }
    public int SparePartId { get; set; }
    public SparePart SparePart { get; set; } = null!;
    public Guid PlantId { get; set; }
    public Plant Plant { get; set; } = null!;
    public TransactionType Type { get; set; }
    public int Quantity { get; set; }
    public DateTime Timestamp { get; set; }
    public string ActorId { get; set; } = string.Empty; // User ID
    public string Reason { get; set; } = string.Empty;
    public string? PurchaseOrderReference { get; set; }
    public int? RelatedAssetId { get; set; }
    public Asset? RelatedAsset { get; set; }
}
