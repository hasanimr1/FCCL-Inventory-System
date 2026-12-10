using FCCL.Inventory.Domain.Interfaces;

namespace FCCL.Inventory.Domain.Entities;

public enum AssetStatus
{
    InUse,
    InStock,
    UnderRepair,
    Damaged,
    Missing,
    Disposed
}

public class Asset : IPlantScoped
{
    public int Id { get; set; }
    public string AssetTag { get; set; } = string.Empty; // Unique
    public string SerialNumber { get; set; } = string.Empty;
    public string Type { get; set; } = string.Empty;
    public string Brand { get; set; } = string.Empty;
    public string Model { get; set; } = string.Empty;
    public Guid PlantId { get; set; }
    public Plant? Plant { get; set; }
    public string Location { get; set; } = string.Empty;
    public int? RackId { get; set; }
    public Rack? Rack { get; set; }
    public double? RackUnitStart { get; set; }
    public double? RackUnitHeight { get; set; }
    public string? RackFace { get; set; }
    public string? Vendor { get; set; }
    public AssetStatus Status { get; set; }
    public DateTime PurchaseDate { get; set; }
    public decimal PurchaseCost { get; set; }
    public DateTime? WarrantyStartDate { get; set; }
    public DateTime? WarrantyEndDate { get; set; }
    public int? AssignedEmployeeId { get; set; }
    public Employee? AssignedEmployee { get; set; }
    public string? Notes { get; set; }

    // Specifications stored as JSON
    public string? CustomSpecifications { get; set; }

    public ICollection<WorkOrder> WorkOrders { get; set; } = new List<WorkOrder>();
}
