using FCCL.Inventory.Domain.Entities;
using System.Text.Json;

namespace FCCL.Inventory.Infrastructure.Persistence;

public static class DbInitializer
{
    public static readonly Guid Plant1Id = Guid.Parse("11111111-1111-1111-1111-111111111111");
    public static readonly Guid Plant2Id = Guid.Parse("22222222-2222-2222-2222-222222222222");
    public static readonly Guid Plant3Id = Guid.Parse("33333333-3333-3333-3333-333333333333");
    public static readonly Guid Plant4Id = Guid.Parse("44444444-4444-4444-4444-444444444444");

    public static void Seed(FCCLDbContext context)
    {
        if (context.Plants.Any())
        {
            return; // DB has been seeded
        }

        // 1. Plants
        var plants = new List<Plant>
        {
            new Plant { Id = Plant1Id, Name = "Plant 1 — Hattar Site", Code = "FCCL-HTR", Location = "Hattar Industrial Estate, Haripur", Description = "Line-1 & Line-2 Kiln Automation, Central Control Room (CCR) & Admin IT Hub", IsActive = true },
            new Plant { Id = Plant2Id, Name = "Plant 2 — Nizampur Complex", Code = "FCCL-NZP", Location = "Nizampur, Nowshera District", Description = "Heavy Grinding Plant, SCADA Telemetry & Enterprise ERP Node", IsActive = true },
            new Plant { Id = Plant3Id, Name = "Plant 3 — Wah / Askari Site", Code = "FCCL-WAH", Location = "Wah Cantt / Taxila Corridor", Description = "Raw Material Processing, Weighbridge Servers & Regional IT Relay", IsActive = true },
            new Plant { Id = Plant4Id, Name = "Plant 4 — Pezu Plant", Code = "FCCL-PZU", Location = "Pezu, Lakki Marwat / D.I. Khan", Description = "Southern Expansion Kiln, Clinker Silos & DCS Redundant Cluster", IsActive = true }
        };
        context.Plants.AddRange(plants);
        context.SaveChanges();

        // 2. Employees
        var employees = new List<Employee>
        {
            new Employee { Id = 1, EmployeeNumber = "FCCL-04812", Name = "Muhammad Tariq", Department = "Plant Operations & Kiln DCS", JobTitle = "Senior Process Engineer", ContactDetails = "tariq.m@fccl.com.pk", PlantId = Plant1Id, IsActive = true },
            new Employee { Id = 2, EmployeeNumber = "FCCL-03919", Name = "Imran Ashraf", Department = "IT Infrastructure & Network", JobTitle = "Senior Systems Administrator", ContactDetails = "imran.ashraf@fccl.com.pk", PlantId = Plant1Id, IsActive = true },
            new Employee { Id = 3, EmployeeNumber = "FCCL-05120", Name = "Zahid Mehmood", Department = "Store & Spare Inventory", JobTitle = "Central IT Store Officer", ContactDetails = "zahid.store@fccl.com.pk", PlantId = Plant1Id, IsActive = true },
            new Employee { Id = 4, EmployeeNumber = "FCCL-02941", Name = "Farhan Abbasi", Department = "Mechanical Maintenance", JobTitle = "Maintenance Lead", ContactDetails = "farhan.abbasi@fccl.com.pk", PlantId = Plant2Id, IsActive = true },
            new Employee { Id = 5, EmployeeNumber = "FCCL-06490", Name = "Shahbaz Khan", Department = "Plant Operations & DCS", JobTitle = "Control Room Supervisor", ContactDetails = "shahbaz.khan@fccl.com.pk", PlantId = Plant4Id, IsActive = true }
        };
        context.Employees.AddRange(employees);
        context.SaveChanges();

        // 3. Assets
        var assets = new List<Asset>
        {
            new Asset
            {
                Id = 1,
                AssetTag = "AST-SVR-00491",
                SerialNumber = "SRV-DL-889421",
                Type = "Server",
                Brand = "Dell",
                Model = "Dell PowerEdge R750xs (2U Dual-Xeon)",
                PlantId = Plant1Id,
                Location = "Datacenter Room 101, Main Admin",
                Vendor = "Dell Technologies Pakistan",
                Status = AssetStatus.InUse,
                PurchaseDate = new DateTime(2024, 3, 15),
                PurchaseCost = 4250000m,
                WarrantyEndDate = new DateTime(2027, 3, 14),
                AssignedEmployeeId = 2,
                Notes = "Primary SAP Application Host & Plant 1 ERP Ingestion Worker",
                CustomSpecifications = JsonSerializer.Serialize(new { cpu = "2x Intel Xeon Gold 6338 (64 Cores Total)", ramGb = 128, storageGb = 7680, ipAddress = "10.14.10.15" })
            },
            new Asset
            {
                Id = 2,
                AssetTag = "AST-SVR-00492",
                SerialNumber = "SRV-DL-889422",
                Type = "Server",
                Brand = "Dell",
                Model = "Dell PowerEdge R750xs (2U Dual-Xeon)",
                PlantId = Plant1Id,
                Location = "Datacenter Room 101, Main Admin",
                Vendor = "Dell Technologies Pakistan",
                Status = AssetStatus.InUse,
                PurchaseDate = new DateTime(2024, 3, 15),
                PurchaseCost = 4250000m,
                WarrantyEndDate = new DateTime(2027, 3, 14),
                AssignedEmployeeId = 2,
                Notes = "High-Availability Database Cluster Node 2",
                CustomSpecifications = JsonSerializer.Serialize(new { cpu = "2x Intel Xeon Gold 6338 (64 Cores Total)", ramGb = 128, storageGb = 7680, ipAddress = "10.14.10.16" })
            },
            new Asset
            {
                Id = 3,
                AssetTag = "AST-SW-00102",
                SerialNumber = "FOC2408W09Z",
                Type = "Network Switch",
                Brand = "Cisco",
                Model = "Cisco Catalyst 9300 48-Port PoE+ (1U)",
                PlantId = Plant1Id,
                Location = "Comms Room 102, Main Admin",
                Vendor = "Cisco Systems Commercial PK",
                Status = AssetStatus.InUse,
                PurchaseDate = new DateTime(2023, 8, 10),
                PurchaseCost = 2150000m,
                WarrantyEndDate = new DateTime(2028, 8, 9),
                Notes = "Core distribution switch connecting CCR consoles and engineering wing.",
                CustomSpecifications = JsonSerializer.Serialize(new { portCount = 48, ipAddress = "10.14.1.2" })
            },
            new Asset
            {
                Id = 4,
                AssetTag = "AST-PC-01204",
                SerialNumber = "DL-OPT-77192",
                Type = "Workstation PC",
                Brand = "Dell",
                Model = "Dell OptiPlex 7010 Micro Form Factor",
                PlantId = Plant1Id,
                Location = "Kiln 1 Central Control Room (CCR)",
                Vendor = "Dell Technologies Pakistan",
                Status = AssetStatus.InUse,
                PurchaseDate = new DateTime(2024, 1, 20),
                PurchaseCost = 340000m,
                WarrantyEndDate = new DateTime(2027, 1, 19),
                AssignedEmployeeId = 1,
                Notes = "CCR Kiln-1 Operator Console with dual 27-inch monitors.",
                CustomSpecifications = JsonSerializer.Serialize(new { cpu = "Intel Core i7-13700T", ramGb = 16, storageGb = 512, ipAddress = "10.14.20.104" })
            },
            new Asset
            {
                Id = 5,
                AssetTag = "AST-PC-01205",
                SerialNumber = "DL-OPT-77193",
                Type = "Workstation PC",
                Brand = "Dell",
                Model = "Dell OptiPlex 7010 Micro Form Factor",
                PlantId = Plant1Id,
                Location = "Store & Spare Receiving Bay",
                Vendor = "Dell Technologies Pakistan",
                Status = AssetStatus.InUse,
                PurchaseDate = new DateTime(2024, 1, 20),
                PurchaseCost = 340000m,
                WarrantyEndDate = new DateTime(2027, 1, 19),
                AssignedEmployeeId = 3,
                Notes = "Main store inventory barcode scanning and dispatch terminal.",
                CustomSpecifications = JsonSerializer.Serialize(new { cpu = "Intel Core i7-13700T", ramGb = 16, storageGb = 512, ipAddress = "10.14.20.105" })
            },
            new Asset
            {
                Id = 6,
                AssetTag = "AST-SVR-00210",
                SerialNumber = "SRV-DL-710294",
                Type = "Server",
                Brand = "Dell",
                Model = "Dell PowerEdge R740 (2U)",
                PlantId = Plant2Id,
                Location = "Plant 2 Control Center, Server Hall",
                Vendor = "Dell Technologies Pakistan",
                Status = AssetStatus.InUse,
                PurchaseDate = new DateTime(2023, 11, 5),
                PurchaseCost = 3950000m,
                WarrantyEndDate = new DateTime(2026, 11, 4),
                Notes = "Plant 2 SCADA Telemetry Aggregator.",
                CustomSpecifications = JsonSerializer.Serialize(new { cpu = "2x Intel Xeon Silver 4314", ramGb = 64, storageGb = 4800, ipAddress = "10.16.10.20" })
            },
            new Asset
            {
                Id = 7,
                AssetTag = "AST-PC-02101",
                SerialNumber = "HP-ED-800-449",
                Type = "Workstation PC",
                Brand = "HP",
                Model = "HP EliteDesk 800 G8 Tower",
                PlantId = Plant2Id,
                Location = "Plant 2 Maintenance Workshop",
                Vendor = "Dell Technologies Pakistan",
                Status = AssetStatus.InUse,
                PurchaseDate = new DateTime(2023, 9, 18),
                PurchaseCost = 295000m,
                WarrantyEndDate = new DateTime(2026, 9, 17),
                AssignedEmployeeId = 4,
                Notes = "AutoCAD & vibration analysis workstation.",
                CustomSpecifications = JsonSerializer.Serialize(new { cpu = "Intel Core i7-11700", ramGb = 32, storageGb = 1000, ipAddress = "10.16.20.55" })
            },
            new Asset
            {
                Id = 8,
                AssetTag = "AST-SVR-00701",
                SerialNumber = "SRV-DL-991040",
                Type = "Server",
                Brand = "Dell",
                Model = "Dell PowerEdge R650 (1U Chassis)",
                PlantId = Plant4Id,
                Location = "Pezu Plant CCR Datacenter",
                Vendor = "Dell Technologies Pakistan",
                Status = AssetStatus.InUse,
                PurchaseDate = new DateTime(2024, 4, 10),
                PurchaseCost = 3600000m,
                WarrantyEndDate = new DateTime(2027, 4, 9),
                AssignedEmployeeId = 5,
                Notes = "Pezu Plant Kiln SCADA real-time telemetry host.",
                CustomSpecifications = JsonSerializer.Serialize(new { cpu = "Intel Xeon Gold 5318Y (24 Cores)", ramGb = 64, storageGb = 3840, ipAddress = "10.20.10.12" })
            },
            new Asset
            {
                Id = 9,
                AssetTag = "AST-PC-01209",
                SerialNumber = "DL-OPT-77199",
                Type = "Workstation PC",
                Brand = "Dell",
                Model = "Dell OptiPlex 7010 Micro Form Factor",
                PlantId = Plant1Id,
                Location = "Central IT Repair Workshop",
                Vendor = "Dell Technologies Pakistan",
                Status = AssetStatus.UnderRepair,
                PurchaseDate = new DateTime(2023, 5, 14),
                PurchaseCost = 340000m,
                WarrantyEndDate = new DateTime(2026, 5, 13),
                Notes = "Awaiting replacement 16GB RAM module from store."
            }
        };
        context.Assets.AddRange(assets);
        context.SaveChanges();

        // 4. Work Orders
        var workOrders = new List<WorkOrder>
        {
            new WorkOrder
            {
                Id = 1,
                WorkOrderNumber = "WO-2024-001",
                Description = "Replace RAM module on AST-PC-01209 in IT Workshop",
                AssetId = 9,
                PlantId = Plant1Id,
                Location = "Central IT Repair Workshop",
                Priority = WorkOrderPriority.Medium,
                ReporterId = "emp-02",
                DateReported = DateTime.UtcNow.AddDays(-2),
                Status = WorkOrderStatus.InProgress,
                WorkPerformed = "Diagnosed memory parity errors; scheduled DDR5 16GB RAM module replacement.",
                PartsUsed = "16GB DDR5 4800MHz SODIMM Module",
                TimeSpent = TimeSpan.FromHours(1.5),
                Cost = 18500m
            },
            new WorkOrder
            {
                Id = 2,
                WorkOrderNumber = "WO-2024-002",
                Description = "Semiannual preventive maintenance and firmware flash on AST-SW-00102",
                AssetId = 3,
                PlantId = Plant1Id,
                Location = "Comms Room 102, Main Admin",
                Priority = WorkOrderPriority.Low,
                ReporterId = "emp-02",
                DateReported = DateTime.UtcNow.AddDays(-5),
                Status = WorkOrderStatus.Closed,
                WorkPerformed = "Upgraded Cisco IOS-XE from 17.06 to 17.09.03a; cleaned dust filters.",
                PartsUsed = "Filter Spares Kit",
                TimeSpent = TimeSpan.FromHours(2),
                Cost = 0m
            }
        };
        context.WorkOrders.AddRange(workOrders);
        context.SaveChanges();

        // 5. Spare Parts
        var spareParts = new List<SparePart>
        {
            new SparePart
            {
                Id = 1,
                SKU = "SP-RAM-DDR5-16G",
                Name = "16GB DDR5 4800MHz ECC SODIMM RAM",
                Category = "Memory Modules",
                PlantId = Plant1Id,
                Vendor = "Dell Technologies Pakistan",
                CurrentQuantity = 14,
                MinimumThreshold = 4,
                UnitPrice = 18500m,
                ShelfLocation = "Aisle 3, Bin R-12"
            },
            new SparePart
            {
                Id = 2,
                SKU = "SP-SSD-NVME-2TB",
                Name = "Samsung PM9A3 1.92TB NVMe PCIe 4.0 SSD",
                Category = "Solid State Drives",
                PlantId = Plant1Id,
                Vendor = "Dell Technologies Pakistan",
                CurrentQuantity = 8,
                MinimumThreshold = 3,
                UnitPrice = 68000m,
                ShelfLocation = "Aisle 2, Bin S-05"
            },
            new SparePart
            {
                Id = 3,
                SKU = "SP-SFP-10G-SR",
                Name = "Cisco 10GBASE-SR SFP+ Optical Transceiver",
                Category = "Network Modules",
                PlantId = Plant1Id,
                Vendor = "Cisco Systems Commercial PK",
                CurrentQuantity = 22,
                MinimumThreshold = 6,
                UnitPrice = 24500m,
                ShelfLocation = "Aisle 1, Bin N-02"
            }
        };
        context.SpareParts.AddRange(spareParts);
        context.SaveChanges();
    }
}
