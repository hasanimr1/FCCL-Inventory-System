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

        // Seed only the 3 project roles: Admin, Employee, Auditor
        string[] roles = ["Admin", "Employee", "Auditor"];
        foreach (var roleName in roles)
        {
            if (!await roleManager.RoleExistsAsync(roleName))
                await roleManager.CreateAsync(new IdentityRole(roleName));
        }

        // Seed Plants
        if (!await context.Plants.AnyAsync())
        {
            var plant = new Plant { Id = Guid.NewGuid(), Name = "Jhang Batar", Code = "FCCL-JBT", Location = "Jhang Batar" };
            context.Plants.Add(plant);
            await context.SaveChangesAsync();
        }

        // Seed Default Admin User (User ID: FCCL-0001, Initial PIN: 123456)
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
            if (!await userManager.IsInRoleAsync(existingAdmin, "Admin"))
                await userManager.AddToRoleAsync(existingAdmin, "Admin");
        }

        // Migrate any remaining "System Admin" users to "Admin" and remove obsolete roles
        string[] obsoleteRoles = ["System Admin", "Operator", "Procurement Officer", "User"];
        foreach (var oldRole in obsoleteRoles)
        {
            if (!await roleManager.RoleExistsAsync(oldRole)) continue;
            var usersInOld = await userManager.GetUsersInRoleAsync(oldRole);
            foreach (var u in usersInOld)
            {
                if (oldRole == "System Admin" && !await userManager.IsInRoleAsync(u, "Admin"))
                    await userManager.AddToRoleAsync(u, "Admin");
                else if (oldRole != "System Admin" && (await userManager.GetRolesAsync(u)).Count <= 1)
                    await userManager.AddToRoleAsync(u, "Employee");
                await userManager.RemoveFromRoleAsync(u, oldRole);
            }
            var roleEntity = await roleManager.FindByNameAsync(oldRole);
            if (roleEntity != null) await roleManager.DeleteAsync(roleEntity);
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
            ("SpareParts", "Location", "VARCHAR(256) NOT NULL DEFAULT ''"),
            ("PurchaseRequests", "Department", "VARCHAR(256) NOT NULL DEFAULT ''"),
            ("PurchaseRequests", "Justification", "TEXT NOT NULL"),
            ("WorkOrders", "PlannedChangesJson", "TEXT NULL")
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
