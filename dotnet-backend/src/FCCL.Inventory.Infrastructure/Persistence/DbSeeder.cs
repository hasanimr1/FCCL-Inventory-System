using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using FCCL.Inventory.Domain.Entities;
using FCCL.Inventory.Infrastructure.Services;

namespace FCCL.Inventory.Infrastructure.Persistence;

public static class DbSeeder
{
    public static async Task SeedAsync(ApplicationDbContext context, UserManager<ApplicationUser> userManager, RoleManager<IdentityRole> roleManager)
    {
        await context.Database.EnsureCreatedAsync();
        await EnsureUserSchemaUpToDateAsync(context);

        // Seed Roles
        string[] roles = ["System Admin", "Admin", "Employee", "Auditor", "Operator", "Procurement Officer", "User"];
        foreach (var roleName in roles)
        {
            if (!await roleManager.RoleExistsAsync(roleName))
                await roleManager.CreateAsync(new IdentityRole(roleName));
        }

        // Seed Plants
        if (!await context.Plants.AnyAsync())
        {
            var plant = new Plant { Id = Guid.NewGuid(), Name = "Main Facility", Code = "MAIN", Location = "Sector 1" };
            context.Plants.Add(plant);
            await context.SaveChangesAsync();
        }

        // Seed Default System Admin User (User ID: FCCL-0001, Initial PIN: 123456)
        var existingAdmin = await userManager.FindByNameAsync("FCCL-0001")
            ?? await userManager.FindByNameAsync("admin@fccl.com");

        if (existingAdmin == null)
        {
            var plant = await context.Plants.FirstAsync();
            var (salt, hashesJson) = PinSecurityHelper.CreatePinHashes("123456");
            var admin = new ApplicationUser
            {
                UserName = "FCCL-0001",
                Email = "admin@fccl.com.pk",
                FullName = "System Administrator",
                Designation = "Enterprise IT & Security Lead",
                Department = "IT Infrastructure",
                PlantId = plant.Id.ToString(),
                PinSalt = salt,
                PinDigitHashes = hashesJson,
                IsActive = true
            };
            await userManager.CreateAsync(admin);
            await userManager.AddToRoleAsync(admin, "System Admin");
            await userManager.AddToRoleAsync(admin, "Admin");
        }
        else
        {
            if (existingAdmin.UserName != "FCCL-0001" && await userManager.FindByNameAsync("FCCL-0001") == null)
            {
                await userManager.SetUserNameAsync(existingAdmin, "FCCL-0001");
            }
            if (string.IsNullOrEmpty(existingAdmin.PinDigitHashes))
            {
                var (salt, hashesJson) = PinSecurityHelper.CreatePinHashes("123456");
                existingAdmin.PinSalt = salt;
                existingAdmin.PinDigitHashes = hashesJson;
            }
            if (string.IsNullOrWhiteSpace(existingAdmin.Designation))
                existingAdmin.Designation = "Enterprise IT & Security Lead";
            await userManager.UpdateAsync(existingAdmin);
            if (!await userManager.IsInRoleAsync(existingAdmin, "System Admin"))
                await userManager.AddToRoleAsync(existingAdmin, "System Admin");
        }
    }

