using FCCL.Inventory.Domain.Interfaces;

namespace FCCL.Inventory.Domain.Entities;

public class Rack : IPlantScoped
{
    public int Id { get; set; }
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public Guid PlantId { get; set; }
    public Plant? Plant { get; set; }
    public string LocationRoom { get; set; } = string.Empty;
    public int UHeight { get; set; } = 42;
    public int MaxPowerWatts { get; set; } = 8000;
    public decimal MaxWeightKg { get; set; } = 900;
    public string Direction { get; set; } = "bottom-up";

    public ICollection<Asset> Assets { get; set; } = new List<Asset>();
}
