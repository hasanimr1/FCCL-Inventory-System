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

        var columns = new (string Name, string Definition)[]
        {
            ("Designation", "VARCHAR(256) NOT NULL DEFAULT ''"),
            ("PinSalt", "VARCHAR(128) NOT NULL DEFAULT ''"),
            ("PinDigitHashes", "TEXT NOT NULL"),
            ("IsLoggedIn", "TINYINT(1) NOT NULL DEFAULT 0"),
            ("LastLoginAt", "DATETIME(6) NULL"),
            ("LastActivityAt", "DATETIME(6) NULL")
        };

        var conn = context.Database.GetDbConnection();
        if (conn.State != System.Data.ConnectionState.Open)
            await conn.OpenAsync();

        foreach (var (name, definition) in columns)
        {
            using var checkCmd = conn.CreateCommand();
            checkCmd.CommandText = @"
                SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
                WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'AspNetUsers' AND COLUMN_NAME = @colName";
            var p = checkCmd.CreateParameter();
            p.ParameterName = "@colName";
            p.Value = name;
            checkCmd.Parameters.Add(p);

            var exists = Convert.ToInt32(await checkCmd.ExecuteScalarAsync()) > 0;
            if (!exists)
            {
                using var alterCmd = conn.CreateCommand();
                alterCmd.CommandText = $"ALTER TABLE `AspNetUsers` ADD COLUMN `{name}` {definition};";
                await alterCmd.ExecuteNonQueryAsync();
            }
        }
    }
}
