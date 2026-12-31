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

        // Seed all 6 canonical FCCL Plants cleanly without duplicating existing entries
        bool hasLegacyMain = await context.Plants.AnyAsync(p => p.Code == "MAIN");
        foreach (var def in PlantCatalog.All)
        {
            if (def.Slug == "plant-1" && hasLegacyMain)
                continue;

            var exists = await context.Plants.AnyAsync(p => p.Code == def.Code || p.Id == def.DefaultId);
            if (!exists)
            {
                context.Plants.Add(new Plant
                {
                    Id = def.DefaultId,
                    Name = def.Name,
                    Code = def.Code,
                    Location = def.Location,
                    Description = def.Description,
                    IsActive = true
                });
            }
        }
        await context.SaveChangesAsync();

        // Seed Default Admin User (User ID: FCCL-0001, Initial PIN: 123456)
        var existingAdmin = await userManager.FindByNameAsync("FCCL-0001")
            ?? await userManager.FindByNameAsync("admin@fccl.com");

        if (existingAdmin == null)
        {
            var (salt, hashesJson) = PinSecurityHelper.CreatePinHashes("123456");
            var admin = new ApplicationUser
            {
                UserName = "FCCL-0001",
                Email = "admin@fccl.com.pk",
                FullName = "System Administrator",
                Designation = "Enterprise IT & Security Lead",
                Department = "IT Infrastructure",
                PlantId = "all",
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

        // Migrate any remaining legacy role users into the 3 supported roles and delete obsolete roles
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

        // Nullable/default-safe DDL for existing populated tables in MySQL strict mode
        var columns = new (string Table, string Name, string Definition)[]
        {
            ("AspNetUsers", "Designation", "VARCHAR(256) NOT NULL DEFAULT ''"),
            ("AspNetUsers", "PinSalt", "VARCHAR(128) NOT NULL DEFAULT ''"),
            ("AspNetUsers", "PinDigitHashes", "VARCHAR(1000) NOT NULL DEFAULT ''"),
            ("AspNetUsers", "EndpointPermissionsJson", "VARCHAR(1000) NOT NULL DEFAULT '{}'"),
            ("AspNetUsers", "IsLoggedIn", "TINYINT(1) NOT NULL DEFAULT 0"),
            ("AspNetUsers", "LastLoginAt", "DATETIME(6) NULL"),
            ("AspNetUsers", "LastActivityAt", "DATETIME(6) NULL"),
            ("Assets", "RackId", "INT NULL"),
            ("Assets", "RackUnitStart", "DOUBLE NULL"),
            ("Assets", "RackUnitHeight", "DOUBLE NULL"),
            ("Assets", "RackFace", "VARCHAR(32) NULL"),
            ("Employees", "Role", "VARCHAR(64) NOT NULL DEFAULT 'Employee'"),
            ("SpareParts", "LastRestocked", "DATETIME(6) NULL"),
            ("SpareParts", "Location", "VARCHAR(256) NOT NULL DEFAULT ''"),
            ("PurchaseRequests", "Department", "VARCHAR(256) NOT NULL DEFAULT ''"),
            ("PurchaseRequests", "Justification", "TEXT NULL"),
            ("WorkOrders", "PlannedChangesJson", "TEXT NULL")
        };

        foreach (var (table, name, definition) in columns)
        {
            if (!await ColumnExistsAsync(conn, table, name))
            {
                using var alterCmd = conn.CreateCommand();
                alterCmd.CommandText = $"ALTER TABLE `{table}` ADD COLUMN `{name}` {definition};";
                await alterCmd.ExecuteNonQueryAsync();
            }
        }

        // Normalize NULL values on newly added string columns so EF non-null string properties never hit DBNull
        using (var fixNullsCmd = conn.CreateCommand())
        {
            fixNullsCmd.CommandText = @"
                UPDATE `PurchaseRequests` SET `Justification` = '' WHERE `Justification` IS NULL;
                UPDATE `PurchaseRequests` SET `Department` = '' WHERE `Department` IS NULL;
                UPDATE `SpareParts` SET `Location` = '' WHERE `Location` IS NULL;
                UPDATE `Employees` SET `Role` = 'Employee' WHERE `Role` IS NULL OR `Role` = '';
                UPDATE `AspNetUsers` SET `Designation` = '' WHERE `Designation` IS NULL;
                UPDATE `AspNetUsers` SET `EndpointPermissionsJson` = '{}' WHERE `EndpointPermissionsJson` IS NULL;";
            await fixNullsCmd.ExecuteNonQueryAsync();
        }

        // Drop unused Cost column from WorkOrders if still present
        if (await ColumnExistsAsync(conn, "WorkOrders", "Cost"))
        {
            using var dropWoCostCmd = conn.CreateCommand();
            dropWoCostCmd.CommandText = "ALTER TABLE `WorkOrders` DROP COLUMN `Cost`;";
            await dropWoCostCmd.ExecuteNonQueryAsync();
        }

        // Non-destructive column migrations from older schemas
        if (await ColumnExistsAsync(conn, "AspNetUsers", "PinDigitHashesJson"))
        {
            using var copyPinCmd = conn.CreateCommand();
            copyPinCmd.CommandText = @"
                UPDATE `AspNetUsers`
                SET `PinDigitHashes` = `PinDigitHashesJson`
                WHERE (`PinDigitHashes` IS NULL OR `PinDigitHashes` = '')
                  AND `PinDigitHashesJson` IS NOT NULL AND `PinDigitHashesJson` <> '';";
            await copyPinCmd.ExecuteNonQueryAsync();

            using var dropPinJsonCmd = conn.CreateCommand();
            dropPinJsonCmd.CommandText = "ALTER TABLE `AspNetUsers` DROP COLUMN `PinDigitHashesJson`;";
            await dropPinJsonCmd.ExecuteNonQueryAsync();
        }

        if (await ColumnExistsAsync(conn, "SpareParts", "ShelfLocation"))
        {
            using var copyLocCmd = conn.CreateCommand();
            copyLocCmd.CommandText = @"
                UPDATE `SpareParts`
                SET `Location` = `ShelfLocation`
                WHERE (`Location` IS NULL OR `Location` = '')
                  AND `ShelfLocation` IS NOT NULL AND `ShelfLocation` <> '';";
            await copyLocCmd.ExecuteNonQueryAsync();

            using var dropShelfCmd = conn.CreateCommand();
            dropShelfCmd.CommandText = "ALTER TABLE `SpareParts` DROP COLUMN `ShelfLocation`;";
            await dropShelfCmd.ExecuteNonQueryAsync();
        }

        foreach (var legacySpareCol in new[] { "LeadTimeDays", "ReorderPoint" })
        {
            if (await ColumnExistsAsync(conn, "SpareParts", legacySpareCol))
            {
                using var dropColCmd = conn.CreateCommand();
                dropColCmd.CommandText = $"ALTER TABLE `SpareParts` DROP COLUMN `{legacySpareCol}`;";
                await dropColCmd.ExecuteNonQueryAsync();
            }
        }

        // Drop obsolete empty tables only if they contain 0 rows (never destroy data)
        foreach (var legacyTable in new[] { "auditfindings", "changeevents" })
        {
            if (await TableExistsAsync(conn, legacyTable))
            {
                using var countCmd = conn.CreateCommand();
                countCmd.CommandText = $"SELECT COUNT(*) FROM `{legacyTable}`;";
                var rowCount = Convert.ToInt64(await countCmd.ExecuteScalarAsync());
                if (rowCount == 0)
                {
                    using var dropTblCmd = conn.CreateCommand();
                    dropTblCmd.CommandText = $"DROP TABLE `{legacyTable}`;";
                    await dropTblCmd.ExecuteNonQueryAsync();
                }
            }
        }
    }

    private static async Task<bool> ColumnExistsAsync(System.Data.Common.DbConnection conn, string table, string column)
    {
        using var checkCmd = conn.CreateCommand();
        checkCmd.CommandText = @"
            SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
            WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = LOWER(@tblName) AND LOWER(COLUMN_NAME) = LOWER(@colName)";
        var pt = checkCmd.CreateParameter();
        pt.ParameterName = "@tblName";
        pt.Value = table;
        checkCmd.Parameters.Add(pt);
        var p = checkCmd.CreateParameter();
        p.ParameterName = "@colName";
        p.Value = column;
        checkCmd.Parameters.Add(p);
        return Convert.ToInt32(await checkCmd.ExecuteScalarAsync()) > 0;
    }

    private static async Task<bool> TableExistsAsync(System.Data.Common.DbConnection conn, string table)
    {
        using var checkCmd = conn.CreateCommand();
        checkCmd.CommandText = @"
            SELECT COUNT(*) FROM INFORMATION_SCHEMA.TABLES
            WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = LOWER(@tblName)";
        var pt = checkCmd.CreateParameter();
        pt.ParameterName = "@tblName";
        pt.Value = table;
        checkCmd.Parameters.Add(pt);
        return Convert.ToInt32(await checkCmd.ExecuteScalarAsync()) > 0;
    }
}
