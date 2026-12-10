using FCCL.Inventory.Domain.Interfaces;

namespace FCCL.Inventory.Domain.Entities;

public class ChangeEvent : IPlantScoped
{
    public int Id { get; set; }
    public int? AssetId { get; set; }
    public Asset? Asset { get; set; }
    public string AssetTag { get; set; } = string.Empty;
    public Guid PlantId { get; set; }
    public Plant? Plant { get; set; }
    public DateTime TimestampUtc { get; set; } = DateTime.UtcNow;
    public string FieldChanged { get; set; } = string.Empty;
    public string OldValue { get; set; } = string.Empty;
    public string NewValue { get; set; } = string.Empty;
    public int? MatchedWorkOrderId { get; set; }
    public WorkOrder? MatchedWorkOrder { get; set; }
    public bool IsAuthorized { get; set; }
    public string Status { get; set; } = "Requires Review";
    public string? TechnicianAttributed { get; set; }
    public string? Notes { get; set; }
}
