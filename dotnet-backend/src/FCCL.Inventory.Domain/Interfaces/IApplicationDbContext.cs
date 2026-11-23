using Microsoft.EntityFrameworkCore;
using FCCL.Inventory.Domain.Entities;

namespace FCCL.Inventory.Domain.Interfaces;

public interface IApplicationDbContext
{
    DbSet<Asset> Assets { get; }
    DbSet<AuditLog> AuditLogs { get; }
    DbSet<Employee> Employees { get; }
    DbSet<Plant> Plants { get; }
    DbSet<SparePart> SpareParts { get; }
    DbSet<StockTransaction> StockTransactions { get; }
    DbSet<WorkOrder> WorkOrders { get; }
    Task<int> SaveChangesAsync(CancellationToken cancellationToken = default);
}
