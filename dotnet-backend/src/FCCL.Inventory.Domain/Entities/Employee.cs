using FCCL.Inventory.Domain.Interfaces;

namespace FCCL.Inventory.Domain.Entities;

public class Employee : IPlantScoped
{
    public int Id { get; set; }
    public string EmployeeNumber { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string Department { get; set; } = string.Empty;
    public string JobTitle { get; set; } = string.Empty;
    public string Role { get; set; } = "Employee";
    public string ContactDetails { get; set; } = string.Empty;
    public Guid PlantId { get; set; }
    public Plant? Plant { get; set; }
    public bool IsActive { get; set; } = true;

    public ICollection<Asset> AssignedAssets { get; set; } = new List<Asset>();
}