    private static async Task EnsureUserSchemaUpToDateAsync(ApplicationDbContext context)
    {
        if (!context.Database.IsRelational())
            return;

        var conn = context.Database.GetDbConnection();
        if (conn.State != System.Data.ConnectionState.Open)
            await conn.OpenAsync();

        var tableScripts = new[]
        {
            @"CREATE TABLE IF NOT EXISTS `Racks` (
                `Id` int NOT NULL AUTO_INCREMENT,
                `Code` varchar(255) NOT NULL,
                `Name` longtext NOT NULL,
                `PlantId` char(36) COLLATE ascii_general_ci NOT NULL,
                `LocationRoom` longtext NOT NULL,
                `UHeight` int NOT NULL,
                `MaxPowerWatts` int NOT NULL,
                `MaxWeightKg` decimal(10,2) NOT NULL,
                `Direction` longtext NOT NULL,
                PRIMARY KEY (`Id`)
            ) CHARACTER SET=utf8mb4;",
            @"CREATE TABLE IF NOT EXISTS `AuditFindings` (
                `Id` int NOT NULL AUTO_INCREMENT,
                `SessionId` longtext NOT NULL,
                `AssetTag` longtext NOT NULL,
                `PlantId` char(36) COLLATE ascii_general_ci NOT NULL,
                `ExpectedLocation` longtext NOT NULL,
                `ScannedLocation` longtext NOT NULL,
                `ExpectedStatus` longtext NOT NULL,
                `ScannedStatus` longtext NOT NULL,
                `DiscrepancyType` longtext NOT NULL,
                `ResolutionStatus` longtext NOT NULL,
                `ScannedAt` datetime(6) NOT NULL,
                `Notes` longtext NULL,
                PRIMARY KEY (`Id`)
            ) CHARACTER SET=utf8mb4;",
            @"CREATE TABLE IF NOT EXISTS `ChangeEvents` (
                `Id` int NOT NULL AUTO_INCREMENT,
                `AssetId` int NULL,
                `AssetTag` longtext NOT NULL,
                `PlantId` char(36) COLLATE ascii_general_ci NOT NULL,
                `TimestampUtc` datetime(6) NOT NULL,
                `FieldChanged` longtext NOT NULL,
                `OldValue` longtext NOT NULL,
                `NewValue` longtext NOT NULL,
                `MatchedWorkOrderId` int NULL,
                `IsAuthorized` tinyint(1) NOT NULL,
                `Status` longtext NOT NULL,
                `TechnicianAttributed` longtext NULL,
                `Notes` longtext NULL,
                PRIMARY KEY (`Id`)
            ) CHARACTER SET=utf8mb4;"
        };

        foreach (var ddl in tableScripts)
        {
            using var tblCmd = conn.CreateCommand();
            tblCmd.CommandText = ddl;
            await tblCmd.ExecuteNonQueryAsync();
        }

        var columns = new (string Table, string Name, string Definition)[]
        {
            ("AspNetUsers", "Designation", "VARCHAR(256) NOT NULL DEFAULT ''"),
            ("AspNetUsers", "PinSalt", "VARCHAR(128) NOT NULL DEFAULT ''"),
            ("AspNetUsers", "PinDigitHashesJson", "TEXT NOT NULL"),
            ("AspNetUsers", "PinDigitHashes", "TEXT NOT NULL"),
            ("AspNetUsers", "EndpointPermissionsJson", "TEXT NOT NULL"),
            ("AspNetUsers", "IsLoggedIn", "TINYINT(1) NOT NULL DEFAULT 0"),
            ("AspNetUsers", "LastLoginAt", "DATETIME(6) NULL"),
            ("AspNetUsers", "LastActivityAt", "DATETIME(6) NULL"),
            ("Assets", "RackId", "INT NULL"),
            ("Assets", "RackUnitStart", "DOUBLE NULL"),
            ("Assets", "RackUnitHeight", "DOUBLE NULL"),
            ("Assets", "RackFace", "VARCHAR(32) NULL"),
            ("SpareParts", "LastRestocked", "DATETIME(6) NULL"),
            ("SpareParts", "LeadTimeDays", "INT NOT NULL DEFAULT 7"),
            ("SpareParts", "ReorderPoint", "INT NOT NULL DEFAULT 0")
        };

        foreach (var (table, name, definition) in columns)
        {
            using var checkCmd = conn.CreateCommand();
            checkCmd.CommandText = @"
                SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
                WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = @tblName AND COLUMN_NAME = @colName";
            var pt = checkCmd.CreateParameter();
            pt.ParameterName = "@tblName";
            pt.Value = table;
            checkCmd.Parameters.Add(pt);
            var p = checkCmd.CreateParameter();
            p.ParameterName = "@colName";
            p.Value = name;
            checkCmd.Parameters.Add(p);

            var exists = Convert.ToInt32(await checkCmd.ExecuteScalarAsync()) > 0;
            if (!exists)
            {
                using var alterCmd = conn.CreateCommand();
                alterCmd.CommandText = $"ALTER TABLE `{table}` ADD COLUMN `{name}` {definition};";
                await alterCmd.ExecuteNonQueryAsync();
            }
        }
    }
}
