using FCCL.Inventory.Domain.Interfaces;

namespace FCCL.Inventory.Domain.Entities;

public class AuditFinding : IPlantScoped
{
    public int Id { get; set; }
    public string SessionId { get; set; } = string.Empty;
    public string AssetTag { get; set; } = string.Empty;
    public Guid PlantId { get; set; }
    public Plant? Plant { get; set; }
    public string ExpectedLocation { get; set; } = string.Empty;
    public string ScannedLocation { get; set; } = string.Empty;
    public string ExpectedStatus { get; set; } = string.Empty;
    public string ScannedStatus { get; set; } = string.Empty;
    public string DiscrepancyType { get; set; } = string.Empty;
    public string ResolutionStatus { get; set; } = "Pending Review";
    public DateTime ScannedAt { get; set; } = DateTime.UtcNow;
    public string? Notes { get; set; }
}
