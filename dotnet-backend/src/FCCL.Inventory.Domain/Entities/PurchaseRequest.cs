using FCCL.Inventory.Domain.Interfaces;

namespace FCCL.Inventory.Domain.Entities;

public class PurchaseRequest : IPlantScoped
{
    public int Id { get; set; }
    public string PrNumber { get; set; } = string.Empty;
    public string Title { get; set; } = string.Empty;
    public string Department { get; set; } = string.Empty;
    public string? Justification { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public string Status { get; set; } = "Pending Approval";
    public string? TargetVendorId { get; set; }
    public decimal TotalEstimatedCostPKR { get; set; }
    public Guid PlantId { get; set; }
    public Plant? Plant { get; set; }
    public List<PurchaseOrderItem> Items { get; set; } = new();
}
