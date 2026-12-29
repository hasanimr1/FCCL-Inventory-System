using System.ComponentModel.DataAnnotations.Schema;
using FCCL.Inventory.Domain.Interfaces;

namespace FCCL.Inventory.Domain.Entities;

public class PurchaseOrder : IPlantScoped
{
    public int Id { get; set; }
    public string OrderNo { get; set; } = string.Empty;
    public int PrId { get; set; }
    [ForeignKey(nameof(PrId))]
    public PurchaseRequest? PurchaseRequest { get; set; }
    public string PrNumber { get; set; } = string.Empty;
    public int VendorId { get; set; }
    public Vendor? Vendor { get; set; }
    public string VendorName { get; set; } = string.Empty;
    public string IssuedBy { get; set; } = string.Empty;
    public DateTime IssuedAt { get; set; } = DateTime.UtcNow;
    public string Status { get; set; } = "Issued";
    public string OrderStatus { get; set; } = "Issued";
    public decimal TotalPKR { get; set; }
    public Guid PlantId { get; set; }
    public Plant? Plant { get; set; }
    public List<PurchaseOrderItem> Items { get; set; } = new();
}
