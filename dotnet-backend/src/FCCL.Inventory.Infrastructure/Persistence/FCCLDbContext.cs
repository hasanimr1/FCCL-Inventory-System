using FCCL.Inventory.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace FCCL.Inventory.Infrastructure.Persistence;

public class FCCLDbContext : DbContext
{
    public FCCLDbContext(DbContextOptions<FCCLDbContext> options) : base(options)
    {
    }

    public DbSet<Asset> Assets => Set<Asset>();
    public DbSet<AuditLog> AuditLogs => Set<AuditLog>();
    public DbSet<Employee> Employees => Set<Employee>();
    public DbSet<Plant> Plants => Set<Plant>();
    public DbSet<SparePart> SpareParts => Set<SparePart>();
    public DbSet<StockTransaction> StockTransactions => Set<StockTransaction>();
    public DbSet<WorkOrder> WorkOrders => Set<WorkOrder>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);

        // Configure unique constraints, relationships, etc.
        modelBuilder.Entity<Asset>()
            .HasIndex(a => a.AssetTag)
            .IsUnique();

        modelBuilder.Entity<Plant>()
            .HasIndex(p => p.Code)
            .IsUnique();

        modelBuilder.Entity<Asset>().Property(a => a.PurchaseCost).HasPrecision(18, 2);
        modelBuilder.Entity<SparePart>().Property(s => s.UnitPrice).HasPrecision(18, 2);
        modelBuilder.Entity<WorkOrder>().Property(w => w.Cost).HasPrecision(18, 2);
    }
}
