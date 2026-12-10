using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using FCCL.Inventory.Domain.Entities;
using FCCL.Inventory.Infrastructure.Services;

namespace FCCL.Inventory.Infrastructure.Persistence;

public static class DbSeeder
{
    public static async Task SeedAsync(ApplicationDbContext context, UserManager<ApplicationUser> userManager, RoleManager<IdentityRole> roleManager)
    {
        await context.Database.MigrateAsync();

        // Seed Roles
        foreach (var role in new[] { "System Admin", "Admin", "Employee", "Auditor", "Operator", "Procurement Officer", "User" })
        {
            if (!await roleManager.RoleExistsAsync(role))
                await roleManager.CreateAsync(new IdentityRole(role));
        }

        // Seed Plants
        if (!await context.Plants.AnyAsync())
        {
            var plant = new Plant { Id = Guid.NewGuid(), Name = "Main Facility", Code = "MAIN", Location = "Sector 1" };
            context.Plants.Add(plant);
            await context.SaveChangesAsync();
        }

        var defaultPlant = await context.Plants.FirstAsync();

        // Seed Admin User (standard password login)
        if (await userManager.FindByNameAsync("admin@fccl.com") == null)
        {
            var admin = new ApplicationUser
            {
                UserName = "admin@fccl.com",
                Email = "admin@fccl.com",
                FullName = "System Administrator",
                PlantId = defaultPlant.Id.ToString()
            };
            var res = await userManager.CreateAsync(admin, "Password123!");
            if (res.Succeeded)
            {
                await userManager.AddToRoleAsync(admin, "System Admin");
            }
        }

        // Seed UI Demo Users (used by split-PIN login screen) with persisted partial-PIN hashes
        var demoUsers = new (string Username, string FullName, string Role, string Department, string Pin, string Salt)[]
        {
            ("admin@fccl.com.pk", "Brig (R) Tariq Mehmood", "System Admin", "Enterprise IT & Security", "841295", "salt_admin_01"),
            ("imran.ashraf@fccl.com.pk", "Imran Ashraf", "Admin", "IT Infrastructure & Network", "628149", "salt_imran_02"),
            ("tariq.m@fccl.com.pk", "Muhammad Tariq", "Employee", "Plant Operations & Kiln DCS", "491732", "salt_tariq_04"),
            ("waqas.auditor@fccl.com.pk", "Waqas Ahmed", "Auditor", "Internal Quality & Compliance Audit", "358214", "salt_waqas_05"),
        };

        foreach (var demo in demoUsers)
        {
            var (salt, hashesJson) = PinCredentialHelper.CreatePartialCredential(demo.Pin, demo.Salt);
            var existing = await userManager.FindByNameAsync(demo.Username);
            if (existing == null)
            {
                var u = new ApplicationUser
                {
                    UserName = demo.Username,
                    Email = demo.Username,
                    FullName = demo.FullName,
                    Department = demo.Department,
                    PlantId = defaultPlant.Id.ToString(),
                    IsActive = true,
                    PinSalt = salt,
                    PinDigitHashesJson = hashesJson
                };
                var res = await userManager.CreateAsync(u, PinCredentialHelper.ToIdentityPassword(demo.Pin));
                if (res.Succeeded)
                {
                    await userManager.AddToRoleAsync(u, demo.Role);
                }
            }
            else if (string.IsNullOrWhiteSpace(existing.PinDigitHashesJson))
            {
                existing.PinSalt = salt;
                existing.PinDigitHashesJson = hashesJson;
                await userManager.UpdateAsync(existing);
            }
        }
    }
}
