using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using FCCL.Inventory.Domain.Entities;
using FCCL.Inventory.Domain.Interfaces;

namespace FCCL.Inventory.Infrastructure.Persistence;

public static class DbSeeder
{
    public static async Task SeedAsync(ApplicationDbContext context, UserManager<ApplicationUser> userManager, RoleManager<IdentityRole> roleManager)
    {
        await context.Database.EnsureCreatedAsync();

        // Seed Roles
        if (!await roleManager.RoleExistsAsync("Admin"))
            await roleManager.CreateAsync(new IdentityRole("Admin"));
        if (!await roleManager.RoleExistsAsync("User"))
            await roleManager.CreateAsync(new IdentityRole("User"));

        // Seed Plants
        if (!await context.Plants.AnyAsync())
        {
            var plant = new Plant { Id = Guid.NewGuid(), Name = "Main Facility", Code = "MAIN", Location = "Sector 1" };
            context.Plants.Add(plant);
            await context.SaveChangesAsync();
        }

        // Seed Admin User
        if (!await userManager.Users.AnyAsync())
        {
            var plant = await context.Plants.FirstAsync();
            var admin = new ApplicationUser
            {
                UserName = "admin@fccl.com",
                Email = "admin@fccl.com",
                FullName = "System Administrator",
                PlantId = plant.Id.ToString()
            };
            await userManager.CreateAsync(admin, "Password123!");
            await userManager.AddToRoleAsync(admin, "Admin");
        }
    }
}
