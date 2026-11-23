namespace FCCL.Inventory.Domain.Entities;

public class Plant
{
    public Guid Id { get; set; }
    public string Name { get; set; } = string.Empty;
    public string Code { get; set; } = string.Empty;
    public string Location { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;
    public bool IsActive { get; set; } = true;

    public ICollection<Asset> Assets { get; set; } = new List<Asset>();
    public ICollection<Employee> Employees { get; set; } = new List<Employee>();
    public ICollection<SparePart> SpareParts { get; set; } = new List<SparePart>();
    public ICollection<WorkOrder> WorkOrders { get; set; } = new List<WorkOrder>();
}
