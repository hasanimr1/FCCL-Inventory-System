namespace FCCL.Inventory.Domain.Entities;

public class PurchaseOrderItem
{
    public int Id { get; set; }
    public string Description { get; set; } = string.Empty;
    public int Quantity { get; set; }
    public decimal UnitCost { get; set; }
    public string Category { get; set; } = string.Empty;
    public int? PurchaseRequestId { get; set; }
    public int? PurchaseOrderId { get; set; }
}
