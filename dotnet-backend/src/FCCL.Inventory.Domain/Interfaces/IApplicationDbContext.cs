using Microsoft.EntityFrameworkCore;
using FCCL.Inventory.Domain.Entities;

namespace FCCL.Inventory.Domain.Interfaces;

public interface IApplicationDbContext
{
    DbSet<Asset> Assets { get; }
    DbSet<AuditFinding> AuditFindings { get; }
    DbSet<AuditLog> AuditLogs { get; }
    DbSet<ChangeEvent> ChangeEvents { get; }
    DbSet<Employee> Employees { get; }
    DbSet<ItemCategory> ItemCategories { get; }
    DbSet<Plant> Plants { get; }
    DbSet<PurchaseRequest> PurchaseRequests { get; }
    DbSet<PurchaseOrder> PurchaseOrders { get; }
    DbSet<PurchaseOrderItem> PurchaseOrderItems { get; }
    DbSet<Rack> Racks { get; }
    DbSet<Vendor> Vendors { get; }
    DbSet<SparePart> SpareParts { get; }
    DbSet<StockTransaction> StockTransactions { get; }
    DbSet<WorkOrder> WorkOrders { get; }
    Task<int> SaveChangesAsync(CancellationToken cancellationToken = default);
}
