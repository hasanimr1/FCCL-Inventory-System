using FCCL.Inventory.Domain.Interfaces;

namespace FCCL.Inventory.Domain.Entities;

public class AuditLog : IPlantScoped
{
    public int Id { get; set; }
    public string ActorId { get; set; } = string.Empty;
    public string ActorRole { get; set; } = string.Empty;
    public DateTime Timestamp { get; set; }
    public string Action { get; set; } = string.Empty;
    public string EntityType { get; set; } = string.Empty;
    public int EntityId { get; set; }
    public Guid PlantId { get; set; }
    public Plant Plant { get; set; } = null!;
    public string? OldValue { get; set; }
    public string? NewValue { get; set; }
    public string? ChangeSummary { get; set; }
    public bool IsSystemAction { get; set; }
}
