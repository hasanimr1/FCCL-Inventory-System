using FCCL.Inventory.Domain.Interfaces;

namespace FCCL.Inventory.Domain.Entities;

public class SparePart : IPlantScoped
{
    public int Id { get; set; }
    public string SKU { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string Category { get; set; } = string.Empty;
    public Guid PlantId { get; set; }
    public Plant? Plant { get; set; }
    public string? Vendor { get; set; }
    public int CurrentQuantity { get; set; }
    public int MinimumThreshold { get; set; }
    public int ReorderPoint { get; set; } = 5;
    public decimal UnitPrice { get; set; }
    public int LeadTimeDays { get; set; } = 5;
    public string ShelfLocation { get; set; } = string.Empty;
    public DateTime? LastRestocked { get; set; }

    public ICollection<StockTransaction> Transactions { get; set; } = new List<StockTransaction>();
}
