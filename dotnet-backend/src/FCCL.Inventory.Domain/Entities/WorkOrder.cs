using FCCL.Inventory.Domain.Interfaces;

namespace FCCL.Inventory.Domain.Entities;

public enum WorkOrderPriority
{
    Low,
    Medium,
    High,
    Critical
}

public enum WorkOrderStatus
{
    New,
    Approved,
    Assigned,
    InProgress,
    OnHold,
    Resolved,
    Closed,
    Reopened
}

public class WorkOrder : IPlantScoped
{
    public int Id { get; set; }
    public string WorkOrderNumber { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;
    public int? AssetId { get; set; }
    public Asset? Asset { get; set; }
    public Guid PlantId { get; set; }
    public Plant Plant { get; set; } = null!;
    public string Location { get; set; } = string.Empty;
    public WorkOrderPriority Priority { get; set; }
    public string ReporterId { get; set; } = string.Empty; // User ID
    public DateTime DateReported { get; set; }
    public string? AssignedResponsiblePersonId { get; set; }
    public WorkOrderStatus Status { get; set; }
    public string? WorkPerformed { get; set; }
    public string? PartsUsed { get; set; }
    public TimeSpan TimeSpent { get; set; }
    public decimal Cost { get; set; }

    public ICollection<AuditLog> AuditLogs { get; set; } = new List<AuditLog>();
}
