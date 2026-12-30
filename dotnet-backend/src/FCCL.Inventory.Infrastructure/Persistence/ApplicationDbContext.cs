using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;
using FCCL.Inventory.Domain.Entities;
using FCCL.Inventory.Domain.Interfaces;

namespace FCCL.Inventory.Infrastructure.Persistence;

public class ApplicationDbContext : IdentityDbContext<ApplicationUser>, IApplicationDbContext
{
    private readonly ICurrentUser _currentUser;

    public ApplicationDbContext(DbContextOptions<ApplicationDbContext> options, ICurrentUser currentUser)
        : base(options)
    {
        _currentUser = currentUser;
    }

    public DbSet<Asset> Assets => Set<Asset>();
    public DbSet<AuditLog> AuditLogs => Set<AuditLog>();
    public DbSet<Employee> Employees => Set<Employee>();
    public DbSet<ItemCategory> ItemCategories => Set<ItemCategory>();
    public DbSet<Plant> Plants => Set<Plant>();
    public DbSet<PurchaseRequest> PurchaseRequests => Set<PurchaseRequest>();
    public DbSet<PurchaseOrder> PurchaseOrders => Set<PurchaseOrder>();
    public DbSet<PurchaseOrderItem> PurchaseOrderItems => Set<PurchaseOrderItem>();
    public DbSet<Rack> Racks => Set<Rack>();
    public DbSet<Vendor> Vendors => Set<Vendor>();
    public DbSet<SparePart> SpareParts => Set<SparePart>();
    public DbSet<StockTransaction> StockTransactions => Set<StockTransaction>();
    public DbSet<WorkOrder> WorkOrders => Set<WorkOrder>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);

        modelBuilder.Entity<Asset>(entity =>
        {
            entity.HasIndex(e => new { e.PlantId, e.AssetTag }).IsUnique();
            entity.HasOne(e => e.Rack)
                .WithMany(r => r.Assets)
                .HasForeignKey(e => e.RackId)
                .OnDelete(DeleteBehavior.SetNull);
        });

        modelBuilder.Entity<Rack>(entity =>
        {
            entity.HasIndex(e => e.Code).IsUnique();
            entity.Property(r => r.MaxWeightKg).HasPrecision(10, 2);
        });

        modelBuilder.Entity<Asset>().Property(a => a.PurchaseCost).HasPrecision(18, 2);
        modelBuilder.Entity<SparePart>().Property(s => s.UnitPrice).HasPrecision(18, 2);
        modelBuilder.Entity<WorkOrder>().Property(w => w.Cost).HasPrecision(18, 2);

        // Plant isolation query filters:
        // Admins see all plants; non-admins with explicit Guid plant claims see their assigned plant(s);
        // non-admins without a Guid plant claim see data for endpoints granted via RequireEndpointPermission.
        modelBuilder.Entity<Asset>().HasQueryFilter(e => _currentUser.IsSystemAdmin || _currentUser.PlantIds.Count == 0 || _currentUser.PlantIds.Contains(e.PlantId));
        modelBuilder.Entity<AuditLog>().HasQueryFilter(e => _currentUser.IsSystemAdmin || _currentUser.PlantIds.Count == 0 || _currentUser.PlantIds.Contains(e.PlantId));
        modelBuilder.Entity<Employee>().HasQueryFilter(e => _currentUser.IsSystemAdmin || _currentUser.PlantIds.Count == 0 || _currentUser.PlantIds.Contains(e.PlantId));
        modelBuilder.Entity<Rack>().HasQueryFilter(e => _currentUser.IsSystemAdmin || _currentUser.PlantIds.Count == 0 || _currentUser.PlantIds.Contains(e.PlantId));
        modelBuilder.Entity<SparePart>().HasQueryFilter(e => _currentUser.IsSystemAdmin || _currentUser.PlantIds.Count == 0 || _currentUser.PlantIds.Contains(e.PlantId));
        modelBuilder.Entity<StockTransaction>().HasQueryFilter(e => _currentUser.IsSystemAdmin || _currentUser.PlantIds.Count == 0 || _currentUser.PlantIds.Contains(e.PlantId));
        modelBuilder.Entity<WorkOrder>().HasQueryFilter(e => _currentUser.IsSystemAdmin || _currentUser.PlantIds.Count == 0 || _currentUser.PlantIds.Contains(e.PlantId));
        modelBuilder.Entity<PurchaseRequest>().HasQueryFilter(e => _currentUser.IsSystemAdmin || _currentUser.PlantIds.Count == 0 || _currentUser.PlantIds.Contains(e.PlantId));
        modelBuilder.Entity<PurchaseOrder>().HasQueryFilter(e => _currentUser.IsSystemAdmin || _currentUser.PlantIds.Count == 0 || _currentUser.PlantIds.Contains(e.PlantId));
    }
}
